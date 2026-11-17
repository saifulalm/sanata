import { z } from "zod";

/**
 * Kredensial API yang dikelola admin.
 *
 * `secret` diterima apa adanya lalu dienkripsi server sebelum disimpan.
 * Nilai yang sudah tersimpan tidak pernah dikembalikan utuh — hanya bentuk
 * tersamar, jadi men editors tidak bisa membaca rahasia lewat DevTools.
 *
 * `key` (slot) bersifat opsional. Kalau diisi, slot itu mengikat kredensial
 * ke satu lokasi fungsional yang spesifik, mis. `ai.primary`. Resolver pusat
 * (`services/credentialResolver.service.ts`) mencari berdasarkan slot ini,
 * dan satu slot hanya boleh dipegang satu kredensial.
 */

export const apiCredentialProviderSchema = z.enum([
  "AI",
  "WHATSAPP_GATEWAY",
  "EMAIL",
  "META_WEBHOOK",
  "TELEGRAM_WEBHOOK",
  "OTHER",
]);

/**
 * Slot kredensial yang dikenali aplikasi.
 *
 * Daftar ini harus sama persis dengan `CREDENTIAL_SLOTS` di
 * `services/credentialResolver.service.ts`. Nilai divalidasi di sini supaya
 * panel tidak bisa membuat slot yang tidak pernah dibaca siapa pun.
 */
export const apiCredentialKeySchema = z.enum([
  "ai.primary",
  "openwa.api_key",
  "openwa.webhook_secret",
  "smtp.password",
  "meta.app_secret",
  "meta.verify_token",
  "telegram.webhook_secret",
]);

export const apiCredentialCreateSchema = z.object({
  provider: apiCredentialProviderSchema,
  key: apiCredentialKeySchema.optional().nullable(),
  label: z.string().min(2).max(120),
  secret: z.string().min(4).max(4000),
  baseUrl: z.string().max(500).optional().nullable(),
  model: z.string().max(120).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  isEnabled: z.boolean().optional(),
});

export const apiCredentialUpdateSchema = z
  .object({
    provider: apiCredentialProviderSchema.optional(),
    key: apiCredentialKeySchema.optional().nullable(),
    label: z.string().min(2).max(120).optional(),
    secret: z.string().min(4).max(4000).optional(),
    baseUrl: z.string().max(500).optional().nullable(),
    model: z.string().max(120).optional().nullable(),
    notes: z.string().max(1000).optional().nullable(),
    isEnabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field kredensial harus dikirim.",
  });

export const apiCredentialListSchema = z.object({
  provider: apiCredentialProviderSchema.optional(),
  search: z.string().max(120).optional(),
  isEnabled: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
});

export type ApiCredentialCreateInput = z.infer<typeof apiCredentialCreateSchema>;
export type ApiCredentialUpdateInput = z.infer<typeof apiCredentialUpdateSchema>;
export type ApiCredentialListInput = z.infer<typeof apiCredentialListSchema>;
export type ApiCredentialKey = z.infer<typeof apiCredentialKeySchema>;
