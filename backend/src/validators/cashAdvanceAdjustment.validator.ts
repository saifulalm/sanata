import { z } from "zod";

/**
 * Validasi untuk dokumen penyesuaian DBM (koreksi nominal uang muka).
 *
 * `amount` diterima sebagai string desimal, bukan number: nilai uang dikirim
 * lewat JSON sebagai string supaya presisi rupiah terjaga — pola yang sama
 * dipakai seluruh nilai uang di repo ini.
 */

/** Tanggal kalender yang benar-benar ada (YYYY-MM-DD). */
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, "Tanggal tidak valid");

/**
 * Nominal koreksi — selalu positif.
 *
 * Regex-nya menolak tanda minus, jadi nominal negatif tak bisa lolos validasi
 * padahal arah koreksi sudah punya field sendiri (`direction`). Nominal yang
 * negatif akan merusak seluruh penjumlahan turunan.
 */
const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/, "Nominal harus berupa angka positif")
  .refine((v) => Number(v) > 0, "Nominal penyesuaian harus lebih besar dari nol");

/** Arah koreksi: tambah atau kurang. */
const direction = z.enum(["TAMBAH", "KURANG"]);

/**
 * Alasan koreksi — wajib.
 *
 * Koreksi uang tanpa alasan tertulis tak bisa diaudit, jadi panjangnya
 * dibatasi 500 karakter supaya panel tak menyimpan paragraf yang tak pernah
 * dibaca.
 */
const reason = z
  .string()
  .trim()
  .min(1, "Alasan koreksi wajib diisi")
  .max(500, "Alasan koreksi maksimal 500 karakter");

export const cashAdvanceAdjustmentSchema = z
  .object({
    direction,
    amount,
    reason,
    requestDate: dateOnly,
    notes: z.string().max(2000).optional().nullable(),
  })
  // `strict()` menahan field asing — terutama `percent` atau `status`, yang
  // tak boleh datang dari klien: status dokumen ditentukan server lewat
  // alur persetujuan, bukan lewat request.
  .strict();

export const cashAdvanceAdjustmentUpdateSchema = cashAdvanceAdjustmentSchema;

export const cashAdvanceAdjustmentReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().max(2000).optional().nullable(),
});

export const cashAdvanceAdjustmentDisburseSchema = z.object({
  disbursedAt: dateOnly,
  transferRef: z.string().trim().min(1).max(120),
});

export type CashAdvanceAdjustmentInput = z.infer<typeof cashAdvanceAdjustmentSchema>;
export type CashAdvanceAdjustmentUpdateInput = z.infer<typeof cashAdvanceAdjustmentUpdateSchema>;
export type CashAdvanceAdjustmentReviewInput = z.infer<typeof cashAdvanceAdjustmentReviewSchema>;
export type CashAdvanceAdjustmentDisburseInput = z.infer<typeof cashAdvanceAdjustmentDisburseSchema>;
