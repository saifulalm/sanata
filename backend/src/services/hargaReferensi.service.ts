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

// ============================================================================
// List & Get
// ============================================================================

export async function listHargaReferensi(query: ListQuery) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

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
    ...(query.source ? { source: query.source } : {}),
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

  return region;
}

export async function createHargaReferensi(input: HargaReferensiInput) {
  const { itemName, itemCode, unit, price, regionId, source, sourceUrl, currency, validFrom, validUntil, notes } = input;

  // Region harus benar-benar ada. Tanpa cek ini, foreign key violation
  // terjadi di level Prisma dan berakhir sebagai 500 Internal Server Error,
  // padahal ini kesalahan input (422).
  await assertRegionExists(regionId);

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

  return prisma.hargaReferensi.create({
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
    },
    include: { region: true },
  });
}

export async function bulkCreateHargaReferensi(input: BulkHargaReferensiInput) {
  const { items, regionId, source, sourceType } = input;

  // Semua item dalam bulk create memakai region yang sama, jadi cukup dicek
  // satu kali di awal.
  await assertRegionExists(regionId);

  const results = {
    success: 0,
    failed: 0,
    errors: [] as string[],
    created: [] as string[],
  };

  for (const item of items) {
    try {
      // Check existing
      const existing = await prisma.hargaReferensi.findFirst({
        where: {
          itemName: { equals: item.itemName, mode: "insensitive" },
          regionId,
          source: source || "MANUAL",
        },
      });

      if (existing) {
        // Update instead
        await prisma.hargaReferensi.update({
          where: { id: existing.id },
          data: {
            price: money(item.price),
            unit: item.unit,
            itemCode: item.itemCode || existing.itemCode,
            validUntil: item.validUntil ? new Date(item.validUntil) : null,
          },
        });
        results.created.push(existing.id);
      } else {
        const created = await prisma.hargaReferensi.create({
          data: {
            itemName: item.itemName,
            itemCode: item.itemCode || null,
            unit: item.unit,
            price: money(item.price),
            regionId,
            source: source || "MANUAL",
            sourceUrl: item.sourceUrl || null,
            currency: item.currency || "IDR",
            validFrom: item.validFrom ? new Date(item.validFrom) : null,
            validUntil: item.validUntil ? new Date(item.validUntil) : null,
            notes: item.notes || null,
          },
        });
        results.created.push(created.id);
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

export async function updateHargaReferensi(id: string, input: Partial<HargaReferensiInput>) {
  const existing = await getHargaReferensiById(id);

  // Kalau region diganti, region baru harus valid.
  if (input.regionId !== undefined && input.regionId !== existing.regionId) {
    await assertRegionExists(input.regionId);
  }

  return prisma.hargaReferensi.update({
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
    },
    include: { region: true },
  });
}

export async function deleteHargaReferensi(id: string) {
  await getHargaReferensiById(id);
  await prisma.hargaReferensi.delete({ where: { id } });
}

// ============================================================================
// Region Management
// ============================================================================

export async function listRegions() {
  return prisma.region.findMany({
    where: { isActive: true },
    orderBy: [{ island: "asc" }, { name: "asc" }],
  });
}

export async function createRegion(data: {
  code: string;
  name: string;
  province?: string;
  island?: string;
}) {
  const existing = await prisma.region.findUnique({ where: { code: data.code } });
  if (existing) {
    throw ApiError.conflict(`Region dengan kode "${data.code}" sudah ada`);
  }

  return prisma.region.create({
    data,
  });
}

export async function updateRegion(id: string, data: {
  code?: string;
  name?: string;
  province?: string;
  island?: string;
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
    data,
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
  await prisma.region.delete({ where: { id } });
}

// ============================================================================
// Source Management
// ============================================================================

export async function listSources() {
  return prisma.hargaSource.findMany({
    where: { isActive: true },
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
