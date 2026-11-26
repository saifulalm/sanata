/**
 * Helper HTTP untuk modul riset konstruksi.
 *
 * Semua request keluar melewati `assertSafeUrl()` supaya URL dari user
 * (feed RSS, domain YouTube, tag Mastodon) tidak bisa dipakai untuk
 * menjemput alamat jaringan internal.
 */

import { ApiError } from "@/utils/ApiError";
import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/** User agent bot yang jujur — dipakai juga sebagai identitas di robots.txt. */
export const BOT_USER_AGENT =
  "Mozilla/5.0 (compatible; SanataResearchBot/1.0; +https://sanatagroup.id/bot)";

/** Batas waktu satu request (ms). */
export const HTTP_TIMEOUT_MS = 20_000;

/** Header standar untuk semua request modul ini. */
export function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "User-Agent": BOT_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    ...(extra ?? {}),
  };
}

/**
 * Mengambil URL sebagai teks.
 *
 * Melempar `ApiError` bila URL tidak aman (SSRF) dan error umum bila
 * request gagal — pemanggil mengubahnya jadi status sumber.
 */
export async function fetchText(url: string): Promise<string> {
  await assertSafeUrl(url);

  try {
    const response = await fetch(url, {
      headers: buildHeaders(),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      redirect: "follow",
    });

    if (!response.ok) {
      throw new ApiError(502, `Permintaan gagal dengan status ${response.status}`);
    }

    return await response.text();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.warn(`[social-research] Gagal mengambil ${url}:`, error);
    throw new ApiError(502, "Gagal mengambil halaman sumber");
  }
}

/** Mengambil URL sebagai JSON. */
export async function fetchJson<T>(url: string): Promise<T> {
  const text = await fetchText(url);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(502, "Respons sumber bukan JSON yang valid");
  }
}
