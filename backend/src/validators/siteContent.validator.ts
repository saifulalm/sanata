import { z } from "zod";
import {
  COLLECTION_KEYS,
  ALL_SCENE_ACCENTS,
  HERO_SCENE_VARIANTS,
} from "@/config/siteContent";

/**
 * Field pilihan yang tersimpan di kolom `meta`.
 *
 * Sengaja dibatasi enum, bukan string bebas: nilainya dipetakan frontend ke
 * komponen ilustrasi dan kelas gradien yang sudah ada, sehingga token asing
 * hanya akan menghasilkan slide tanpa gaya.
 */
export const collectionItemMetaSchema = z
  .object({
    variant: z.enum(HERO_SCENE_VARIANTS).optional(),
    // Aksen memakai daftar GABUNGAN (kanonik + versi lama), bukan hanya
    // `HERO_SCENE_ACCENTS`. Baris lama yang masih menyimpan `cyan`/`indigo`/
    // `emerald` harus tetap bisa disunting admin tanpa kehilangan nilainya —
    // kalau tidak, satu kolom yang tak sengaja disentuh membuat seluruh
    // penyimpanan baris itu ditolak.
    accent: z.enum(ALL_SCENE_ACCENTS).optional(),
    // Ukuran lantai untuk model 3D. Batas atas menahan salah ketik yang bisa
    // membuat satu lantai jauh lebih besar dari sisanya dan merusak framing.
    heightM: z.number().positive().max(20).optional(),
    widthM: z.number().positive().max(200).optional(),
    depthM: z.number().positive().max(200).optional(),
    // Minggu ke-0 sah (pekerjaan yang mulai di hari pertama), jadi batasnya
    // nonnegatif — bukan positif seperti ukuran fisik.
    startWeek: z.number().int().min(0).max(520).optional(),
    durationWeeks: z.number().int().min(1).max(260).optional(),
    // Nomor disimpan apa adanya; frontend yang membuang karakter non-angka
    // saat menyusun tautan wa.me, sehingga admin bebas menulis "+62 812-...".
    phone: z.string().max(20).optional(),
    hours: z.string().max(40).optional(),
    keywords: z.string().max(200).optional(),
  })
  .strict();

export const collectionItemSchema = z.object({
  collection: z.enum(COLLECTION_KEYS as [string, ...string[]]),
  title: z.string().max(255).optional().nullable(),
  subtitle: z.string().max(255).optional().nullable(),
  body: z.string().max(5000).optional().nullable(),
  icon: z.string().max(60).optional().nullable(),
  imageUrl: z.string().max(500).optional().nullable(),
  href: z.string().max(500).optional().nullable(),
  meta: collectionItemMetaSchema.optional().nullable(),
  order: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const collectionItemUpdateSchema = collectionItemSchema.partial();

/** Bentuk dasar simpan banyak setting sekaligus — satu form admin per grup. */
export const settingsUpdateSchemaBase = z.object({
  settings: z.array(z.object({ key: z.string().min(1).max(120), value: z.string().max(5000) })),
});

/**
 * Setting yang nilainya adalah URL kanonik situs.
 *
 * Nilainya dipakai `new URL()` di root layout frontend (`metadataBase`). Nilai
 * yang tidak bisa di-parse membuat SELURUH situs — halaman publik maupun panel
 * admin — membalas 500, sehingga admin tidak bisa memperbaiki apa pun dari
 * panel. Backend karena itu wajib menolak nilai rusak sebelum sampai ke DB.
 */
const URL_SETTING_KEYS = new Set(["seo.site_url"]);

/**
 * Menormalkan URL kanonik situs.
 *
 * Skema yang dilewati: admin sering mengetik domain polos (`sanatagroup.id`)
 * tanpa `https://`. Form tersebut sah secara bisnis, tapi `new URL()` akan
 * melempar `TypeError: Invalid URL`. Jadi domain polos dinormalkan ke
 * `https://` — bukan ditolak — sedangkan nilai yang tak bisa menjadi URL
 * (mis. `javascript:...`) tetap ditolak.
 *
 * @throws {Error} bila nilai tidak dapat menjadi URL http/https yang sah.
 */
export function normalizeSiteUrlSetting(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("URL kanonik situs tidak boleh kosong");

  // Hanya skema eksplisit yang dipertahankan; selain itu diasumsikan https.
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`URL kanonik situs tidak valid: "${raw}"`);
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`URL kanonik situs harus memakai http/https: "${raw}"`);
  }
  if (!isValidHost(url.hostname)) {
    throw new Error(`URL kanonik situs tidak punya host yang sah: "${raw}"`);
  }

  // Path dipertahankan (bisa dipakai untuk instalasi di sub-path), tapi tanpa
  // slash akhir supaya konsisten dengan nilai bawaan di config.
  const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

/**
 * Cek host minimum yang sah.
 *
 * Tanpa cek ini, nilai seperti `https:` (skema tanpa `//`) menjadi
 * `https://https` — URL yang technically valid tapi bukan domain. Host harus
 * punya titik (mis. `sanatagroup.id`), boleh `localhost`, atau berupa alamat
 * IP.
 */
function isValidHost(hostname: string): boolean {
  if (!hostname) return false;
  if (hostname === "localhost") return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(hostname);
}

/**
 * Validasi tambahan per setting.
 *
 * Setting berbasis URL diperiksa satu per satu, bukan seluruh form, supaya
 * pesan galat menyebut key yang bermasalah.
 */
/**
 * Setting "Tampilan & Latar" yang nilainya jadi CSS custom property.
 *
 * Nilainya sampai ke stylesheet situs publik, jadi WAJIB dibatasi di sini:
 * warna harus hex murni, angka harus dalam rentang, dan nilai pilihan harus
 * salah satu dari daftar yang diizinkan. Tanpa ini admin (atau siapa pun
 * yang menulis langsung ke API) bisa menyuntik CSS arbitrer lewat nilai
 * `</style><script>...`.
 */
const APPEARANCE_HEX_KEYS = new Set([
  "appearance.surface_base",
  "appearance.surface_elevated",
  "appearance.surface_deep",
]);

const APPEARANCE_NUMBER_KEYS = new Map<string, { min: number; max: number }>([
  ["appearance.pattern_opacity", { min: 0, max: 0.3 }],
  ["appearance.radius", { min: 0, max: 64 }],
]);

const APPEARANCE_ENUM_KEYS = new Map<string, readonly string[]>([
  ["appearance.default_theme", ["dark", "light"]],
  ["appearance.pattern", ["grid", "dots", "none"]],
]);

/**
 * Validasi nilai setting tampilan.
 *
 * Mengembalikan pesan galat, atau `null` kalau nilainya sah.
 */
function validateAppearanceSetting(
  key: string,
  value: string,
): string | null {
  if (APPEARANCE_HEX_KEYS.has(key)) {
    return /^#[0-9a-fA-F]{6}$/.test(value.trim())
      ? null
      : "Warna harus hex 6 digit, contoh #1A1F22";
  }

  const range = APPEARANCE_NUMBER_KEYS.get(key);
  if (range) {
    const parsed = Number(value.trim());
    if (!Number.isFinite(parsed)) return "Nilai harus angka";
    if (parsed < range.min || parsed > range.max) {
      return `Nilai harus antara ${range.min} dan ${range.max}`;
    }
    return null;
  }

  const allowed = APPEARANCE_ENUM_KEYS.get(key);
  if (allowed) {
    return allowed.includes(value.trim())
      ? null
      : `Nilai harus salah satu dari: ${allowed.join(", ")}`;
  }

  return null;
}

export const settingsUpdateSchema = settingsUpdateSchemaBase.superRefine(
  (payload, ctx) => {
    for (const [index, setting] of payload.settings.entries()) {
      if (URL_SETTING_KEYS.has(setting.key)) {
        try {
          normalizeSiteUrlSetting(setting.value);
        } catch (error) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["settings", index, "value"],
            message: error instanceof Error ? error.message : "URL tidak valid",
          });
        }
        continue;
      }

      const appearanceError = validateAppearanceSetting(
        setting.key,
        setting.value,
      );
      if (appearanceError) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["settings", index, "value"],
          message: appearanceError,
        });
      }
    }
  }
);

export type CollectionItemInput = z.infer<typeof collectionItemSchema>;
export type CollectionItemUpdateInput = z.infer<typeof collectionItemUpdateSchema>;
export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
