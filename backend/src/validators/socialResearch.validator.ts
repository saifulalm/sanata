import { z } from "zod";

/**
 * Validasi endpoint riset topik konstruksi.
 *
 * `kind` dibatasi pada lima jenis sumber yang punya fetcher. `identifier`
 * dibatasi 500 karakter — untuk RSS feed berupa URL, untuk Telegram/YouTube
 * berupa username, untuk Mastodon berupa nama tag.
 */

/** Jenis sumber yang punya fetcher. */
export const researchSourceKindSchema = z.enum([
  "TELEGRAM_CHANNEL",
  "RSS_FEED",
  "YOUTUBE_CHANNEL",
  "MASTODON_TAG",
  "BING_NEWS",
]);

/**
 * Mengurai URL http/https, atau null bila tidak valid.
 *
 * Skema non-http ditolak di sini juga — `file:` atau `data:` tak boleh
 * lolos sebagai identifier feed.
 */
function safeParseUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

/** Input pencarian riset. */
export const researchSearchSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  /** Id sumber terkonfigurasi yang dipakai; kosong = semua sumber. */
  sourceIds: z.array(z.string().max(64)).max(30).optional(),
  /** Aktifkan ekspansi keyword tematik. */
  expand: z.boolean().optional().default(true),
  /** Batas item per sumber. */
  limitPerSource: z.coerce.number().int().min(1).max(50).optional(),
  /** Batas item akhir. */
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/**
 * Input pembuatan sumber.
 *
 * `identifier` divalidasi per jenis sumber:
 * - RSS feed wajib URL http/https (bukan teks sembarang);
 * - Telegram/YouTube/Mastodon adalah nama handle sederhana.
 *
 * Tanpa validasi ini, sumber salah-typo baru ketahuan saat "Uji" — dan
 * URL yang tak valid bisa sampai ke lapisan pengambilan data.
 */
export const researchSourceCreateSchema = z.object({
  kind: researchSourceKindSchema,
  name: z.string().min(2, "Nama sumber minimal 2 karakter.").max(120),
  identifier: z
    .string()
    .min(1, "Identifier sumber wajib diisi.")
    .max(500, "Identifier maksimal 500 karakter."),
}).superRefine((value, ctx) => {
  const identifier = value.identifier.trim();

  if (value.kind === "RSS_FEED") {
    const parsed = safeParseUrl(identifier);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "Feed RSS harus berupa URL http atau https yang lengkap.",
      });
    }
    return;
  }

  if (value.kind === "BING_NEWS") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["identifier"],
      message: "Bing News adalah sumber bawaan dan tidak perlu ditambah.",
    });
    return;
  }

  // Handle Telegram/YouTube/Mastodon: huruf, angka, garis bawah, strip,
  // atau titik. Tanda `@`/`#` di depan diizinkan — dibersihkan nanti saat
  // normalisasi identifier.
  if (!/^[@#]?[A-Za-z0-9_.-]{2,64}$/.test(identifier)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["identifier"],
      message:
        "Identifier harus berupa nama handle (huruf, angka, garis bawah, strip, atau titik).",
    });
  }
});

/** Input pembaruan sumber. */
export const researchSourceUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  identifier: z.string().min(1).max(500).optional(),
  isEnabled: z.boolean().optional(),
});

/**
 * Input promotion hasil riset menjadi prospek.
 *
 * Endpoint ini menjalankan riset lalu memetakan hasilnya jadi prospek CRM.
 * Batas jumlah sumber & keyword disamakan dengan pencarian supaya satu
 * permintaan tak bisa membebani jaringan tanpa batas.
 */
export const researchPromoteSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  /** Id sumber terkonfigurasi yang dipakai; kosong = semua sumber. */
  sourceIds: z.array(z.string().max(64)).max(30).optional(),
  /** Aktifkan ekspansi keyword tematik. */
  expand: z.boolean().optional().default(true),
  /** Batas item per sumber. */
  limitPerSource: z.coerce.number().int().min(1).max(50).optional(),
  /** Batas jumlah item akhir. */
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
