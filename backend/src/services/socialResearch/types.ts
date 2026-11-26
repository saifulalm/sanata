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
  /**
   * Sumber merespons normal dan berisi item, tapi SEMUA item-nya dibuang
   * filter relevansi konstruksi untuk keyword tersebut.
   *
   * Dipisah dari `GAGAL_SUNYI` karena sumber-nya sehat — yang kosong
   * adalah kecocokan kata kuncinya. Menandainya "Kosong" membuat admin
   * menduga sumbernya mati, padahal tak.
   */
  | "TIDAK_RELEVAN"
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
  /**
   * Jenis sumber yang menghasilkan item ini.
   *
   * WAJIB diisi — `source` hanya label tampilan (mis. "#bangunrumah" atau
   * URL feed) dan tak bisa dipakai sebagai identitas sumber, karena
   * dedup lead memakai `@@unique([platform, username])`.
   */
  sourceKind: ResearchSourceKind;
  /**
   * Bio profil penulis — kontak yang dipublikasikan penulis sendiri.
   *
   * Sah sebagai sumber ekstraksi kontak, berbeda dari isi artikel.
   */
  bioText?: string | null;
  /**
   * Kontak yang dipublikasikan penulis di field kontak profil
   * (mis. field "WhatsApp"/"Email" pada profil Mastodon).
   *
   * Field ini opsional dan sengaja tak diisi fetcher yang tak punya kontak
   * publik. Isi artikel (judul/deskripsi) tak pernah masuk ke sini.
   */
  contactText?: string | null;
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
  /**
   * Batas waktu total pencarian (ms).
   *
   * Tanpa batas ini, satu sumber yang lambat bisa menahan seluruh
   * permintaan jauh melewati batas timeout di sisi browser — admin lalu
   * melihat "permintaan melebihi batas waktu" padahal risetnya berhasil.
   */
  deadlineMs?: number;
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
