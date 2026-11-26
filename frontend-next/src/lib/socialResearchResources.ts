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
  /**
   * Sumber hidup tapi semua item-nya dibuang filter relevansi.
   *
   * Dipisah dari "Kosong" supaya admin tak salah menduga sumbernya mati.
   */
  | "TIDAK_RELEVAN"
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
  /**
   * Jenis sumber yang menghasilkan item ini.
   *
   * WAJIB — `source` hanya label tampilan (mis. "#bangunrumah" atau URL feed),
   * bukan identitas sumber, sehingga tak bisa dipakai sebagai `platform` lead.
   */
  sourceKind: ResearchSourceKind;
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
  TIDAK_RELEVAN: "Hidup, tak ada yang relevan",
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
  // Batas per sumber otomatis mengikuti batas akhir bila tak ditentukan.
  // Kalau tidak, memilih "60" hanya menghasilkan 15 item per sumber —
  // jauh lebih sedikit dari yang diminta, tanpa penjelasan di UI.
  const finalLimit = input.limit;
  const limitPerSource =
    input.limitPerSource ?? (finalLimit !== undefined ? finalLimit : undefined);

  return {
    keyword: input.keyword.trim(),
    expand: input.expand ?? true,
    sourceIds:
      input.sourceIds && input.sourceIds.length > 0 ? input.sourceIds : undefined,
    limitPerSource,
    limit: finalLimit,
  };
}

/* ------------------------------------------------------------------ *
 * Promotion hasil riset → prospek CRM
 * ------------------------------------------------------------------ */

/** Alasan sebuah item dilewati saat promotion. */
export type PromoteSkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

/** Label alasan dilewati — ditampilkan ke admin. */
export const PROMOTE_SKIP_LABELS: Record<PromoteSkipReason, string> = {
  NOT_PROMOTABLE: "Sumber bukan identitas orang",
  NO_AUTHOR: "Penulis tidak disebutkan",
};

/** Hasil promotion dari backend. */
export interface PromoteLeadsResult {
  /** Jumlah lead yang berhasil disimpan/diperbarui. */
  promoted: number;
  /** Jumlah kontak marketing yang tersentuh (baru atau diperbarui). */
  contactsLinked: number;
  /** Jumlah kontak marketing yang dibuat baru. */
  contactsCreated: number;
  /** Jumlah item yang dilewati per alasan. */
  skipped: Record<PromoteSkipReason, number>;
  /** Rincian item yang dilewati. */
  skippedDetail: Array<{
    url: string;
    reason: PromoteSkipReason;
    sourceKind: string;
  }>;
}

/** Masukan promotion. */
export interface PromoteLeadsInput {
  keyword: string;
  sourceIds?: string[];
  expand?: boolean;
  limitPerSource?: number;
  limit?: number;
}

/**
 * Membangun payload promotion hasil riset.
 *
 * **Frontend tak mengirim daftar item.** Endpoint promotion menjalankan
 * risetnya sendiri di server lalu memetakan hasilnya — jadi processed
 * item tak bisa dimanipulasi dari browser. Frontend hanya mengirim
 * parameter pencarian, sama seperti pencarian biasa.
 */
export function buildPromoteLeadsPayload(
  input: PromoteLeadsInput
): ResearchSearchPayload {
  return buildResearchSearchPayload(input);
}

/** Ringkasan hasil promotion — bentuk yang ditampilkan ke admin. */
export interface PromotionSummary {
  /** Berapa prospek yang berhasil dipromosikan. */
  promoted: number;
  /** Berapa kontak marketing yang dibuat baru. */
  contactsCreated: number;
  /** Berapa kontak marketing yang tersentuh. */
  contactsLinked: number;
  /** Alasan dilewati yang benar-benar terjadi. */
  skipped: Array<{ reason: PromoteSkipReason; label: string; count: number }>;
  /** Total item yang dilewati. */
  skippedTotal: number;
}

/**
 * Menerjemahkan angka mentah backend jadi ringkasan yang bisa dibaca.
 *
 * Alasan yang jumlahnya nol disembunyikan — menampilkan "Penulis tidak
 * disebutkan: 0" menambah ruang kosong tanpa informasi.
 */
export function describePromotion(
  result: PromoteLeadsResult
): PromotionSummary {
  const alasan = (Object.keys(PROMOTE_SKIP_LABELS) as PromoteSkipReason[])
    .map((reason) => ({
      reason,
      label: PROMOTE_SKIP_LABELS[reason],
      count: result.skipped?.[reason] ?? 0,
    }))
    .filter((entry) => entry.count > 0);

  return {
    promoted: result.promoted ?? 0,
    contactsCreated: result.contactsCreated ?? 0,
    contactsLinked: result.contactsLinked ?? 0,
    skipped: alasan,
    skippedTotal: alasan.reduce((total, entry) => total + entry.count, 0),
  };
}
