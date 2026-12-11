/**
 * Validator metrik search share untuk `SocialPost`.
 *
 * Payload yang diterima admin HANYA berisi angka pengukuran mentah dari
 * analytics native platform:
 * - `searchViews` — views yang berasal dari pencarian;
 * - `totalViews` — total views (ALIAS dari kolom `viewCount` di database);
 * - `searchQueries` — daftar kueri yang membawa traffic pencarian.
 *
 * `searchShare` TIDAK bisa dikirim klien — nilainya selalu hasil kalkulasi
 * server, sehingga `strict()` dipakai agar field asing ditolak.
 */

import { z } from "zod";

/**
 * Skema body PATCH metrik post.
 *
 * Minimal satu metrik wajib diisi supaya permintaan kosong tidak diam-diam
 * diterima.
 */
export const socialPostMetricsSchema = z
  .object({
    searchViews: z.number().int().nonnegative().nullable().optional(),
    totalViews: z.number().int().nonnegative().nullable().optional(),
    searchQueries: z
      .array(z.string().trim().min(1).max(160))
      .max(50)
      .nullable()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Minimal satu metrik wajib diisi.",
  });

export type SocialPostMetricsInput = z.infer<typeof socialPostMetricsSchema>;
