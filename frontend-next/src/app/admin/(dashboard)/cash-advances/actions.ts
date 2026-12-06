"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type { CashAdvanceItem } from "@/lib/cashAdvance";

/**
 * Server action untuk dokumen DBM (Deklarasi Cash Advance / uang muka).
 *
 * Semuanya mengembalikan `Result` alih-alih melempar: aliran DBM sering
 * ditolak karena aturan tahap — draf yang belum dikirim tidak boleh
 * disetujui, DBM yang sudah dicairkan tidak boleh dibatalkan — dan pesan
 * dari server itulah yang paling berguna bagi pemakai. Melemparnya hanya
 * akan memunculkan layar galat yang kehilangan seluruh isian yang sudah
 * diketik.
 */
type Result = { ok: boolean; message?: string };

function fail(err: unknown, fallback: string): Result {
  return { ok: false, message: err instanceof AdminApiError ? err.message : fallback };
}

/** Bentuk data DBM yang dikembalikan backend. */
interface CashAdvanceResponse {
  id: string;
  rabId: string;
}

/**
 * Segarkan seluruh halaman yang menampilkan DBM.
 *
 * Papan global dan papan per-proyek saling memengaruhi: keputusan atas satu
 * DBM mengubah angka ringkasan di halaman proyek, dan sebaliknya DBM baru
 * di proyek mana pun mengubah hitungan global. Karena itu keduanya selalu
 * disegarkan bersama, dan `rabId` dipakai untuk menutup papan per-proyek
 * tertentu.
 */
function revalidateCashAdvance(rabId?: string) {
  revalidatePath("/admin/cash-advances");
  if (rabId) {
    revalidatePath(`/admin/rab/${rabId}/cash-advances`);
  }
}

/**
 * Isi formulir DBM: nominal rupiah, tanggal pengajuan, dan catatan.
 *
 * `amount` adalah nominal mutlak — dokumen acuan yang dipakai lapangan tak
 * memuat persentase sama sekali. Persentase diturunkan server dari nominal ÷
 * nilai kontrak, jadi tak pernah ikut dikirim dari peramban.
 */
export interface CashAdvancePayload {
  amount: number;
  requestDate: string;
  notes: string | null;
}

/** Isi pencairan DBM: tanggal transfer keluar dan nomor buktinya. */
export interface CashAdvanceDisbursementPayload {
  disbursedAt: string;
  transferRef: string;
}

/**
 * Buat DBM baru (draf).
 *
 * Nominal ikut dikirim, karena dokumen acuan yang dipakai lapangan menyebut
 * nominal rupiah mutlak dan tak memuat persentase. Yang menjaga besaran
 * uang tak melampaui nilai kontrak adalah batas jumlah DBM per proyek di
 * sisi server.
 */
export async function createCashAdvanceAction(payload: {
  rabId: string;
  amount: number;
  requestDate: string;
  notes: string | null;
}): Promise<Result> {
  try {
    const created = await adminFetch<{ data: CashAdvanceResponse }>("/cash-advances", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance(created.data?.rabId ?? payload.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan DBM");
  }
}

/** Sunting DBM yang masih boleh diubah (draf atau yang ditolak). */
export async function updateCashAdvanceAction(
  id: string,
  payload: CashAdvancePayload
): Promise<Result> {
  try {
    const updated = await adminFetch<{ data: CashAdvanceResponse }>(`/cash-advances/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance(updated.data?.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan perubahan DBM");
  }
}

/** Kirim DBM ke atasan untuk diperiksa. */
export async function submitCashAdvanceAction(id: string): Promise<Result> {
  try {
    const res = await adminFetch<{ data: CashAdvanceResponse }>(`/cash-advances/${id}/submit`, {
      method: "POST",
    });
    revalidateCashAdvance(res.data?.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal mengirim DBM");
  }
}

/** Keputusan atasan atas DBM: setujui atau tolak. */
export async function reviewCashAdvanceAction(
  id: string,
  decision: "APPROVED" | "REJECTED",
  note: string | null
): Promise<Result> {
  try {
    const res = await adminFetch<{ data: CashAdvanceResponse }>(`/cash-advances/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    });
    revalidateCashAdvance(res.data?.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan keputusan DBM");
  }
}

/** Catat pencairan DBM (transfer keluar). */
export async function disburseCashAdvanceAction(
  id: string,
  payload: CashAdvanceDisbursementPayload
): Promise<Result> {
  try {
    const res = await adminFetch<{ data: CashAdvanceResponse }>(`/cash-advances/${id}/disburse`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance(res.data?.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal mencatat pencairan DBM");
  }
}

/** Batalkan DBM. */
export async function cancelCashAdvanceAction(id: string): Promise<Result> {
  try {
    const res = await adminFetch<{ data: CashAdvanceResponse }>(`/cash-advances/${id}/cancel`, {
      method: "POST",
    });
    revalidateCashAdvance(res.data?.rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal membatalkan DBM");
  }
}

/**
 * Hapus DBM yang masih draf.
 *
 * Response `DELETE` dari backend tidak memuat `rabId` (isi data kosong),
 * sehingga papan per-proyek tak bisa disegarkan dari sisi server. Karena itu
 * `rabId` diteruskan dari pemanggil — papan sudah tahu induk RAB dokumennya.
 */
export async function deleteCashAdvanceAction(id: string, rabId?: string): Promise<Result> {
  try {
    await adminFetch(`/cash-advances/${id}`, { method: "DELETE" });
    revalidateCashAdvance(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus DBM");
  }
}

/**
 * Isi satu baris rincian item ration.
 *
 * `total` TIDAK ikut dikirim: backend menghitung ulang dari jumlah × harga
 * satuan, supaya angka yang menentukan besaran uang tercatat tidak pernah
 * datang dari peramban.
 */
export interface CashAdvanceItemPayload {
  itemDate: string | null;
  description: string;
  post: string | null;
  category: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  allocation: "SITE" | "OFFICE" | null;
  accommodation: string | null;
  otherAmount: number | null;
  itemStatus: string | null;
  evidence: string | null;
  note: string | null;
}

/**
 * Hasil aksi item.
 *
 * `item` mengembalikan baris yang benar-benar tersimpan di server (termasuk
 * `total` hasil hitungan server), supaya antarmuka bisa langsung
 * memperbarui tabel dan ringkasan tanpa menunggu render ulang halaman.
 */
export interface CashAdvanceItemResult extends Result {
  item?: CashAdvanceItem;
}

/** Tambah satu baris rincian item. */
export async function createCashAdvanceItemAction(
  cashAdvanceId: string,
  payload: CashAdvanceItemPayload
): Promise<CashAdvanceItemResult> {
  try {
    const res = await adminFetch<{ data: CashAdvanceItem }>(`/cash-advances/${cashAdvanceId}/items`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance();
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan rincian item");
  }
}

/** Sunting satu baris rincian item. */
export async function updateCashAdvanceItemAction(
  cashAdvanceId: string,
  itemId: string,
  payload: CashAdvanceItemPayload
): Promise<CashAdvanceItemResult> {
  try {
    const res = await adminFetch<{ data: CashAdvanceItem }>(`/cash-advances/${cashAdvanceId}/items/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance();
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan perubahan rincian item");
  }
}

/** Hapus satu baris rincian item. */
export async function deleteCashAdvanceItemAction(
  cashAdvanceId: string,
  itemId: string
): Promise<Result> {
  try {
    await adminFetch(`/cash-advances/${cashAdvanceId}/items/${itemId}`, { method: "DELETE" });
    revalidateCashAdvance();
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus rincian item");
  }
}

/**
 * Isi metadata dokumen cetak: nomor PDF, tanggal RM, batas invoice, dan blok
 * tanda tangan.
 *
 * Tabel anggaran per lokasi ikut dalam payload yang sama, karena keduanya
 * bagian dari satu dokumen: isian setengah jadi tak menghasilkan PDF yang
 * bisa dibaca.
 */
export interface CashAdvanceDocumentPayload {
  documentNumber: string | null;
  rmDate: string | null;
  invoiceDueDate: string | null;
  signerName: string | null;
  signerTitle: string | null;
  approverName: string | null;
  approverTitle: string | null;
  directorName: string | null;
  directorTitle: string | null;
  signPlace: string | null;
  signatureDate: string | null;
  /** Tabel anggaran per lokasi; `undefined` berarti "tak diubah". */
  budgetEntries?: {
    SITE: CashAdvanceBudgetEntryInput | null;
    OFFICE: CashAdvanceBudgetEntryInput | null;
  };
}

/**
 * Isi satu baris anggaran per lokasi.
 *
 * Semua field opsional; yang kosong berarti sel tak terisi dan dicetak
 * "Rp -" pada dokumen.
 */
export interface CashAdvanceBudgetEntryInput {
  deliveryDate?: string | null;
  sbmNumber?: string | null;
  category?: string | null;
  project?: string | null;
  qty?: string | null;
  satuan?: string | null;
  nilai?: number | null;
  tambahanCa?: number | null;
  totalMaterial?: number | null;
  totalMaterialDelivery?: number | null;
  approved?: number | null;
  keterangan?: string | null;
}

/** Simpan metadata dokumen cetak. */
export async function updateCashAdvanceDocumentAction(
  cashAdvanceId: string,
  payload: CashAdvanceDocumentPayload
): Promise<Result> {
  try {
    await adminFetch(`/cash-advances/${cashAdvanceId}/document`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    revalidateCashAdvance();
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan metadata dokumen cetak");
  }
}

/**
 * Simpan tabel anggaran per lokasi (SITE / OFFICE).
 *
 * Dipisah dari metadata cetak karena isinya bentuknya berbeda: metadata
 * adalah daftar isian pendek, sedangkan tabel anggaran punya struktur kolom
 * yang harus ikut utuh saat dikirim. Endpoint-nya tetap sama, tapi payload
 * yang dikirim hanya berisi `budgetEntries` — field lain tak ikut supaya
 * tak ada isian yang terhapus tanpa sengaja.
 */
export async function updateCashAdvanceBudgetAction(
  cashAdvanceId: string,
  budgetEntries: {
    SITE: CashAdvanceBudgetEntryInput | null;
    OFFICE: CashAdvanceBudgetEntryInput | null;
  }
): Promise<Result> {
  try {
    await adminFetch(`/cash-advances/${cashAdvanceId}/document`, {
      method: "PUT",
      body: JSON.stringify({ budgetEntries }),
    });
    revalidateCashAdvance();
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan tabel anggaran");
  }
}
