import { z } from "zod";

/**
 * Kredensial API yang dikelola admin.
 *
 * `secret` diterima apa adanya lalu dienkripsi server sebelum disimpan.
 * Nilai yang sudah tersimpan tidak pernah dikembalikan utuh — hanya bentuk
 * tersamar, jadi men editors tidak bisa membaca rahasia lewat DevTools.
 */

export const apiCredentialProviderSchema = z.enum([
  "AI",
  "WHATSAPP_GATEWAY",
  "EMAIL",
  "OTHER",
]);

export const apiCredentialCreateSchema = z.object({
  provider: apiCredentialProviderSchema,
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
