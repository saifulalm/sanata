/**
 * Harga Referensi Service
 *
 * Service untuk mengelola harga referensi multi-daerah dan perbandingan harga.
 * Mendukung import dari Excel dan web scraping.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { money } from "@/utils/money";
import type {
  HargaReferensiInput,
  BulkHargaReferensiInput,
  HargaComparisonQuery,
} from "@/validators/hargaReferensi.validator";

// ============================================================================
// Types
// ============================================================================

type ListQuery = {
  page?: unknown;
  pageSize?: unknown;
  search?: string;
  regionId?: string;
  sourceType?: string;
  source?: string;
  isActive?: string;
};

type IncludeRelations = Prisma.HargaReferensiInclude;

/**
 * Memetakan filter `sourceType` ke nilai kolom `source`.
 *
 * Kolom `source` pada `HargaReferensi` berisi teks bebas (mis. "MANUAL",
 * "EXCEL_IMPORT", "SCRAPED - Tokopedia"), bukan enum. Jadi filter jenis sumber
 * harus memakai pencocokan awalan, bukan kesamaan persis. Tanpa ini, filter
 * "SCRAPED" tidak pernah menemukan data hasil scraping.
 */
const SOURCE_TYPE_PREFIXES: Record<string, string> = {
  MANUAL: "MANUAL",
  EXCEL_IMPORT: "EXCEL_IMPORT",
  SCRAPED: "SCRAPED",
  SAMPLE: "SAMPLE",
};

// ============================================================================
// List & Get
// ============================================================================

export async function listHargaReferensi(query: ListQuery) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  const sourceTypePrefix = query.sourceType
    ? SOURCE_TYPE_PREFIXES[query.sourceType.toUpperCase()]
    : undefined;

  // Filter `source` (nama sumber persis) dan `sourceType` (jenis sumber) bisa
  // dipakai bersamaan. Keduanya menyentuh kolom yang sama, jadi digabung
  // dengan AND — bukan menimpa satu sama lain.
  const sourceFilters: Prisma.HargaReferensiWhereInput[] = [];
  if (query.source) sourceFilters.push({ source: query.source });
  if (sourceTypePrefix) sourceFilters.push({ source: { startsWith: sourceTypePrefix } });

  const where: Prisma.HargaReferensiWhereInput = {
    ...(query.search
      ? {
          OR: [
            { itemName: { contains: query.search, mode: "insensitive" } },
            { itemCode: { contains: query.search, mode: "insensitive" } },
            { source: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.regionId ? { regionId: query.regionId } : {}),
    ...(sourceFilters.length > 0 ? { AND: sourceFilters } : {}),
  };

  const include: IncludeRelations = {
    region: true,
    hargaSource: true,
  };

  const [items, total] = await Promise.all([
    prisma.hargaReferensi.findMany({
      where,
      include,
      skip,
      take,
      orderBy: [{ itemName: "asc" }],
    }),
    prisma.hargaReferensi.count({ where }),
  ]);

  return { items, meta: buildMeta(page, pageSize, total) };
}

export async function getHargaReferensiById(id: string) {
  const item = await prisma.hargaReferensi.findUnique({
    where: { id },
    include: { region: true, hargaSource: true },
  });
  if (!item) throw ApiError.notFound("Harga referensi tidak ditemukan");
  return item;
}

// ============================================================================
// Comparison
// ============================================================================

export async function compareHarga(query: HargaComparisonQuery) {
  const { itemName, regionIds } = query;

  // Ambil semua harga untuk item tersebut di region yang dipilih
  const where: Prisma.HargaReferensiWhereInput = {
    itemName: { equals: itemName, mode: "insensitive" },
    ...(regionIds && regionIds.length > 0 ? { regionId: { in: regionIds } } : {}),
  };

  const items = await prisma.hargaReferensi.findMany({
    where,
    include: { region: true, hargaSource: true },
    orderBy: [{ price: "asc" }],
  });

  if (items.length === 0) {
    return {
      itemName,
      prices: [],
      statistics: null,
      lowest: null,
      highest: null,
      average: null,
    };
  }

  // Hitung statistik
  const prices = items.map((i) => Number(i.price));
  const sum = prices.reduce((a, b) => a + b, 0);
  const avg = sum / prices.length;
  const min = Math.min(...prices);
  const max = Math.max(...prices);

  return {
    itemName,
    prices: items.map((i) => ({
      id: i.id,
      price: i.price,
      region: i.region,
      source: i.source,
      sourceUrl: i.sourceUrl,
      unit: i.unit,
      currency: i.currency,
      validFrom: i.validFrom,
      validUntil: i.validUntil,
      updatedAt: i.updatedAt,
    })),
    statistics: {
      count: items.length,
      min,
      max,
      average: Math.round(avg * 100) / 100,
      range: max - min,
      rangePct: ((max - min) / min) * 100,
    },
    lowest: items[0],
    highest: items[items.length - 1],
    average: avg,
  };
}

export async function aggregateByItem(itemName: string) {
  // Agregasi harga per region untuk satu item
  const results = await prisma.hargaReferensi.groupBy({
    by: ["regionId"],
    where: {
      itemName: { equals: itemName, mode: "insensitive" },
    },
    _count: true,
    _avg: { price: true },
    _min: { price: true },
    _max: { price: true },
  });

  const regionIds = results.map((r) => r.regionId);
  const regions = await prisma.region.findMany({
    where: { id: { in: regionIds } },
  });

  const regionMap = new Map(regions.map((r) => [r.id, r]));

  return results.map((r) => ({
    region: regionMap.get(r.regionId),
    count: r._count,
    avgPrice: r._avg.price,
    minPrice: r._min.price,
    maxPrice: r._max.price,
  }));
}

// ============================================================================
// CRUD Operations
// ============================================================================

/**
 * Pastikan region yang dirujuk benar-benar ada.
 *
 * `HargaReferensi.regionId` punya foreign key ke `Region`. Bila ID region
 * tidak valid, Prisma melempar P2003 yang tidak tertangani oleh errorHandler
 * sehingga user melihat "Internal server error". Padahal ini kesalahan input
 * biasa, jadi diubah menjadi 422 dengan pesan yang bisa ditindaklanjuti.
 */
async function assertRegionExists(regionId: string) {
  // Region dikembalikan utuh (bukan `select` sebagian) karena pemanggil
  // butuh data lengkap untuk menulis snapshot ke `HargaHistory`.
  const region = await prisma.region.findUnique({
    where: { id: regionId },
  });

  if (!region) {
    throw new ApiError(
      422,
      `Region "${regionId}" tidak ditemukan. Pilih region yang valid dari daftar region.`
    );
  }

  return region;
}

/**
 * Mencari `HargaSource` yang cocok dengan nama sumber pada baris harga.
 *
 * Relasi `HargaSource` <-> `HargaReferensi` sebelumnya tidak pernah diisi,
 * sehingga master sumber harga yang dikelola di panel wilayah tidak punya
 * keterkaitan dengan data harga yang tersimpan. Pencocokan dilakukan
 * berdasarkan nama (case-insensitive, spasi dibuang).
 */
async function resolveHargaSourceId(source?: string | null): Promise<string | null> {
  if (!source) return null;

  const normalized = source.trim().toLowerCase();
  if (!normalized) return null;

  const candidates = await prisma.hargaSource.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
  });

  const match = candidates.find((c) => c.name.trim().toLowerCase() === normalized);
  if (match) return match.id;

  // Sumber hasil scraping berisi sufiks nama toko, mis. "SCRAPED - Tokopedia".
  // Cocokkan juga dengan awalan common ("SCRAPED - ", "EXCEL_IMPORT - ", dst).
  const withoutPrefix = normalized.replace(/^(manual|excel_import|scraped|sample)\s*[-–—]\s*/, "");
  const prefixMatch = candidates.find(
    (c) => c.name.trim().toLowerCase() === withoutPrefix
  );
  return prefixMatch?.id ?? null;
}

/**
 * Mencari `PriceItem` yang cocok untuk baris harga referensi.
 *
 * Pencocokan memakai `itemCode` dulu (kode master harga satuan), lalu nama
 * item sebagai cadangan. Tautan ini yang membuat harga daerah bisa dipakai
 * perhitungan AHSP.
 */
export async function resolvePriceItemId(params: {
  priceItemId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
}): Promise<string | null> {
  // Tautan eksplisit dari user.
  if (params.priceItemId) {
    const explicit = await prisma.priceItem.findUnique({
      where: { id: params.priceItemId },
      select: { id: true },
    });
    if (!explicit) {
      throw new ApiError(422, `Harga satuan "${params.priceItemId}" tidak ditemukan`);
    }
    return explicit.id;
  }

  if (params.itemCode) {
    const byCode = await prisma.priceItem.findUnique({
      where: { code: params.itemCode },
      select: { id: true },
    });
    if (byCode) return byCode.id;
  }

  if (params.itemName) {
    const byName = await prisma.priceItem.findFirst({
      where: { name: { equals: params.itemName, mode: "insensitive" } },
      select: { id: true },
    });
    if (byName) return byName.id;
  }

  return null;
}

/**
 * Mencatat jejak perubahan harga ke tabel `HargaHistory`.
 *
 * Tanpa riwayat ini, import Excel berikutnya menimpa harga lama tanpa
 * jejak sehingga tren harga tidak bisa digali. Snapshot item/daerah
 * disimpan terpisah supaya riwayat tetap bermakna meski baris induknya
 * dihapus.
 */
export async function recordHargaHistory(params: {
  hargaReferensiId?: string | null;
  itemName: string;
  itemCode?: string | null;
  unit: string;
  price: Prisma.Decimal | number | string;
  previousPrice?: Prisma.Decimal | number | string | null;
  region: { id: string; code: string; name: string };
  source?: string | null;
  changeType: "CREATED" | "UPDATED" | "IMPORTED" | "SCRAPED";
  changedById?: string | null;
  catatan?: string | null;
}) {
  return prisma.hargaHistory.create({
    data: {
      hargaReferensiId: params.hargaReferensiId ?? null,
      itemName: params.itemName,
      itemCode: params.itemCode ?? null,
      unit: params.unit,
      price: money(params.price),
      previousPrice:
        params.previousPrice === null || params.previousPrice === undefined
          ? null
          : money(params.previousPrice),
      regionId: params.region.id,
      regionCode: params.region.code,
      regionName: params.region.name,
      source: params.source ?? null,
      changeType: params.changeType,
      changedById: params.changedById ?? null,
      catatan: params.catatan ?? null,
    },
  });
}

export async function createHargaReferensi(
  input: HargaReferensiInput,
  options?: { changedById?: string | null }
) {
  const { itemName, itemCode, unit, price, regionId, source, sourceUrl, currency, validFrom, validUntil, notes } = input;

  // Region harus benar-benar ada. Tanpa cek ini, foreign key violation
  // terjadi di level Prisma dan berakhir sebagai 500 Internal Server Error,
  // padahal ini kesalahan input (422).
  const region = await assertRegionExists(regionId);

  // Check duplicate
  const existing = await prisma.hargaReferensi.findFirst({
    where: {
      itemName: { equals: itemName, mode: "insensitive" },
      regionId,
      source: source || null,
    },
  });

  if (existing) {
    throw ApiError.conflict(
      `Harga referensi untuk "${itemName}" di region ini sudah ada dari sumber "${source || "manual"}"`
    );
  }

  // Tautan ke master harga satuan — membuat harga daerah bisa dipakai
  // perhitungan AHSP.
  const priceItemId = await resolvePriceItemId({
    priceItemId: input.priceItemId,
    itemCode,
    itemName,
  });

  const created = await prisma.hargaReferensi.create({
    data: {
      itemName,
      itemCode: itemCode || null,
      unit,
      price: money(price),
      regionId,
      source: source || "MANUAL",
      sourceUrl: sourceUrl || null,
      currency: currency || "IDR",
      validFrom: validFrom ? new Date(validFrom) : null,
      validUntil: validUntil ? new Date(validUntil) : null,
      notes: notes || null,
      // Hubungkan ke master sumber harga bila ada yang namanya cocok.
      hargaSourceId: await resolveHargaSourceId(source),
      priceItemId,
    },
    include: { region: true },
  });

  // Catat jejak harga awal supaya tren bisa digali sejak baris pertama.
  await recordHargaHistory({
    hargaReferensiId: created.id,
    itemName: created.itemName,
    itemCode: created.itemCode,
    unit: created.unit,
    price: created.price,
    previousPrice: null,
    region: { id: region.id, code: region.code, name: region.name },
    source: created.source,
    changeType: "CREATED",
    changedById: options?.changedById ?? null,
  });

  return created;
}

export async function bulkCreateHargaReferensi(
  input: BulkHargaReferensiInput,
  options?: { changedById?: string | null }
) {
  const { items, regionId, source, sourceType } = input;

  // Semua item dalam bulk create memakai region yang sama, jadi cukup dicek
  // satu kali di awal.
  const region = await assertRegionExists(regionId);

  // Sumber master (HargaSource) dihitung sekali di luar loop — nilainya
  // sama untuk seluruh item dalam bulk create.
  const hargaSourceId = await resolveHargaSourceId(source);
  const changeType: "CREATED" | "UPDATED" | "IMPORTED" | "SCRAPED" =
    sourceType === "EXCEL_IMPORT"
      ? "IMPORTED"
      : sourceType === "SCRAPED"
        ? "SCRAPED"
        : "CREATED";

  const results = {
    success: 0,
    failed: 0,
    errors: [] as string[],
    created: [] as string[],
  };

  for (const item of items) {
    try {
      // Item boleh punya daerah/sumber sendiri sebagai pengecualian;
      // kalau kosong dipakai nilai milik bulk.
      const itemRegionId = item.regionId ?? regionId;
      const itemSource = item.source ?? source ?? "MANUAL";
      const itemRegion =
        itemRegionId === regionId ? region : await assertRegionExists(itemRegionId);

      // Check existing
      const existing = await prisma.hargaReferensi.findFirst({
        where: {
          itemName: { equals: item.itemName, mode: "insensitive" },
          regionId: itemRegionId,
          source: itemSource,
        },
      });

      // Tautan ke master harga satuan. Kalau tidak diberi eksplisit, dicocokkan
      // lewat kode/nama item supaya harga daerah ikut dipakai AHSP.
      const priceItemId = await resolvePriceItemId({
        priceItemId: item.priceItemId,
        itemCode: item.itemCode,
        itemName: item.itemName,
      });

      if (existing) {
        // Update instead
        const updated = await prisma.hargaReferensi.update({
          where: { id: existing.id },
          data: {
            price: money(item.price),
            unit: item.unit,
            itemCode: item.itemCode || existing.itemCode,
            validUntil: item.validUntil ? new Date(item.validUntil) : null,
            source: itemSource,
            ...(priceItemId ? { priceItemId } : {}),
          },
        });
        results.created.push(existing.id);

        // Jejak harga hanya ditulis kalau angkanya benar-benar berubah —
        // perubahan metadata tidak boleh polluting tren.
        if (Number(existing.price) !== Number(updated.price)) {
          await recordHargaHistory({
            hargaReferensiId: updated.id,
            itemName: updated.itemName,
            itemCode: updated.itemCode,
            unit: updated.unit,
            price: updated.price,
            previousPrice: existing.price,
            region: { id: itemRegion.id, code: itemRegion.code, name: itemRegion.name },
            source: updated.source,
            changeType: changeType === "CREATED" ? "UPDATED" : changeType,
            changedById: options?.changedById ?? null,
          });
        }
      } else {
        const created = await prisma.hargaReferensi.create({
          data: {
            itemName: item.itemName,
            itemCode: item.itemCode || null,
            unit: item.unit,
            price: money(item.price),
            regionId: itemRegionId,
            source: itemSource,
            sourceUrl: item.sourceUrl || null,
            currency: item.currency || "IDR",
            validFrom: item.validFrom ? new Date(item.validFrom) : null,
            validUntil: item.validUntil ? new Date(item.validUntil) : null,
            notes: item.notes || null,
            hargaSourceId,
            ...(priceItemId ? { priceItemId } : {}),
          },
        });
        results.created.push(created.id);

        // Catat harga awal supaya tren bisa digali sejak baris pertama.
        await recordHargaHistory({
          hargaReferensiId: created.id,
          itemName: created.itemName,
          itemCode: created.itemCode,
          unit: created.unit,
          price: created.price,
          previousPrice: null,
          region: { id: itemRegion.id, code: itemRegion.code, name: itemRegion.name },
          source: created.source,
          changeType,
          changedById: options?.changedById ?? null,
        });
      }
      results.success++;
    } catch (error) {
      results.failed++;
      results.errors.push(
        `${item.itemName}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return results;
}

export async function updateHargaReferensi(
  id: string,
  input: Partial<HargaReferensiInput>,
  options?: { changedById?: string | null }
) {
  const existing = await getHargaReferensiById(id);

  // Kalau region diganti, region baru harus valid.
  let targetRegion = existing.region;
  if (input.regionId !== undefined && input.regionId !== existing.regionId) {
    targetRegion = await assertRegionExists(input.regionId);
  }

  // Tautan ke master harga satuan — hanya dihitung kalau memang dikirim,
  // supaya update tanpa `priceItemId` tidak sengaja melepas tautan yang
  // sudah tersimpan.
  //
  // `null` berarti user sengaja melepas tautan — itu harus dihormati,
  // bukan diperlakukan sebagai "cari sendiri". Tanpa pemisahan ini user
  // tidak bisa diputuskan tautannya dari form.
  let priceItemId: string | null | undefined;
  if (input.priceItemId === null) {
    priceItemId = null;
  } else if (input.priceItemId !== undefined) {
    priceItemId = await resolvePriceItemId({
      priceItemId: input.priceItemId,
      itemCode: input.itemCode ?? existing.itemCode,
      itemName: input.itemName ?? existing.itemName,
    });
  }

  const updated = await prisma.hargaReferensi.update({
    where: { id },
    data: {
      ...(input.itemName !== undefined ? { itemName: input.itemName } : {}),
      ...(input.itemCode !== undefined ? { itemCode: input.itemCode } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.price !== undefined ? { price: money(input.price) } : {}),
      ...(input.regionId !== undefined ? { regionId: input.regionId } : {}),
      ...(input.source !== undefined ? { source: input.source } : {}),
      ...(input.sourceUrl !== undefined ? { sourceUrl: input.sourceUrl } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.validFrom !== undefined ? { validFrom: input.validFrom ? new Date(input.validFrom) : null } : {}),
      ...(input.validUntil !== undefined ? { validUntil: input.validUntil ? new Date(input.validUntil) : null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(priceItemId !== undefined ? { priceItemId } : {}),
    },
    include: { region: true },
  });

  // Jejak harga: catat hanya kalau harga benar-benar berubah. Perubahan
  // metadata (mis. catatan) tidak boleh polluting tren harga.
  const priceChanged =
    input.price !== undefined && Number(existing.price) !== Number(updated.price);

  if (priceChanged) {
    await recordHargaHistory({
      hargaReferensiId: updated.id,
      itemName: updated.itemName,
      itemCode: updated.itemCode,
      unit: updated.unit,
      price: updated.price,
      previousPrice: existing.price,
      region: { id: targetRegion.id, code: targetRegion.code, name: targetRegion.name },
      source: updated.source,
      changeType: "UPDATED",
      changedById: options?.changedById ?? null,
    });
  }

  return updated;
}

export async function deleteHargaReferensi(id: string) {
  await getHargaReferensiById(id);
  await prisma.hargaReferensi.delete({ where: { id } });
}

// ============================================================================
// Region Management
// ============================================================================

export async function listRegions(includeInactive = false) {
  return prisma.region.findMany({
    // Default hanya region aktif. Parameter `includeInactive` dipakai halaman
    // pengelolaan wilayah agar daerah yang dinonaktifkan tetap terlihat
    // dan bisa diaktifkan kembali.
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ island: "asc" }, { name: "asc" }],
  });
}

export async function createRegion(data: {
  code: string;
  name: string;
  province?: string | null;
  island?: string | null;
}) {
  const existing = await prisma.region.findUnique({ where: { code: data.code } });
  if (existing) {
    throw ApiError.conflict(`Region dengan kode "${data.code}" sudah ada`);
  }

  return prisma.region.create({
    data: {
      ...data,
      // Kolom `province`/`island` nullable di Prisma. Nilai kosong dari form
      // (`""`) diubah jadi `null` supaya tidak tersimpan sebagai string kosong.
      province: data.province?.trim() ? data.province : null,
      island: data.island?.trim() ? data.island : null,
    },
  });
}

export async function updateRegion(id: string, data: {
  code?: string;
  name?: string;
  province?: string | null;
  island?: string | null;
  isActive?: boolean;
}) {
  // If updating code, check for uniqueness
  if (data.code) {
    const existing = await prisma.region.findFirst({
      where: { code: data.code, id: { not: id } },
    });
    if (existing) {
      throw ApiError.conflict(`Region dengan kode "${data.code}" sudah digunakan oleh region lain`);
    }
  }
  return prisma.region.update({
    where: { id },
    data: {
      ...data,
      // String kosong berarti "kosongkan field ini" — disimpan sebagai `null`.
      ...(data.province !== undefined
        ? { province: data.province?.trim() ? data.province : null }
        : {}),
      ...(data.island !== undefined
        ? { island: data.island?.trim() ? data.island : null }
        : {}),
    },
  });
}

export async function deleteRegion(id: string) {
  // Check usage
  const usage = await prisma.hargaReferensi.count({ where: { regionId: id } });
  if (usage > 0) {
    throw ApiError.badRequest(
      `Tidak dapat menghapus: region ini digunakan oleh ${usage} harga referensi`
    );
  }

  // Master harga satuan yang terikat daerah ini juga jadi yatim kalau
  // daerah dihapus (FK-nya SET NULL). Tolak hapus lebih dulu supaya
  // harga master tak diam-diam kehilangan acuan daerahnya.
  const priceItemUsage = await prisma.priceItem.count({ where: { regionId: id } });
  if (priceItemUsage > 0) {
    throw ApiError.badRequest(
      `Tidak dapat menghapus: region ini dipakai sebagai acuan oleh ${priceItemUsage} harga satuan`
    );
  }

  await prisma.region.delete({ where: { id } });
}

// ============================================================================
// Source Management
// ============================================================================

export async function listSources(includeInactive = false) {
  return prisma.hargaSource.findMany({
    // Sama seperti region: default hanya sumber aktif. Halaman pengelolaan
    // wilayah meminta seluruhnya supaya sumber nonaktif bisa diaktifkan lagi.
    where: includeInactive ? {} : { isActive: true },
    orderBy: { name: "asc" },
  });
}

export async function createSource(data: {
  name: string;
  sourceType: "MANUAL" | "EXCEL_IMPORT" | "SCRAPED";
  baseUrl?: string;
  selectors?: string;
}) {
  return prisma.hargaSource.create({
    data: {
      name: data.name,
      sourceType: data.sourceType,
      baseUrl: data.baseUrl || null,
      selectors: data.selectors || null,
    },
  });
}

export async function updateSource(id: string, data: {
  name?: string;
  baseUrl?: string;
  selectors?: string;
  isActive?: boolean;
}) {
  return prisma.hargaSource.update({
    where: { id },
    data,
  });
}

export async function deleteSource(id: string) {
  await prisma.hargaSource.delete({ where: { id } });
}

// ============================================================================
// Import from Excel
// ============================================================================

/**
 * Import baris harga untuk satu region.
 *
 * Fungsi ini dipertahankan untuk kompatibilitas dengan pemanggil lama.
 * Import multi-daerah (satu sheet per daerah / sheet perbandingan) ditangani
 * oleh `hargaExcelImport.service` yang dipakai controller.
 */
export async function importFromExcel(
  items: Array<{
    kode?: string;
    nama: string;
    satuan: string;
    harga: number;
    sumber?: string;
  }>,
  regionId: string,
  source: string = "EXCEL_IMPORT"
) {
  // Region tidak valid harus ditolak sebelum baris apa pun ditulis, supaya
  // import tidak gagal di tengah jalan dengan 500.
  await assertRegionExists(regionId);

  const results = {
    total: items.length,
    success: 0,
    skipped: 0,
    failed: 0,
    errors: [] as string[],
  };

  for (const item of items) {
    if (!item.nama || !item.satuan || item.harga === undefined) {
      results.failed++;
      results.errors.push(`Data tidak valid: ${JSON.stringify(item)}`);
      continue;
    }

    try {
      // Check existing
      const existing = await prisma.hargaReferensi.findFirst({
        where: {
          itemName: { equals: item.nama, mode: "insensitive" },
          regionId,
          source,
        },
      });

      if (existing) {
        // Update price
        await prisma.hargaReferensi.update({
          where: { id: existing.id },
          data: {
            price: money(item.harga),
            unit: item.satuan,
            itemCode: item.kode || existing.itemCode,
          },
        });
        results.skipped++;
      } else {
        await prisma.hargaReferensi.create({
          data: {
            itemName: item.nama,
            itemCode: item.kode || null,
            unit: item.satuan,
            price: money(item.harga),
            regionId,
            source,
            // Hubungkan ke master sumber harga bila namanya cocok.
            hargaSourceId: await resolveHargaSourceId(source),
          },
        });
        results.success++;
      }
    } catch (error) {
      results.failed++;
      results.errors.push(
        `${item.nama}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return results;
}

// ============================================================================
// Statistics
// ============================================================================

export async function getStatistics() {
  const [
    totalItems,
    totalRegions,
    totalSources,
    recentImports,
    topItems,
  ] = await Promise.all([
    prisma.hargaReferensi.count(),
    prisma.region.count({ where: { isActive: true } }),
    prisma.hargaSource.count({ where: { isActive: true } }),
    prisma.hargaReferensi.count({
      where: {
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
    // Top 10 items by count
    prisma.hargaReferensi.groupBy({
      by: ["itemName"],
      _count: true,
      orderBy: { _count: { itemName: "desc" } },
      take: 10,
    }),
  ]);

  return {
    totalItems,
    totalRegions,
    totalSources,
    recentImports,
    topItems: topItems.map((t) => ({ name: t.itemName, count: t._count })),
  };
}
