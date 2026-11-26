/**
 * Tipe bersama untuk modul riset topik konstruksi.
 *
 * Modul ini sengaja terpisah dari `socialTopic.service.ts` (modul Riset Topik
 * lama) supaya penambahan sumber baru tidak mengubah perilaku flow yang sudah
 * berjalan. Semua tipe di sini murni TypeScript — tanpa dependensi Prisma —
 * supaya bisa diuji tanpa koneksi database.
 */

/** Jenis sumber yang bisa dikonfigurasi untuk riset topik konstruksi. */
export type ResearchSourceKind =
  | "TELEGRAM_CHANNEL"
  | "RSS_FEED"
  | "YOUTUBE_CHANNEL"
  | "MASTODON_TAG"
  | "BING_NEWS";

/** Status hasil percobaan sebuah sumber. */
export type ResearchSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "TIDAK_DITEMUKAN"
  | "ERROR";

/** Satu topik hasil riset (belum disimpan ke database). */
export interface ResearchItem {
  /** URL kanonik — dipakai sebagai kunci dedup. */
  url: string;
  title: string;
  description: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  /** Skor relevansi 0-100 terhadap keyword + filter konstruksi. */
  relevance: number;
  /** Sumber logis yang menghasilkan item ini, mis. "Bing News". */
  source: string;
}

/** Hasil satu percobaan sumber. */
export interface ResearchFetcherResult {
  items: ResearchItem[];
  status: ResearchSourceStatus;
  /** Penjelasan singkat bila status bukan `OK`. */
  message?: string;
}

/** Status per sumber yang dikembalikan ke UI. */
export interface ResearchSourceOutcome {
  /** Label sumber, mis. "Bing News" atau "@sudutsipil". */
  label: string;
  kind: ResearchSourceKind;
  status: ResearchSourceStatus;
  itemCount: number;
  message?: string;
}

/** Masukan untuk satu fetcher. */
export interface FetchInput {
  /** Identitas sumber sesuai jenisnya (`@channel`, URL feed, nama tag). */
  target: string;
  /** Kata kunci yang dipakai untuk mencari. */
  keyword: string;
  /** Batas jumlah item yang dikembalikan. */
  limit: number;
}

/** Masukan orkestrasi riset. */
export interface ResearchInput {
  keyword: string;
  /** Sumber yang dicoba; kosong = semua sumber bawaan. */
  sourceIds?: string[];
  /** Aktifkan ekspansi keyword tematik. */
  expand?: boolean;
  /** Batas item per sumber. */
  limitPerSource?: number;
  /** Batas jumlah item akhir. */
  limit?: number;
}

/** Hasil akhir orkestrasi. */
export interface ResearchResult {
  items: ResearchItem[];
  /** Status tiap sumber yang dicoba — selalu terisi, walau 0 item. */
  sources: ResearchSourceOutcome[];
  /** Keyword turunan yang benar-benar dipakai (setelah ekspansi). */
  keywordsUsed: string[];
  /** Sumber yang gagal — ditampilkan sebagai peringatan, bukan disembunyikan. */
  errors: Array<{ source: string; message: string }>;
}
