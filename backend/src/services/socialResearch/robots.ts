/**
 * Pengecek robots.txt untuk modul riset konstruksi.
 *
 * Modul ini memakai pustaka `robots-parser` (spesifikasi REP) sehingga
 * wildcard (`*`) dan aturan per-user-agent ditangani benar — parser
 * sederhana berbasis split baris bisa salah baca.
 *
 * Bila `robots.txt` tidak bisa diambil (404, timeout, error jaringan),
 * sumber dianggap mengizinkan — sesuai perilaku umum dan sama dengan
 * modul scraping harga yang sudah ada di proyek ini.
 */

import robotsParser from "robots-parser";
import { logger } from "@/lib/logger";
import { BOT_USER_AGENT, HTTP_TIMEOUT_MS } from "@/services/socialResearch/http";

/** Cache per host, supaya robots.txt tidak diunduh ulang untuk tiap URL. */
const robotsCache = new Map<string, ReturnType<typeof robotsParser> | null>();

/** Mengosongkan cache — dipakai test. */
export function resetRobotsCache(): void {
  robotsCache.clear();
}

/**
 * Memeriksa apakah sebuah URL diizinkan oleh robots.txt host-nya.
 *
 * Mengembalikan `true` bila diizinkan (atau bila robots.txt tak tersedia).
 */
export async function isRobotsAllowed(url: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const origin = parsed.origin;
  let parser = robotsCache.get(origin);

  if (parser === undefined) {
    const robotsUrl = `${origin}/robots.txt`;
    let text = "";
    try {
      const response = await fetch(robotsUrl, {
        headers: { "User-Agent": BOT_USER_AGENT },
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
      text = response.ok ? await response.text() : "";
    } catch (error) {
      logger.warn(`[social-research] Gagal ambil robots.txt ${robotsUrl}:`, error);
      text = "";
    }
    parser = text ? robotsParser(robotsUrl, text) : null;
    robotsCache.set(origin, parser);
  }

  if (!parser) return true;

  return parser.isAllowed(url, BOT_USER_AGENT) === true;
}
