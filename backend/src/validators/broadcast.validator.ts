import { z } from "zod";

export const broadcastChannelSchema = z.enum([
  "EMAIL",
  "TELEGRAM",
  "WHATSAPP",
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
]);

/**
 * Provider yang tersedia.
 *
 * WhatsApp hanya punya satu provider: `WHATSAPP_OPENWA` (gateway self-hosted
 * OpenWA, pairing QR / kode 8 karakter). Meta Cloud API, WAHA, Evolution API,
 * dan socket Baileys embedded sudah dihapus supaya tidak ada lagi jalur WhatsApp
 * Paralel.
 *
 * Instagram & Threads punya dua jalur: token resmi Meta (`*_META`) dan modul
 * opensource (`INSTAGRAM_PRIVATE_API`, `THREADS_API`) yang memakai sesi login
 * akun sendiri.
 */
export const broadcastProviderSchema = z.enum([
  "EMAIL_SMTP",
  "TELEGRAM_BOT",
  "WHATSAPP_OPENWA",
  "INSTAGRAM_META",
  "INSTAGRAM_PRIVATE_API",
  "THREADS_API",
  "FACEBOOK_META",
]);

export const broadcastConnectionModeSchema = z.enum(["PRODUCTION", "EXPERIMENTAL"]);

export const broadcastAudienceTypeSchema = z.enum([
  "ALL_CONTACTS",
  "CONSENTED_ONLY",
  "TAGGED",
]);

/**
 * Pola nama session OpenWA.
 *
 * `accountKey` koneksi WhatsApp dipakai apa adanya sebagai NAMA session di
 * gateway OpenWA. OpenWA hanya menerima huruf, angka, dan tanda hubung
 * (maksimal 50 karakter). Tanpa pagar ini, admin bisa membuat koneksi
 * WhatsApp dengan `accountKey` ber-underscore — validasi umum kanal mengizinkan
 * underscore — lalu gagal saat mencoba pairing dengan error dari gateway.
 */
const OPENWA_SESSION_NAME_PATTERN = /^[A-Za-z0-9-]{1,50}$/;

const baseBroadcastConnectionSchema = z.object({
  channel: broadcastChannelSchema,
  provider: broadcastProviderSchema,
  mode: broadcastConnectionModeSchema.default("PRODUCTION"),
  accountKey: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9][a-z0-9-_]*$/i, "Gunakan huruf, angka, dash, atau underscore."),
  label: z.string().min(2).max(120),
  senderIdentity: z.string().max(120).optional().nullable(),
  isEnabled: z.boolean().optional(),
  isPrimary: z.boolean().optional(),
  priority: z.number().int().min(1).max(999).optional(),
  weight: z.number().int().min(1).max(20).optional(),
  dailyLimit: z.number().int().min(1).max(50000).optional().nullable(),
  hourlyLimit: z.number().int().min(1).max(5000).optional().nullable(),
  cooldownUntil: z.string().datetime().optional().nullable(),
  config: z.record(z.string(), z.unknown()).optional(),
  /** Akun media sosial opensource yang dipakai koneksi ini. */
  socialAccountId: z.string().cuid().optional().nullable(),
});

export const broadcastConnectionCreateSchema = baseBroadcastConnectionSchema.superRefine(
  (value, ctx) => {
    // Hanya koneksi WhatsApp yang memakai accountKey sebagai nama session
    // gateway. Kanal lain (SMTP, Telegram, Meta) bebas memakai underscore.
    if (value.channel !== "WHATSAPP") return;
    if (!value.accountKey) return;
    if (!OPENWA_SESSION_NAME_PATTERN.test(value.accountKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accountKey"],
        message:
          "Nama perangkat WhatsApp hanya boleh huruf, angka, dan tanda hubung (maks. 50 karakter) karena dipakai sebagai nama session OpenWA.",
      });
    }
  }
);

export const broadcastConnectionUpdateSchema = baseBroadcastConnectionSchema
  .omit({ channel: true, accountKey: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field koneksi harus dikirim.",
  });

/**
 * Form "hubungkan WhatsApp": hanya nama perangkat yang wajib.
 *
 * Tidak ada URL gateway atau API key — OpenWA berdiri sendiri sebagai layanan,
 * jadi admin cukup memberi nama lalu memindai QR.
 */
export const whatsappQuickConnectSchema = z.object({
  label: z.string().min(2).max(120),
  senderIdentity: z.string().max(30).optional().nullable(),
  isPrimary: z.boolean().optional(),
});

export const broadcastPairingSchema = z.object({
  phoneNumber: z
    .string()
    .min(8)
    .max(20)
    .regex(/^[0-9+\-\s()]+$/, "Gunakan angka saja, contoh 62812xxxxxxx."),
});

const contactBaseSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(160).optional().nullable().or(z.literal("")),
  phone: z.string().max(30).optional().nullable().or(z.literal("")),
  telegramChatId: z.string().max(60).optional().nullable().or(z.literal("")),
  instagramHandle: z.string().max(60).optional().nullable().or(z.literal("")),
  threadsHandle: z.string().max(60).optional().nullable().or(z.literal("")),
  facebookPageScopedId: z.string().max(60).optional().nullable().or(z.literal("")),
  preferredChannel: broadcastChannelSchema.optional().nullable(),
  consent: z.boolean().optional(),
  notes: z.string().max(2000).optional().nullable().or(z.literal("")),
  tags: z.array(z.string().min(1).max(60)).max(20).optional(),
});

export const broadcastContactSchema = contactBaseSchema;

export const broadcastContactUpdateSchema = contactBaseSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field kontak harus dikirim.",
  });

export const broadcastCampaignSchema = z.object({
  title: z.string().min(3).max(160),
  channel: broadcastChannelSchema,
  connectionId: z.string().cuid().optional().nullable(),
  audienceType: broadcastAudienceTypeSchema.default("CONSENTED_ONLY"),
  tags: z.array(z.string().min(1).max(60)).max(20).optional(),
  subject: z.string().max(200).optional().nullable(),
  message: z.string().min(5).max(10000),
  /** Template WhatsApp yang jadi sumber teks (opsional). */
  templateId: z.string().cuid().optional().nullable(),
  /**
   * URL gambar yang dilampirkan pada pengiriman (opsional).
   *
   * Wajib untuk kanal INSTAGRAM dengan provider `INSTAGRAM_PRIVATE_API`
   * karena modul opensource itu hanya bisa mengunggah foto.
   */
  mediaUrl: z.string().url().max(1000).optional().nullable(),
});

export const broadcastCampaignUpdateSchema = broadcastCampaignSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Setidaknya satu field harus dikirim." }
);

export const broadcastSendSchema = z.object({
  force: z.boolean().optional(),
});

export type BroadcastChannelInput = z.infer<typeof broadcastChannelSchema>;
export type BroadcastProviderInput = z.infer<typeof broadcastProviderSchema>;
export type BroadcastConnectionModeInput = z.infer<typeof broadcastConnectionModeSchema>;
export type BroadcastConnectionCreateInput = z.infer<typeof broadcastConnectionCreateSchema>;
export type BroadcastConnectionUpdateInput = z.infer<typeof broadcastConnectionUpdateSchema>;
export type BroadcastContactInput = z.infer<typeof broadcastContactSchema>;
export type BroadcastContactUpdateInput = z.infer<typeof broadcastContactUpdateSchema>;
export type WhatsappQuickConnectInput = z.infer<typeof whatsappQuickConnectSchema>;
export type BroadcastPairingInput = z.infer<typeof broadcastPairingSchema>;
export type BroadcastCampaignInput = z.infer<typeof broadcastCampaignSchema>;
export type BroadcastCampaignUpdateInput = z.infer<typeof broadcastCampaignUpdateSchema>;
export type BroadcastSendInput = z.infer<typeof broadcastSendSchema>;
