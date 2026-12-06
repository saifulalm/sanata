import { z } from "zod";

/**
 * Validasi untuk dokumen DBM (Deklarasi Cash Advance / uang muka).
 *
 * Catatan penting: skema ini **tidak** punya field `percent`. Dokumen acuan
 * yang dipakai lapangan menyebut nominal dalam rupiah absolut — "Rp 754.000"
 * — dan tak memuat persentase sama sekali di header, tabel budget, maupun
 * blok RECAP. Jadi yang menentukan besaran uang muka adalah nominal yang
 * diketik pemohon, bukan persentase terhadap nilai kontrak.
 *
 * Konsekuensi dari perubahan ini harus dipahami, bukan sekadar diterima:
 * dengan nominal berasal dari klien, angka yang menentukan besaran uang
 * keluar datang dari peramban. Penjaga yang tersisa adalah **batas jumlah
 * DBM per proyek** — total DBM pada satu proyek tak boleh melebihi nilai
 * kontrak RAB — dan pemeriksaan itu dijalankan di service, di dalam
 * transaksi yang mengunci baris RAB proyek (lihat `cashAdvance.service.ts`).
 * Batas itu sudah ada sebelum perubahan ini dan tidak dikurangi olehnya.
 *
 * Persentase tetap dihitung server dari nominal ÷ nilai kontrak, tapi ia
 * hanya **catatan turunan** untuk laporan — tak pernah menentukan nominal.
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

/**
 * Nominal uang muka dalam rupiah.
 *
 * Harus lebih besar dari nol: uang muka nol bukan uang muka, dan dokumen
 * yang demikian hanya menambah beban administrasi tanpa ada uang yang
 * bergerak.
 *
 * Batas atas nominal (tidak melebihi nilai kontrak) tak bisa diperiksa di
 * sini karena memerlukan nilai kontrak dari database — itu urusan service.
 */
const amount = z
  .number()
  .positive("Nominal DBM harus lebih besar dari nol")
  .refine((v) => Number.isFinite(v), "Nominal DBM harus berupa angka");

/** Catatan bebas pada DBM. */
const notes = z.string().max(2000).optional().nullable();

export const cashAdvanceSchema = z
  .object({
    rabId: z.string().min(1),
    amount,
    requestDate: dateOnly,
    notes,
  })
  // `strict()` menahan field asing, terutama `percent`: kalau tidak, Zod
  // membuangnya diam-diam dan pemohon tetap mengira ada isian persentase
  // yang tak pernah dipakai — persis ilusi kendali yang membuat orang
  // mengira nominalnya dihitung server.
  .strict();

export const cashAdvanceUpdateSchema = z
  .object({
    amount,
    requestDate: dateOnly,
    notes,
  })
  .strict();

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
