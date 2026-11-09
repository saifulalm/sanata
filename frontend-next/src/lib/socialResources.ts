/**
 * Klien API modul media sosial opensource (Instagram / Threads / Facebook).
 *
 * Modul ini memakai pustaka komunitas MIT:
 * - `threads-api`            → baca & tulis Threads
 * - `instagram-private-api`  → baca & tulis Instagram
 * - `puppeteer`              → scraping halaman publik (fallback)
 *
 * Tidak ada API key berbayar: semua rely pada sesi login akun Sanata sendiri
 * yang tersimpan terenkripsi di tabel `SocialAccount`.
 *
 * Berkas ini murni tipe + helper URL, aman dipakai di server maupun client.
 */

/** Platform yang didukung modul opensource. */
export type SocialPlatform = "INSTAGRAM" | "THREADS" | "FACEBOOK";

/** Status sesi login sebuah akun. */
export type SocialSessionStatus = "CONNECTED" | "DISCONNECTED" | "ERROR";

/** Satu akun media sosial yang terdaftar di panel. */
export interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  username: string;
  externalUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  sessionStatus: SocialSessionStatus;
  statusMessage: string | null;
  isEnabled: boolean;
  lastSyncedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Jumlah post yang tersimpan untuk akun ini. */
  postCount: number;
  /**
   * Petunjuk apakah kredensial tersimpan di backend.
   * Password & state sesi **tidak pernah** dikirim ke klien — nilainya hanya
   * boolean. Formulir edit tidak boleh mem-prefill password.
   */
  hasCredentials: boolean;
}

/**
 * Status sesi hasil proses login.
 *
 * Dikembalikan bersama `account` oleh endpoint login/logout.
 */
export interface SocialSessionState {
  platform: SocialPlatform;
  status: SocialSessionStatus;
  message: string | null;
  displayName: string | null;
  externalUserId: string | null;
  avatarUrl: string | null;
  lastSyncedAt: string;
}

/** Satu post yang tersimpan dari salah satu platform. */
export interface SocialPost {
  id: string;
  platform: SocialPlatform;
  externalId: string;
  url: string;
  authorHandle: string | null;
  authorName: string | null;
  caption: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  likeCount: number | null;
  commentCount: number | null;
  repostCount: number | null;
  viewCount: number | null;
  postedAt: string | null;
  publishedAt: string;
}

/** Kapabilitas tiap platform — dipakai untuk menampilkan petunjuk di UI. */
export interface SocialPlatformCapability {
  platform: SocialPlatform;
  label: string;
  /** Pustaka opensource yang dipakai. */
  module: string;
  canRead: boolean;
  canPublish: boolean;
  requiresLogin: boolean;
  notes: string;
}

/** Hasil scraping satu URL halaman publik. */
export interface SocialScrapeResult {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  postLinks: string[];
  text: string | null;
}

/** Hasil sinkronisasi post dari sebuah akun. */
export interface SocialSyncResult {
  accountId: string;
  platform: SocialPlatform;
  created: number;
  updated: number;
  total: number;
  fetchedAt: string;
}

/** Hasil publish post. */
export interface SocialPublishResult {
  externalId: string;
  url: string;
  platform: SocialPlatform;
}

/** Metadata paginasi yang dipakai backend. */
export interface SocialPaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Lamaran daftar akun. */
export interface SocialAccountListParams {
  platform?: SocialPlatform;
  search?: string;
  page?: number;
  limit?: number;
}

/** Lamaran daftar post. */
export interface SocialPostListParams {
  platform?: SocialPlatform;
  accountId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/**
 * Membangun query string dari objek lamaran.
 * Nilai kosong/`undefined` dibuang agar URL tetap bersih.
 */
export function buildSocialQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
