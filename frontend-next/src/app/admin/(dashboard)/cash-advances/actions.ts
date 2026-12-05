"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";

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

/** Isi formulir DBM: persentase, tanggal pengajuan, dan catatan. */
export interface CashAdvancePayload {
  percent: number;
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
 * Nominal TIDAK ikut dikirim: backend menghitung ulang dari nilai kontrak
 * RAB dan persentase yang diberikan, supaya angka yang menentukan besaran
 * uang keluar tidak pernah datang dari peramban.
 */
export async function createCashAdvanceAction(payload: {
  rabId: string;
  percent: number;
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
