import { z } from "zod";

/**
 * Validasi endpoint riset topik.
 *
 * `sources` dibatasi pada sumber yang bisa dicari lewat kata kunci.
 * Sumber `WEB` punya jalurnya sendiri (scrape URL) karena tidak bisa
 * dicari lewat query generik.
 *
 * CATATAN — Facebook termasuk di sini. Probe lapangan (2026-12-01)
 * membuktikan halaman hashtag Facebook adalah satu-satunya jalur yang
 * mengembalikan post individual — jalur `/search/posts/` dan GraphQL
 * sama-sama diblokir Meta tanpa sesi.
 */
export const topicSourceSchema = z.enum([
  "INSTAGRAM",
  "THREADS",
  "GOOGLE_NEWS",
  "FACEBOOK",
]);

/**
 * Boolean dari query string atau body.
 *
 * `z.coerce.boolean()` tidak bisa dipakai di sini: `Boolean("false")`
 * bernilai `true`, sehingga query `?unreadOnly=false` justru berarti
 * "hanya yang belum dibaca" — berlawanan dengan niat pemanggil. Fungsi ini
 * membaca string secara eksplisit dan tetap menerima boolean native.
 */
const booleanish = z
  .union([z.boolean(), z.string(), z.number()])
  .transform((value) => {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off", ""].includes(normalized)) return false;
    return Boolean(normalized);
  });

export const topicSearchSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  sources: z
    .array(topicSourceSchema)
    .min(1, "Pilih minimal satu sumber.")
    .max(4, "Maksimal empat sumber sekaligus."),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** Simpan hasil ke database. */
  save: booleanish.default(false),
});

export const topicScrapeSchema = z.object({
  url: z.string().url("URL tidak valid."),
  keyword: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  save: booleanish.default(false),
});

export const topicListSchema = z.object({
  platform: z
    .enum(["INSTAGRAM", "THREADS", "FACEBOOK", "GOOGLE_NEWS", "WEB"])
    .optional(),
  keyword: z.string().max(120).optional(),
  search: z.string().max(120).optional(),
  /**
   * `limit=0` berarti "ambil semua" — dipakai halaman admin untuk menghitung
   * seluruh topik tersimpan. Karena itu 0 harus diterima, bukan ditolak.
   */
  limit: z.coerce.number().int().min(0).max(100).default(50),
});

export const adminNotificationListSchema = z.object({
  unreadOnly: booleanish.default(false),
  type: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/* ------------------------- Jadwal scraping topik ------------------------- */

/**
 * Sumber riset yang bisa dijadwalkan.
 *
 * Sama dengan `topicSourceSchema` — sumber `FACEBOOK` dan `WEB` punya
 * jalurnya sendiri (scrape URL) sehingga tidak bisa dijadwalkan lewat
 * pencarian kata kunci.
 */
export const topicScheduleSourceSchema = z.enum([
  "INSTAGRAM",
  "THREADS",
  "GOOGLE_NEWS",
]);

/**
 * Nama jadwal.
 *
 * Panjang dibatasi supaya kolom `name` tak bisa menyimpan teks raksasa
 * yang akan merusak tampilan panel.
 */
const topicScheduleNameSchema = z
  .string()
  .min(3, "Nama jadwal minimal 3 karakter.")
  .max(120, "Nama jadwal maksimal 120 karakter.");

/** Ekspresi cron node-cron (5 field). */
const cronExpressionSchema = z
  .string()
  .min(5, "Ekspresi cron terlalu pendek.")
  .max(120, "Ekspresi cron maksimal 120 karakter.");

/**
 * Zona waktu IANA.
 *
 * Default `Asia/Jakarta` diterapkan di **service**, bukan di sini — aturan
 * umum proyek ini: `.transform()` di validator merusak update parsial
 * karena transformasi jalan juga saat field tak dikirim.
 */
const timezoneSchema = z.string().min(3).max(64).optional();

export const topicScheduleCreateSchema = z.object({
  name: topicScheduleNameSchema,
  description: z.string().max(500).optional().nullable(),
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  sources: z
    .array(topicScheduleSourceSchema)
    .min(1, "Pilih minimal satu sumber riset.")
    .max(3, "Maksimal tiga sumber sekaligus."),
  limitPerSource: z.coerce.number().int().min(1).max(50).default(10),
  cronExpression: cronExpressionSchema,
  timezone: timezoneSchema,
  saveTopics: booleanish.default(true),
  isActive: booleanish.default(true),
});

/**
 * Varian pembaruan — semua field opsional.
 *
 * Dibuat terpisah dari schema create (bukan `.partial()`) karena
 * `.partial()` tak bisa dipakai pada hasil `.refine()` zod.
 */
export const topicScheduleUpdateSchema = z.object({
  name: topicScheduleNameSchema.optional(),
  description: z.string().max(500).optional().nullable(),
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter.")
    .optional(),
  sources: z
    .array(topicScheduleSourceSchema)
    .min(1, "Pilih minimal satu sumber riset.")
    .max(3, "Maksimal tiga sumber sekaligus.")
    .optional(),
  limitPerSource: z.coerce.number().int().min(1).max(50).optional(),
  cronExpression: cronExpressionSchema.optional(),
  timezone: timezoneSchema,
  saveTopics: booleanish.optional(),
  isActive: booleanish.optional(),
});

/** Filter daftar jadwal. */
export const topicScheduleListSchema = z.object({
  includeInactive: booleanish.default(false),
});

/** Filter log eksekusi. */
export const topicScheduleRunListSchema = z.object({
  scheduleId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type TopicSearchInput = z.infer<typeof topicSearchSchema>;
export type TopicScrapeInput = z.infer<typeof topicScrapeSchema>;
export type TopicListInput = z.infer<typeof topicListSchema>;
export type AdminNotificationListInput = z.infer<typeof adminNotificationListSchema>;
export type TopicScheduleCreateInput = z.infer<typeof topicScheduleCreateSchema>;
export type TopicScheduleUpdateInput = z.infer<typeof topicScheduleUpdateSchema>;
export type TopicScheduleListInput = z.infer<typeof topicScheduleListSchema>;
export type TopicScheduleRunListInput = z.infer<typeof topicScheduleRunListSchema>;
