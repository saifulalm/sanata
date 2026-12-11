import { z } from "zod";
import type { SocialSeoInput, SocialSeoPlatform } from "@/services/socialSeo.service";

/**
 * Validasi endpoint Social SEO.
 *
 * Skema ini berdiri sendiri dan TIDAK digabung dengan `generatePostSchema`
 * milik router `seo-ai.routes.ts`. Enum lama (`instagram | linkedin |
 * twitter | facebook`) melayani endpoint generate-post yang sudah dipakai
 * caller existing — kalau digabung, enum lama ikut berubah dan pemanggil
 * lama bisa breakage. Checker Social SEO punya daftar platform sendiri:
 * enam platform yang benar-benar didukung analyzer.
 */

/** Enam platform yang didukung checker Social SEO. */
export const socialSeoPlatformSchema = z.enum([
  "instagram",
  "tiktok",
  "threads",
  "facebook",
  "youtube",
  "linkedin",
]) as z.ZodType<SocialSeoPlatform>;

/** Teks bebas pada field caption/deskripsi: opsional, boleh null, maks 10.000 karakter. */
const teksField = z.string().max(10_000, "Teks maksimal 10.000 karakter.").nullable().optional();

/**
 * Skema input analyzer Social SEO.
 *
 * Batas panjang 10.000 karakter dipilih longgar karena beberapa platform
 * (mis. Facebook) mengizinkan caption jauh lebih panjang; yang penting
 * payload tak bisa sending tak terbatas.
 */
export const socialSeoInputSchema: z.ZodType<SocialSeoInput> = z
  .object({
    platform: socialSeoPlatformSchema,
    caption: teksField,
    altText: teksField,
    nameField: teksField,
    bio: teksField,
    subtitle: teksField,
    onScreenText: teksField,
    postBody: teksField,
    pageName: teksField,
    location: teksField,
    title: teksField,
    description: teksField,
    headline: teksField,
    about: teksField,
    skills: teksField,
    /** Target keyword — satu frasa utama. */
    primaryKeyword: z
      .string()
      .max(160, "Keyword utama maksimal 160 karakter.")
      .nullable()
      .optional(),
    /** Caption post terbaik terakhir sebagai pembanding (maks 3). */
    bestPreviousCaptions: z
      .array(z.string().max(10_000, "Caption pembanding maksimal 10.000 karakter."))
      .max(3, "Maksimal 3 caption pembanding.")
      .optional(),
    /** Metadata apakah konten ini dibuat AI (hanya ditampilkan). */
    isAiGenerated: z.boolean().optional(),
    /** Keputusan pengguna: konten wajib diberi label AI. */
    requiresAiLabel: z.boolean().optional(),
  })
  // `.strict()` supaya field typo tidak diam-diam masuk ke analyzer.
  .strict();

/**
 * Skema body request `POST /social/analyze`.
 *
 * Sama dengan input analyzer — dipisah supaya controller jelas mana yang
 * memvalidasi HTTP dan mana yang tipe analyzeSocialSeo.
 */
export const socialSeoAnalyzeSchema = socialSeoInputSchema;
