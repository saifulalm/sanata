import { Prisma, ResourceType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { money, percentOf, sum, toDecimal } from "@/utils/money";
import type { AhspInput, AhspUpdateInput } from "@/validators/ahsp.validator";
import { resolveEffectivePrices, type ResolvedPrice } from "@/services/hargaAggregator.service";

const withComponents = {
  components: {
    orderBy: { order: "asc" },
    include: { priceItem: true },
  },
} satisfies Prisma.AhspInclude;

type AhspWithComponents = Prisma.AhspGetPayload<{ include: typeof withComponents }>;

/**
 * Hitung harga satuan pekerjaan dari koefisien komponennya:
 *   biaya langsung = Σ (koefisien × harga satuan dasar)
 *   HSP            = biaya langsung + overhead & profit
 * Semua aritmatika memakai Decimal agar tidak ada galat pembulatan floating point.
 *
 * `resolvedPrices` (opsional) berisi harga efektif per price item untuk suatu
 * daerah. Kalau diisi, harga daerah menggantikan harga master sehingga
 * estimasi memakai harga bahan sesuai lokasi proyek. Kalau tidak diisi,
 * dipakai harga master `PriceItem.unitPrice` seperti sebelumnya.
 */
export function computeAhsp(
  ahsp: AhspWithComponents,
  resolvedPrices?: Map<string, ResolvedPrice>
) {
  const lines = ahsp.components.map((c) => {
    // Harga daerah (kalau ada) menggantikan harga master.
    const resolved = resolvedPrices?.get(c.priceItemId);
    const unitPrice = resolved ? money(resolved.price) : c.priceItem.unitPrice;

    const subtotal = money(toDecimal(c.coefficient).mul(unitPrice));
    return {
      id: c.id,
      priceItemId: c.priceItemId,
      code: c.priceItem.code,
      name: c.priceItem.name,
      type: c.priceItem.type,
      unit: c.priceItem.unit,
      unitPrice,
      coefficient: c.coefficient,
      subtotal,
      // Info asal harga — dipakai UI supaya user tahu angka ini dari
      // master atau dari data daerah.
      priceFromRegion: resolved?.fromRegion ?? false,
      regionCode: resolved?.regionCode ?? null,
      source: resolved?.source ?? null,
      // Master harga satuan terikat daerah lain dari daerah acuan yang
      // dipakai — harga ini belum tentu berlaku di lokasi proyek.
      masterRegionMismatch: resolved?.masterRegionMismatch ?? false,
      masterRegionCode: resolved?.masterRegionCode ?? null,
    };
  });

  const byType = (type: ResourceType) =>
    sum(lines.filter((l) => l.type === type).map((l) => l.subtotal));

  const directCost = sum(lines.map((l) => l.subtotal));
  const overheadAmount = percentOf(directCost, ahsp.overheadPct);

  return {
    lines,
    breakdown: {
      labor: byType("LABOR"),
      material: byType("MATERIAL"),
      equipment: byType("EQUIPMENT"),
    },
    directCost,
    overheadAmount,
    unitPrice: money(directCost.plus(overheadAmount)),
  };
}

/** Bentuk AHSP + hasil perhitungannya untuk dikirim ke klien. */
export function serializeAhsp(
  ahsp: AhspWithComponents,
  resolvedPrices?: Map<string, ResolvedPrice>
) {
  const computed = computeAhsp(ahsp, resolvedPrices);
  return { ...ahsp, computed };
}

export async function listAhsp(query: {
  page?: unknown;
  pageSize?: unknown;
  search?: string;
  category?: string;
  isActive?: string;
  /** Daerah acuan — kalau diisi, harga komponen memakai harga daerah. */
  regionId?: string;
}) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  const where: Prisma.AhspWhereInput = {
    ...(query.search
      ? { OR: [{ name: { contains: query.search, mode: "insensitive" } }, { code: { contains: query.search, mode: "insensitive" } }] }
      : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.ahsp.findMany({ where, skip, take, orderBy: { code: "asc" }, include: withComponents }),
    prisma.ahsp.count({ where }),
  ]);

  // Harga daerah untuk semua price item yang muncul di halaman ini,
  // diambil satu kali saja (bukan per AHSP).
  const resolved = await resolveRegionPrices(items, query.regionId);

  return {
    items: items.map((a) => serializeAhsp(a, resolved)),
    meta: buildMeta(page, pageSize, total),
  };
}

/**
 * Mengambil harga efektif (daerah bila ada, master bila tidak) untuk seluruh
 * price item yang dipakai AHSP pada sekumpulan baris.
 */
async function resolveRegionPrices(
  ahspList: AhspWithComponents[],
  regionId?: string | null
): Promise<Map<string, ResolvedPrice> | undefined> {
  if (!regionId) return undefined;

  const priceItemIds = ahspList.flatMap((a) => a.components.map((c) => c.priceItemId));
  if (priceItemIds.length === 0) return undefined;

  return resolveEffectivePrices(priceItemIds, regionId);
}

export async function getAhspById(id: string, regionId?: string | null) {
  const ahsp = await prisma.ahsp.findUnique({ where: { id }, include: withComponents });
  if (!ahsp) throw ApiError.notFound("AHSP not found");
  const resolved = await resolveRegionPrices([ahsp], regionId);
  return serializeAhsp(ahsp, resolved);
}

/** Harga satuan satu AHSP — dipakai saat menarik item AHSP ke dalam RAB. */
export async function getAhspUnitPrice(id: string, regionId?: string | null) {
  const ahsp = await prisma.ahsp.findUnique({ where: { id }, include: withComponents });
  if (!ahsp) throw ApiError.notFound("AHSP not found");
  const resolved = await resolveRegionPrices([ahsp], regionId);
  return { ahsp, unitPrice: computeAhsp(ahsp, resolved).unitPrice };
}

async function assertCodeAvailable(code: string, exceptId?: string) {
  const existing = await prisma.ahsp.findUnique({ where: { code } });
  if (existing && existing.id !== exceptId) {
    throw ApiError.conflict(`AHSP code "${code}" is already used`);
  }
}

async function assertPriceItemsExist(componentInputs: { priceItemId: string }[]) {
  const ids = [...new Set(componentInputs.map((c) => c.priceItemId))];
  if (ids.length === 0) return;
  const found = await prisma.priceItem.count({ where: { id: { in: ids } } });
  if (found !== ids.length) throw ApiError.badRequest("One or more price items do not exist");
}

export async function createAhsp(input: AhspInput) {
  await assertCodeAvailable(input.code);
  await assertPriceItemsExist(input.components);

  const created = await prisma.ahsp.create({
    data: {
      code: input.code,
      name: input.name,
      unit: input.unit,
      category: input.category ?? null,
      overheadPct: input.overheadPct !== undefined ? toDecimal(input.overheadPct) : undefined,
      notes: input.notes ?? null,
      isActive: input.isActive ?? true,
      components: {
        create: input.components.map((c, index) => ({
          priceItemId: c.priceItemId,
          coefficient: toDecimal(c.coefficient),
          order: c.order ?? index,
        })),
      },
    },
    include: withComponents,
  });

  return serializeAhsp(created);
}

export async function updateAhsp(id: string, input: AhspUpdateInput) {
  const existing = await prisma.ahsp.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("AHSP not found");
  if (input.code) await assertCodeAvailable(input.code, id);
  if (input.components) await assertPriceItemsExist(input.components);

  // Komponen diganti utuh dalam satu transaksi supaya tidak ada state setengah jadi.
  const updated = await prisma.$transaction(async (tx) => {
    if (input.components) {
      await tx.ahspComponent.deleteMany({ where: { ahspId: id } });
      await tx.ahspComponent.createMany({
        data: input.components.map((c, index) => ({
          ahspId: id,
          priceItemId: c.priceItemId,
          coefficient: toDecimal(c.coefficient),
          order: c.order ?? index,
        })),
      });
    }

    return tx.ahsp.update({
      where: { id },
      data: {
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.overheadPct !== undefined ? { overheadPct: toDecimal(input.overheadPct) } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: withComponents,
    });
  });

  return serializeAhsp(updated);
}

export async function deleteAhsp(id: string) {
  const usage = await prisma.rabItem.count({ where: { ahspId: id } });
  if (usage > 0) {
    throw ApiError.badRequest(
      `Cannot delete: this AHSP is referenced by ${usage} RAB item(s). Deactivate it instead.`
    );
  }
  await prisma.ahsp.delete({ where: { id } });
}

/**
 * Hitung harga satuan beberapa AHSP sekaligus untuk satu daerah acuan.
 *
 * Dipakai RAB saat menyimpan item yang bersumber dari AHSP: harga satuan
 * item harus mengikuti harga bahan di daerah proyek, bukan harga master.
 * Tanpa ini, RAB di luar daerah acuan master memakai angka yang salah.
 *
 * Kalau `regionId` kosong, harga master yang dipakai (perilaku lama).
 */
export async function getAhspUnitPricesByRegion(
  ahspIds: string[],
  regionId?: string | null
): Promise<Map<string, Prisma.Decimal>> {
  const uniqueIds = [...new Set(ahspIds.filter(Boolean))];
  const result = new Map<string, Prisma.Decimal>();
  if (uniqueIds.length === 0) return result;

  const rows = await prisma.ahsp.findMany({
    where: { id: { in: uniqueIds } },
    include: withComponents,
  });

  const resolved = regionId
    ? await resolveEffectivePrices(
        rows.flatMap((a) => a.components.map((c) => c.priceItemId)),
        regionId
      )
    : undefined;

  for (const row of rows) {
    result.set(row.id, computeAhsp(row, resolved).unitPrice);
  }

  return result;
}

/** Daftar kategori unik untuk filter di admin. */
export async function listAhspCategories() {
  const rows = await prisma.ahsp.findMany({
    where: { category: { not: null } },
    distinct: ["category"],
    select: { category: true },
    orderBy: { category: "asc" },
  });
  return rows.map((r) => r.category).filter((c): c is string => Boolean(c));
}
