/**
 * Status sumber untuk panel admin.
 *
 * Spec §10.2 mewajibkan panel menampilkan **kartu per sumber** —
 * termasuk sumber yang hidup, misalnya `Threads #bangunrumah ✅ 20`.
 *
 * Endpoint lama (`GET /sources/status`) hanya mengembalikan sumber
 * yang DITOLAK robots.txt. Akibatnya admin tak pernah melihat status
 * sumber aktif: Threads & Instagram tak pernah tampil, padahal
 * keduanya adalah sumber utama modul ini.
 *
 * Modul ini menyatukan dua sumber kebenaran:
 *   1. `blockedOutcomes()` — statis, alasan penolakan terverifikasi.
 *   2. Outcome run terakhir — disimpan di `ProjectWatch.lastOutcomes`.
 *
 * Sumber aktif yang belum pernah dijalankan tampil dengan status
 * `BELUM_DIJALANKAN` — bukan "0 hasil" yang menyesatkan.
 */

import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import type {
  ProjectSourceOutcome,
  ProjectSourceStatus,
} from "@/services/projectMonitor/types";

/**
 * Sumber aktif — yang SEHARUSNYA bisa diambil otomatis.
 *
 * Daftar ini memakai platform yang sama dengan `discoverOpenSources`
 * supaya panel menampilkan sumber open yang benar-benar dipakai.
 */
export const ACTIVE_SOURCE_PLATFORMS: string[] = [
  "THREADS",
  "INSTAGRAM",
  "BING_NEWS",
  "MASTODON_TAG",
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
];

/** Label bawaan untuk sumber aktif yang belum pernah dijalankan. */
const DEFAULT_ACTIVE_LABELS: Record<string, string> = {
  THREADS: "Threads",
  INSTAGRAM: "Instagram (profil & komentar)",
  BING_NEWS: "Bing News",
  MASTODON_TAG: "Mastodon (tag)",
  TELEGRAM_CHANNEL: "Telegram (channel)",
  YOUTUBE_CHANNEL: "YouTube (channel)",
  RSS_FEED: "RSS Feed",
};

/**
 * Status sumber yang belum pernah dijalankan.
 *
 * PENTING: status ini BUKAN "gagal" — sumbernya mungkin sehat, hanya
 * belum ada siklus pantauan yang berjalan. Membedakannya penting:
 * status "gagal" membuat admin mencari masalah yang tak ada.
 */
export const NOT_RUN_STATUS = "BELUM_DIJALANKAN" as const;

/**
 * Outcome sumber aktif yang belum pernah dijalankan.
 */
function notRunOutcomes(): ProjectSourceOutcome[] {
  return ACTIVE_SOURCE_PLATFORMS.map((platform) => ({
    label: DEFAULT_ACTIVE_LABELS[platform] ?? platform,
    platform,
    status: NOT_RUN_STATUS,
    itemCount: 0,
    message:
      "Sumber ini belum pernah dijalankan. Jalankan pantauan untuk melihat status sebenarnya.",
  })) as ProjectSourceOutcome[];
}

/**
 * Outcome run terakhir — dibaca dari JSON `ProjectWatch.lastOutcomes`.
 *
 * JSON dari database bisa saja rusak (ditulis versi lama, diubah
 * manual). Ketidak Validan tak boleh menjatuhkan seluruh endpoint —
 *outcome yang tak terbaca diabaikan.
 */
export function parseStoredOutcomes(raw: unknown): ProjectSourceOutcome[] {
  if (!Array.isArray(raw)) return [];

  const hasil: ProjectSourceOutcome[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const platform = typeof row.platform === "string" ? row.platform : null;
    const label = typeof row.label === "string" ? row.label : null;
    const status = typeof row.status === "string" ? row.status : null;
    if (!platform || !label || !status) continue;

    const itemCount =
      typeof row.itemCount === "number" && Number.isFinite(row.itemCount)
        ? row.itemCount
        : 0;
    const message = typeof row.message === "string" ? row.message : undefined;

    hasil.push(
      status === "OK"
        ? { label, platform, status: "OK", itemCount, ...(message ? { message } : {}) }
        : ({
            label,
            platform,
            status,
            itemCount,
            message: message ?? "Status sumber tidak diketahui.",
          } as ProjectSourceOutcome)
    );
  }

  return hasil;
}

/**
 * Menyatukan outcome run terakhir dengan sumber yang diblokir.
 *
 * Aturan:
 *   - Sumber yang DITOLAK selalu tampil utuh (alasan tak pernah hilang).
 *   - Sumber aktif tampil dengan status & jumlah item dari run terakhir.
 *   - Sumber aktif yang belum pernah dijalankan tampil dengan status
 *     `BELUM_DIJALANKAN`.
 *   - Platform yang sama tak pernah muncul dua kali.
 */
export function mergeSourceOutcomes(
  stored: unknown
): ProjectSourceOutcome[] {
  const hasilRun = parseStoredOutcomes(stored);
  const map = new Map<string, ProjectSourceOutcome>();

  // 1) Sumber aktif yang belum dijalankan — sebagai dasar.
  for (const row of notRunOutcomes()) {
    map.set(row.platform, row);
  }

  // 2) Sumber yang diblokir — selalu tampil, tak bisa ditimpa.
  for (const row of blockedOutcomes()) {
    map.set(row.platform, row);
  }

  // 3) Hasil run terakhir — status sumber aktif diambil dari run.
  //    Platform yang diblokir tak pernah ditimpa: yang diblokir punya
  //    platform sendiri (mis. INSTAGRAM_HASHTAG vs INSTAGRAM), jadi
  //    keduanya tampil berdampingan.
  for (const row of hasilRun) {
    const ada = map.get(row.platform);
    if (!ada) {
      map.set(row.platform, row);
      continue;
    }
    if (ada.status === "TIDAK_DIIZINKAN" || ada.status === "TIDAK_TERSEDIA") {
      continue;
    }
    // Run terakhir adalah sumber kebenaran terbaru untuk sumber aktif.
    map.set(row.platform, row);
  }

  // 4) Sumber yang diblokir tak boleh hilang walau punya platform sama.
  for (const row of blockedOutcomes()) {
    if (!map.has(row.platform)) map.set(row.platform, row);
  }

  return Array.from(map.values());
}
