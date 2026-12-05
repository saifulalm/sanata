/**
 * Klien API untuk riset topik & notifikasi admin.
 *
 * Dua kelompok endpoint:
 * - `/social-topics/*` — pencarian topik lintas sumber & topik tersimpan.
 * - `/admin-notifications/*` — notifikasi untuk staf internal admin panel.
 *
 * Berkas ini murni tipe + helper query, aman dipakai di server maupun client.
 */

/** Sumber tempat topik ditemukan. */
export type TopicSource = "INSTAGRAM" | "THREADS" | "FACEBOOK" | "GOOGLE_NEWS" | "WEB";

/** Sumber yang bisa dicari lewat kata kunci. */
export type TopicSearchSource =
  | "INSTAGRAM"
  | "THREADS"
  | "GOOGLE_NEWS"
  | "FACEBOOK";

/* --------------------------- Jadwal scraping topik --------------------------- */

/**
 * Konfigurasi jadwal scraping topik.
 *
 * `sources` di backend disimpan sebagai kolom JSON (bukan enum array) supaya
 * sumber baru bisa ditambahkan tanpa migration. Di sisi frontend tetap
 * narrowed ke enum yang sah.
 */
export interface TopicSchedule {
  id: string;
  name: string;
  description: string | null;
  keyword: string;
  sources: TopicSearchSource[];
  limitPerSource: number;
  cronExpression: string;
  timezone: string;
  saveTopics: boolean;
  isActive: boolean;
  lastRunAt: string | null;
  lastStatus: "SUCCESS" | "FAILED" | null;
  lastMessage: string | null;
  lastTopicCount: number | null;
  nextRunAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Log eksekusi jadwal. */
export interface TopicScheduleRun {
  id: string;
  scheduleId: string | null;
  status: "SUCCESS" | "FAILED";
  topicCount: number | null;
  savedCount: number | null;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** Ringkasan jumlah jadwal untuk kartu statistik. */
export interface TopicScheduleSummary {
  total: number;
  active: number;
  failedLastRun: number;
  nextRunAt: string | null;
}

/** Status runtime scheduler. */
export interface TopicSchedulerStatus {
  registeredTasks: number;
  runningSchedules: number;
  minRunGapMinutes: number;
}

/** Respons daftar jadwal. */
export interface TopicScheduleListResult {
  schedules: TopicSchedule[];
  summary: TopicScheduleSummary;
  scheduler: TopicSchedulerStatus;
}

/** Input pembuatan jadwal. */
export interface TopicScheduleInput {
  name: string;
  description?: string | null;
  keyword: string;
  sources: TopicSearchSource[];
  limitPerSource?: number;
  cronExpression: string;
  timezone?: string;
  saveTopics?: boolean;
  isActive?: boolean;
}

/** Input pembaruan jadwal (semua opsional). */
export type TopicScheduleUpdateInput = Partial<TopicScheduleInput>;

/** Deskripsi sebuah sumber riset. */
export interface TopicSourceInfo {
  source: TopicSource;
  label: string;
  description: string;
  requiresLogin: boolean;
}

/** Satu topik hasil pencarian. */
export interface Topic {
  id?: string;
  platform: TopicSource;
  title: string;
  url: string;
  description: string | null;
  imageUrl: string | null;
  author: string | null;
  keyword: string | null;
  relevance: number;
  publishedAt: string | null;
  createdAt?: string;
}

/** Hasil penyimpanan topik. */
export interface TopicSaveResult {
  created: number;
  updated: number;
  /** Topik yang gagal disimpan — dilaporkan, bukan disembunyikan. */
  failed: Array<{ url: string; message: string }>;
}

/** Statistik topik tersimpan. */
export interface TopicStats {
  /** Jumlah topik per platform — hitungan TOTAL, bukan dari daftar berlimit. */
  byPlatform: Partial<Record<TopicSource, number>>;
  total: number;
  /** Topik dengan relevansi ≥ 60. */
  relevant: number;
}

/**
 * Status per sumber hasil pencarian.
 *
 * PENTING — backend mengirim ini supaya panel bisa membedakan:
 * sumber yang error, yang butuh sesi login, yang memang sepi, dan
 * yang berhasil. Tanpa ini, "0 hasil" tak bisa didiagnosis.
 */
export type TopicSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "BUTUH_LOGIN"
  | "ERROR";

/** Hasil satu sumber dalam pencarian. */
export interface TopicSourceOutcome {
  source: string;
  /** Label human-readable dari backend. */
  label: string;
  status: TopicSourceStatus;
  count: number;
  /** Penjelasan singkat kalau ada masalah. */
  message: string | null;
  /** Jalur publik dipakai, kelengkapan data berkurang. */
  degraded: boolean;
}

/** Status sesi Meta per platform. */
export interface MetaSessionStatus {
  platform: string;
  /** Ada sesi yang bisa dipakai untuk scraping. */
  available: boolean;
  /** Username akun yang dipakai. */
  username: string | null;
  /** Status sesi di database (`CONNECTED`, `ERROR`, ...). */
  sessionStatus: string | null;
  /** Penjelasan human-readable kalau tak tersedia. */
  message: string | null;
}

/** Hasil pencarian lintas sumber. */
export interface TopicSearchResult {
  items: Topic[];
  /** Sumber yang gagal — ditampilkan sebagai peringatan, bukan disembunyikan. */
  errors: Array<{ source: string; message: string }>;
  /** Status tiap sumber — sumber utama untuk diagnosis "0 hasil". */
  outcomes: TopicSourceOutcome[];
  saved: TopicSaveResult;
}

/** Notifikasi untuk staf internal admin. */
export interface AdminNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  actionLabel: string | null;
  isRead: boolean;
  readAt: string | null;
  entity: string | null;
  entityId: string | null;
  createdAt: string;
}

/**
 * Membangun query string dari objek lamaran.
 * Nilai kosong/`undefined` dibuang agar URL tetap bersih.
 */
export function buildTopicQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
