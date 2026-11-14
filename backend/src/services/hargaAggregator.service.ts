/**
 * Harga Aggregator Service
 *
 * Menggabungkan `HargaReferensi` (harga per daerah) dengan `PriceItem`
 * (harga satuan dasar yang dipakai AHSP), lalu menyediakan:
 *
 * - Resolusi harga efektif sebuah price item untuk suatu daerah (dipakai
 *   perhitungan AHSP per lokasi proyek).
 * - Tren harga dari tabel `HargaHistory`.
 * - Laporan perbandingan antar-daerah.
 *
 * Modul ini sengaja terpisah dari `hargaReferensi.service.ts` supaya
 * tanggung jawab CRUD master tidak bercampur dengan logika agregasi.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money } from "@/utils/money";

// ============================================================================
// Types
// ============================================================================

/** Sumber harga yang dipakai untuk sebuah price item pada suatu daerah. */
export interface ResolvedPrice {
  priceItemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  /** Harga efektif yang dipakai perhitungan (sudah berupa angka). */
  price: number;
  currency: string;
  /** True bila harga berasal dari `HargaReferensi` daerah, bukan master. */
  fromRegion: boolean;
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  source: string | null;
  updatedAt: string | null;
  /** Daerah acuan master harga satuan (`PriceItem.regionId`). */
  masterRegionId: string | null;
  masterRegionCode: string | null;
  masterRegionName: string | null;
  /**
   * True bila harga yang dipakai berasal dari master yang terikat daerah
   * LAIN dari daerah acuan yang diminta.
   *
   * Misal: master Semen Portland terikat Jabodetabek, tapi proyek di Bali.
   * Harga master itu belum tentu berlaku — user perlu diberi tahu.
   */
  masterRegionMismatch: boolean;
}

/** Titik data pada tren harga. */
export interface TrendPoint {
  changedAt: string;
  price: number;
  previousPrice: number | null;
  changeType: string;
  source: string | null;
  regionCode: string;
  regionName: string;
}

/** Ringkasan tren: harga awal, terakhir, dan perubahan total. */
export interface TrendSummary {
  itemName: string;
  regionCode: string | null;
  regionName: string | null;
  points: TrendPoint[];
  startPrice: number | null;
  endPrice: number | null;
  changeAmount: number | null;
  changePct: number | null;
  changeCount: number;
}

// ============================================================================
// Resolusi harga efektif
// ============================================================================

/**
 * Menentukan harga efektif sebuah price item untuk daerah tertentu.
 *
 * Urutan prioritas:
 * 1. Baris `HargaReferensi` yang tertaut ke price item tersebut pada
 *    daerah yang diminta — inilah harga daerah yang paling spesifik.
 * 2. Kalau tidak ada, `HargaReferensi` dengan nama item yang sama pada
 *    daerah tersebut (ditautkan manual lewat nama, mis. "Semen Portland").
 * 3. Kalau tetap tidak ada, harga master `PriceItem.unitPrice`.
 *
 * Pemanggilan tanpa `regionId` memakai harga master, karena harga tanpa
 * daerah tidak boleh dipakai diam-diam untuk estimasi proyek.
 */
export async function resolveEffectivePrice(
  priceItemId: string,
  regionId?: string | null
): Promise<ResolvedPrice | null> {
  const priceItem = await prisma.priceItem.findUnique({
    where: { id: priceItemId },
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      unitPrice: true,
      region: true,
      regionId: true,
      regionRef: { select: { id: true, code: true, name: true } },
    },
  });

  if (!priceItem) return null;

  const base = {
    priceItemId: priceItem.id,
    itemCode: priceItem.code,
    itemName: priceItem.name,
    unit: priceItem.unit,
    currency: "IDR",
    regionId: null as string | null,
    regionCode: null as string | null,
    regionName: null as string | null,
    source: null as string | null,
    updatedAt: null as string | null,
    masterRegionId: priceItem.regionId,
    masterRegionCode: priceItem.regionRef?.code ?? null,
    masterRegionName: priceItem.regionRef?.name ?? null,
    // Master terikat daerah lain = harga belum tentu berlaku di daerah acuan.
    masterRegionMismatch: Boolean(
      priceItem.regionId && regionId && priceItem.regionId !== regionId
    ),
  };

  // Tanpa daerah: hanya harga master yang bisa dipakai.
  if (!regionId) {
    return {
      ...base,
      price: Number(priceItem.unitPrice),
      fromRegion: false,
    };
  }

  // 1) Tautan eksplisit price item -> baris harga daerah.
  const linked = await prisma.hargaReferensi.findFirst({
    where: { priceItemId: priceItem.id, regionId },
    include: { region: true },
    orderBy: { updatedAt: "desc" },
  });

  if (linked) {
    return {
      ...base,
      price: Number(linked.price),
      currency: linked.currency,
      fromRegion: true,
      regionId: linked.regionId,
      regionCode: linked.region.code,
      regionName: linked.region.name,
      source: linked.source,
      updatedAt: linked.updatedAt.toISOString(),
    };
  }

  // 2) Cocokkan lewat nama item (ignore case).
  const byName = await prisma.hargaReferensi.findFirst({
    where: {
      itemName: { equals: priceItem.name, mode: "insensitive" },
      regionId,
    },
    include: { region: true },
    orderBy: { updatedAt: "desc" },
  });

  if (byName) {
    return {
      ...base,
      price: Number(byName.price),
      currency: byName.currency,
      fromRegion: true,
      regionId: byName.regionId,
      regionCode: byName.region.code,
      regionName: byName.region.name,
      source: byName.source,
      updatedAt: byName.updatedAt.toISOString(),
    };
  }

  // 3) Fallback ke harga master.
  return {
    ...base,
    price: Number(priceItem.unitPrice),
    fromRegion: false,
  };
}

/**
 * Resolusi harga efektif untuk banyak price item sekaligus.
 *
 * Dipakai saat menghitung AHSP untuk satu daerah — lebih baik satu query
 * per item (N+1) yang avoided dengan pengambilan massal.
 */
export async function resolveEffectivePrices(
  priceItemIds: string[],
  regionId?: string | null
): Promise<Map<string, ResolvedPrice>> {
  const uniqueIds = [...new Set(priceItemIds)];
  if (uniqueIds.length === 0) return new Map();

  const priceItems = await prisma.priceItem.findMany({
    where: { id: { in: uniqueIds } },
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      unitPrice: true,
      regionId: true,
      regionRef: { select: { id: true, code: true, name: true } },
    },
  });

  const result = new Map<string, ResolvedPrice>();

  const regionPrices = regionId
    ? await prisma.hargaReferensi.findMany({
        where: {
          regionId,
          OR: [
            { priceItemId: { in: uniqueIds } },
            { itemName: { in: priceItems.map((p) => p.name), mode: "insensitive" } },
          ],
        },
        include: { region: true },
        orderBy: { updatedAt: "desc" },
      })
    : [];

  // Hanya baris terbaru per price item yang dipakai. Pencocokan nama item
  // bisa menghasilkan beberapa baris untuk satu item, jadi ambil yang
  // terakhir diperbarui.
  const byPriceItem = new Map<string, (typeof regionPrices)[number]>();
  const byName = new Map<string, (typeof regionPrices)[number]>();
  for (const row of regionPrices) {
    if (row.priceItemId && !byPriceItem.has(row.priceItemId)) {
      byPriceItem.set(row.priceItemId, row);
    }
    const nameKey = row.itemName.toLowerCase();
    if (!byName.has(nameKey)) byName.set(nameKey, row);
  }

  for (const item of priceItems) {
    const row = byPriceItem.get(item.id) ?? byName.get(item.name.toLowerCase());
    // Daerah acuan master harga satuan. Kalau master terikat daerah lain
    // dari daerah acuan yang diminta, harga master belum tentu berlaku —
    // tandai supaya UI bisa memperingatkan user.
    const masterRegionMismatch = Boolean(
      item.regionId && regionId && item.regionId !== regionId
    );
    const masterMeta = {
      masterRegionId: item.regionId,
      masterRegionCode: item.regionRef?.code ?? null,
      masterRegionName: item.regionRef?.name ?? null,
      masterRegionMismatch,
    };

    if (row) {
      result.set(item.id, {
        priceItemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        price: Number(row.price),
        currency: row.currency,
        fromRegion: true,
        regionId: row.regionId,
        regionCode: row.region.code,
        regionName: row.region.name,
        source: row.source,
        updatedAt: row.updatedAt.toISOString(),
        ...masterMeta,
      });
    } else {
      result.set(item.id, {
        priceItemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        price: Number(item.unitPrice),
        currency: "IDR",
        fromRegion: false,
        regionId: null,
        regionCode: null,
        regionName: null,
        source: null,
        updatedAt: null,
        ...masterMeta,
      });
    }
  }

  return result;
}

// ============================================================================
// Tren harga
// ============================================================================

/**
 * Mengambil tren harga sebuah item pada satu daerah (atau semua daerah).
 *
 * Data diambil dari `HargaHistory` — tabel jejak perubahan. Kalau item
 * belum pernah punya riwayat, hasilnya kosong; ini normal untuk item yang
 * baru dibuat lewat master harga satuan.
 */
export async function getPriceTrend(params: {
  itemName: string;
  regionId?: string | null;
  limit?: number;
}): Promise<TrendSummary> {
  const limit = Math.min(Math.max(params.limit ?? 100, 1), 500);

  const rows = await prisma.hargaHistory.findMany({
    where: {
      itemName: { equals: params.itemName, mode: "insensitive" },
      ...(params.regionId ? { regionId: params.regionId } : {}),
    },
    orderBy: { changedAt: "asc" },
    take: limit,
  });

  const points: TrendPoint[] = rows.map((r) => ({
    changedAt: r.changedAt.toISOString(),
    price: Number(r.price),
    previousPrice: r.previousPrice === null ? null : Number(r.previousPrice),
    changeType: r.changeType,
    source: r.source,
    regionCode: r.regionCode,
    regionName: r.regionName,
  }));

  const startPrice = points.length > 0 ? points[0].price : null;
  const endPrice = points.length > 0 ? points[points.length - 1].price : null;
  const changeAmount = startPrice !== null && endPrice !== null ? endPrice - startPrice : null;
  const changePct =
    changeAmount !== null && startPrice !== null && startPrice !== 0
      ? (changeAmount / startPrice) * 100
      : null;

  const last = rows[rows.length - 1];

  return {
    itemName: params.itemName,
    regionCode: last?.regionCode ?? null,
    regionName: last?.regionName ?? null,
    points,
    startPrice,
    endPrice,
    changeAmount,
    changePct,
    changeCount: points.length,
  };
}

/**
 * Daftar riwayat harga terbaru.
 *
 * Dipakai halaman pemantauan untuk melihat perubahan harga terakhir
 * lintas daerah.
 */
export async function listHistory(params: {
  itemName?: string | null;
  regionId?: string | null;
  limit?: number;
}) {
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);

  const rows = await prisma.hargaHistory.findMany({
    where: {
      ...(params.itemName
        ? { itemName: { contains: params.itemName, mode: "insensitive" } }
        : {}),
      ...(params.regionId ? { regionId: params.regionId } : {}),
    },
    orderBy: { changedAt: "desc" },
    take: limit,
  });

  return rows.map((r) => ({
    id: r.id,
    hargaReferensiId: r.hargaReferensiId,
    itemName: r.itemName,
    itemCode: r.itemCode,
    unit: r.unit,
    price: Number(r.price),
    previousPrice: r.previousPrice === null ? null : Number(r.previousPrice),
    regionId: r.regionId,
    regionCode: r.regionCode,
    regionName: r.regionName,
    source: r.source,
    changeType: r.changeType,
    changedAt: r.changedAt.toISOString(),
    catatan: r.catatan,
  }));
}

/**
 * Rata-rata, min, dan max harga sebuah item pada satu daerah.
 *
 * Sumber data: baris `HargaReferensi` yang masih berlaku. Harga dari
 * `HargaHistory` tidak dipakai karena itu riwayat, bukan harga aktif.
 */
export async function getPriceStats(itemName: string, regionId?: string | null) {
  const rows = await prisma.hargaReferensi.findMany({
    where: {
      itemName: { equals: itemName, mode: "insensitive" },
      ...(regionId ? { regionId } : {}),
    },
    select: { price: true, unit: true, currency: true, regionId: true },
  });

  if (rows.length === 0) {
    return { count: 0, min: null, max: null, average: null, range: null, rangePct: null };
  }

  const prices = rows.map((r) => Number(r.price));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const average = prices.reduce((a, b) => a + b, 0) / prices.length;

  return {
    count: rows.length,
    min,
    max,
    average: Math.round(average * 100) / 100,
    range: max - min,
    rangePct: min > 0 ? ((max - min) / min) * 100 : null,
  };
}

/**
 * Menyarankan harga pakai untuk sebuah item pada daerah tertentu.
 *
 * Aturan: pakai harga daerah bila tersedia. Bila tidak, pakai rata-rata
 * seluruh daerah sebagai proxy dan tandai supaya user tahu angka itu
 * estimasi lintas-daerah, bukan harga lokal.
 */
export async function suggestPrice(
  itemName: string,
  regionId?: string | null
): Promise<{
  itemName: string;
  suggestedPrice: number | null;
  basis: "REGION" | "AVERAGE" | "NONE";
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  note: string | null;
}> {
  if (regionId) {
    const regional = await prisma.hargaReferensi.findFirst({
      where: {
        itemName: { equals: itemName, mode: "insensitive" },
        regionId,
      },
      include: { region: true },
      orderBy: { updatedAt: "desc" },
    });

    if (regional) {
      return {
        itemName,
        suggestedPrice: Number(regional.price),
        basis: "REGION",
        regionId: regional.regionId,
        regionCode: regional.region.code,
        regionName: regional.region.name,
        note: null,
      };
    }
  }

  const stats = await getPriceStats(itemName);
  if (stats.average === null) {
    return {
      itemName,
      suggestedPrice: null,
      basis: "NONE",
      regionId: null,
      regionCode: null,
      regionName: null,
      note: "Belum ada data harga untuk item ini di daerah mana pun.",
    };
  }

  return {
    itemName,
    suggestedPrice: stats.average,
    basis: "AVERAGE",
    regionId: null,
    regionCode: null,
    regionName: null,
    note:
      "Belum ada harga untuk daerah ini — memakai rata-rata seluruh daerah sebagai estimasi.",
  };
}

// ============================================================================
// Laporan perbandingan
// ============================================================================

/**
 * Laporan perbandingan harga antar-daerah untuk sekumpulan item.
 *
 * `regionIds` kosong berarti seluruh daerah yang punya data harga.
 */
export async function generateComparisonReport(params: {
  itemNames?: string[];
  regionIds?: string[];
}) {
  const itemFilter: Prisma.HargaReferensiWhereInput = params.itemNames?.length
    ? { itemName: { in: params.itemNames, mode: "insensitive" } }
    : {};

  const regionFilter: Prisma.HargaReferensiWhereInput = params.regionIds?.length
    ? { regionId: { in: params.regionIds } }
    : {};

  const rows = await prisma.hargaReferensi.findMany({
    where: { AND: [itemFilter, regionFilter] },
    include: { region: true },
    orderBy: [{ itemName: "asc" }, { price: "asc" }],
  });

  if (rows.length === 0) {
    throw ApiError.notFound("Tidak ada data harga untuk laporan perbandingan ini");
  }

  // Kelompokkan per item, lalu per daerah (ambil harga terbaru per kombinasi).
  const byItem = new Map<string, Map<string, (typeof rows)[number]>>();
  for (const row of rows) {
    const itemKey = row.itemName.toLowerCase();
    if (!byItem.has(itemKey)) byItem.set(itemKey, new Map());
    const regionMap = byItem.get(itemKey)!;
    // Baris yang lebih baru menggantikan yang lama pada kombinasi yang sama.
    const existing = regionMap.get(row.regionId);
    if (!existing || existing.updatedAt < row.updatedAt) {
      regionMap.set(row.regionId, row);
    }
  }

  const items = Array.from(byItem.entries()).map(([itemKey, regionMap]) => {
    const list = Array.from(regionMap.values()).sort(
      (a, b) => Number(a.price) - Number(b.price)
    );
    const prices = list.map((r) => Number(r.price));
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const average = prices.reduce((a, b) => a + b, 0) / prices.length;

    return {
      itemName: list[0].itemName,
      unit: list[0].unit,
      count: list.length,
      minPrice: min,
      maxPrice: max,
      averagePrice: Math.round(average * 100) / 100,
      range: max - min,
      rangePct: min > 0 ? ((max - min) / min) * 100 : null,
      lowestRegion: list[0]
        ? { regionId: list[0].regionId, regionCode: list[0].region.code, regionName: list[0].region.name }
        : null,
      highestRegion: list[list.length - 1]
        ? {
            regionId: list[list.length - 1].regionId,
            regionCode: list[list.length - 1].region.code,
            regionName: list[list.length - 1].region.name,
          }
        : null,
      regions: list.map((r) => ({
        regionId: r.regionId,
        regionCode: r.region.code,
        regionName: r.region.name,
        price: Number(r.price),
        currency: r.currency,
        source: r.source,
        updatedAt: r.updatedAt.toISOString(),
      })),
    };
  });

  const regions = await prisma.region.findMany({
    where: { id: { in: Array.from(new Set(rows.map((r) => r.regionId))) } },
    select: { id: true, code: true, name: true },
  });

  return {
    generatedAt: new Date().toISOString(),
    regionCount: regions.length,
    itemCount: items.length,
    items,
  };
}
