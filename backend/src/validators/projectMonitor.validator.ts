/**
 * Validasi endpoint pantauan proyek konstruksi.
 */

import { z } from "zod";

/** Filter daftar signal. */
export const projectSignalListSchema = z.object({
  platform: z.string().max(40).optional(),
  role: z
    .enum(["PEMILIK_PROYEK", "KONTRAKTOR", "MATERIAL", "KOMENTATOR"])
    .optional(),
  intentLabel: z
    .enum(["HOT_LEAD", "ASKING_INFO", "GENERAL_DISCUSSION"])
    .optional(),
  watchId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

/** Body pembuatan pantauan. */
export const projectWatchCreateSchema = z.object({
  name: z.string().min(3, "Nama pantauan minimal 3 karakter.").max(120),
  keyword: z.string().min(2, "Kata kunci minimal 2 karakter.").max(120),
  instagramHandles: z.array(z.string().max(60)).max(50).optional().default([]),
  cronExpression: z.string().max(120).optional(),
  timezone: z.string().max(60).optional(),
});

/** Body perubahan pantauan. */
export const projectWatchUpdateSchema = projectWatchCreateSchema.partial();

/** Body menjalankan pantauan. */
export const projectWatchRunSchema = z.object({
  /**
   * Batasi jumlah item per sumber — berguna untuk uji cepat.
   *
   * Default 4 (bukan 10): dengan gerbang jeda 20 detik per request Meta,
   * limit lama menjanjikan run belasan menit.
   */
  limit: z.coerce.number().int().min(1).max(50).optional().default(4),
  /** Jumlah komentar yang dibaca per post (0 = lewati). */
  maxComments: z.coerce.number().int().min(0).max(50).optional().default(8),
  /** Jalankan sumber open (jaring pengaman) — lambat, nonaktif secara default. */
  includeOpenSources: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((value) => value === true || value === "true")
    .optional()
    .default(false),
  /**
   * Batas waktu keseluruhan run (ms).
   *
   * Run yang lewat deadline dihentikan dan hasilnya disimpan sebagian —
   * sumber yang belum selesai berstatus ERROR, bukan menggagalkan run.
   * Batas atas 900 detik (15 menit) mencegah admin mengunci worker.
   */
  deadlineMs: z.coerce
    .number()
    .int()
    .min(10_000)
    .max(900_000)
    .optional()
    .default(180_000),
});
