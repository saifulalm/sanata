/**
 * Tipe bersama untuk modul riset topik konstruksi di panel admin.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 */

/** Jenis sumber riset konstruksi. */
export type ResearchSourceKind =
  | "TELEGRAM_CHANNEL"
  | "RSS_FEED"
  | "YOUTUBE_CHANNEL"
  | "MASTODON_TAG"
  | "BING_NEWS";

/** Status percobaan sebuah sumber. */
export type ResearchSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "TIDAK_DITEMUKAN"
  | "ERROR";

/** Satu topik hasil riset. */
export interface ResearchItem {
  url: string;
  title: string;
  description: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: string | null;
  relevance: number;
  source: string;
}

/** Status per sumber. */
export interface ResearchSourceOutcome {
  label: string;
  kind: ResearchSourceKind;
  status: ResearchSourceStatus;
  itemCount: number;
  message?: string;
}

/** Sumber terkonfigurasi. */
export interface ResearchSourceRecord {
  id: string;
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isEnabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastItemCount: number | null;
  lastMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Input pembuatan sumber. */
export interface ResearchSourceInput {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
}

/** Input pembaruan sumber. */
export interface ResearchSourceUpdateInput {
  name?: string;
  identifier?: string;
  isEnabled?: boolean;
}

/** Hasil pencarian riset. */
export interface ResearchResult {
  items: ResearchItem[];
  sources: ResearchSourceOutcome[];
  keywordsUsed: string[];
  errors: Array<{ source: string; message: string }>;
}

/** Label sumber yang bisa ditampilkan di UI. */
export const RESEARCH_SOURCE_LABELS: Record<ResearchSourceKind, string> = {
  TELEGRAM_CHANNEL: "Channel Telegram",
  RSS_FEED: "Feed RSS",
  YOUTUBE_CHANNEL: "Channel YouTube",
  MASTODON_TAG: "Tag Mastodon",
  BING_NEWS: "Bing News",
};

/** Label status sumber. */
export const RESEARCH_STATUS_LABELS: Record<ResearchSourceStatus, string> = {
  OK: "Aman",
  GAGAL_SUNYI: "Kosong",
  DIBLOKIR_ROBOTS: "Dilarang robots.txt",
  TIDAK_DITEMUKAN: "Tidak ditemukan",
  ERROR: "Gagal",
};

/** Masukan pencarian riset. */
export interface ResearchSearchInput {
  keyword: string;
  sourceIds?: string[];
  expand?: boolean;
  limitPerSource?: number;
  limit?: number;
}

/** Bentuk payload yang dikirim ke backend. */
export interface ResearchSearchPayload {
  keyword: string;
  expand: boolean;
  sourceIds?: string[];
  limitPerSource?: number;
  limit?: number;
}

/**
 * Membangun payload pencarian riset.
 *
 * Disatukan di satu helper supaya client (browser) dan server mengirim
 * bentuk yang sama — mencegah keduanya berbeda diam-diam.
 *
 * Daftar id sumber yang kosong dibuang (`undefined`), karena backend
 * memaknainya sebagai "pakai semua sumber", bukan "pakai tak ada sumber".
 */
export function buildResearchSearchPayload(
  input: ResearchSearchInput
): ResearchSearchPayload {
  return {
    keyword: input.keyword.trim(),
    expand: input.expand ?? true,
    sourceIds:
      input.sourceIds && input.sourceIds.length > 0 ? input.sourceIds : undefined,
    limitPerSource: input.limitPerSource,
    limit: input.limit,
  };
}
