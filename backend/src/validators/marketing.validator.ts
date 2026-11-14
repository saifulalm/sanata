import { z } from "zod";

/**
 * Validator modul Marketing.
 *
 * **Penting — kanal harus selaras dengan enum Prisma.**
 * Nilai kanal di sini ditulis ke kolom enum `MarketingCampaignType` /
 * `MarketingTemplate.type`. Bila validator mengizinkan nilai yang tidak ada
 * di enum (mis. `SMS`), Prisma akan menolak dengan error runtime 500.
 * Karena itu daftar di bawah memakai enum yang dijamin tersedia di skema.
 */

// ============== Campaign Schemas ==============

/** Kanal yang didukung modul Marketing. */
export const marketingChannelSchema = z.enum([
  "WHATSAPP",
  "EMAIL",
  "INSTAGRAM",
  "FACEBOOK",
  "TELEGRAM",
  "THREADS",
]);

export type MarketingChannel = z.infer<typeof marketingChannelSchema>;

/**
 * Status kampanye.
 *
 * `PARTIAL` dan `FAILED` ikut masuk karena keduanya sudah ditampilkan UI
 * ("Sebagian" / "Gagal") dan ditambahkan ke enum database.
 */
export const marketingCampaignStatusSchema = z.enum([
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "SENT",
  "PARTIAL",
  "FAILED",
  "PAUSED",
  "CANCELLED",
]);

export type MarketingCampaignStatus = z.infer<typeof marketingCampaignStatusSchema>;

/**
 * Cara kampanye memilih penerima.
 *
 * - `ALL_CONTACTS`   — semua kontak aktif yang menyetujui pemasaran.
 * - `SUBSCRIBERS`    — hanya kontak berstatus subscribed (consent).
 * - `TAGGED`         — kontak dengan tag tertentu.
 * - `BROADCAST_LIST` — anggota daftar kontak (broadcast list).
 */
export const marketingAudienceTypeSchema = z.enum([
  "ALL_CONTACTS",
  "SUBSCRIBERS",
  "TAGGED",
  "BROADCAST_LIST",
]);

export type MarketingAudienceType = z.infer<typeof marketingAudienceTypeSchema>;

/** Filter audiens yang disimpan di kolom JSON `targetAudience`. */
export const marketingAudienceFilterSchema = z.object({
  /** Tag yang wajib dimiliki kontak. */
  tags: z.array(z.string().min(1).max(60)).max(30).optional(),
  /** Id daftar kontak (broadcast list) yang dipakai. */
  broadcastListId: z.string().optional(),
  /** Id kontak yang dipilih manual. */
  contactIds: z.array(z.string()).max(10000).optional(),
  /** Skor minimum prospek (0-100). */
  minEngagement: z.number().min(0).max(100).optional(),
});

export const marketingCampaignCreateSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().max(1000).optional().nullable(),
  channel: marketingChannelSchema,
  status: marketingCampaignStatusSchema.default("DRAFT"),
  audienceType: marketingAudienceTypeSchema.default("ALL_CONTACTS"),
  audienceFilter: marketingAudienceFilterSchema.optional(),
  subject: z.string().max(200).optional().nullable(),
  content: z.string().min(5).max(50000),
  templateId: z.string().optional().nullable(),
  scheduledAt: z.string().datetime().optional().nullable(),
  /** Koneksi akun pengirim yang dipakai — lihat menu Broadcast/Perangkat. */
  connectionId: z.string().optional().nullable(),
  mediaUrls: z.array(z.string().url()).max(10).optional(),
  utmParams: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
  }).optional(),
});

export const marketingCampaignUpdateSchema = z
  .object({
    title: z.string().min(3).max(160).optional(),
    description: z.string().max(1000).optional().nullable(),
    channel: marketingChannelSchema.optional(),
    /**
     * Status boleh diubah manual, misalnya dari DRAFT menjadi SCHEDULED.
     * Nilai harus salah satu dari enum database.
     */
    status: marketingCampaignStatusSchema.optional(),
    audienceType: marketingAudienceTypeSchema.optional(),
    audienceFilter: marketingAudienceFilterSchema.optional(),
    subject: z.string().max(200).optional().nullable(),
    content: z.string().min(5).max(50000).optional(),
    templateId: z.string().optional().nullable(),
    scheduledAt: z.string().datetime().optional().nullable(),
    connectionId: z.string().optional().nullable(),
    mediaUrls: z.array(z.string().url()).max(10).optional(),
    utmParams: z.object({
      source: z.string().optional(),
      medium: z.string().optional(),
      campaign: z.string().optional(),
    }).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field kampanye harus dikirim.",
  });

export const marketingCampaignSendSchema = z.object({
  /** Kirim ulang kampanye yang sudah pernah dikirim. */
  force: z.boolean().optional(),
  scheduledAt: z.string().datetime().optional().nullable(),
});

// ============== Contact Schemas ==============

export const marketingContactSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(160).optional().nullable().or(z.literal("")),
  phone: z.string().max(30).optional().nullable().or(z.literal("")),
  whatsapp: z.string().max(30).optional().nullable().or(z.literal("")),
  instagram: z.string().max(60).optional().nullable().or(z.literal("")),
  facebook: z.string().max(60).optional().nullable().or(z.literal("")),
  telegram: z.string().max(60).optional().nullable().or(z.literal("")),
  threads: z.string().max(60).optional().nullable().or(z.literal("")),
  preferredChannel: marketingChannelSchema.optional().nullable(),
  tags: z.array(z.string().min(1).max(60)).max(30).optional(),
  company: z.string().max(200).optional().nullable().or(z.literal("")),
  position: z.string().max(120).optional().nullable().or(z.literal("")),
  notes: z.string().max(2000).optional().nullable().or(z.literal("")),
  source: z.string().max(100).optional().nullable().or(z.literal("")),
  isSubscribed: z.boolean().default(true),
});

export const marketingContactUpdateSchema = marketingContactSchema.partial().extend({
  isSubscribed: z.boolean().optional(),
});

export const marketingContactImportSchema = z.object({
  contacts: z.array(z.object({
    name: z.string().min(2).max(120),
    email: z.string().email().max(160).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    whatsapp: z.string().max(30).optional().nullable(),
    tags: z.array(z.string()).max(30).optional(),
    company: z.string().max(200).optional().nullable(),
    source: z.string().max(100).optional().nullable(),
  })).min(1).max(10000),
  duplicateHandling: z.enum(["SKIP", "UPDATE", "OVERWRITE"]).default("SKIP"),
  tags: z.array(z.string()).max(30).optional(),
});

// ============== Template Schemas ==============

export const marketingTemplateTypeSchema = marketingChannelSchema;

export const marketingTemplateSchema = z.object({
  name: z.string().min(3).max(120),
  type: marketingTemplateTypeSchema,
  subject: z.string().max(200).optional().nullable(),
  content: z.string().min(5).max(50000),
  thumbnailUrl: z.string().url().optional().nullable(),
  category: z.string().max(60).optional().nullable(),
  isPublic: z.boolean().default(false),
  /**
   * Placeholder yang tersedia pada template.
   *
   * Data lama di database menyimpan array string (mis. `["{{name}}"]`),
   * sedangkan bentuk baru menyimpan objek berisi nama & keterangan. Keduanya
   * diterima supaya data lama tidak rusak dan data baru tetap informatif.
   */
  variables: z
    .array(
      z.union([
        z.string().min(1).max(60),
        z.object({
          name: z.string().min(1).max(60),
          description: z.string().max(200).optional(),
          required: z.boolean().default(true),
        }),
      ])
    )
    .max(50)
    .optional(),
});

export const marketingTemplateUpdateSchema = marketingTemplateSchema.partial();

// ============== Offer Schemas ==============

export const marketingOfferTypeSchema = z.enum([
  "DISCOUNT",
  "PROMO",
  "BUNDLE",
  "FREE_TRIAL",
  "SPECIAL_PRICE",
]);

export const marketingOfferStatusSchema = z.enum([
  "DRAFT",
  "ACTIVE",
  "EXPIRED",
  "PAUSED",
]);

export const marketingOfferSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(2000).optional().nullable(),
  type: marketingOfferTypeSchema.default("DISCOUNT"),
  status: marketingOfferStatusSchema.default("DRAFT"),
  code: z.string().min(3).max(60).optional().nullable(),
  // "FREE_ITEM" dipetakan ke "FREE_SERVICE" di service karena enum database
  // memakai penamaan tersebut.
  discountType: z.enum(["PERCENTAGE", "FIXED_AMOUNT", "FREE_SERVICE", "BUNDLE"]).optional(),
  discountValue: z.number().min(0).optional().nullable(),
  minPurchase: z.number().min(0).optional().nullable(),
  maxDiscount: z.number().min(0).optional().nullable(),
  startDate: z.string().datetime().optional().nullable(),
  endDate: z.string().datetime().optional().nullable(),
  usageLimit: z.number().int().min(1).optional().nullable(),
  usedCount: z.number().int().min(0).default(0),
  targetAudience: z.enum(["ALL", "NEW_CUSTOMERS", "EXISTING_CUSTOMERS", "TAGGED"]).default("ALL"),
  audienceTags: z.array(z.string()).max(30).optional(),
  terms: z.string().max(5000).optional().nullable(),
  imageUrl: z.string().url().optional().nullable(),
  ctaText: z.string().max(60).optional().nullable(),
  ctaUrl: z.string().url().optional().nullable(),
});

export const marketingOfferUpdateSchema = marketingOfferSchema.partial();

// ============== Broadcast List Schemas ==============

export const marketingBroadcastListSchema = z.object({
  name: z.string().min(3).max(120),
  description: z.string().max(500).optional().nullable(),
  tags: z.array(z.string().min(1).max(60)).max(30).optional(),
  isPublic: z.boolean().default(true),
});

export const marketingBroadcastListUpdateSchema = marketingBroadcastListSchema.partial();

export const marketingBroadcastListAddContactsSchema = z.object({
  contactIds: z.array(z.string()).min(1).max(10000),
  mode: z.enum(["ADD", "REMOVE"]).default("ADD"),
});

// ============== Analytics Schemas ==============

export const marketingAnalyticsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  channel: marketingChannelSchema.optional(),
  campaignId: z.string().optional(),
  groupBy: z.enum(["day", "week", "month", "channel", "campaign"]).default("day"),
});

// ============== Type Exports ==============
//
// Catatan: tipe kanal, status kampanye, dan status/type penawaran sudah
// dideklarasikan di atas bersama skemanya — di sini hanya yang belum punya.

export type MarketingCampaignInput = z.infer<typeof marketingCampaignCreateSchema>;
export type MarketingCampaignUpdateInput = z.infer<typeof marketingCampaignUpdateSchema>;
export type MarketingCampaignSendInput = z.infer<typeof marketingCampaignSendSchema>;

export type MarketingContactInput = z.infer<typeof marketingContactSchema>;
export type MarketingContactUpdateInput = z.infer<typeof marketingContactUpdateSchema>;
export type MarketingContactImportInput = z.infer<typeof marketingContactImportSchema>;

export type MarketingTemplateType = z.infer<typeof marketingTemplateTypeSchema>;
export type MarketingTemplateInput = z.infer<typeof marketingTemplateSchema>;
export type MarketingTemplateUpdateInput = z.infer<typeof marketingTemplateUpdateSchema>;

export type MarketingOfferInput = z.infer<typeof marketingOfferSchema>;
export type MarketingOfferUpdateInput = z.infer<typeof marketingOfferUpdateSchema>;

export type MarketingBroadcastListInput = z.infer<typeof marketingBroadcastListSchema>;
export type MarketingBroadcastListUpdateInput = z.infer<typeof marketingBroadcastListUpdateSchema>;
export type MarketingBroadcastListAddContactsInput = z.infer<
  typeof marketingBroadcastListAddContactsSchema
>;

export type MarketingAnalyticsQuery = z.infer<typeof marketingAnalyticsQuerySchema>;
