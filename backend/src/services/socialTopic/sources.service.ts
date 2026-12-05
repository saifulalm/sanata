/**
 * Pemetaan sumber pencarian → fungsi pengambil data.
 *
 * Modul ini adalah lapisan antara orkestrator (`search.service.ts`) dan
 * scraper asli (`socialTopic.service.ts`).
 *
 * Kenapa dipisah:
 *
 *  - Orestrator tidak boleh tahu apa pun tentang Chromium, RSS, atau
 *    cookie sesi. Dia hanya butuh fungsi yang mengembalikan daftar item.
 *  - Scraper asli punya dependensi berat (`puppeteer`) yang tak boleh
 *    dimuat saat boot API. Dengan menyuntikkan dependensi lewat
 *    parameter, modul ini tetap bisa diuji tanpa jaringan.
 *
 * Sumber yang butuh sesi login (Instagram/Threads/Facebook) tetap bisa
 * jalan lewat jalur publik; berkurangnya kelengkapan dilaporkan lewat
 * flag `degraded`, bukan lewat status error.
 */

import type { OutcomeItemShape, OutcomeSource } from "./outcome.service";
import type { SourceFetcher } from "./search.service";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Fungsi pengambil data mentah dari satu sumber. */
export type RawSourceFetcher<TItem = OutcomeItemShape> = (
  keyword: string,
  limit: number
) => Promise<TItem[]>;

/**
 * Dependensi scraper yang dibutuhkan modul ini.
 *
 * `fetchFacebook` OPSIONAL — hanya diisi kalau scraper Facebook berbasis
 * Chromium tersedia. Bila tak diisi, sumber Facebook dilaporkan sebagai
 * "tidak tersedia" oleh orkestrator (bukan diam-diam 0 hasil).
 */
export interface TopicFetcherDeps<TItem = OutcomeItemShape> {
  fetchInstagram: RawSourceFetcher<TItem>;
  fetchThreads: RawSourceFetcher<TItem>;
  fetchGoogleNews: RawSourceFetcher<TItem>;
  fetchFacebook?: RawSourceFetcher<TItem>;
}

/* -------------------------------------------------------------------------
 * Penyusun
 * ---------------------------------------------------------------------- */

/**
 * Menyusun peta fetcher untuk orkestrator.
 *
 * Hanya sumber yang benar-benar punya implementasi kata kunci yang
 * dimasukkan. Sumber lain (mis. Facebook yang butuh URL halaman)
 * sengaja dikosongkan supaya orkestrator melaporkannya sebagai sumber
 * tak tersedia — bukan diam-diam mengembalikan 0 hasil.
 */
export function buildTopicFetchers<TItem = OutcomeItemShape>(
  deps: TopicFetcherDeps<TItem>,
  keyword: string,
  limit: number
): Partial<Record<OutcomeSource, SourceFetcher<TItem>>> {
  const fetchers: Partial<Record<OutcomeSource, SourceFetcher<TItem>>> = {
    INSTAGRAM: async () => deps.fetchInstagram(keyword, limit),
    THREADS: async () => deps.fetchThreads(keyword, limit),
    GOOGLE_NEWS: async () => deps.fetchGoogleNews(keyword, limit),
  };

  if (deps.fetchFacebook) {
    fetchers.FACEBOOK = async () => deps.fetchFacebook!(keyword, limit);
  }

  return fetchers;
}
