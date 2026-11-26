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

/** Input pencarian riset. */
export const researchSearchSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  /** Id sumber terkonfigurasi yang dipakai; kosong = semua sumber. */
  sourceIds: z.array(z.string()).max(30).optional(),
  /** Aktifkan ekspansi keyword tematik. */
  expand: z.boolean().optional().default(true),
  /** Batas item per sumber. */
  limitPerSource: z.coerce.number().int().min(1).max(50).optional(),
  /** Batas item akhir. */
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Input pembuatan sumber. */
export const researchSourceCreateSchema = z.object({
  kind: researchSourceKindSchema,
  name: z.string().min(2, "Nama sumber minimal 2 karakter.").max(120),
  identifier: z
    .string()
    .min(1, "Identifier sumber wajib diisi.")
    .max(500, "Identifier maksimal 500 karakter."),
});

/** Input pembaruan sumber. */
export const researchSourceUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  identifier: z.string().min(1).max(500).optional(),
  isEnabled: z.boolean().optional(),
});
