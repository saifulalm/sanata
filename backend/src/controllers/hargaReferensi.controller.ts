/**
 * Harga Referensi Controller
 *
 * Handles API endpoints for price reference management
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { z } from "zod";
import * as hargaReferensiService from "@/services/hargaReferensi.service";
import * as hargaExcelImport from "@/services/hargaExcelImport.service";
import * as hargaAggregator from "@/services/hargaAggregator.service";
import * as scrapeScheduleService from "@/services/scrapeSchedule.service";
import * as scrapeScheduler from "@/services/scrapeScheduler.service";
import { recordAudit } from "@/services/auditLog.service";
import {
  hargaReferensiSchema,
  bulkHargaReferensiSchema,
  regionSchema,
  sourceSchema,
  excelImportSchema,
  scrapeSchema,
  batchScrapeSchema,
  priceTrendSchema,
  resolvePriceSchema,
  suggestPriceSchema,
  comparisonReportSchema,
  scrapeScheduleSchema,
  scrapeScheduleUpdateSchema,
  splitIds,
} from "@/validators/hargaReferensi.validator";

// ============================================================================
// List & Get
// ============================================================================

/**
 * Batasan nama sheet Excel.
 *
 * Excel hanya menerima nama sheet maksimal 31 karakter dan menolak
 * karakter `: \ / ? * [ ]`. Tanpa sanitasi ini, satu daerah dengan nama
 * panjang membuat `XLSX.write` melempar error → endpoint template balas
 * 500 dan admin tak bisa mengunduh template sama sekali.
 */
const MAX_SHEET_NAME_LENGTH = 31;
const INVALID_SHEET_NAME_CHARS = /[:\\/?*[\]]/g;

/**
 * Membersihkan nama sheet agar aman dipakai di file Excel.
 *
 * Kode daerah selalu didahulukan supaya pola "<KODE> - <Nama>" yang dipakai
 * parser import tetap bisa menebak region dari nama sheet.
 */
function buildSafeSheetName(code: string, name: string): string {
  const cleanName = name.replace(INVALID_SHEET_NAME_CHARS, " ").trim();
  const prefix = `${code} - `;
  const maxNameLength = MAX_SHEET_NAME_LENGTH - prefix.length;
  const trimmed = cleanName.length > maxNameLength
    ? cleanName.slice(0, maxNameLength).trim()
    : cleanName;
  // Nama yang jadi kosong setelah dibersihkan tetap harus punya isi —
  // pakai kode daerah supaya sheet tetap bisa dibedakan.
  return `${prefix}${trimmed || code}`.slice(0, MAX_SHEET_NAME_LENGTH);
}

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { items, meta } = await hargaReferensiService.listHargaReferensi(req.query);
  res.json({ success: true, data: items, meta });
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const item = await hargaReferensiService.getHargaReferensiById(req.params.id);
  res.json({ success: true, data: item });
});

export const statistics = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await hargaReferensiService.getStatistics();
  res.json({ success: true, data: stats });
});

// ============================================================================
// Comparison
// ============================================================================

export const compare = asyncHandler(async (req: Request, res: Response) => {
  const validation = z.object({
    itemName: z.string().min(1),
    regionIds: z.string().optional().transform((v) =>
      v ? v.split(",").filter(Boolean) : undefined
    ),
  }).safeParse(req.query);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Validasi gagal",
      errors: validation.error.errors,
    });
    return;
  }

  const result = await hargaReferensiService.compareHarga({
    itemName: validation.data.itemName,
    regionIds: validation.data.regionIds,
  });

  res.json({ success: true, data: result });
});

export const aggregate = asyncHandler(async (req: Request, res: Response) => {
  const { itemName } = z.object({ itemName: z.string().min(1) }).parse(req.query);
  const result = await hargaReferensiService.aggregateByItem(itemName);
  res.json({ success: true, data: result });
});

// ============================================================================
// CRUD
// ============================================================================

export const create = asyncHandler(async (req: Request, res: Response) => {
  const input = hargaReferensiSchema.parse(req.body);
  // `changedById` diteruskan supaya jejak harga di `HargaHistory` tahu
  // siapa yang mengubah harga.
  const item = await hargaReferensiService.createHargaReferensi(input, {
    changedById: req.user!.sub,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "HargaReferensi",
    entityId: item.id,
    meta: { itemName: item.itemName, regionId: item.regionId },
  });

  res.status(201).json({ success: true, data: item });
});

export const bulkCreate = asyncHandler(async (req: Request, res: Response) => {
  const input = bulkHargaReferensiSchema.parse(req.body);
  // `changedById` diteruskan supaya jejak harga di `HargaHistory` tahu siapa
  // yang melakukan bulk import.
  const result = await hargaReferensiService.bulkCreateHargaReferensi(input, {
    changedById: req.user!.sub,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "HargaReferensi",
    entityId: "bulk",
    meta: {
      regionId: input.regionId,
      success: result.success,
      failed: result.failed,
    },
  });

  res.status(201).json({ success: true, data: result });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const input = hargaReferensiSchema.partial().parse(req.body);
  const item = await hargaReferensiService.updateHargaReferensi(req.params.id, input, {
    changedById: req.user!.sub,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "HargaReferensi",
    entityId: item.id,
    meta: input,
  });

  res.json({ success: true, data: item });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const item = await hargaReferensiService.getHargaReferensiById(req.params.id);
  await hargaReferensiService.deleteHargaReferensi(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "HargaReferensi",
    entityId: req.params.id,
    meta: { itemName: item.itemName },
  });

  res.json({ success: true, data: null });
});

// ============================================================================
// Agregasi & Tren Harga
// ============================================================================

/**
 * Tren harga sebuah item dari tabel `HargaHistory`.
 *
 * Berbeda dari `/compare` yang membandingkan antar-daerah pada satu
 * snapshot, endpoint ini mencatat perubahan harga dari waktu ke waktu.
 */
export const priceTrend = asyncHandler(async (req: Request, res: Response) => {
  const query = priceTrendSchema.parse(req.query);
  const trend = await hargaAggregator.getPriceTrend({
    itemName: query.itemName,
    regionId: query.regionId ?? null,
    limit: query.limit,
  });
  res.json({ success: true, data: trend });
});

/** Statistik harga (min/max/rata-rata) sebuah item. */
export const priceStats = asyncHandler(async (req: Request, res: Response) => {
  const query = suggestPriceSchema.parse(req.query);
  const stats = await hargaAggregator.getPriceStats(query.itemName, query.regionId ?? null);
  res.json({ success: true, data: stats });
});

/** Saran harga pakai untuk sebuah item pada daerah tertentu. */
export const suggestPrice = asyncHandler(async (req: Request, res: Response) => {
  const query = suggestPriceSchema.parse(req.query);
  const suggestion = await hargaAggregator.suggestPrice(
    query.itemName,
    query.regionId ?? null
  );
  res.json({ success: true, data: suggestion });
});

/**
 * Resolusi harga efektif sebuah price item untuk daerah tertentu.
 *
 * Inilah endpoint yang dipakai AHSP agar perhitungan memakai harga bahan
 * sesuai lokasi proyek, bukan harga master tunggal.
 */
export const resolvePrice = asyncHandler(async (req: Request, res: Response) => {
  const query = resolvePriceSchema.parse(req.query);
  const resolved = await hargaAggregator.resolveEffectivePrice(
    query.priceItemId,
    query.regionId ?? null
  );
  if (!resolved) {
    res.status(404).json({ success: false, message: "Harga satuan tidak ditemukan" });
    return;
  }
  res.json({ success: true, data: resolved });
});

/** Laporan perbandingan harga antar-daerah. */
export const comparisonReport = asyncHandler(async (req: Request, res: Response) => {
  const query = comparisonReportSchema.parse(req.query);
  const report = await hargaAggregator.generateComparisonReport({
    itemNames: splitIds(query.itemNames),
    regionIds: splitIds(query.regionIds),
  });
  res.json({ success: true, data: report });
});

/** Daftar riwayat harga terbaru — untuk halaman pemantauan. */
export const listHistory = asyncHandler(async (req: Request, res: Response) => {
  const query = z
    .object({
      itemName: z.string().optional(),
      regionId: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    })
    .parse(req.query);

  const rows = await hargaAggregator.listHistory({
    itemName: query.itemName,
    regionId: query.regionId,
    limit: query.limit,
  });
  res.json({ success: true, data: rows });
});

// ============================================================================
// Region Management
// ============================================================================

export const listRegions = asyncHandler(async (req: Request, res: Response) => {
  // `includeInactive=1` dipakai halaman pengelolaan wilayah supaya daerah
  // yang dinonaktifkan tetap tampil dan bisa diaktifkan kembali.
  const includeInactive = req.query.includeInactive === "1";
  const regions = await hargaReferensiService.listRegions(includeInactive);
  res.json({ success: true, data: regions });
});

export const createRegion = asyncHandler(async (req: Request, res: Response) => {
  const input = regionSchema.parse(req.body);
  const region = await hargaReferensiService.createRegion(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "Region",
    entityId: region.id,
    meta: { code: region.code, name: region.name },
  });

  res.status(201).json({ success: true, data: region });
});

export const updateRegion = asyncHandler(async (req: Request, res: Response) => {
  const rawInput = regionSchema.partial().parse(req.body);
  // Transform null to undefined for service compatibility
  const input: Record<string, unknown> = {};
  if (rawInput.name !== undefined) input.name = rawInput.name;
  if (rawInput.code !== undefined) input.code = rawInput.code;
  if (rawInput.province !== undefined) input.province = rawInput.province;
  if (rawInput.island !== undefined) input.island = rawInput.island;
  // `isActive` wajib diteruskan — tanpa ini tombol aktif/nonaktif di panel
  // wilayah diam-diam tidak mengubah apa pun.
  if (rawInput.isActive !== undefined) input.isActive = rawInput.isActive;
  const region = await hargaReferensiService.updateRegion(req.params.id, input as Parameters<typeof hargaReferensiService.updateRegion>[1]);
  res.json({ success: true, data: region });
});

export const deleteRegion = asyncHandler(async (req: Request, res: Response) => {
  await hargaReferensiService.deleteRegion(req.params.id);
  res.json({ success: true, data: null });
});

// ============================================================================
// Source Management
// ============================================================================

export const listSources = asyncHandler(async (req: Request, res: Response) => {
  const includeInactive = req.query.includeInactive === "1";
  const sources = await hargaReferensiService.listSources(includeInactive);
  res.json({ success: true, data: sources });
});

export const createSource = asyncHandler(async (req: Request, res: Response) => {
  const input = sourceSchema.parse(req.body);
  const source = await hargaReferensiService.createSource(input);
  res.status(201).json({ success: true, data: source });
});

export const updateSource = asyncHandler(async (req: Request, res: Response) => {
  const rawInput = sourceSchema.partial().parse(req.body);
  // Transform null to undefined for service compatibility
  const input: Record<string, unknown> = {};
  if (rawInput.name !== undefined) input.name = rawInput.name;
  if (rawInput.baseUrl !== undefined) input.baseUrl = rawInput.baseUrl;
  if (rawInput.selectors !== undefined) input.selectors = rawInput.selectors;
  if (rawInput.isActive !== undefined) input.isActive = rawInput.isActive;
  const source = await hargaReferensiService.updateSource(req.params.id, input as Parameters<typeof hargaReferensiService.updateSource>[1]);
  res.json({ success: true, data: source });
});

export const deleteSource = asyncHandler(async (req: Request, res: Response) => {
  await hargaReferensiService.deleteSource(req.params.id);
  res.json({ success: true, data: null });
});

// ============================================================================
// Excel Import
// ============================================================================

export const importExcel = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "File Excel diperlukan" });
    return;
  }

  const { regionId, source } = excelImportSchema.parse(req.body);

  // Import bisa menyasar banyak daerah sekaligus. Kalau frontend mengirim
  // `regionId`, daftar itu dipakai sebagai "fallback" untuk sheet yang tidak
  // punya nama region sendiri; sheet berawalan "<KODE> - <Nama>" selalu
  // mengikuti region yang tertera di nama sheetnya.
  const fallbackRegionIds: string[] = regionId
    ? String(regionId)
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    : [];

  if (fallbackRegionIds.length > 0) {
    // Region tidak valid harus ditolak sebelum baris apa pun ditulis.
    await Promise.all(fallbackRegionIds.map((id) => hargaExcelImport.assertRegionExists(id)));
  }

  const parsed = await hargaExcelImport.parseWorkbook(req.file.buffer);
  const groups = await hargaExcelImport.groupRowsByRegion(parsed, fallbackRegionIds[0]);

  if (groups.length === 0) {
    res.status(400).json({
      success: false,
      message:
        parsed.sheets.length === 0
          ? "File Excel tidak berisi sheet yang bisa dibaca"
          : "Tidak ada data harga yang valid di file Excel",
      data: {
        sheets: parsed.sheets.map((s) => ({
          sheetName: s.sheetName,
          rows: s.rows.length,
          invalidRows: s.invalidRows,
        })),
      },
    });
    return;
  }

  const sourceName = source || "EXCEL_IMPORT";

  const totals = { success: 0, skipped: 0, failed: 0, errors: [] as string[] };
  const perRegion: Array<{
    regionId: string;
    regionName: string;
    sheetName: string;
    success: number;
    skipped: number;
    failed: number;
  }> = [];

  for (const group of groups) {
    const result = await hargaExcelImport.persistRows(group.rows, group.regionId, sourceName, {
      changedById: req.user!.sub,
    });

    totals.success += result.success;
    totals.skipped += result.skipped;
    totals.failed += result.failed;
    totals.errors.push(...result.errors);

    perRegion.push({
      regionId: group.regionId,
      regionName: group.regionName,
      sheetName: group.sheetName,
      success: result.success,
      skipped: result.skipped,
      failed: result.failed,
    });
  }

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "HargaReferensi",
    entityId: "excel",
    meta: {
      regionId,
      filename: req.file.originalname,
      sheetCount: parsed.sheets.length,
      regionCount: groups.length,
      ...totals,
    },
  });

  res.json({
    success: true,
    message: `Import selesai: ${totals.success} dibuat, ${totals.skipped} diupdate, ${totals.failed} gagal`,
    data: {
      total: totals.success + totals.skipped + totals.failed,
      success: totals.success,
      skipped: totals.skipped,
      failed: totals.failed,
      errors: totals.errors,
      regions: perRegion,
    },
  });
});

export const downloadTemplate = asyncHandler(async (_req: Request, res: Response) => {
  const XLSX = await import("xlsx");

  const template = [
    { KODE: "SEMEN001", NAMA: "Semen Portland", SATUAN: "kg", HARGA: 15000, SUMBER: "Manual" },
    { KODE: "PASIR001", NAMA: "Pasir Beton", SATUAN: "m3", HARGA: 250000, SUMBER: "Manual" },
    { KODE: "KAYU001", NAMA: "Kayu Klas II", SATUAN: "m3", HARGA: 3500000, SUMBER: "Manual" },
  ];

  const ws = XLSX.utils.json_to_sheet(template);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Referensi Harga");

  // Set column widths
  ws["!cols"] = [
    { wch: 15 }, // KODE
    { wch: 30 }, // NAMA
    { wch: 10 }, // SATUAN
    { wch: 15 }, // HARGA
    { wch: 20 }, // SUMBER
  ];

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=template_referensi_harga.xlsx");
  res.send(buffer);
});

// ============================================================================
// Comprehensive Template Download
// ============================================================================

export const downloadComprehensiveTemplate = asyncHandler(async (_req: Request, res: Response) => {
  const XLSX = await import("xlsx");

  // ============================================================
  // SHEET 1: Daftar Material Umum
  // ============================================================
  const materialHeaders = ["KODE", "NAMA", "KATEGORI", "SATUAN"];

  const umumMaterials = [
    // Bahan
    ["SEM001", "Semen Portland", "Bahan", "kg"],
    ["SEM002", "Semen Masonry", "Bahan", "kg"],
    ["PAS001", "Pasir Beton", "Bahan", "m3"],
    ["PAS002", "Pasir Urug", "Bahan", "m3"],
    ["PAS003", "Pasir Pasang", "Bahan", "m3"],
    ["BAT001", "Batu Belah 10-20cm", "Bahan", "m3"],
    ["BAT002", "Batu Belah 20-30cm", "Bahan", "m3"],
    ["BAT003", "Batu Koral", "Bahan", "m3"],
    ["BES010", "Besi Beton 10mm", "Bahan", "kg"],
    ["BES013", "Besi Beton 13mm", "Bahan", "kg"],
    ["BES016", "Besi Beton 16mm", "Bahan", "kg"],
    ["BES019", "Besi Beton 19mm", "Bahan", "kg"],
    ["BES022", "Besi Beton 22mm", "Bahan", "kg"],
    ["KAY001", "Kayu Klas II (Pohon Besar)", "Bahan", "m3"],
    ["KAY002", "Kayu Klas III (Pohon Sedang)", "Bahan", "m3"],
    ["KAY003", "Plywood 9mm", "Bahan", "lembar"],
    ["KAY004", "Plywood 12mm", "Bahan", "lembar"],
    ["KAY005", "Triplek 9mm", "Bahan", "lembar"],
    ["MUL001", "Multiplek 12mm", "Bahan", "lembar"],
    ["GLA001", "Kaca Polos 5mm", "Bahan", "m2"],
    ["GLA002", "Kaca Polos 8mm", "Bahan", "m2"],
    ["PIP001", "Pipa PVC 4inch", "Bahan", "btg"],
    ["PIP002", "Pipa PVC 6inch", "Bahan", "btg"],
    ["PIP003", "Pipa Galvanis 1inch", "Bahan", "btg"],
    ["PIP004", "Pipa Galvanis 2inch", "Bahan", "btg"],
    ["PLA001", "Paku 2-5cm", "Bahan", "kg"],
    ["PLA002", "Paku 5-10cm", "Bahan", "kg"],
    ["PLA003", "Paku 10-15cm", "Bahan", "kg"],
    ["PLA004", "Paku Beton 7-10cm", "Bahan", "kg"],
    ["WF001", "WF 150", "Bahan", "kg"],
    ["WF002", "WF 200", "Bahan", "kg"],
    ["CNP001", "CNP 75", "Bahan", "kg"],
    ["UNP001", "UNP 50", "Bahan", "kg"],
    ["ANG001", "Angle Bar 3x3x3mm", "Bahan", "kg"],
    ["MSH001", "Mesh 6mm", "Bahan", "lembar"],
    ["MSH002", "Mesh 8mm", "Bahan", "lembar"],
    ["CTN001", "Cat Dinding", "Bahan", "kg"],
    ["CTN002", "Cat Besi", "Bahan", "kg"],
    ["THN001", "Thinner A", "Bahan", "liter"],
    ["PLT001", "Plester A", "Bahan", "kg"],
    ["GRT001", "Granit Tile 60x60cm", "Bahan", "m2"],
    ["GRT002", "Granit Tile 40x40cm", "Bahan", "m2"],
    ["KRM001", "Keramik 20x20cm", "Bahan", "m2"],
    ["KRM002", "Keramik 30x30cm", "Bahan", "m2"],
    ["KRM003", "Keramik 40x40cm", "Bahan", "m2"],
    // Upah
    ["UPH001", "Tukang Batu", "Upah", "OH"],
    ["UPH002", "Tukang Kayu", "Upah", "OH"],
    ["UPH003", "Tukang Besi", "Upah", "OH"],
    ["UPH004", "Tukang Cat", "Upah", "OH"],
    ["UPH005", "Pekerja", "Upah", "OH"],
    ["UPH006", "Mandor", "Upah", "OH"],
    ["UPH007", "Operator Alat Berat", "Upah", "OH"],
    ["UPH008", "Sopir", "Upah", "OH"],
    ["UPH009", "Pembantu Tukang", "Upah", "OH"],
    // Alat
    ["ALT001", "Sewa Excavator", "Alat", "jam"],
    ["ALT002", "Sewa Bulldozer", "Alat", "jam"],
    ["ALT003", "Sewa Dump Truck", "Alat", "jam"],
    ["ALT004", "Sewa Compactor", "Alat", "jam"],
    ["ALT005", "Sewa Crane", "Alat", "jam"],
    ["ALT006", "Sewa Mixer", "Alat", "jam"],
    ["ALT007", "Sewa Pompa Beton", "Alat", "jam"],
    ["ALT008", "Sewa Generator", "Alat", "jam"],
    ["ALT009", "Sewa Waterpass", "Alat", "hari"],
    ["ALT010", "Sewa Theodolite", "Alat", "hari"],
  ];

  // ============================================================
  // SHEET 2: Template Import per Region
  // ============================================================
  // Region diambil dari master `Region` yang aktif, bukan daftar hardcode.
  // Daftar hardcode membuat template tidak sinkron dengan daerah yang
  // benar-benar dipakai perusahaan, sehingga user harus mengetik ulang
  // nama sheet secara manual.
  const activeRegions = await hargaReferensiService.listRegions(false);
  const regions = activeRegions.map((r) => ({ code: r.code, name: r.name }));

  // ============================================================
  // Build Workbook
  // ============================================================
  const wb = XLSX.utils.book_new();

  // Sheet 1: Daftar Material
  const ws1 = XLSX.utils.aoa_to_sheet([materialHeaders, ...umumMaterials]);
  ws1["!cols"] = [
    { wch: 10 }, // KODE
    { wch: 30 }, // NAMA
    { wch: 15 }, // KATEGORI
    { wch: 10 }, // SATUAN
  ];
  XLSX.utils.book_append_sheet(wb, ws1, "1. Daftar Material");

  // Sheet 2: Panduan Import
  const ws2Data: unknown[][] = [
    ["TEMPLATE IMPORT PER REGION"],
    [""],
    ["Petunjuk:"],
    ["1. Sheet berikutnya adalah template import untuk setiap region"],
    ["2. Isi kolom HARGA untuk setiap item"],
    ["3. Kolom SUMBER adalah opsional"],
    [""],
    ["Region yang tersedia:"],
    ...regions.map(r => [`${r.code} - ${r.name}`]),
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(ws2Data);
  ws2["!cols"] = [{ wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws2, "2. Panduan Import");

  // Add region sheets
  for (const region of regions) {
    const regionData: unknown[][] = [
      [`FORMAT IMPORT - ${region.name} (${region.code})`],
      [""],
      ["Format: KODE, NAMA_ITEM, SATUAN, HARGA, SUMBER"],
      ["Kolom wajib: NAMA_ITEM, SATUAN, HARGA"],
      [""],
      ["KODE", "NAMA_ITEM", "SATUAN", "HARGA", "SUMBER"],
    ];

    for (const mat of umumMaterials.slice(0, 30)) {
      regionData.push([mat[0], mat[1], mat[2], "", ""]);
    }

    const wsRegion = XLSX.utils.aoa_to_sheet(regionData);
    wsRegion["!cols"] = [
      { wch: 10 }, { wch: 30 }, { wch: 10 }, { wch: 15 }, { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRegion, buildSafeSheetName(region.code, region.name));
  }

  // Sheet 3: Perbandingan Multi-Region
  //
  // Kolom harga ditulis sebagai "<KODE>-HARGA" supaya parser import bisa
  // memetakan tiap kolom ke region tujuan. Jumlah region dibatasi supaya
  // sheet tetap terbaca di Excel.
  const comparisonRegions = regions.slice(0, 6);
  const comparisonHeader: unknown[] = ["KODE", "NAMA", "SATUAN"];
  const comparisonCols: Array<{ wch: number }> = [{ wch: 10 }, { wch: 30 }, { wch: 10 }];

  for (const region of comparisonRegions) {
    comparisonHeader.push(`${region.code}-HARGA`);
    comparisonCols.push({ wch: 14 });
  }

  const comparisonData: unknown[][] = [
    ["TEMPLATE PERBANDINGAN HARGA MULTI-REGION"],
    [""],
    ["Petunjuk:"],
    ["1. Isi kolom <KODE>-HARGA untuk setiap item di daerah yang sesuai"],
    ["2. Kosongkan kolom harga untuk daerah yang tidak dipakai"],
    ["3. Baris tanpa harga akan diabaikan saat import"],
    [""],
    comparisonHeader,
  ];

  for (const mat of umumMaterials.slice(0, 30)) {
    comparisonData.push([
      mat[0],
      mat[1],
      mat[2],
      ...comparisonRegions.map(() => ""),
    ]);
  }

  const ws3 = XLSX.utils.aoa_to_sheet(comparisonData);
  ws3["!cols"] = comparisonCols;
  XLSX.utils.book_append_sheet(wb, ws3, "3. Perbandingan");

  // Write file
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=template_harga_referensi_komprehensif.xlsx");
  res.send(buffer);
});

// ============================================================================
// Scraper
// ============================================================================

export const previewScrape = asyncHandler(async (req: Request, res: Response) => {
  const { url, priceSelector, unitSelector } = z.object({
    url: z.string().url(),
    priceSelector: z.string(),
    unitSelector: z.string().optional().nullable(),
  }).parse(req.query);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");
  const result = await scrapeFromUrl({ url, priceSelector, unitSelector: unitSelector || undefined });

  res.json({ success: result.success, data: result });
});

export const scrapePrice = asyncHandler(async (req: Request, res: Response) => {
  const input = scrapeSchema.parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");
  const result = await scrapeFromUrl({
    url: input.url,
    priceSelector: input.priceSelector,
    unitSelector: input.unitSelector || undefined,
  });

  if (!result.success) {
    res.status(422).json({ success: false, message: result.error });
    return;
  }

  // Save to database
  const hargaRef = await hargaReferensiService.createHargaReferensi({
    itemName: input.itemName,
    unit: result.data?.unit || "unit",
    price: String(result.data?.price || 0),
    regionId: input.regionId,
    source: input.sourceName || "SCRAPED",
    sourceUrl: input.url,
    validFrom: new Date().toISOString(),
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "SCRAPE",
    entity: "HargaReferensi",
    entityId: hargaRef.id,
    meta: { itemName: input.itemName, url: input.url },
  });

  res.json({
    success: true,
    message: "Berhasil scrape dan menyimpan harga",
    data: { scraped: result.data, saved: hargaRef },
  });
});

export const batchScrape = asyncHandler(async (req: Request, res: Response) => {
  const input = batchScrapeSchema.parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");

  const results = {
    total: input.urls.length,
    success: 0,
    failed: 0,
    errors: [] as string[],
    scraped: [] as Array<{ itemName: string; price: number; url: string }>,
  };

  for (const urlConfig of input.urls) {
    try {
      const result = await scrapeFromUrl({
        url: urlConfig.url,
        priceSelector: urlConfig.priceSelector,
        unitSelector: urlConfig.unitSelector || undefined,
      });

      if (result.success && result.data) {
        await hargaReferensiService.createHargaReferensi({
          itemName: urlConfig.itemName,
          unit: result.data.unit || "unit",
          price: String(result.data.price),
          regionId: input.regionId,
          source: input.sourceName || "SCRAPED",
          sourceUrl: urlConfig.url,
          validFrom: new Date().toISOString(),
        });

        results.success++;
        results.scraped.push({
          itemName: urlConfig.itemName,
          price: result.data.price,
          url: urlConfig.url,
        });
      } else {
        results.failed++;
        results.errors.push(`${urlConfig.itemName}: ${result.error}`);
      }

      // Rate limiting
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } catch (error) {
      results.failed++;
      results.errors.push(
        `${urlConfig.itemName}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  await recordAudit({
    userId: req.user!.sub,
    action: "BATCH_SCRAPE",
    entity: "HargaReferensi",
    entityId: "batch",
    meta: { regionId: input.regionId, ...results },
  });

  res.json({ success: true, data: results });
});

// ============================================================================
// Online Price Scraping & Comparison
// ============================================================================

export const onlineSearch = asyncHandler(async (req: Request, res: Response) => {
  const { itemName, sources } = z.object({
    itemName: z.string().min(1, "Nama item harus diisi"),
    sources: z.array(z.string()).optional(),
  }).parse(req.body);

  const {
    searchAndScrapePrices,
    getAllSourceEntries,
  } = await import("@/services/hargaScraper.service");

  // Tentukan sumber yang akan ditelusuri. Kunci yang diminta harus benar-benar
  // ada di daftar konfigurasi, kalau tidak diam-diam dilewati dan hasilnya
  // kosong tanpa penjelasan.
  const available = getAllSourceEntries();
  const availableKeys = new Set(available.map((s) => s.key));

  let sourceKeys: string[];
  if (sources && sources.length > 0) {
    sourceKeys = sources.filter((key) => availableKeys.has(key));
    const unknown = sources.filter((key) => !availableKeys.has(key));
    if (unknown.length > 0) {
      res.status(400).json({
        success: false,
        message: `Sumber tidak dikenal: ${unknown.join(", ")}. Sumber tersedia: ${[...availableKeys].join(", ")}`,
      });
      return;
    }
  } else {
    // Tanpa pilihan eksplisit, pakai seluruh sumber yang terdaftar.
    sourceKeys = available.map((s) => s.key);
  }

  if (sourceKeys.length === 0) {
    res.json({ success: true, data: [] });
    return;
  }

  const results = [];

  // Search each source
  for (const sourceKey of sourceKeys) {
    try {
      const sourceResults = await searchAndScrapePrices(sourceKey, itemName, 5);
      results.push(...sourceResults);
    } catch (error) {
      console.error(`Error searching ${sourceKey}:`, error);
    }

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 1500));
  }

  // Sort by price
  results.sort((a, b) => (a.price || 0) - (b.price || 0));

  res.json({ success: true, data: results });
});

export const onlineScrape = asyncHandler(async (req: Request, res: Response) => {
  const { url, itemName, regionId } = z.object({
    url: z.string().url("URL tidak valid"),
    itemName: z.string().optional(),
    regionId: z.string().optional(),
  }).parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");

  const result = await scrapeFromUrl({ url });

  if (!result.success) {
    res.status(422).json({ success: false, error: result.error });
    return;
  }

  res.json({
    success: true,
    data: {
      url,
      name: result.data?.name || itemName || "Unknown",
      price: result.data?.price || 0,
      unit: result.data?.unit || "unit",
      currency: result.data?.currency || "IDR",
      source: new URL(url).hostname.replace("www.", ""),
    },
  });
});

export const onlineCompare = asyncHandler(async (req: Request, res: Response) => {
  const { itemName, regionIds } = z.object({
    itemName: z.string().min(1, "Nama item harus diisi"),
    regionIds: z.array(z.string()).optional(),
  }).parse(req.body);

  const { comparePricesOnline } = await import("@/services/hargaScraper.service");

  const results = await comparePricesOnline(itemName);

  res.json({ success: true, data: results });
});

export const getOnlineSources = asyncHandler(async (_req: Request, res: Response) => {
  const { getAllSourceEntries } = await import("@/services/hargaScraper.service");

  const sources = getAllSourceEntries();

  res.json({
    success: true,
    // `key` wajib ikut dikembalikan: endpoint /online/search menerimanya
    // sebagai daftar sumber yang ditelusuri. Tanpa key, frontend tidak
    // bisa memetakan label sumber kembali ke kuncinya.
    data: sources.map(({ key, config }) => ({
      key,
      name: config.name,
      baseUrl: config.baseUrl,
      description: `Cari dan bandingkan harga ${config.name}`,
    })),
  });
});

// ============================================================================
// Jadwal Scraping Otomatis
// ============================================================================

/**
 * Daftar seluruh jadwal scraping.
 *
 * Query `includeInactive=1` dipakai panel jadwal supaya jadwal yang
 * dinonaktifkan tetap terlihat dan bisa diaktifkan kembali.
 */
export const listSchedules = asyncHandler(async (req: Request, res: Response) => {
  const includeInactive = req.query.includeInactive === "1";
  const regionId = typeof req.query.regionId === "string" ? req.query.regionId : undefined;

  const [schedules, summary] = await Promise.all([
    scrapeScheduleService.listSchedules({ includeInactive, regionId }),
    scrapeScheduleService.getScheduleSummary(),
  ]);

  res.json({ success: true, data: schedules, meta: summary });
});

/** Detail satu jadwal beserta log eksekusi terakhirnya. */
export const scheduleDetail = asyncHandler(async (req: Request, res: Response) => {
  const schedule = await scrapeScheduleService.getScheduleById(req.params.id);
  const runs = await scrapeScheduleService.listRuns({ scheduleId: schedule.id, limit: 20 });

  res.json({ success: true, data: { ...schedule, runs } });
});

/** Buat jadwal baru. */
export const createSchedule = asyncHandler(async (req: Request, res: Response) => {
  const input = scrapeScheduleSchema.parse(req.body);

  const schedule = await scrapeScheduleService.createSchedule(input, {
    createdById: req.user!.sub,
  });

  // Daftarkan sebagai task cron supaya jadwal langsung aktif.
  await scrapeScheduler.registerScheduleTask(schedule.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ScrapeSchedule",
    entityId: schedule.id,
    meta: { name: schedule.name, sourceKey: schedule.sourceKey },
  });

  res.status(201).json({ success: true, data: schedule });
});

/** Ubah jadwal. Perubahan cron/timezone langsung didaftarkan ulang. */
export const updateSchedule = asyncHandler(async (req: Request, res: Response) => {
  const input = scrapeScheduleUpdateSchema.parse(req.body);

  const schedule = await scrapeScheduleService.updateSchedule(req.params.id, input);

  // Mendaftarkan ulang: kalau jadwal dinonaktifkan, task cron-nya harus
  // dilepas supaya tidak berjalan diam-diam.
  if (schedule.isActive) {
    await scrapeScheduler.registerScheduleTask(schedule.id);
  } else {
    scrapeScheduler.unregisterScheduleTask(schedule.id);
  }

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ScrapeSchedule",
    entityId: schedule.id,
    meta: input,
  });

  res.json({ success: true, data: schedule });
});

/** Hapus jadwal beserta task cron-nya. */
export const removeSchedule = asyncHandler(async (req: Request, res: Response) => {
  await scrapeScheduleService.deleteSchedule(req.params.id);
  scrapeScheduler.unregisterScheduleTask(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ScrapeSchedule",
    entityId: req.params.id,
    meta: {},
  });

  res.json({ success: true, data: null });
});

/**
 * Jalankan jadwal sekarang (tanpa menunggu jadwal cron).
 *
 * Dipakai tombol "Jalankan sekarang" di panel jadwal.
 */
export const runScheduleNow = asyncHandler(async (req: Request, res: Response) => {
  await scrapeScheduleService.getScheduleById(req.params.id);

  // `manual: true` supaya jeda minimum antar eksekusi tidak menghalangi
  // percobaan ulang dari panel.
  await scrapeScheduler.runSchedule(req.params.id, { manual: true });

  const schedule = await scrapeScheduleService.getScheduleById(req.params.id);
  const runs = await scrapeScheduleService.listRuns({ scheduleId: schedule.id, limit: 1 });

  await recordAudit({
    userId: req.user!.sub,
    action: "SCRAPE",
    entity: "ScrapeSchedule",
    entityId: schedule.id,
    meta: { name: schedule.name, status: schedule.lastStatus },
  });

  res.json({
    success: true,
    data: { schedule, lastRun: runs[0] ?? null },
  });
});

/** Log eksekusi seluruh jadwal (atau satu jadwal tertentu). */
export const listScheduleRuns = asyncHandler(async (req: Request, res: Response) => {
  const scheduleId = typeof req.query.scheduleId === "string" ? req.query.scheduleId : undefined;
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;

  const runs = await scrapeScheduleService.listRuns({ scheduleId, limit });
  res.json({ success: true, data: runs });
});

/** Status runtime scheduler (jumlah task terdaftar, jadwal yang sedang jalan). */
export const schedulerStatus = asyncHandler(async (_req: Request, res: Response) => {
  const status = scrapeScheduler.getSchedulerStatus();
  res.json({ success: true, data: status });
});
