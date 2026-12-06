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
 *
 * Catatan format: `Prisma.Decimal.toString()` membuang nol di belakang koma,
 * jadi bentuk string yang tiba di frontend TIDAK seragam jumlah desimalnya —
 * `12500000.00` tersimpan sebagai `"12500000"`, sedangkan `1234.567` setelah
 * pembulatan uang menjadi `"1234.57"`. Karena itu angka-angka ini tidak boleh
 * diasumsikan selalu dua desimal dan tidak boleh di-slice sendiri; format
 * tampilan (pemisah ribuan, pembulatan tampilan) harus diurus frontend lewat
 * `formatRupiah` / `formatNumber` dari `@/lib/format`.
 */

import type { Tone } from "@/lib/projectDocs";

/**
 * Daftar status DBM yang sah, sama dengan isi enum backend `CashAdvanceStatus`.
 *
 * Dipakai sebagai sumber kebenaran: tipe status dan type guard diturunkan dari
 * daftar ini, supaya daftar status tidak ditulis ulang di beberapa tempat dan
 * tidak bisa melenceng dari enum backend.
 */
export const CASH_ADVANCE_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
] as const;

/** Status lifecycle DBM, sama dengan enum backend `CashAdvanceStatus`. */
export type CashAdvanceStatus = (typeof CASH_ADVANCE_STATUSES)[number];

/**
 * Pemeriksa apakah sebuah nilai adalah status DBM yang sah.
 *
 * Nilai status bisa datang dari luar (misalnya query URL pada halaman daftar),
 * sehingga sebelum dipakai sebagai filter harus diperiksa lebih dulu. Tanpa
 * ini, filter yang salah ketik akan diabaikan backend dan pemanggil justru
 * mengira hasilnya sudah terfilter.
 */
export function isCashAdvanceStatus(value: unknown): value is CashAdvanceStatus {
  return (
    typeof value === "string" &&
    (CASH_ADVANCE_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * Tipe yang menandai status DBM yang tidak dikenal.
 *
 * Sengaja tidak pernah berlaku untuk nilai apa pun, sehingga status yang
 * salah ketik ditolak pada saat build dengan pesan yang menyebut filter status
 * — bukan sekadar "tidak bisa diassign".
 */
export type StatusDbmTidakDikenal = {
  readonly __statusDbmTidakDikenal: "Status DBM ini tidak dikenal; pakai CashAdvanceStatus";
};

/**
 * Tipe filter status untuk client API DBM.
 *
 * Kalau `S` berupa status DBM yang sah, tipe ini menerima status tersebut.
 * Kalau `S` berupa `string` biasa (nilai yang datang dari query URL, yang
 * isinya tidak diketahui pengkompilasi saat kode ditulis), tipe ini tetap
 * menerima `string` — tetapi nilainya wajib diperiksa runtime lewat
 * `isCashAdvanceStatus` sebelum dipakai sebagai filter.
 *
 * Status yang bukan keduanya membuat tipe ini menjadi
 * `StatusDbmTidakDikenal`, sehingga pemanggilan dengan salah ketik gagal saat
 * build.
 */
export type CashAdvanceStatusFilter<S extends string> = S extends CashAdvanceStatus
  ? S
  : string extends S
    ? string
    : StatusDbmTidakDikenal;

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
 * Status penyesuaian DBM (koreksi nominal uang muka).
 *
 * Daftar ini adalah sumber kebenaran, sama seperti `CASH_ADVANCE_STATUSES`
 * di atas — tipe status dan type guard diturunkan dari daftar ini supaya
 * status tak bisa melenceng dari enum backend `CashAdvanceAdjustmentStatus`.
 */
export const CASH_ADVANCE_ADJUSTMENT_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
] as const;

/** Status lifecycle penyesuaian DBM. */
export type CashAdvanceAdjustmentStatus =
  (typeof CASH_ADVANCE_ADJUSTMENT_STATUSES)[number];

/**
 * Pemeriksa apakah sebuah nilai adalah status penyesuaian yang sah.
 *
 * Nilai status bisa datang dari luar (query URL), sehingga sebelum dipakai
 * sebagai filter harus diperiksa lebih dulu — tanpa ini filter yang salah
 * ketik akan diabaikan backend dan pemanggil menyangka hasilnya terfilter.
 */
export function isCashAdvanceAdjustmentStatus(
  value: unknown
): value is CashAdvanceAdjustmentStatus {
  return (
    typeof value === "string" &&
    (CASH_ADVANCE_ADJUSTMENT_STATUSES as readonly string[]).includes(value)
  );
}

/** Label status penyesuaian dalam Bahasa Indonesia. */
export const CASH_ADVANCE_ADJUSTMENT_STATUS_LABEL: Record<
  CashAdvanceAdjustmentStatus,
  string
> = {
  DRAFT: "Draf",
  SUBMITTED: "Menunggu atasan",
  APPROVED_INTERNAL: "Disetujui atasan",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
  CAIR: "Dicairkan",
};

/**
 * Warna badge status penyesuaian.
 *
 * `DRAFT` dan `CANCELLED` `neutral` (status akhir, tak perlu penekanan),
 * `SUBMITTED` `warning` (menunggu keputusan), `APPROVED_INTERNAL` `info`
 * (sudah disetujui tapi belum cair), `CAIR` `success`, `REJECTED` `danger`.
 */
export const CASH_ADVANCE_ADJUSTMENT_STATUS_TONE: Record<
  CashAdvanceAdjustmentStatus,
  Tone
> = {
  DRAFT: "neutral",
  SUBMITTED: "warning",
  APPROVED_INTERNAL: "info",
  REJECTED: "danger",
  CANCELLED: "neutral",
  CAIR: "success",
};

/**
 * Arah koreksi uang muka.
 *
 * `TAMBAH` berarti uang muka yang sebenarnya dicairkan lebih besar dari
 * yang dideklarasikan; `KURANG` berarti lebih kecil (ada pengembalian).
 * Tanda tidak pernah disimpan di angkanya — nominal `amount` selalu positif.
 */
export type AdjustmentDirection = "TAMBAH" | "KURANG";

/** Label arah koreksi untuk ditampilkan. */
export const ADJUSTMENT_DIRECTION_LABEL: Record<AdjustmentDirection, string> = {
  TAMBAH: "Tambah",
  KURANG: "Kurang",
};

/**
 * Satu dokumen penyesuaian DBM.
 *
 * Semua nominal dikirim sebagai string desimal, sama seperti DBM biasa.
 * `signedAmount` sudah dihitung server (bertanda) supaya frontend tak perlu
 * menghitung ulang arahnya.
 */
export interface CashAdvanceAdjustment {
  id: string;
  number: string;
  cashAdvanceId: string;
  rabId: string;
  direction: AdjustmentDirection;
  /** Nominal koreksi — selalu positif, string desimal. */
  amount: string;
  /** Nominal bertanda — sudah dihitung server. */
  signedAmount: string;
  reason: string;
  status: CashAdvanceAdjustmentStatus;
  requestDate: string;
  disbursedAt: string | null;
  transferRef: string | null;
  notes: string | null;
  requestedById: string;
  requestedByName: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  createdAt: string;
  /** Nomor DBM induknya — untuk ditampilkan pada papan penyesuaian. */
  cashAdvanceNumber: string | null;
}

/**
 * Penyesuaian `CAIR` yang belum ada termin terbit sesudah pencairannya.
 *
 * Keberadaannya berarti selisih koreksi belum dipikul termin mana pun —
 * total tagihan ke klien belum sama dengan nilai pekerjaan.
 */
export interface PendingCashAdvanceAdjustment {
  id: string;
  number: string;
  amount: string;
  signedAmount: string;
  direction: AdjustmentDirection;
  cashAdvanceId: string;
  disbursedAt: string | null;
}

/**
 * Satu baris rincian item ration pada DBM.
 *
 * Semua angka (jumlah, harga satuan, total) dikirim dari backend sebagai
 * string, bukan `number` — presisi rupiah, sama seperti nominal DBM di atas.
 */
export interface CashAdvanceItem {
  id: string;
  /** Nomor urut baris pada dokumen (kolom NO). */
  order: number;
  /** Tanggal pemakaian item (YYYY-MM-DD), null bila kosong. */
  itemDate: string | null;
  /** Nama item. */
  description: string;
  /** Kode pos biaya. */
  post: string | null;
  /** Kategori: PROJECT / INTERNAL / UP / EXTERNAL. */
  category: string | null;
  /** Jumlah — boleh pecah, misalnya 1,5. */
  quantity: string;
  /** Satuan. */
  unit: string;
  /** Harga satuan rupiah. */
  unitPrice: string;
  /** Total baris = jumlah × harga satuan, dihitung server. */
  total: string;
  /** Alokasi: "SITE" atau "OFFICE", null bila belum ditentukan. */
  allocation: "SITE" | "OFFICE" | null;
  /** Catatan akomodasi — terpisah dari alokasi. */
  accommodation: string | null;
  /** Nominal lain (kolom OTHER). */
  otherAmount: string | null;
  /** Status item di luar alokasi. */
  itemStatus: string | null;
  /** Nomor nota bukti. */
  evidence: string | null;
  /** Catatan bebas. */
  note: string | null;
}

/**
 * Satu baris anggaran per lokasi (SITE / OFFICE) pada tabel budget dokumen
 * cetak DBM.
 *
 * Seluruh field boleh null — sel kosong dicetak "Rp -" pada dokumen, bukan
 * "Rp 0". Jadi `null` berarti "tak diisi", dan `""` tak pernah muncul.
 */
export interface CashAdvanceBudgetEntry {
  /** Tanggal delivery (YYYY-MM-DD). */
  deliveryDate: string | null;
  /** Nomor SBM. */
  sbmNumber: string | null;
  /** Kategori (mis. PROJECT). */
  category: string | null;
  /** Nama proyek / kategori proyek. */
  project: string | null;
  /** Jumlah. */
  qty: string | null;
  /** Satuan. */
  satuan: string | null;
  /** Kolom NILAI, string desimal. */
  nilai: string | null;
  /** Kolom TAMBAHAN CA, string desimal. */
  tambahanCa: string | null;
  /** Kolom TOTAL MATERIAL, string desimal. */
  totalMaterial: string | null;
  /** Kolom TOTAL MATERIAL + DELIVERY, string desimal. */
  totalMaterialDelivery: string | null;
  /** Kolom APPROVED, string desimal. */
  approved: string | null;
  /** Catatan bebas pada baris. */
  keterangan: string | null;
}

/**
 * Tabel anggaran per lokasi pada dokumen cetak.
 *
 * Selalu punya kedua kunci (SITE dan OFFICE); lokasi yang kosong bernilai
 * `null` — bukan objek kosong — supaya frontend bisa membedakan "baris ini
 * belum diisi" dari "baris ini diisi tapi kolomnya kosong".
 */
export interface CashAdvanceBudgetEntries {
  SITE: CashAdvanceBudgetEntry | null;
  OFFICE: CashAdvanceBudgetEntry | null;
}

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
  /**
   * Persentase DBM terhadap nilai kontrak, string desimal.
   *
   * Ini **catatan turunan**, bukan input: dokumen acuan yang dipakai lapangan
   * menyebut nominal rupiah mutlak dan tak memuat persentase sama sekali,
   * jadi server yang menurunkannya dari nominal ÷ nilai kontrak. Nilainya
   * bisa `null` kalau nilai kontraknya nol, sehingga persentasenya tak bisa
   * dihitung.
   *
   * Jumlah desimalnya tidak seragam — `Prisma.Decimal.toString()` membuang nol
   * di belakang koma, sehingga `10.5000` menjadi `"10.5"`. Persentase
   * ditampilkan lewat `formatNumber`.
   */
  percent: string | null;
  /**
   * Nominal DBM dalam rupiah, string desimal.
   *
   * Contoh: `"12500000"` (bukan `"12500000.00"`) — `Prisma.Decimal.toString()`
   * membuang nol di belakang koma. Nilai uang bulat dapat tampil tanpa desimal
   * sama sekali, jadi format tampilan (pemisah ribuan) harus diurus frontend
   * lewat `formatRupiah`, bukan dengan menambahkan desimal secara manual.
   */
  amount: string;
  /**
   * Offset efektif DBM: nominal DBM ditambah penyesuaian yang mengikat.
   *
   * Ini angka yang benar-benar memotong termin — bukan `amount`. Dihitung
   * di backend supaya angka yang tampil dan angka yang memotong termin
   * dijamin sama. Penyesuaian yang dihitung di sini adalah yang sudah
   * mengikat (`APPROVED_INTERNAL` dan `CAIR`), sama dengan batas bawah
   * per-DBM.
   */
  effectiveAmount: string;
  /**
   * Nilai kontrak acuan saat DBM dibuat, string desimal.
   *
   * Contoh: `"1500000000"`. Seperti `amount`, jumlah desimalnya tidak
   * seragam dan tampilan harus lewat `formatRupiah`.
   */
  contractValue: string;
  /**
   * Tanggal pengajuan (YYYY-MM-DD).
   *
   * Bertipe `string` (bukan `string | null`) karena kolom `requestDate` pada
   * model `CashAdvance` di Prisma bersifat wajib (`DateTime`, bukan
   * `DateTime?`), jadi nilainya selalu ada di basis data. Perhatikan bahwa
   * serializer backend menulis `row.requestDate ? isoDate(...) : null` —
   * cabang `null` di sana hanya jinak untuk baris mock/partial dan tidak bisa
   * terjadi untuk kolom wajib ini. Kalau suatu saat kolomnya dibuat nullable,
   * tipe ini harus ikut berubah menjadi `string | null` (dan pemanggilnya
   * harus menangani nilai kosong).
   */
  requestDate: string;
  /** Tanggal pencairan (YYYY-MM-DD), null bila belum dicairkan. */
  disbursedAt: string | null;
  /** Nomor bukti transfer, null bila belum/cair tanpa referensi. */
  transferRef: string | null;
  status: CashAdvanceStatus;
  notes: string | null;
  /**
   * Id user pengaju DBM.
   *
   * Backend menolak pengubahan DBM milik orang lain (kecuali Admin), jadi
   * peramban butuh id ini untuk menentukan apakah tombol aksi milik dokumen
   * sendiri boleh ditampilkan — tanpa itu, tombol yang pasti ditolak 403 pun
   * tetap muncul.
   */
  requestedById: string;
  requestedByName: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  createdAt: string;
  /**
   * Nomor pada dokumen cetak (contoh: `001/DBM/SNT-RSP-PP`).
   *
   * Berbeda dari `number` yang dipakai sistem (`DBM/001/XII/2026`). Keduanya
   * ditampilkan berdampingan pada PDF.
   */
  documentNumber: string | null;
  /** Tanggal RM pada header dokumen cetak (YYYY-MM-DD). */
  rmDate: string | null;
  /** Batas akhir tagihan invoice (YYYY-MM-DD). */
  invoiceDueDate: string | null;
  /** Nama & jabatan penanda tangan kolom kiri. */
  signerName: string | null;
  signerTitle: string | null;
  /** Nama & jabatan penanda tangan kolom tengah. */
  approverName: string | null;
  approverTitle: string | null;
  /** Nama & jabatan penanda tangan kolom kanan. */
  directorName: string | null;
  directorTitle: string | null;
  /** Kota pada blok tanda tangan. */
  signPlace: string | null;
  /** Tanggal pada blok tanda tangan (YYYY-MM-DD). */
  signatureDate: string | null;
  /** Tabel anggaran per lokasi untuk tabel budget dokumen cetak. */
  budgetEntries: CashAdvanceBudgetEntries;
  /** Rincian item ration, urut menurut nomor baris. */
  items: CashAdvanceItem[];
}
