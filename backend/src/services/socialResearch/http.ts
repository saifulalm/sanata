/**
 * Helper HTTP untuk modul riset konstruksi.
 *
 * Semua request keluar melewati `assertSafeUrl()` supaya URL dari user
 * (feed RSS, domain YouTube, tag Mastodon) tidak bisa dipakai untuk
 * menjemput alamat jaringan internal.
 *
 * Redirect ditangani MANUAL, bukan `redirect: "follow"`. Alasannya:
 * `assertSafeUrl()` hanya memeriksa URL awal. Dengan follow otomatis, host
 * publik yang menjawab 302 ke `http://169.254.169.254/...` akan diambil
 * tanpa diperiksa — guard SSRF jadi tidak berguna.
 */

import { ApiError } from "@/utils/ApiError";
import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/**
 * User agent yang dikirim ke server.
 *
 * Bentuk browser-compatible supaya situs yang meng-gate berdasarkan UA
 * browser tetap menerima request, sekaligus menyebut identitas bot.
 */
export const BOT_USER_AGENT =
  "Mozilla/5.0 (compatible; SanataResearchBot/1.0; +https://sanatagroup.id/bot)";

/**
 * User agent untuk pencocokan robots.txt.
 *
 * WAJIB terpisah dari `BOT_USER_AGENT`. Pustaka `robots-parser`
 * menormalisasi UA dengan `lowercase()` lalu memotong pada karakter `/`
 * pertama — jadi UA browser di atas akan dicocokkan sebagai token
 * `"mozilla"`, bukan `"sanataresearchbot"`. Akibatnya aturan robots
 * yang khusus melarang bot ini (atau `Sanata*`) tak pernah terpakai.
 *
 * Grouping di robots.txt juga spesifik per nama: `mastodon.social`
 * memblokir `anthropic-ai`, `GPTBot`, `CCBot`; `bing.com` memblokir
 * `msnbot-media`. Semuanya hanya berlaku kalau UA yang dipakai adalah
 * identitas bot kita.
 */
export const ROBOTS_USER_AGENT = "SanataResearchBot";

/** Batas waktu satu request (ms). */
export const HTTP_TIMEOUT_MS = 20_000;

/** Batas jumlah hop redirect yang boleh diikuti. */
const MAX_REDIRECTS = 3;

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
  let current = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    // Setiap hop diperiksa ulang — inilah alasan redirect tidak follows.
    await assertSafeUrl(current);

    let response: Response;
    try {
      response = await fetch(current, {
        headers: buildHeaders(),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        redirect: "manual",
      });
    } catch (error) {
      logger.warn(`[social-research] Gagal mengambil ${current}:`, error);
      throw new ApiError(502, "Gagal mengambil halaman sumber");
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new ApiError(502, "Respons sumber tidak memuat tujuan redirect");
      }
      current = new URL(location, current).toString();
      continue;
    }

    if (!response.ok) {
      throw new ApiError(502, `Permintaan gagal dengan status ${response.status}`);
    }

    return await response.text();
  }

  throw new ApiError(502, "Terlalu banyak pengalihan");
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
