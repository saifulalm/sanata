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
import type { CashAdvance } from "@/lib/cashAdvance";
import type { PaginatedMeta } from "@/lib/api";

/** Jumlah baris per halaman, sama dengan default modul dokumen proyek. */
const PAGE_SIZE = "15";

/**
 * Daftar DBM dengan filter dan paginasi.
 *
 * Filter opsional (`rabId`, `status`, `search`) hanya dikirim kalau ada
 * isinya supaya backend tidak perlu membedakan "filter kosong" dan
 * "filter tidak diberikan".
 */
export async function getCashAdvances(params: {
  page?: number;
  rabId?: string;
  status?: string;
  search?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: PAGE_SIZE,
    ...(params.rabId ? { rabId: params.rabId } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  return adminFetch<{ data: CashAdvance[]; meta: PaginatedMeta }>(`/cash-advances?${qs.toString()}`);
}

/** Detail satu DBM. */
export async function getCashAdvanceById(id: string) {
  const res = await adminFetch<{ data: CashAdvance }>(`/cash-advances/${id}`);
  return res.data;
}
