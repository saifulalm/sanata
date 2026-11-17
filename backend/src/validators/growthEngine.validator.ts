/**
 * Validator Growth Engine.
 *
 * Semua endpoint `/api/growth-engine/*` divalidasi dengan Zod supaya input
 * dari panel admin tidak pernah sampai ke service tanpa pemeriksaan.
 */

import { z } from "zod";

/** Platform yang didukung Social Radar. */
export const radarPlatformSchema = z.enum(["THREADS", "FACEBOOK", "INSTAGRAM"]);

/** Platform akun Growth Engine. */
export const automationPlatformSchema = z.enum([
  "THREADS",
  "FACEBOOK",
  "INSTAGRAM",
  "WHATSAPP",
]);

/** Cara autentikasi akun Growth Engine. */
export const automationAuthTypeSchema = z.enum([
  "OFFICIAL_API",
  "PRIVATE_COOKIE",
  "WA_SESSION",
]);

/** Status akun Growth Engine. */
export const automationStatusSchema = z.enum([
  "ACTIVE",
  "RATE_LIMITED",
  "CHECKPOINT",
  "EXPIRED",
]);

/** Kanal broadcast. */
export const omnichannelChannelSchema = z.enum([
  "WHATSAPP",
  "THREADS",
  "FACEBOOK_PAGE",
  "FACEBOOK_GROUP",
  "INSTAGRAM",
]);

/** Jenis kampanye. */
export const campaignTypeSchema = z.enum([
  "SEO_SYNDICATION",
  "WA_PROMO_BLAST",
  "LEAD_FOLLOWUP",
  "ALL_IN_ONE",
]);

/** Kredensial akun (tanpa nilai mentah yang ditampilkan lagi). */
export const credentialsSchema = z
  .object({
    cookie: z.string().max(8000).optional().nullable(),
    fbDtsg: z.string().max(500).optional().nullable(),
    lsd: z.string().max(500).optional().nullable(),
    igAppId: z.string().max(100).optional().nullable(),
    userAgent: z.string().max(500).optional().nullable(),
    proxyUrl: z.string().url().max(500).optional().nullable(),
    accessToken: z.string().max(2000).optional().nullable(),
    appSecret: z.string().max(500).optional().nullable(),
  })
  .optional()
  .nullable();

/** POST /api/growth-engine/accounts */
export const accountCreateSchema = z.object({
  platform: automationPlatformSchema,
  username: z.string().min(1).max(120),
  label: z.string().max(160).optional().nullable(),
  authType: automationAuthTypeSchema,
  credentials: credentialsSchema,
  waSessionKey: z.string().max(160).optional().nullable(),
  socialAccountId: z.string().max(64).optional().nullable(),
});

/** GET /api/growth-engine/accounts */
export const accountListSchema = z.object({
  platform: automationPlatformSchema.optional(),
  status: automationStatusSchema.optional(),
});

/** PATCH /api/growth-engine/accounts/:id */
export const accountUpdateSchema = z.object({
  label: z.string().max(160).optional().nullable(),
  status: automationStatusSchema.optional(),
  statusMessage: z.string().max(500).optional().nullable(),
  credentials: credentialsSchema,
  waSessionKey: z.string().max(160).optional().nullable(),
  socialAccountId: z.string().max(64).optional().nullable(),
});

/** POST /api/growth-engine/radar/scrape */
export const radarScrapeSchema = z.object({
  keyword: z.string().min(2, "Kata kunci minimal 2 karakter").max(200),
  platforms: z.array(radarPlatformSchema).min(1, "Pilih minimal satu platform"),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  commentLimit: z.coerce.number().int().min(0).max(50).optional().default(15),
  accountId: z.string().max(64).optional().nullable(),
  enrichLeads: z.boolean().optional().default(true),
});

/** GET /api/growth-engine/radar/trends */
export const trendListSchema = z.object({
  platform: z.string().max(32).optional(),
  keyword: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
  minVelocity: z.coerce.number().min(0).optional(),
});

/** GET /api/growth-engine/radar/leads */
export const leadListSchema = z.object({
  platform: z.string().max(32).optional(),
  intentLabel: z
    .enum(["HOT_LEAD", "ASKING_INFO", "GENERAL_DISCUSSION"])
    .optional(),
  followupStatus: z
    .enum(["PENDING", "WA_SENT", "SOCIAL_REPLIED", "CONVERTED", "SKIPPED"])
    .optional(),
  hasWhatsapp: z
    .enum(["true", "false"])
    .optional()
    .transform((value) =>
      value === undefined ? undefined : value === "true"
    ),
  search: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

/** POST /api/growth-engine/broadcast/campaigns */
export const campaignCreateSchema = z.object({
  title: z.string().min(1).max(200),
  campaignType: campaignTypeSchema,
  channels: z.array(omnichannelChannelSchema).min(1),
  targetSeoUrl: z.string().url().max(1000).optional().nullable(),
  anchorKeyword: z.string().max(160).optional().nullable(),
  messageTemplate: z.string().min(1).max(5000),
  firstCommentLinkMode: z.boolean().optional().default(false),
  firstCommentDelayMinSec: z.coerce.number().int().min(0).max(600).optional().default(15),
  firstCommentDelayMaxSec: z.coerce.number().int().min(0).max(600).optional().default(45),
  waDelayMinSec: z.coerce.number().int().min(0).max(3600).optional().default(25),
  waDelayMaxSec: z.coerce.number().int().min(0).max(3600).optional().default(90),
  humanPresenceEnabled: z.boolean().optional().default(true),
  humanPresenceMinSec: z.coerce.number().int().min(0).max(120).optional().default(3),
  humanPresenceMaxSec: z.coerce.number().int().min(0).max(120).optional().default(7),
  mediaUrl: z.string().url().max(1000).optional().nullable(),
  audienceFilter: z.record(z.unknown()).optional().nullable(),
  /** Jalankan kampanye segera setelah dibuat. */
  autoStart: z.boolean().optional().default(false),
});

/** GET /api/growth-engine/broadcast/campaigns */
export const campaignListSchema = z.object({
  status: z
    .enum(["DRAFT", "QUEUED", "RUNNING", "COMPLETED", "PARTIAL", "FAILED", "CANCELLED"])
    .optional(),
  campaignType: campaignTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

/** GET /api/growth-engine/broadcast/logs */
export const broadcastLogListSchema = z.object({
  campaignId: z.string().max(64).optional(),
  channel: omnichannelChannelSchema.optional(),
  status: z.enum(["PENDING", "SENT", "FAILED", "SKIPPED"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

/** Preview render pesan (untuk cek spintax + variabel). */
export const templatePreviewSchema = z.object({
  template: z.string().min(1).max(5000),
  variables: z.record(z.string()).optional().default({}),
  seoUrl: z.string().url().optional().nullable(),
  anchorKeyword: z.string().max(160).optional().nullable(),
});
