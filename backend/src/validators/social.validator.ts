import { z } from "zod";

/**
 * Platform media sosial yang didukung modul opensource.
 */
export const socialPlatformSchema = z.enum(["INSTAGRAM", "THREADS", "FACEBOOK"]);

/** Handle tanpa "@", contoh "sanata.construction". */
const handleSchema = z
  .string()
  .min(2, "Handle minimal 2 karakter.")
  .max(60)
  .regex(/^[a-zA-Z0-9._-]+$/, "Handle hanya boleh huruf, angka, titik, dash, dan underscore.");

/**
 * Membuat akun media sosial baru.
 *
 * `password` opsional untuk platform yang bisa dibaca tanpa login
 * (Threads & Instagram bisa scrape publik). Wajib untuk publish.
 */
export const socialAccountCreateSchema = z.object({
  platform: socialPlatformSchema,
  username: handleSchema,
  password: z.string().min(6).max(200).optional().nullable(),
  label: z.string().min(2).max(120).optional().nullable(),
  isEnabled: z.boolean().optional(),
});

export const socialAccountUpdateSchema = z
  .object({
    password: z.string().min(6).max(200).optional().nullable(),
    label: z.string().min(2).max(120).optional().nullable(),
    isEnabled: z.boolean().optional(),
    /** Menjalankan ulang proses login. */
    relogin: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field akun harus dikirim.",
  });

export const socialAccountListSchema = z.object({
  platform: socialPlatformSchema.optional(),
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const socialPostListSchema = z.object({
  platform: socialPlatformSchema.optional(),
  accountId: z.string().cuid().optional(),
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /**
   * Filter post milik Sanata sendiri saja.
   *
   * Tanpa filter ini, panel admin harus memfilter di sisi klien — padahal
   * daftar post diurutkan dari yang terbaru, sehingga post milik Sanata
   * yang sudah lama bisa ada di halaman berikutnya dan tak pernah muncul.
   */
  ownedBySanata: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((value) => value === true || value === "true")
    .optional(),
});

export const socialSyncSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const socialPublishSchema = z.object({
  text: z.string().min(1, "Teks post tidak boleh kosong.").max(3000),
  imageUrl: z.string().url("URL gambar tidak valid.").optional().nullable(),
  linkUrl: z.string().url("URL tautan tidak valid.").optional().nullable(),
});

export const socialScrapeSchema = z.object({
  url: z.string().url("URL tidak valid."),
  platform: socialPlatformSchema.optional(),
});

/**
 * Scrapping langsung berdasarkan handle platform.
 *
 * Dipakai admin untuk mengambil profil + daftar post tanpa harus membuat
 * akun `SocialAccount` lebih dulu (monitoring cepat / riset kompetitor).
 */
export const socialScrapeHandleSchema = z.object({
  platform: socialPlatformSchema,
  username: handleSchema,
  /** Jumlah post yang diambil. Default 10, maksimum 25. */
  limit: z.coerce.number().int().min(1).max(25).default(10),
  /** Simpan hasilnya ke tabel `SocialPost`. */
  persist: z.coerce.boolean().default(false),
  /** Id akun `SocialAccount` yang dipakai bila `persist` aktif. */
  accountId: z.string().cuid().optional(),
});

/**
 * Scrapping satu halaman post (Instagram/Threads) untuk membaca caption,
 * statistik, tanggal publikasi, dan media.
 */
export const socialScrapePostSchema = z.object({
  url: z.string().url("URL tidak valid."),
});

export type SocialPlatformInput = z.infer<typeof socialPlatformSchema>;
export type SocialAccountCreateInput = z.infer<typeof socialAccountCreateSchema>;
export type SocialAccountUpdateInput = z.infer<typeof socialAccountUpdateSchema>;
export type SocialAccountListInput = z.infer<typeof socialAccountListSchema>;
export type SocialPostListInput = z.infer<typeof socialPostListSchema>;
export type SocialSyncInput = z.infer<typeof socialSyncSchema>;
export type SocialPublishInput = z.infer<typeof socialPublishSchema>;
export type SocialScrapeInput = z.infer<typeof socialScrapeSchema>;
