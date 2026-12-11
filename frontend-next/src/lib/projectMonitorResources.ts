/**
 * Tipe & helper murni untuk modul pantauan proyek konstruksi.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 */

/** Status sebuah sumber. */
export type ProjectSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "TIDAK_DIIZINKAN"
  | "TIDAK_TERSEDIA"
  | "BELUM_DIJALANKAN"
  | "ERROR";

/** Peran orang yang terdeteksi. */
export type ProjectRole = "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR";

/** Label intensi. */
export type ProjectIntentLabel = "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";

/** Outcome satu sumber. */
export interface ProjectSourceOutcome {
  label: string;
  platform: string;
  status: ProjectSourceStatus;
  itemCount: number;
  message?: string;
}

/** Satu signal orang yang sedang membangun. */
export interface ProjectSignalView {
  id: string;
  watchId: string | null;
  platform: string;
  username: string;
  displayName: string | null;
  profileUrl: string | null;
  evidenceText: string;
  evidenceChannel: string;
  evidenceUrl: string | null;
  publishedAt: string | null;
  role: ProjectRole;
  intentScore: number;
  intentLabel: ProjectIntentLabel;
  locationText: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  leadProfileId: string | null;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Satu konfigurasi pantauan. */
export interface ProjectWatchRecord {
  id: string;
  name: string;
  keyword: string;
  tags: string[];
  instagramHandles: string[];
  isActive: boolean;
  cronExpression: string;
  timezone: string;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastMessage: string | null;
  lastSignalCount: number | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Label status sumber untuk UI. */
export function projectStatusLabel(status: ProjectSourceStatus): string {
  switch (status) {
    case "OK":
      return "Normal";
    case "GAGAL_SUNYI":
      return "Kosong";
    case "TIDAK_DIIZINKAN":
      return "Tidak Diizinkan";
    case "TIDAK_TERSEDIA":
      return "Belum Tersedia";
    case "BELUM_DIJALANKAN":
      return "Belum Dijalankan";
    default:
      return "Gagal";
  }
}

/** Warna badge status sumber. */
export function projectStatusBadge(
  status: ProjectSourceStatus
): "neutral" | "success" | "warning" | "danger" | "info" {
  switch (status) {
    case "OK":
      return "success";
    case "GAGAL_SUNYI":
      return "warning";
    case "TIDAK_DIIZINKAN":
      return "info";
    case "TIDAK_TERSEDIA":
      return "neutral";
    case "BELUM_DIJALANKAN":
      return "neutral";
    default:
      return "danger";
  }
}

/** Label peran dalam Bahasa Indonesia. */
export function projectRoleLabel(role: ProjectRole): string {
  switch (role) {
    case "PEMILIK_PROYEK":
      return "Pemilik Proyek";
    case "KONTRAKTOR":
      return "Kontraktor";
    case "MATERIAL":
      return "Material";
    default:
      return "Komentator";
  }
}

/** Label kanal bukti. */
export function projectChannelLabel(channel: string): string {
  switch (channel) {
    case "POST":
      return "Postingan";
    case "COMMENT":
      return "Komentar";
    case "BIO":
      return "Bio Profil";
    default:
      return "Artikel";
  }
}

/** Label intensi. */
export function projectIntentLabel(label: ProjectIntentLabel): string {
  switch (label) {
    case "HOT_LEAD":
      return "Prospek Panas";
    case "ASKING_INFO":
      return "Tertarik";
    default:
      return "Diskusi Umum";
  }
}

/**
 * Event Socket.IO progres pantauan proyek.
 *
 * Backend memancarkan progres PANTUAN PROYEK memakai event yang SAMA
 * dengan broadcast Growth Engine (`growth-engine:progress`) dengan
 * `phase` berbeda — `project-watch-started` & `project-watch-finished`.
 *
 * Konstanta ini dipakai frontend sebagai penanda fase — bukan sebagai
 * nama event Socket.IO.
 */
export const PROJECT_MONITOR_PROGRESS_PHASES = {
  started: "project-watch-started",
  finished: "project-watch-finished",
} as const;

/**
 * Bentuk payload event progres pantauan proyek.
 *
 * Setara dengan `GrowthEngineProgress` — field tambahan pantauan
 * proyek (`watchId`, `watchName`, `signalCount`, `leadCount`) sudah
 * ada di tipe itu, jadi tak ada tipe duplikat.
 */
export interface ProjectMonitorProgress {
  phase: string;
  watchId?: string;
  watchName?: string;
  message?: string;
  signalCount?: number;
  leadCount?: number;
}

/** Body pembuatan pantauan. */
export interface ProjectWatchInput {
  name: string;
  keyword: string;
  instagramHandles: string[];
  cronExpression?: string;
  timezone?: string;
}

/**
 * Normalisasi daftar handle Instagram.
 *
 * Meniru `normalizeHandle()` backend
 * (`backend/src/services/projectMonitor/signals.ts`): buang "@" di
 * depan, lowercase, lalu hanya simpan handle yang valid
 * (`/^[a-z0-9._]{2,40}$/`). Handle tak valid dibuang supaya tak ada
 * request sia-sia ke Instagram.
 *
 * Input boleh berupa array handle SUDAH dipisah, maupun satu string
 * BERKOMA ("@sanata, @sudutsipil") — keduanya menghasilkan array
 * handle bersih. Dipakai bersama oleh `buildWatchPayload` (server
 * payload) dan `WatchForm` (pratinjau di form).
 */
export function normalizeWatchHandles(handles: string[]): string[] {
  return handles
    .flatMap((handle) => handle.split(","))
    .map((handle) => handle.trim().replace(/^@+/, "").toLowerCase())
    .filter((handle) => /^[a-z0-9._]{2,40}$/.test(handle));
}

/**
 * Membangun payload pembuatan pantauan.
 *
 * Normalisasi handle memakai `normalizeWatchHandles()` — aturan yang
 * sama dengan `normalizeHandle()` backend.
 */
export function buildWatchPayload(input: ProjectWatchInput) {
  return {
    name: input.name,
    keyword: input.keyword,
    instagramHandles: normalizeWatchHandles(input.instagramHandles),
    cronExpression: input.cronExpression,
    timezone: input.timezone,
  };
}

/**
 * Pratinjau tag dari kata kunci.
 *
 * Meniru `deriveTags()` backend (`backend/src/services/projectMonitor/signals.ts`)
 * persis: lowercase, buang "#" di depan, hapus semua karakter non
 * `[a-z0-9]` dari basis, lalu tiap kata lebih dari 2 huruf jadi tag
 * tambahan. Basis tag selalu elemen pertama.
 *
 * Contoh: `"bangun rumah"` → `["bangunrumah", "rumah"]`.
 */
export function deriveWatchTags(keyword: string): string[] {
  const base = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9]+/g, "");

  if (!base) return [];

  const words = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

  const tags = new Set<string>();
  tags.add(base);
  for (const word of words) {
    if (word !== base) tags.add(word);
  }

  return Array.from(tags);
}
