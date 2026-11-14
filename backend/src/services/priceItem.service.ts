import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { money } from "@/utils/money";
import type { PriceItemInput, PriceItemUpdateInput } from "@/validators/priceItem.validator";

type ListQuery = {
  page?: unknown;
  pageSize?: unknown;
  search?: string;
  type?: string;
  isActive?: string;
  regionId?: string;
};

/**
 * Resolusi daerah acuan dari input API.
 *
 * Menerima `regionId` (id master `Region`) atau `region` (kode/nama daerah
 * warisan). Kode/nama dicocokkan ke master `Region` — nilai yang tidak dikenal
 * ditolak dengan pesan jelas, bukan diam-diam disimpan.
 *
 * Return `undefined` bila tidak ada daerah yang diminta, `null` bila user
 * sengaja mengosongkan (harga master menjadi umum).
 */
async function resolveRegionId(
  params: { regionId?: string | null; region?: string | null }
): Promise<string | null | undefined> {
  if (params.regionId) {
    const region = await prisma.region.findUnique({ where: { id: params.regionId } });
    if (!region) throw ApiError.badRequest(`Daerah "${params.regionId}" tidak ditemukan`);
    return region.id;
  }

  if (params.region) {
    const region = await prisma.region.findFirst({
      where: {
        OR: [
          { code: { equals: params.region, mode: "insensitive" } },
          { name: { equals: params.region, mode: "insensitive" } },
        ],
      },
    });
    if (!region) throw ApiError.badRequest(`Daerah "${params.region}" tidak dikenal`);
    return region.id;
  }

  // Tidak ada input daerah — biarkan pemanggil mengambil keputusan.
  return undefined;
}

export async function listPriceItems(query: ListQuery) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  const regionId = await resolveRegionId({ regionId: query.regionId });

  const where: Prisma.PriceItemWhereInput = {
    ...(query.search
      ? { OR: [{ name: { contains: query.search, mode: "insensitive" } }, { code: { contains: query.search, mode: "insensitive" } }] }
      : {}),
    ...(query.type ? { type: query.type as Prisma.EnumResourceTypeFilter["equals"] } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
    ...(regionId ? { regionId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.priceItem.findMany({
      where,
      skip,
      take,
      orderBy: [{ type: "asc" }, { code: "asc" }],
      include: { regionRef: true },
    }),
    prisma.priceItem.count({ where }),
  ]);

  return { items, meta: buildMeta(page, pageSize, total) };
}

export async function getPriceItemById(id: string) {
  const item = await prisma.priceItem.findUnique({
    where: { id },
    include: { regionRef: true },
  });
  if (!item) throw ApiError.notFound("Price item not found");
  return item;
}

async function assertCodeAvailable(code: string, exceptId?: string) {
  const existing = await prisma.priceItem.findUnique({ where: { code } });
  if (existing && existing.id !== exceptId) {
    throw ApiError.conflict(`Price item code "${code}" is already used`);
  }
}

export async function createPriceItem(input: PriceItemInput) {
  await assertCodeAvailable(input.code);

  const regionId = await resolveRegionId({ regionId: input.regionId, region: input.region });
  const regionCode = regionId
    ? (await prisma.region.findUnique({ where: { id: regionId } }))?.code ?? null
    : null;

  return prisma.priceItem.create({
    data: {
      code: input.code,
      name: input.name,
      type: input.type,
      unit: input.unit,
      unitPrice: money(input.unitPrice),
      // `regionId` = FK ke master daerah; `region` = salinan kode daerah.
      regionId: regionId ?? null,
      region: regionCode,
      isActive: input.isActive ?? true,
      // Jejak kapan & dari mana harga terakhir berubah.
      lastUpdated: new Date(),
      updateSource: "manual",
    },
    include: { regionRef: true },
  });
}

export async function updatePriceItem(id: string, input: PriceItemUpdateInput) {
  await getPriceItemById(id);
  if (input.code) await assertCodeAvailable(input.code, id);

  // `lastUpdated` hanya disentuh kalau harga benar-benar berubah. joined
  // metadata (nama, unit) tidak boleh terlihat seperti update harga.
  const priceChanged = input.unitPrice !== undefined;

  // Daerah: `undefined` = jangan diubah, `null` = lepas (harga jadi umum),
  // string = pasang daerah baru. Semua opsi di luar itu ditolak.
  let regionId: string | null | undefined;
  let regionCode: string | null | undefined;

  if (input.regionId === null) {
    regionId = null;
    regionCode = null;
  } else if (input.regionId !== undefined) {
    regionId = await resolveRegionId({ regionId: input.regionId });
    regionCode = regionId
      ? (await prisma.region.findUnique({ where: { id: regionId } }))?.code ?? null
      : null;
  } else if (input.region === null) {
    regionId = null;
    regionCode = null;
  } else if (input.region !== undefined) {
    regionId = await resolveRegionId({ region: input.region });
    regionCode = regionId
      ? (await prisma.region.findUnique({ where: { id: regionId } }))?.code ?? null
      : null;
  }

  return prisma.priceItem.update({
    where: { id },
    data: {
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.unitPrice !== undefined ? { unitPrice: money(input.unitPrice) } : {}),
      ...(regionId !== undefined ? { regionId } : {}),
      ...(regionCode !== undefined ? { region: regionCode } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(priceChanged
        ? { lastUpdated: new Date(), updateSource: input.updateSource ?? "manual" }
        : {}),
    },
    include: { regionRef: true },
  });
}

export async function deletePriceItem(id: string) {
  const usage = await prisma.ahspComponent.count({ where: { priceItemId: id } });
  if (usage > 0) {
    throw ApiError.badRequest(
      `Cannot delete: this price item is still used by ${usage} AHSP component(s). Deactivate it instead.`
    );
  }
  await prisma.priceItem.delete({ where: { id } });
}
