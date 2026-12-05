import { z } from "zod";

/**
 * Validasi untuk dokumen DBM (Deklarasi Cash Advance / uang muka).
 *
 * Catsatan penting: skema ini **tidak** punya field `amount`. Nominal uang muka
 * selalu dihitung server dari nilai kontrak RAB, sebab angka yang datang dari
 * klien tidak boleh pernah menentukan besaran uang yang keluar.
 *
 * Persentase tetap dibatasi 0–100 di sini, dan batas yang sama dijaga ulang di
 * service: service bisa dipanggil langsung tanpa melewati validator, jadi
 * penjaga kedua tidak boleh dianggap berlebihan.
 */

/**
 * Tanggal kalender yang benar-benar ada.
 *
 * `Date.parse("2026-02-29T00:00:00Z")` tidak gagal — JavaScript menggulungnya
 * menjadi 1 Maret. Pada dokumen yang mengikat seperti DBM, tanggal yang diam-diam
 * bergeser sehari jauh lebih berbahaya daripada permintaan yang ditolak, jadi
 * hasil penguraiannya dibandingkan kembali dengan teks aslinya.
 */
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, "Tanggal tidak valid");

/** Persentase uang muka terhadap nilai kontrak. */
const percent = z.number().min(0).max(100);

/** Catatan bebas pada DBM. */
const notes = z.string().max(2000).optional().nullable();

export const cashAdvanceSchema = z.object({
  rabId: z.string().min(1),
  percent,
  requestDate: dateOnly,
  notes,
});

export const cashAdvanceUpdateSchema = z.object({
  percent,
  requestDate: dateOnly,
  notes,
});

export const cashAdvanceReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().max(2000).optional().nullable(),
});

export const cashAdvanceDisburseSchema = z.object({
  disbursedAt: dateOnly,
  transferRef: z.string().min(1).max(120),
});

export type CashAdvanceInput = z.infer<typeof cashAdvanceSchema>;
export type CashAdvanceUpdateInput = z.infer<typeof cashAdvanceUpdateSchema>;
export type CashAdvanceReviewInput = z.infer<typeof cashAdvanceReviewSchema>;
export type CashAdvanceDisburseInput = z.infer<typeof cashAdvanceDisburseSchema>;
