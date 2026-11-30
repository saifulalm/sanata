/**
 * Validator registry akun terpadu.
 *
 * Semua endpoint `/api/accounts/*` divalidasi dengan Zod supaya input dari
 * panel admin tak pernah sampai ke service tanpa pemeriksaan.
 *
 * Nilai enum platform & status sengaja dicantumkan eksplisit (bukan
 * diturunkan dari Prisma Client) supaya modul ini tetap bebas dari runtime
 * Prisma — sama seperti `status.ts` yang mengambil enum sebagai type-only.
 * Daftar nilainya dijaga sama dengan enum `ChannelPlatform` dan
 * `ChannelAccountStatus` di `schema.prisma`.
 */

import { z } from "zod";

/** Platform akun kanal. */
export const channelPlatformSchema = z.enum([
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
  "WHATSAPP",
  "TELEGRAM",
  "EMAIL",
]);

/** Status gabungan akun kanal. */
export const channelAccountStatusSchema = z.enum([
  "ACTIVE",
  "DEGRADED",
  "DISCONNECTED",
]);

/** GET /api/accounts */
export const channelAccountListSchema = z.object({
  platform: channelPlatformSchema.optional(),
  status: channelAccountStatusSchema.optional(),
});

/** POST /api/accounts */
export const channelAccountCreateSchema = z.object({
  platform: channelPlatformSchema,
  // `.trim()` memakai trim bawaan Zod sehingga spasi di tepi dibuang
  // SEBELUM cek panjang — username yang cuma spasi tetap ditolak.
  username: z.string().trim().min(1, "Username wajib diisi.").max(120),
  displayName: z.string().max(160).optional().nullable(),
  label: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

/** PATCH /api/accounts/:id */
export const channelAccountUpdateSchema = z.object({
  displayName: z.string().max(160).optional().nullable(),
  label: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  socialAccountId: z.string().max(64).optional().nullable(),
  automationAccountId: z.string().max(64).optional().nullable(),
});
