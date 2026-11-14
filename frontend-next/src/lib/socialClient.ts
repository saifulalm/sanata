/**
 * Client-side API client modul media sosial opensource.
 *
 * Dipakai oleh komponen client (panel admin) yang butuh interaksi langsung
 * tanpa lewat Server Action. Autentikasi memakai cookie access token admin
 * yang sudah dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildSocialQuery,
  type SocialAccount,
  type SocialAccountListParams,
  type SocialPaginatedMeta,
  type SocialPlatform,
  type SocialPlatformCapability,
  type SocialPost,
  type SocialPostListParams,
  type SocialPublishResult,
  type SocialScrapeHandleResult,
  type SocialScrapePostResult,
  type SocialScrapeResult,
  type SocialSessionState,
  type SocialSyncResult,
} from "@/lib/socialResources";

/** Daftar platform beserta kapabilitasnya. */
export async function getSocialPlatforms(): Promise<SocialPlatformCapability[]> {
  const res = await adminFetch<{ data: SocialPlatformCapability[] }>("/social/platforms");
  return res.data;
}

/** Daftar akun media sosial. */
export async function getSocialAccounts(
  params: SocialAccountListParams = {}
): Promise<{ data: SocialAccount[]; meta: SocialPaginatedMeta }> {
  const res = await adminFetch<{ data: SocialAccount[]; meta: SocialPaginatedMeta }>(
    `/social/accounts${buildSocialQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Daftar post tersimpan. */
export async function getSocialPosts(
  params: SocialPostListParams = {}
): Promise<{ data: SocialPost[]; meta: SocialPaginatedMeta }> {
  const res = await adminFetch<{ data: SocialPost[]; meta: SocialPaginatedMeta }>(
    `/social/posts${buildSocialQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Daftarkan akun baru. */
export async function createSocialAccount(input: {
  platform: SocialPlatform;
  username: string;
  password?: string | null;
  label?: string | null;
  isEnabled?: boolean;
}): Promise<SocialAccount> {
  const res = await adminFetch<{ data: SocialAccount }>("/social/accounts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Perbarui akun. */
export async function updateSocialAccount(
  id: string,
  input: {
    password?: string | null;
    label?: string | null;
    isEnabled?: boolean;
    relogin?: boolean;
  }
): Promise<SocialAccount> {
  const res = await adminFetch<{ data: SocialAccount }>(`/social/accounts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Hapus akun. */
export async function deleteSocialAccount(id: string): Promise<{ id: string; deletedPosts: number }> {
  const res = await adminFetch<{ data: { id: string; deletedPosts: number } }>(
    `/social/accounts/${id}`,
    { method: "DELETE" }
  );
  return res.data;
}

/** Jalankan proses login. */
export async function loginSocialAccount(
  id: string
): Promise<{ account: SocialAccount; session: SocialSessionState }> {
  const res = await adminFetch<{ data: { account: SocialAccount; session: SocialSessionState } }>(
    `/social/accounts/${id}/login`,
    { method: "POST" }
  );
  return res.data;
}

/** Hapus sesi login. */
export async function logoutSocialAccount(id: string): Promise<SocialAccount> {
  const res = await adminFetch<{ data: SocialAccount }>(`/social/accounts/${id}/logout`, {
    method: "POST",
  });
  return res.data;
}

/** Sinkronkan post terbaru. */
export async function syncSocialAccount(id: string, limit = 20): Promise<SocialSyncResult> {
  const res = await adminFetch<{ data: SocialSyncResult }>(`/social/accounts/${id}/sync`, {
    method: "POST",
    body: JSON.stringify({ limit }),
  });
  return res.data;
}

/** Publikasikan post. */
export async function publishSocialPost(
  id: string,
  input: { text: string; imageUrl?: string | null; linkUrl?: string | null }
): Promise<SocialPublishResult> {
  const res = await adminFetch<{ data: SocialPublishResult }>(`/social/accounts/${id}/publish`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Scraping satu URL halaman publik. */
export async function scrapeSocialUrl(input: {
  url: string;
  platform?: SocialPlatform;
}): Promise<SocialScrapeResult> {
  const res = await adminFetch<{ data: SocialScrapeResult }>("/social/scrape", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/**
 * Scraping profil + daftar post berdasarkan handle platform.
 *
 * Tidak memerlukan akun `SocialAccount` — cukup handle. Set `persist: true`
 * untuk menyimpan hasilnya ke tabel `SocialPost`.
 */
export async function scrapeSocialByHandle(input: {
  platform: SocialPlatform;
  username: string;
  limit?: number;
  persist?: boolean;
  accountId?: string | null;
}): Promise<SocialScrapeHandleResult> {
  const res = await adminFetch<{ data: SocialScrapeHandleResult }>("/social/scrape/handle", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Scraping detail satu halaman post (caption, like, komentar, tanggal, media). */
export async function scrapeSocialPostDetail(input: {
  url: string;
}): Promise<SocialScrapePostResult> {
  const res = await adminFetch<{ data: SocialScrapePostResult }>("/social/scrape/post", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}
