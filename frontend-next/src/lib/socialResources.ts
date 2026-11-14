/**
 * Klien API modul media sosial opensource (Instagram / Threads / Facebook).
 *
 * Modul ini memakai pustaka komunitas open source:
 * - `puppeteer`              → pembaca halaman publik Meta (jalur utama)
 * - `threads-api`            → API privat Threads (legacy, sudah diarsipkan Meta)
 * - `instagram-private-api`  → API privat Instagram (legacy, 403 login_required)
 *
 * Tidak ada API key berbayar: pembacaan rely pada halaman publik Meta,
 * sedangkan publish produksi memakai Meta Graph API resmi (koneksi broadcast).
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
  /**
   * Catatan internal milik admin, mis. "Akun kampanye Konstruksi".
   *
   * Berbeda dari `statusMessage` yang berisi keterangan status sesi otomatis
   * dari proses login. Admin boleh mengedit yang ini; yang itu sistem yang tulis.
   */
  label: string | null;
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

/** Profil publik sebuah akun media sosial. */
export interface SocialPublicProfile {
  username: string;
  externalUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  followers: number | null;
  following: number | null;
  postCount: number | null;
  bio: string | null;
  url: string;
}

/**
 * Hasil scraping profil + post berdasarkan handle.
 *
 * `persisted` bernilai null bila scraping dijalankan tanpa menyimpan.
 */
export interface SocialScrapeHandleResult {
  platform: SocialPlatform;
  profile: SocialPublicProfile;
  posts: Array<{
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
  }>;
  persisted: { created: number; updated: number } | null;
}

/** Hasil scraping detail satu halaman post. */
export interface SocialScrapePostResult {
  url: string;
  externalId: string | null;
  caption: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  likeCount: number | null;
  commentCount: number | null;
  postedAt: string | null;
  authorHandle: string | null;
  authorName: string | null;
  title: string | null;
  notFound: boolean;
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
