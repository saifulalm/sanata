import { z } from "zod";

/**
 * Validasi rincian item ration & metadata dokumen cetak DBM.
 *
 * Catatan penting: skema ini **tidak** punya field `total` yang dipercaya.
 * Total baris selalu dihitung server dari jumlah × harga satuan, sebab angka
 * yang datang dari klien tidak boleh menentukan besaran uang tercatat.
 */

/**
 * Tanggal kalender yang benar-benar ada.
 *
 * Pola ini disalin dari `cashAdvance.validator.ts` supaya validasi tanggal di
 * modul DBM konsisten: `Date.parse("2026-02-29T00:00:00Z")` tidak gagal —
 * JavaScript menggulungkannya menjadi 1 Maret. Pada dokumen yang mengikat
 * seperti DBM, tanggal yang diam-diam bergeser sehari jauh lebih berbahaya
 * daripada permintaan yang ditolak.
 */
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, "Tanggal tidak valid");

/**
 * Jumlah item — boleh pecah (misal 1,5 Gln).
 *
 * Batas 3 desimal mengikuti presisi kolom `quantity` di basis data.
 */
const quantity = z
  .number()
  .min(0, "Jumlah tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Jumlah harus berupa angka")
  .refine(
    (v) => Math.round(v * 1000) === v * 1000,
    "Jumlah maksimal 3 angka desimal"
  );

/** Harga satuan rupiah. */
const unitPrice = z
  .number()
  .min(0, "Harga satuan tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Harga satuan harus berupa angka");

/** Alokasi item: dibiayai di lapangan atau di kantor. */
const allocation = z.enum(["SITE", "OFFICE"]).optional().nullable();

/**
 * Nomor PDF DBM.
 *
 * Format `001/DBM/SNT-RSP-PP` = `<urutan>/<jenis>/<kode proyek>`. Nomor ini
 * berbedan dengan nomor internal sistem (`DBM/001/XII/2026`) dan diisi manual
 * oleh pemohon, jadi polanya dijaga ketat.
 */
const documentNumber = z
  .string()
  .trim()
  .regex(/^\d{3}\/DBM\/[A-Z0-9-]+$/, "Nomor PDF harus berformat 001/DBM/KODE-PROYEK");

/** Satu baris rincian item ration. */
export const cashAdvanceItemSchema = z.object({
  itemDate: dateOnly.optional().nullable(),
  description: z.string().trim().min(1, "Nama item wajib diisi").max(200),
  post: z.string().trim().max(40).optional().nullable(),
  category: z.string().trim().max(40).optional().nullable(),
  quantity,
  unit: z.string().trim().min(1, "Satuan wajib diisi").max(20),
  unitPrice,
  allocation,
  accommodation: z.string().trim().max(120).optional().nullable(),
  otherAmount: z.number().min(0).optional().nullable(),
  itemStatus: z.string().trim().max(40).optional().nullable(),
  evidence: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

/**
 * Metadata dokumen cetak: nomor PDF, tanggal RM, batas invoice, dan blok
 * tanda tangan.
 */
export const cashAdvanceDocumentSchema = z.object({
  documentNumber: documentNumber.optional().nullable(),
  rmDate: dateOnly.optional().nullable(),
  invoiceDueDate: dateOnly.optional().nullable(),
  signerName: z.string().trim().max(120).optional().nullable(),
  signerTitle: z.string().trim().max(120).optional().nullable(),
  approverName: z.string().trim().max(120).optional().nullable(),
  approverTitle: z.string().trim().max(120).optional().nullable(),
  directorName: z.string().trim().max(120).optional().nullable(),
  directorTitle: z.string().trim().max(120).optional().nullable(),
  signPlace: z.string().trim().max(80).optional().nullable(),
  signatureDate: dateOnly.optional().nullable(),
});

export type CashAdvanceItemInput = z.infer<typeof cashAdvanceItemSchema>;
export type CashAdvanceDocumentInput = z.infer<typeof cashAdvanceDocumentSchema>;
