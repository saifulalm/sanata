/**
 * Client API untuk daftar AHSP.
 *
 * Dipakai RAB editor: ketika user memilih daerah acuan harga, daftar AHSP
 * harus dihitung ulang memakai harga bahan daerah tersebut. Kalau tidak,
 * dropdown masih menampilkan harga master sementara RAB disimpan memakai
 * harga daerah — angka yang dilihat user tidak sama dengan yang tersimpan.
 *
 * Memakai `adminApi.client` (bukan `adminApi`) karena ini dipanggil dari
 * Client Component. `adminApi` membaca cookie lewat `cookies()` yang hanya
 * tersedia di Server Component.
 */

import { adminFetch } from "@/lib/adminApi.client";
import type { Ahsp } from "@/lib/estimation";
import type { PaginatedMeta } from "@/lib/api";

/**
 * Ambil seluruh AHSP aktif, dihitung untuk satu daerah acuan.
 *
 * `regionId` kosong = harga master (perilaku lama).
 */
export async function getAhspOptionsForRegion(regionId?: string | null): Promise<Ahsp[]> {
  const items: Ahsp[] = [];
  let page = 1;
  const regionQuery = regionId ? `&regionId=${encodeURIComponent(regionId)}` : "";

  while (true) {
    const res = await adminFetch<{ data: Ahsp[]; meta: PaginatedMeta }>(
      `/ahsp?page=${page}&pageSize=100&isActive=true${regionQuery}`
    );
    items.push(...res.data);
    if (page >= res.meta.totalPages) break;
    page += 1;
  }

  return items;
}
