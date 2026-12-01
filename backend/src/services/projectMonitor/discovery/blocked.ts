/**
 * Sumber yang TIDAK boleh dipakai untuk pengambilan otomatis.
 *
 * Setiap sumber di sini punya alasan nyata yang terverifikasi lewat
 * probe (2026-12-01) — bukan asumsi:
 *
 *   - Facebook: `facebook.com/robots.txt` = `User-agent: * → Disallow: /`.
 *     Halaman grup publik hanya memberi metadata `og:`, tanpa daftar post
 *     dan tanpa komentar. Satu-satunya jalur resmi = Graph API token
 *     (koneksi `FACEBOOK_META`), yang belum ada di repo.
 *   - TikTok: robots mengizinkan `/tag` & `/discover`, tapi halamannya
 *     JS-only tanpa `og:`. Butuh API partner resmi.
 *   - Pinterest & Reddit: `Disallow: /` untuk `User-agent: *`.
 *
 * Daftar ini ditampilkan apa adanya di panel admin — supaya admin tahu
 * sumber mana yang mati dan kenapa, bukan melihat "0 hasil" lalu mengira
 * ada bug.
 */

import type { ProjectSourceOutcome } from "@/services/projectMonitor/types";

/** Sumber yang ditolak, beserta alasan eksplisitnya. */
export const BLOCKED_SOURCES: Array<{
  label: string;
  platform: string;
  status: "TIDAK_DIIZINKAN" | "TIDAK_TERSEDIA";
  message: string;
}> = [
  {
    label: "Facebook (pencarian & grup)",
    platform: "FACEBOOK",
    status: "TIDAK_DIIZINKAN",
    message:
      "robots.txt facebook.com melarang pengambilan otomatis untuk User-agent: *. " +
      "Halaman grup publik hanya memberi metadata, tanpa daftar post maupun komentar. " +
      "Butuh token Graph API resmi (koneksi FACEBOOK_META).",
  },
  {
    label: "TikTok (tag)",
    platform: "TIKTOK",
    status: "TIDAK_TERSEDIA",
    message:
      "robots.txt mengizinkan /tag, tapi halamannya dimuat lewat JavaScript tanpa " +
      "og: tag yang bisa dibaca. Butuh TikTok API partner resmi.",
  },
  {
    label: "Pinterest",
    platform: "PINTEREST",
    status: "TIDAK_DIIZINKAN",
    message: "robots.txt pinterest.com: User-agent: * → Disallow: /.",
  },
  {
    label: "Reddit",
    platform: "REDDIT",
    status: "TIDAK_DIIZINKAN",
    message:
      "robots.txt reddit.com: User-agent: * → Disallow: /. " +
      "Endpoint JSON & RSS membalas 403/429.",
  },
  {
    label: "Instagram (pencarian hashtag)",
    platform: "INSTAGRAM_HASHTAG",
    status: "TIDAK_TERSEDIA",
    message:
      "Pencarian hashtag Instagram butuh Instagram Graph API (Hashtag Search) " +
      "dengan token yang belum tersedia. Halaman /explore/tags/<tag> publik " +
      "mengembalikan 0 post. Discovery IG berjalan lewat handle yang diketahui.",
  },
];

/** Outcome untuk seluruh sumber yang diblokir. */
export function blockedOutcomes(): ProjectSourceOutcome[] {
  return BLOCKED_SOURCES.map((source) => ({
    label: source.label,
    platform: source.platform,
    status: source.status,
    itemCount: 0,
    message: source.message,
  }));
}
