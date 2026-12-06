/**
 * Client API sisi server untuk Deklarasi Cash Advance (DBM).
 *
 * Modul ini `server-only`: pemanggilannya selalu lewat `adminFetch` yang
 * membaca cookie sesi admin, jadi modul tidak boleh ikut ter-bundle ke
 * browser. Tipe domain-nya sendiri tetap dipisah ke `@/lib/cashAdvance`
 * (tipe murni) supaya Client Component boleh mengimpor label dan tone badge.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import {
  isCashAdvanceAdjustmentStatus,
  isCashAdvanceStatus,
  type CashAdvance,
  type CashAdvanceAdjustment,
  type CashAdvanceAdjustmentStatus,
  type CashAdvanceStatus,
  type CashAdvanceStatusFilter,
  type PendingCashAdvanceAdjustment,
} from "@/lib/cashAdvance";
import type { PaginatedMeta } from "@/lib/api";

/** Jumlah baris per halaman, sama dengan default modul dokumen proyek. */
const PAGE_SIZE = "15";

/**
 * Daftar DBM dengan filter dan paginasi.
 *
 * Filter opsional (`rabId`, `status`, `search`) hanya dikirim kalau ada
 * isinya supaya backend tidak perlu membedakan "filter kosong" dan
 * "filter tidak diberikan".
 *
 * Filter `status` sengaja tidak memakai `string` bebas: filter yang salah
 * ketik akan diabaikan backend, jadi pemanggil menyangka daftar sudah
 * terfilter padahal yang tampil semua DBM. Karena itu:
 *
 * - Status yang ditulis sebagai literal kompilasi hanya bisa berupa status DBM
 *   yang sah — salah ketik seperti `"SUBMITED"` gagal saat build.
 * - Status yang datang dari luar (misalnya query URL) bertipe `string` dan
 *   wajib diperiksa runtime; nilai yang tidak dikenal dibuang di sini, bukan
 *   diteruskan ke backend.
 *
 * `S` membuat tipe parameter mengikuti bentuk nilai yang dikirim pemanggil:
 * literal dijaga ketat, string dinamis tetap diterima tetapi diverifikasi
 * lebih dulu.
 */
export async function getCashAdvances<S extends string = CashAdvanceStatus>(params: {
  page?: number;
  rabId?: string;
  status?: CashAdvanceStatusFilter<S>;
  search?: string;
}) {
  // Status dari luar tidak bisa dipercaya apa adanya, jadi disaring dulu.
  const status = isCashAdvanceStatus(params.status) ? params.status : undefined;
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: PAGE_SIZE,
    ...(params.rabId ? { rabId: params.rabId } : {}),
    ...(status ? { status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  return adminFetch<{ data: CashAdvance[]; meta: PaginatedMeta }>(`/cash-advances?${qs.toString()}`);
}

/** Detail satu DBM. */
export async function getCashAdvanceById(id: string) {
  const res = await adminFetch<{ data: CashAdvance }>(`/cash-advances/${id}`);
  return res.data;
}

/**
 * Daftar penyesuaian satu DBM.
 *
 * Penyesuaian menempel pada DBM induknya, jadi daftar ini diambil per DBM
 * dan bukan per proyek — motherboard per-proyek menyatukan seluruh
 * penyesuaian dari semua DBM di dalamnya.
 */
export async function getAdjustmentsByCashAdvance(cashAdvanceId: string) {
  const res = await adminFetch<{ data: CashAdvanceAdjustment[]; meta: PaginatedMeta }>(
    `/cash-advances/${cashAdvanceId}/adjustments?pageSize=100`
  );
  return res.data;
}

/**
 * Daftar penyesuaian lintas proyek — kotak masuk atasan.
 *
 * Filter `status` yang datang dari luar wajib diperiksa dulu: status yang
 * tak dikenal akan diabaikan backend, dan pemanggil menyangka daftarnya
 * sudah terfilter padahal yang tampil semua dokumen.
 */
export async function getAdjustments(params: {
  page?: number;
  pageSize?: number;
  rabId?: string;
  cashAdvanceId?: string;
  status?: string;
  search?: string;
}) {
  const status = isCashAdvanceAdjustmentStatus(params.status)
    ? params.status
    : undefined;
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: String(params.pageSize ?? PAGE_SIZE),
    ...(params.rabId ? { rabId: params.rabId } : {}),
    ...(params.cashAdvanceId ? { cashAdvanceId: params.cashAdvanceId } : {}),
    ...(status ? { status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  return adminFetch<{ data: CashAdvanceAdjustment[]; meta: PaginatedMeta }>(
    `/cash-advances/adjustments?${qs.toString()}`
  );
}

/** Detail satu penyesuaian. */
export async function getAdjustmentById(id: string) {
  const res = await adminFetch<{ data: CashAdvanceAdjustment }>(
    `/cash-advances/adjustments/${id}`
  );
  return res.data;
}

/**
 * Penyesuaian `CAIR` yang belum ada termin terbit sesudah pencairannya.
 *
 * Ini yang jadi dasar peringatan di panel proyek: selisih koreksi yang
 * belum dipikul termin mana pun berarti total tagihan ke klien belum sama
 * dengan nilai pekerjaan.
 */
export async function getPendingAdjustments(rabId: string) {
  const res = await adminFetch<{ data: PendingCashAdvanceAdjustment[] }>(
    `/cash-advances/pending-adjustments?rabId=${encodeURIComponent(rabId)}`
  );
  return res.data;
}

/** Status penyesuaian yang sah — dipakai penyaringan di halaman global. */
export type { CashAdvanceAdjustmentStatus };
