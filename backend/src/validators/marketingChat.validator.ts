import { z } from "zod";

/**
 * Validator untuk modul percakapan WhatsApp Marketing.
 *
 * Skema ini terpisah dari `marketing.validator.ts` karena concerns-nya
 * berbeda: di sini yang divalidasi adalah parameter pembacaan (query)
 * dan isi pesan yang dikirim admin.
 */

/** Query daftar thread percakapan. */
export const marketingChatThreadQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(120).optional(),
  /** Filter hanya thread yang punya pesan belum dibaca. */
  unreadOnly: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((value) => value === true || value === "true" || value === "1")
    .optional(),
});

/** Query riwayat pesan sebuah thread. */
export const marketingChatMessageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(300).optional(),
  /** Tandai pesan sebagai sudah dibaca saat diambil. */
  markAsRead: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((value) => value === true || value === "true" || value === "1")
    .optional(),
});

/**
 * Isi pesan yang dikirim admin ke kontak.
 *
 * Panjang dibatasi 4000 karakter karena gateway WhatsApp menolak pesan
 * yang terlalu panjang — lebih baik menolak di awal dengan pesan jelas
 * daripada gagal di sisi gateway.
 */
export const marketingChatSendSchema = z.object({
  body: z.string().trim().min(1, "Isi pesan tidak boleh kosong.").max(4000),
});

export type MarketingChatThreadQuery = z.infer<typeof marketingChatThreadQuerySchema>;
export type MarketingChatMessageQuery = z.infer<typeof marketingChatMessageQuerySchema>;
export type MarketingChatSendInput = z.infer<typeof marketingChatSendSchema>;
