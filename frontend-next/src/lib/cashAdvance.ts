/**
 * Tipe murni untuk Deklarasi Cash Advance (DBM / uang muka).
 *
 * Berkas ini TIDAK boleh mengimpor `server-only` karena akan dipakai juga oleh
 * Client Component (misalnya panel badge status di tabel daftar DBM). Pola
 * yang sama sudah dipakai `src/lib/projectDocs.ts`.
 *
 * Catatan presisi: semua angka uang dan persentase datang dari backend dalam
 * bentuk STRING (hasil `Prisma.Decimal.toString()`), bukan `number`. Kalau
 * diubah jadi number, nilai rupiah bertingkat miliar bisa kehilangan
 * presisi desimalnya saat di-JSON-kan.
 */

import type { Tone } from "@/lib/projectDocs";

/** Status lifecycle DBM, sama dengan enum backend `CashAdvanceStatus`. */
export type CashAdvanceStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "APPROVED_INTERNAL"
  | "REJECTED"
  | "CANCELLED"
  | "CAIR";

/** Label status DBM dalam Bahasa Indonesia untuk ditampilkan ke pengguna. */
export const CASH_ADVANCE_STATUS_LABEL: Record<CashAdvanceStatus, string> = {
  DRAFT: "Draf",
  SUBMITTED: "Menunggu atasan",
  APPROVED_INTERNAL: "Disetujui atasan",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
  CAIR: "Dicairkan",
};

/**
 * Warna badge status DBM.
 *
 * `DRAFT` dan `CANCELLED` memakai `neutral` karena keduanya status akhir yang
 * tidak perlu penekanan; `SUBMITTED` `warning` (menunggu keputusan),
 * `APPROVED_INTERNAL` `info` (sudah disetujui tapi belum cair),
 * `CAIR` `success`, `REJECTED` `danger`.
 */
export const CASH_ADVANCE_STATUS_TONE: Record<CashAdvanceStatus, Tone> = {
  DRAFT: "neutral",
  SUBMITTED: "warning",
  APPROVED_INTERNAL: "info",
  REJECTED: "danger",
  CANCELLED: "neutral",
  CAIR: "success",
};

/**
 * Satu baris DBM beserta ringkasan RAB induknya.
 *
 * Semua field uang/persen (`percent`, `amount`, `contractValue`) bertipe
 * string. Tanggal `requestDate` dan `disbursedAt` dikirim sebagai tanggal
 * tanpa jam (`YYYY-MM-DD`), sedangkan `reviewedAt`, `submittedAt`, dan
 * `createdAt` sebagai timestamp ISO lengkap.
 */
export interface CashAdvance {
  id: string;
  number: string;
  rabId: string;
  rab: {
    id: string;
    number: string;
    title: string;
    clientName: string | null;
  };
  /** Persentase DBM terhadap nilai kontrak, string desimal (mis. "10.5"). */
  percent: string;
  /** Nominal DBM dalam rupiah, string (mis. "12500000.00"). */
  amount: string;
  /** Nilai kontrak acuan saat DBM dibuat, string. */
  contractValue: string;
  /** Tanggal pengajuan (YYYY-MM-DD). */
  requestDate: string;
  /** Tanggal pencairan (YYYY-MM-DD), null bila belum dicairkan. */
  disbursedAt: string | null;
  /** Nomor bukti transfer, null bila belum/cair tanpa referensi. */
  transferRef: string | null;
  status: CashAdvanceStatus;
  notes: string | null;
  requestedByName: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  createdAt: string;
}
