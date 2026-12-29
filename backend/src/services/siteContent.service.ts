import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { withCache, bumpCacheVersion } from "@/lib/cache";
import { resetMediaProtectionSettingsCache } from "@/lib/mediaProtection";
import { COLLECTION_KEYS, SITE_SETTING_DEFAULTS, isCollectionKey } from "@/config/siteContent";
import type {
  CollectionItemInput,
  CollectionItemUpdateInput,
  SettingsUpdateInput,
} from "@/validators/siteContent.validator";
import { normalizeSiteUrlSetting } from "@/validators/siteContent.validator";

const CACHE_NS = "site-content";

/**
 * `meta` kosong disimpan sebagai SQL NULL, bukan JSON `null`.
 *
 * Di PostgreSQL keduanya nilai berbeda pada kolom JSONB, jadi pilihannya harus
 * eksplisit — sama seperti yang dilakukan service broadcast.
 */
function metaValue(meta: CollectionItemInput["meta"]) {
  return meta && Object.keys(meta).length > 0 ? (meta as Prisma.InputJsonValue) : Prisma.DbNull;
}

/**
 * Pastikan setiap setting bawaan punya baris di database.
 *
 * Dipisah dari `listSettings()` supaya endpoint publik juga bisa memakainya.
 * Tanpa ini, setting yang baru didaftarkan di `SITE_SETTING_DEFAULTS` hanya
 * tercipta setelah admin membuka halaman Konten Situs — sedangkan halaman
 * publik membaca langsung dari database, sehingga nilai baru tidak pernah
 * terkirim ke pengunjung sampai admin membuka halaman tersebut.
 *
 * Baris yang sudah ada TIDAK disentuh nilainya: yang milik admin.
 */
async function ensureDefaultSettingRows(): Promise<void> {
  const existing = await prisma.siteSetting.findMany({ select: { key: true } });
  const existingKeys = new Set(existing.map((s) => s.key));
  const missing = SITE_SETTING_DEFAULTS.filter((d) => !existingKeys.has(d.key));

  if (missing.length === 0) return;

  await prisma.siteSetting.createMany({ data: missing });
  await bumpCacheVersion(CACHE_NS);
}

/**
 * Seluruh konten publik dalam satu payload, dikelompokkan per koleksi.
 * Satu request saja untuk semua halaman — jauh lebih murah daripada memanggil
 * endpoint terpisah per blok, dan hasilnya di-cache.
 */
export async function getPublicSiteContent() {
  // Baris default WAJIB dipastikan di luar `withCache`.
  //
  // Fungsi yang di-cache hanya dijalankan saat cache miss. Kalau
  // `ensureDefaultSettingRows()` diletakkan di dalam, maka setiap request
  // yang dilayani dari cache melompatinya — dan baris setting yang hilang
  // (mis. karena tabel dibersihkan atau setting baru ditambahkan) tak pernah
  // dibuat ulang sampai cache kedaluwarsa.
  await ensureDefaultSettingRows();

  return withCache(
    CACHE_NS,
    "public",
    async () => {
      const [items, settings] = await Promise.all([
        prisma.siteCollectionItem.findMany({
          where: { isActive: true },
          orderBy: [{ collection: "asc" }, { order: "asc" }],
        }),
        prisma.siteSetting.findMany(),
      ]);

      const collections: Record<string, typeof items> = {};
      for (const key of COLLECTION_KEYS) collections[key] = [];
      for (const item of items) {
        (collections[item.collection] ??= []).push(item);
      }

      const settingMap: Record<string, string> = {};
      for (const s of settings) settingMap[s.key] = s.value;

      return { collections, settings: settingMap };
    },
    300
  );
}

export async function listCollectionItems(collection: string) {
  if (!isCollectionKey(collection)) throw ApiError.badRequest(`Unknown collection "${collection}"`);
  return prisma.siteCollectionItem.findMany({ where: { collection }, orderBy: { order: "asc" } });
}

export async function createCollectionItem(input: CollectionItemInput) {
  // Item baru ditempatkan di urutan terakhir bila `order` tidak dikirim.
  const last = await prisma.siteCollectionItem.findFirst({
    where: { collection: input.collection },
    orderBy: { order: "desc" },
    select: { order: true },
  });

  const item = await prisma.siteCollectionItem.create({
    data: {
      collection: input.collection,
      title: input.title ?? "",
      subtitle: input.subtitle ?? null,
      body: input.body ?? null,
      icon: input.icon ?? null,
      imageUrl: input.imageUrl ?? null,
      href: input.href ?? null,
      meta: metaValue(input.meta),
      order: input.order ?? (last ? last.order + 1 : 0),
      isActive: input.isActive ?? true,
    },
  });
  await bumpCacheVersion(CACHE_NS);
  return item;
}

export async function updateCollectionItem(id: string, input: CollectionItemUpdateInput) {
  const existing = await prisma.siteCollectionItem.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Content item not found");

  const item = await prisma.siteCollectionItem.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title ?? existing.title } : {}),
      ...(input.subtitle !== undefined ? { subtitle: input.subtitle } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
      ...(input.href !== undefined ? { href: input.href } : {}),
      ...(input.meta !== undefined ? { meta: metaValue(input.meta) } : {}),
      ...(input.order !== undefined ? { order: input.order } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
  await bumpCacheVersion(CACHE_NS);
  return item;
}

export async function deleteCollectionItem(id: string) {
  const existing = await prisma.siteCollectionItem.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Content item not found");
  await prisma.siteCollectionItem.delete({ where: { id } });
  await bumpCacheVersion(CACHE_NS);
}

/** Geser satu item ke atas/bawah dengan menukar `order` bersama tetangganya. */
export async function moveCollectionItem(id: string, direction: "up" | "down") {
  const item = await prisma.siteCollectionItem.findUnique({ where: { id } });
  if (!item) throw ApiError.notFound("Content item not found");

  const neighbour = await prisma.siteCollectionItem.findFirst({
    where: {
      collection: item.collection,
      order: direction === "up" ? { lt: item.order } : { gt: item.order },
    },
    orderBy: { order: direction === "up" ? "desc" : "asc" },
  });
  if (!neighbour) return item; // sudah di ujung

  await prisma.$transaction([
    prisma.siteCollectionItem.update({ where: { id: item.id }, data: { order: neighbour.order } }),
    prisma.siteCollectionItem.update({ where: { id: neighbour.id }, data: { order: item.order } }),
  ]);
  await bumpCacheVersion(CACHE_NS);
  return prisma.siteCollectionItem.findUnique({ where: { id } });
}

export async function listSettings() {
  // Pastikan setting bawaan selalu ada, supaya admin tidak melihat form kosong.
  const existing = await prisma.siteSetting.findMany();
  const existingKeys = new Set(existing.map((s) => s.key));
  const missing = SITE_SETTING_DEFAULTS.filter((d) => !existingKeys.has(d.key));

  if (missing.length > 0) {
    await prisma.siteSetting.createMany({ data: missing });
    await bumpCacheVersion(CACHE_NS);
    // Baris setting proteksi media baru dibuat → cache lokalnya dibuang.
    resetMediaProtectionSettingsCache();
  }

  // Kolom group/label/type/order adalah metadata tampilan yang selalu mengikuti
  // definisi di kode. Sinkronkan agar perubahan label atau tipe field di
  // SITE_SETTING_DEFAULTS (mis. "text" → "image" untuk pemilih logo) langsung
  // berlaku pada baris lama di database — nilai `value`-nya sendiri tidak
  // disentuh karena itu data milik admin.
  const byKey = new Map(existing.map((s) => [s.key, s]));
  const metaUpdates = SITE_SETTING_DEFAULTS.flatMap((d) => {
    const row = byKey.get(d.key);
    if (!row) return [];
    if (row.group === d.group && row.label === d.label && row.type === d.type && row.order === d.order) {
      return [];
    }
    return [
      prisma.siteSetting.update({
        where: { key: d.key },
        data: { group: d.group, label: d.label, type: d.type, order: d.order },
      }),
    ];
  });
  if (metaUpdates.length > 0) {
    await prisma.$transaction(metaUpdates);
    await bumpCacheVersion(CACHE_NS);
  }

  return prisma.siteSetting.findMany({ orderBy: [{ group: "asc" }, { order: "asc" }] });
}

export async function updateSettings(input: SettingsUpdateInput) {
  const known = new Set(SITE_SETTING_DEFAULTS.map((d) => d.key));
  const unknown = input.settings.filter((s) => !known.has(s.key));
  if (unknown.length > 0) {
    throw ApiError.badRequest(`Unknown setting key(s): ${unknown.map((s) => s.key).join(", ")}`);
  }

  // URL kanonik situs dinormalkan sebelum ditulis: admin boleh mengetik
  // domain polos (`sanatagroup.id`), dan nilai mentah itu akan membuat
  // `new URL()` gagal di root layout frontend — yang menjatuhkan SELURUH
  // situs, termasuk panel admin tempat perbaikannya dilakukan.
  const settings = input.settings.map((setting) => ({
    key: setting.key,
    value:
      setting.key === "seo.site_url"
        ? normalizeSiteUrlSetting(setting.value)
        : setting.value,
  }));

  await prisma.$transaction(
    settings.map((s) => prisma.siteSetting.update({ where: { key: s.key }, data: { value: s.value } }))
  );
  await bumpCacheVersion(CACHE_NS);
  // Setting proteksi media ikut berubah → cache lokal modul proteksi harus
  // dibuang, supaya watermark/hotlink baru berlaku pada unggahan berikutnya
  // tanpa perlu restart.
  resetMediaProtectionSettingsCache();
  return listSettings();
}
