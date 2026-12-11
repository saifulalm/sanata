/**
 * Layanan metrik "search share" untuk `SocialPost`.
 *
 * LATAR BELAKANG BISNIS
 * Tim ingin tahu berapa persen tayangan post yang datang dari pencarian.
 * Sumber angkanya adalah analytics native platform (Search Console/Insights),
 * yang diisi MANUAL oleh admin — modul opensource tidak punya akses andal
 * ke API Search tersebut.
 *
 * ATURAN PENTING
 * 1. Total views SELALU memakai kolom `viewCount` yang sudah ada. Tidak ada
 *    kolom `totalViews` baru di database; API hanya mengekspos alias
 *    `totalViews` supaya nama kolom internal tidak bocor ke klien.
 * 2. `searchShare` SELALU dihitung di server dari `searchViews` vs
 *    `viewCount`. Nilai kiriman klien tidak pernah dipercaya.
 * 3. Hanya post milik Sanata sendiri (`raw.publishedBy === "sanata-panel"`)
 *    yang boleh diberi metrik internal. Post hasil scraping pihak lain hanya
 *    dianalisis, tidak boleh diukur lewat endpoint ini.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";

/** Penanda post yang dipublikasikan lewat panel Sanata sendiri. */
export const SANATA_PUBLISHER_MARKER = "sanata-panel";

/** Batas jumlah kueri yang disimpan per post. */
const MAX_SEARCH_QUERIES = 50;

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Data metrik yang boleh dikirim admin. */
export interface SocialPostMetricsInput {
  /** Views yang berasal dari pencarian. */
  searchViews?: number | null;
  /** Total views — ALIAS dari kolom `viewCount`. */
  totalViews?: number | null;
  /** Daftar kueri yang membawa traffic pencarian. */
  searchQueries?: string[] | null;
}

/** Bentuk metrik yang dikirim balik ke klien. */
export interface SocialPostMetricsView {
  postId: string;
  searchViews: number | null;
  /** Alias dari `viewCount` — tidak ada kolom terpisah. */
  totalViews: number | null;
  searchQueries: string[] | null;
  /** Persentase 0–100, selalu hasil kalkulasi server. */
  searchShare: number | null;
  /** Penjelasan keterbatasan platform, null bila tidak ada. */
  limitation: string | null;
}

/** Baris `SocialPost` yang dipakai modul ini. */
type PostRow = {
  id: string;
  platform: string;
  viewCount: number | null;
  searchViews: number | null;
  searchQueries: unknown;
  searchShare: number | null;
  raw: unknown;
};

/* -------------------------------------------------------------------------
 * Helper
 * ---------------------------------------------------------------------- */

/**
 * Memeriksa apakah post dipublikasikan oleh panel Sanata sendiri.
 *
 * Marker disimpan pada kolom `raw` (JSON) saat publish, jadi post hasil
 * scraping pihak lain tidak punya marker ini.
 */
export function isOwnedBySanata(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const record = raw as Record<string, unknown>;
  return record.publishedBy === SANATA_PUBLISHER_MARKER;
}

/**
 * Memvalidasi bahwa sebuah nilai metrik berupa bilangan bulat non-negatif.
 *
 * Nilai negatif, pecahan, atau bukan angka ditolak karena hasil bagi
 *(search/total) jadi tidak bermakna.
 */
function assertValidMetric(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw ApiError.badRequest(`${label} harus berupa bilangan bulat non-negatif.`);
  }
}

/**
 * Menghitung persentase search views terhadap total views.
 *
 * - `totalViews` null ⇒ hasilnya null (belum ada dasar hitung).
 * - `totalViews` nol ⇒ hanya sah bila `searchViews` juga nol, dan hasilnya
 *   tetap null karena tidak ada percentage yang berarti.
 * - `searchViews` melebihi `totalViews` ⇒ ditolak, karena data tersebut
 *   tidak mungkin terjadi.
 * - Hasil dibulatkan ke dua angka desimal.
 */
export function calculateSearchShare(
  searchViews: number | null,
  totalViews: number | null
): number | null {
  if (searchViews === null || searchViews === undefined) return null;
  if (totalViews === null || totalViews === undefined) return null;

  assertValidMetric(searchViews, "Search views");
  assertValidMetric(totalViews, "Total views");

  if (searchViews > totalViews) {
    throw ApiError.badRequest(
      "Search views tidak boleh lebih besar dari total views."
    );
  }

  if (totalViews === 0) {
    // Nol total dengan nol search tetap tidak menghasilkan percentage.
    if (searchViews !== 0) {
      throw ApiError.badRequest(
        "Total views nol harus disertai search views nol."
      );
    }
    return null;
  }

  const share = (searchViews / totalViews) * 100;
  return Math.round(share * 100) / 100;
}

/**
 * Menormalkan daftar kueri pencarian.
 *
 * - String kosong (setelah trim) dibuang.
 * - Duplikat dibuang dengan perbandingan tanpa Billion case, dan yang
 *   dipertahankan adalah kemunculan pertama.
 * - Maksimal 50 kueri per post.
 */
export function normalizeSearchQueries(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;

  const seen = new Set<string>();
  const hasil: string[] = [];

  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hasil.push(trimmed);
    if (hasil.length >= MAX_SEARCH_QUERIES) break;
  }

  return hasil.length > 0 ? hasil : null;
}

/**
 * Keterbatasan platform yang perlu diketahui admin.
 *
 * Threads & Facebook tidak punya data Search native yang seragam di
 * analytics platform, jadi angka yang diisi admin tidak bisacompared
 * dengan Search Console.
 */
function limitationFor(platform: string): string | null {
  if (platform === "THREADS") {
    return "Threads tidak menyediakan data Search native yang seragam; angka ini hanya indikasi dari analytics platform.";
  }
  if (platform === "FACEBOOK") {
    return "Facebook tidak menyediakan data Search native yang seragam; angka ini hanya indikasi dari analytics platform.";
  }
  return null;
}

/* -------------------------------------------------------------------------
 * Service
 * ---------------------------------------------------------------------- */

/**
 * Menyimpan metrik search share untuk sebuah post milik Sanata.
 *
 * Alur:
 * 1. Cari post berdasarkan id.
 * 2. Tolak bila post tidak ada atau bukan milik Sanata (`raw.publishedBy`).
 * 3. Field yang tidak dikirim mempertahankan nilai lama.
 * 4. Normalisasi daftar kueri.
 * 5. Hitung `searchShare` dari nilai final, di server.
 * 6. Satu kali `prisma.socialPost.update`.
 */
export async function updateOwnPostMetrics(
  postId: string,
  input: SocialPostMetricsInput
): Promise<SocialPostMetricsView> {
  const row = (await prisma.socialPost.findUnique({
    where: { id: postId },
  })) as PostRow | null;

  if (!row) {
    throw ApiError.notFound("Post tidak ditemukan.");
  }

  if (!isOwnedBySanata(row.raw)) {
    throw ApiError.forbidden(
      "Metrik internal hanya boleh diisi untuk post milik Sanata sendiri. Post hasil scraping pihak lain hanya dianalisis, bukan diukur."
    );
  }

  // Nilai final: field yang dikirim memakai nilai baru, sisanya bawa nilai lama.
  const searchViews =
    input.searchViews === undefined ? row.searchViews : input.searchViews;
  const totalViews =
    input.totalViews === undefined ? row.viewCount : input.totalViews;
  const searchQueries =
    input.searchQueries === undefined
      ? normalizeSearchQueries(row.searchQueries)
      : normalizeSearchQueries(input.searchQueries);

  // `searchShare` selalu dihitung server — tidak pernah diambil dari klien.
  const searchShare = calculateSearchShare(searchViews, totalViews);

  const updated = (await prisma.socialPost.update({
    where: { id: postId },
    data: {
      // `totalViews` dari klien dipetakan ke kolom `viewCount` yang sudah ada.
      viewCount: totalViews,
      searchViews,
      searchShare,
      searchQueries: searchQueries ?? Prisma.DbNull,
    },
  })) as PostRow;

  return {
    postId: postId,
    searchViews,
    // Alias dari `viewCount` — tidak ada kolom totalViews terpisah.
    totalViews: updated.viewCount ?? totalViews,
    searchQueries,
    searchShare,
    limitation: limitationFor(row.platform),
  };
}
