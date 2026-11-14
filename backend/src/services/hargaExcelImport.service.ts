/**
 * Layanan import harga referensi dari Excel.
 *
 * Modul ini sengaja dipisah dari controller supaya logika parsing berkas
 * bisa diuji dan dipakai ulang (mis. untuk pratinjau sebelum menyimpan).
 *
 * Bentuk berkas yang didukung:
 *
 * ```
 * | Sheet                | Isi                                    | Region       |
 * |----------------------|----------------------------------------|--------------|
 * | "1. Daftar Material" | master material (tanpa harga)          | -            |
 * | "2. Panduan Import"  | petunjuk                              | -            |
 * | "JKT - Jakarta"      | KODE, NAMA_ITEM, SATUAN, HARGA, SUMBER | Jakarta      |
 * | "3. Perbandingan"    | kolom per region: JKT-HARGA, BDG-HARGA | multi-daerah |
 * ```
 *
 * Dua bentuk di atas WAJIB bisa di-import, karena template komprehensif yang
 * diunduh pengguna memuat keduanya. Controller lama hanya membaca sheet
 * pertama, sehingga seluruh sheet per-daerah diabaikan.
 */

import { ApiError } from "@/utils/ApiError";
import { prisma } from "@/lib/prisma";
import { money } from "@/utils/money";
import type { Region } from "@prisma/client";

/** Satu baris harga yang sudah dinormalisasi. */
export interface ParsedHargaRow {
  kode?: string;
  nama: string;
  satuan: string;
  harga: number;
  sumber?: string;
  /** Harga per kode region - hanya terisi pada sheet perbandingan. */
  priceByRegion?: Record<string, number>;
}

/** Hasil parsing satu sheet. */
export interface ParsedSheet {
  sheetName: string;
  /** Kode region bila sheet tersebut milik satu region ("JKT - Jakarta"). */
  regionCode?: string;
  /** Nama region bila terdeteksi. */
  regionName?: string;
  rows: ParsedHargaRow[];
  /** Baris yang tidak bisa dipakai - ditampilkan sebagai peringatan. */
  invalidRows: Array<{ row: number; reason: string }>;
  /** True bila sheet memakai kolom harga per region. */
  isComparison: boolean;
}

/** Hasil parsing seluruh workbook. */
export interface ParsedWorkbook {
  sheets: ParsedSheet[];
  /** Total baris valid di semua sheet. */
  totalRows: number;
  /** Sheet yang tidak punya baris harga (master/panduan) - dilewati saat import. */
  informationalSheets: string[];
}

/** Nama header yang dikenali (huruf kecil, tanpa spasi/underscore). */
const HEADER_ALIASES: Record<string, string[]> = {
  kode: ["kode", "code", "kodeitem", "itemcode"],
  nama: ["nama", "namaitem", "item", "uraian", "namabahan", "namaproduk"],
  satuan: ["satuan", "unit", "satuanbarang"],
  harga: ["harga", "price", "hargasatuan"],
  sumber: ["sumber", "source"],
};

/**
 * Menormalkan nama header agar perbandingan tidak caring soal spasi/underscore.
 */
function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

/**
 * Mengubah nilai Excel menjadi angka.
 *
 * Menangani format Indonesia ("Rp 15.000"), format Inggris ("15000,50"),
 * dan angka mentah. Nilai yang tidak bisa dibaca dianggap 0.
 */
function parseNumeric(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;

  const raw = String(value).trim();
  if (raw === "") return 0;

  // Buang simbol mata uang dan spasi.
  let cleaned = raw.replace(/rp/gi, "").replace(/\s/g, "");

  // Pemisah desimal koma hanya valid bila diikuti 1-2 digit di akhir.
  if (/,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    cleaned = cleaned.replace(/[.,]/g, "");
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/** Struktur indeks kolom hasil pemetaan baris header. */
interface HeaderColumns {
  kode: number;
  nama: number;
  satuan: number;
  harga: number;
  sumber: number;
  /** Kolom harga tambahan berformat "<KODE>-HARGA" (sheet perbandingan). */
  regionPriceColumns: Array<{ code: string; index: number }>;
}

/** Memetakan indeks kolom setiap field dari baris header. */
function mapHeaderColumns(headerRow: unknown[]): HeaderColumns {
  const normalized = headerRow.map(normalizeHeader);

  const find = (field: keyof typeof HEADER_ALIASES): number => {
    const aliases = HEADER_ALIASES[field];
    return normalized.findIndex((h) => aliases.includes(h));
  };

  // Kolom "<KODE>-HARGA" terdeteksi dari header yang memuat "harga" dan
  // awalan sebelum "-harga" dianggap sebagai kode region.
  const regionPriceColumns: Array<{ code: string; index: number }> = [];
  normalized.forEach((h, index) => {
    if (!h.includes("harga")) return;
    const match = h.match(/^(.+?)harga$/);
    if (!match) return;
    const code = match[1].toUpperCase();
    if (code && !regionPriceColumns.some((c) => c.code === code)) {
      regionPriceColumns.push({ code, index });
    }
  });

  return {
    kode: find("kode"),
    nama: find("nama"),
    satuan: find("satuan"),
    harga: find("harga"),
    sumber: find("sumber"),
    regionPriceColumns,
  };
}

/**
 * Menebak kode & nama region dari nama sheet.
 *
 * Template komprehensif memakai pola "<KODE> - <Nama>" (mis. "JKT - Jakarta").
 */
function detectRegionFromSheetName(sheetName: string): { code?: string; name?: string } {
  const trimmed = sheetName.trim();
  const match = trimmed.match(/^([A-Z][A-Z0-9_]{1,9})\s*[-\u2013\u2014]\s*(.+)$/i);
  if (match) {
    return { code: match[1].toUpperCase(), name: match[2].trim() };
  }
  return {};
}

/**
 * Mencari baris header di dalam sheet.
 *
 * Template komprehensif menyisipkan beberapa baris penjelasan sebelum baris
 * header, jadi header tidak selalu berada di baris pertama.
 */
function findHeaderRow(rows: unknown[][]): number {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i] ?? [];
    const normalized = row.map(normalizeHeader);
    const hasNama = normalized.some((h) => HEADER_ALIASES.nama.includes(h));
    const hasHarga = normalized.some((h) => h.includes("harga"));
    if (hasNama && hasHarga) return i;
  }
  return -1;
}

/** Sheet tanpa baris header: KODE, NAMA, SATUAN, HARGA, SUMBER berurutan. */
function parsePlainRows(sheet: ParsedSheet, matrix: unknown[][], startIndex: number): ParsedSheet {
  for (let r = startIndex; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (row.length < 3) continue;

    const nama = String(row[1] ?? "").trim();
    if (!nama) continue;

    const satuan = String(row[2] ?? "").trim();
    const harga = parseNumeric(row[3]);

    if (!satuan || harga <= 0) {
      sheet.invalidRows.push({
        row: r + 1,
        reason: !satuan ? "Satuan kosong" : "Harga bukan angka positif",
      });
      continue;
    }

    sheet.rows.push({
      kode: String(row[0] ?? "").trim() || undefined,
      nama,
      satuan,
      harga,
      sumber: row[4] ? String(row[4]).trim() : undefined,
    });
  }
  return sheet;
}

/** Sheet perbandingan: satu baris item dengan harga per kode region. */
function parseComparisonRows(
  sheet: ParsedSheet,
  matrix: unknown[][],
  headerIndex: number,
  columns: HeaderColumns
): ParsedSheet {
  sheet.isComparison = true;

  for (let r = headerIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    const nama = columns.nama >= 0 ? String(row[columns.nama] ?? "").trim() : "";
    if (!nama) continue;

    const satuan = columns.satuan >= 0 ? String(row[columns.satuan] ?? "").trim() : "";
    if (!satuan) {
      sheet.invalidRows.push({ row: r + 1, reason: "Satuan kosong" });
      continue;
    }

    const priceByRegion: Record<string, number> = {};
    for (const col of columns.regionPriceColumns) {
      const value = parseNumeric(row[col.index]);
      if (value > 0) priceByRegion[col.code] = value;
    }

    // Baris tanpa satu pun harga region tidak berguna - tandai tidak valid.
    if (Object.keys(priceByRegion).length === 0) {
      sheet.invalidRows.push({ row: r + 1, reason: "Semua kolom harga region kosong" });
      continue;
    }

    sheet.rows.push({
      kode: columns.kode >= 0 ? String(row[columns.kode] ?? "").trim() || undefined : undefined,
      nama,
      satuan,
      harga: 0,
      priceByRegion,
    });
  }
  return sheet;
}

/** Memparsing satu sheet menjadi baris harga. */
function parseSheet(sheetName: string, matrix: unknown[][]): ParsedSheet {
  const sheet: ParsedSheet = {
    sheetName,
    ...detectRegionFromSheetName(sheetName),
    rows: [],
    invalidRows: [],
    isComparison: false,
  };

  if (matrix.length === 0) return sheet;

  const headerIndex = findHeaderRow(matrix);
  if (headerIndex === -1) {
    // Tanpa baris header, anggap sebagai data polos (kolom 0..4).
    return parsePlainRows(sheet, matrix, 0);
  }

  const columns = mapHeaderColumns(matrix[headerIndex] ?? []);

  // Sheet perbandingan: tidak ada kolom HARGA tunggal, melainkan per region.
  if (columns.harga === -1 && columns.regionPriceColumns.length > 0) {
    return parseComparisonRows(sheet, matrix, headerIndex, columns);
  }

  if (columns.nama === -1) {
    sheet.invalidRows.push({
      row: headerIndex + 1,
      reason: "Kolom NAMA tidak ditemukan pada baris header",
    });
    return sheet;
  }

  for (let r = headerIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (row.length === 0) continue;

    const nama = columns.nama >= 0 ? String(row[columns.nama] ?? "").trim() : "";
    if (!nama) continue;

    const satuan = columns.satuan >= 0 ? String(row[columns.satuan] ?? "").trim() : "";
    const harga = columns.harga >= 0 ? parseNumeric(row[columns.harga]) : 0;

    if (!satuan || harga <= 0) {
      sheet.invalidRows.push({
        row: r + 1,
        reason: !satuan ? "Satuan kosong" : "Harga bukan angka positif",
      });
      continue;
    }

    sheet.rows.push({
      kode: columns.kode >= 0 ? String(row[columns.kode] ?? "").trim() || undefined : undefined,
      nama,
      satuan,
      harga,
      sumber: columns.sumber >= 0 ? String(row[columns.sumber] ?? "").trim() || undefined : undefined,
    });
  }

  return sheet;
}

/**
 * Memparsing workbook Excel menjadi struktur per sheet.
 *
 * `xlsx` diimpor secara dinamis supaya modul ini tidak memaksa dependensi
 * berat terpasang pada jalur import yang tidak memakainya.
 */
export async function parseWorkbook(buffer: Buffer): Promise<ParsedWorkbook> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "buffer" });

  const sheets: ParsedSheet[] = [];
  const informationalSheets: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const matrix = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      blankrows: false,
      defval: "",
    }) as unknown[][];

    const parsed = parseSheet(sheetName, matrix);
    sheets.push(parsed);

    // Sheet master/panduan tidak punya harga - dilewati saat import.
    if (parsed.rows.length === 0) {
      informationalSheets.push(sheetName);
    }
  }

  const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);

  return { sheets, totalRows, informationalSheets };
}

/** Memuat semua region aktif beserta kodenya. */
async function loadRegions(): Promise<Region[]> {
  return prisma.region.findMany({ where: { isActive: true }, orderBy: { code: "asc" } });
}

/** Satu kelompok baris yang ditujukan ke satu region. */
export interface RegionRowGroup {
  regionId: string;
  regionName: string;
  regionCode: string;
  sheetName: string;
  rows: ParsedHargaRow[];
}

/**
 * Memecah hasil parsing menjadi kelompok per region.
 *
 * Aturan penetapan region:
 * 1. Sheet bernama "<KODE> - <Nama>" -> region dengan kode tersebut.
 * 2. Sheet perbandingan -> satu kelompok per kode region pada header.
 * 3. Sheet lain -> memakai `fallbackRegionId` bila diisi.
 */
export async function groupRowsByRegion(
  parsed: ParsedWorkbook,
  fallbackRegionId?: string
): Promise<RegionRowGroup[]> {
  const regions = await loadRegions();
  const byCode = new Map(regions.map((r) => [r.code.toUpperCase(), r]));

  const groups: RegionRowGroup[] = [];
  const fallbackRegion = fallbackRegionId
    ? regions.find((r) => r.id === fallbackRegionId)
    : undefined;

  for (const sheet of parsed.sheets) {
    // Sheet perbandingan: satu baris item, harga diambil per kode region.
    if (sheet.isComparison) {
      for (const row of sheet.rows) {
        for (const [code, price] of Object.entries(row.priceByRegion ?? {})) {
          const region = byCode.get(code.toUpperCase());
          if (!region) continue;

          const existing = groups.find(
            (g) => g.regionId === region.id && g.sheetName === sheet.sheetName
          );

          const normalizedRow: ParsedHargaRow = {
            kode: row.kode,
            nama: row.nama,
            satuan: row.satuan,
            harga: price,
          };

          if (existing) {
            existing.rows.push(normalizedRow);
          } else {
            groups.push({
              regionId: region.id,
              regionName: region.name,
              regionCode: region.code,
              sheetName: sheet.sheetName,
              rows: [normalizedRow],
            });
          }
        }
      }
      continue;
    }

    // Sheet per-daerah: "<KODE> - <Nama>".
    if (sheet.regionCode && byCode.has(sheet.regionCode.toUpperCase())) {
      const region = byCode.get(sheet.regionCode.toUpperCase())!;
      groups.push({
        regionId: region.id,
        regionName: region.name,
        regionCode: region.code,
        sheetName: sheet.sheetName,
        rows: sheet.rows,
      });
      continue;
    }

    // Sheet tanpa region eksplisit: pakai fallback bila ada baris valid.
    if (sheet.rows.length > 0 && fallbackRegion) {
      groups.push({
        regionId: fallbackRegion.id,
        regionName: fallbackRegion.name,
        regionCode: fallbackRegion.code,
        sheetName: sheet.sheetName,
        rows: sheet.rows,
      });
    }
  }

  return groups;
}

/**
 * Menyimpan baris harga hasil import.
 *
 * Baris yang sudah ada (kombinasi nama + region + sumber) diperbarui harga
 * dan satuannya, bukan digandakan.
 */
export async function persistRows(
  rows: ParsedHargaRow[],
  regionId: string,
  source: string,
  options?: { changedById?: string | null }
): Promise<{ success: number; skipped: number; failed: number; errors: string[] }> {
  const results = { success: 0, skipped: 0, failed: 0, errors: [] as string[] };

  // Region & master harga satuan diambil sekali di awal, bukan per baris.
  const region = await prisma.region.findUnique({
    where: { id: regionId },
    select: { id: true, code: true, name: true },
  });
  if (!region) {
    throw new ApiError(422, `Region "${regionId}" tidak ditemukan`);
  }

  // Cache master harga satuan supaya pencocokan kode/nama tidak query
  // database berulang kali untuk setiap baris.
  const priceItems = await prisma.priceItem.findMany({
    select: { id: true, code: true, name: true },
  });
  const priceItemByCode = new Map(priceItems.map((p) => [p.code.toUpperCase(), p.id]));
  const priceItemByName = new Map(
    priceItems.map((p) => [p.name.trim().toLowerCase(), p.id])
  );

  for (const row of rows) {
    try {
      const existing = await prisma.hargaReferensi.findFirst({
        where: {
          itemName: { equals: row.nama, mode: "insensitive" },
          regionId,
          source,
        },
      });

      // Tautan ke master harga satuan: kode item lebih spesifik, nama
      // item jadi cadangan.
      const priceItemId = row.kode
        ? priceItemByCode.get(row.kode.toUpperCase()) ??
          priceItemByName.get(row.nama.trim().toLowerCase()) ??
          null
        : priceItemByName.get(row.nama.trim().toLowerCase()) ?? null;

      if (existing) {
        await prisma.hargaReferensi.update({
          where: { id: existing.id },
          data: {
            price: money(row.harga),
            unit: row.satuan,
            itemCode: row.kode || existing.itemCode,
            ...(priceItemId ? { priceItemId } : {}),
          },
        });
        results.skipped += 1;

        // Jejak harga lama -> baru. Tanpa ini, import berikutnya
        // menimpa harga lama tanpa jejak sehingga tren mustahil digali.
        if (Number(existing.price) !== Number(row.harga)) {
          await prisma.hargaHistory.create({
            data: {
              hargaReferensiId: existing.id,
              itemName: row.nama,
              itemCode: row.kode || existing.itemCode,
              unit: row.satuan,
              price: money(row.harga),
              previousPrice: existing.price,
              regionId: region.id,
              regionCode: region.code,
              regionName: region.name,
              source,
              changeType: "IMPORTED",
              changedById: options?.changedById ?? null,
            },
          });
        }
      } else {
        const created = await prisma.hargaReferensi.create({
          data: {
            itemName: row.nama,
            itemCode: row.kode || null,
            unit: row.satuan,
            price: money(row.harga),
            regionId,
            source,
            scrapedAt: null,
            priceItemId,
          },
        });
        results.success += 1;

        // Harga pertama kali dicatat tetap masuk riwayat supaya tren
        // punya titik awal.
        await prisma.hargaHistory.create({
          data: {
            hargaReferensiId: created.id,
            itemName: row.nama,
            itemCode: row.kode || null,
            unit: row.satuan,
            price: money(row.harga),
            previousPrice: null,
            regionId: region.id,
            regionCode: region.code,
            regionName: region.name,
            source,
            changeType: "IMPORTED",
            changedById: options?.changedById ?? null,
          },
        });
      }
    } catch (error) {
      results.failed += 1;
      results.errors.push(
        `${row.nama}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return results;
}

/** Memastikan region benar-benar ada sebelum import. */
export async function assertRegionExists(regionId: string): Promise<Region> {
  const region = await prisma.region.findUnique({
    where: { id: regionId },
    select: { id: true, code: true, name: true },
  });

  if (!region) {
    throw new ApiError(
      422,
      `Region "${regionId}" tidak ditemukan. Pilih region yang valid dari daftar region.`
    );
  }

  return region as Region;
}
