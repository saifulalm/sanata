import { z } from "zod";

/**
 * Validasi lembar & baris pengeluaran proyek.
 *
 * Catatan penting: skema baris **tidak** punya field `total` yang dipercaya.
 * Total baris selalu dihitung server dari jumlah × harga satuan, sebab angka
 * yang datang dari klien tidak boleh menentukan besaran uang tercatat. Field
 * `total` sengaja tak ada di skema — jadi payload yang menyisipkannya
 * ditolak, bukan diam-diam diabaikan.
 *
 * `.strict()` dipakai justru karena itu: tanpa itu, Zod membuang field tak
 * dikenal secara diam-diam, sehingga `total` kiriman klien lolos tanpa
 * pernah terlihat dan pemakai tak tahu kalau server mengabaikannya.
 */

/** Kategori pengeluaran yang sah — sama dengan enum backend `ExpenseCategory`. */
export const EXPENSE_CATEGORIES = [
  "MATERIAL",
  "TENAGA",
  "TRANSPORTASI",
  "PERALATAN",
  "LAINNYA",
] as const;

export type ExpenseCategoryInput = (typeof EXPENSE_CATEGORIES)[number];

/**
 * Jumlah — boleh pecah (mis. 1,5 Gln).
 *
 * Batas 3 desimal mengikuti presisi kolom `quantity` di basis data.
 */
const quantity = z
  .number()
  .min(0, "Jumlah tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Jumlah harus berupa angka")
  .refine((v) => Math.round(v * 1000) === v * 1000, "Jumlah maksimal 3 angka desimal");

/** Harga satuan rupiah. */
const unitPrice = z
  .number()
  .min(0, "Harga satuan tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Harga satuan harus berupa angka");

/** Satu baris tabel pengeluaran. */
export const expenseItemSchema = z
  .object({
    itemName: z.string().trim().min(1, "Nama kebutuhan wajib diisi").max(200),
    usage: z.string().trim().max(400).optional().nullable(),
    quantity,
    unit: z.string().trim().min(1, "Satuan wajib diisi").max(20),
    unitPrice,
    category: z.enum(EXPENSE_CATEGORIES),
    note: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

/** Metadata lembar catatan pengeluaran. */
export const expenseDocumentSchema = z
  .object({
    title: z.string().trim().min(1, "Judul lembar wajib diisi").max(120),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .strict();

export type ExpenseItemInput = z.infer<typeof expenseItemSchema>;
export type ExpenseDocumentInput = z.infer<typeof expenseDocumentSchema>;
