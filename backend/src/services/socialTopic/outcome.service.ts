/**
 * Status per sumber untuk orkestrasi riset topik.
 *
 * MASALAH YANG DISOLUSIKAN (audit 2026-12-01):
 *
 * Endpoint pencarian menggabungkan N sumber (Instagram, Threads, Facebook,
 * Google News). Sebelumnya kegagalan satu sumber langsung dibuang, jadi
 * panel menampilkan "0 hasil" tanpa penjelasan apa pun — admin tak bisa
 * membedakan:
 *
 *  - sumbernya memang sepi (tag tak ada posting),
 *  - sumbernya error (timeout, 403),
 *  - sumbernya butuh login (Meta memblokir scraping tanpa sesi).
 *
 * Modul ini memberi setiap sumber status yang bisa ditampilkan manusia.
 *
 * Aturan penting: sumber yang berhasil lewat jalur publik (tanpa sesi
 * login) TIDAK boleh ditandai bermasalah. Kelengkapan datanya memang
 * berkurang, tapi itu dilaporkan lewat flag `degraded`, bukan `status`.
 */

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Status yang mungkin dimiliki sebuah sumber. */
export type SourceStatus =
  /** Sumber mengembalikan hasil. */
  | "OK"
  /** Sumber merespons normal tapi tidak menemukan apa pun. */
  | "GAGAL_SUNYI"
  /** Sumber butuh sesi login untuk bisa digali. */
  | "BUTUH_LOGIN"
  /** Sumber gagal total (error jaringan, blokir, dsb). */
  | "ERROR";

/** Sumber pencarian yang dikenal modul ini. */
export type OutcomeSource = "INSTAGRAM" | "THREADS" | "FACEBOOK" | "GOOGLE_NEWS";

/** Sumber yang butuh sesi login agar bisa digali sepenuhnya. */
const SOURCES_NEEDING_LOGIN: OutcomeSource[] = ["INSTAGRAM", "THREADS", "FACEBOOK"];

/** Label yang bisa dibaca manusia untuk tiap sumber. */
const SOURCE_LABELS: Record<OutcomeSource, string> = {
  INSTAGRAM: "Instagram",
  THREADS: "Threads",
  FACEBOOK: "Facebook",
  GOOGLE_NEWS: "Google News",
};

/**
 * Bentuk minimal item hasil pencarian.
 *
 * Sengaja TANPA index signature — supaya tipe konkret (mis. `TopicItem`)
 * bisa dipakai langsung tanpa harus menambah index signature.
 */
export interface OutcomeItemShape {
  platform?: string;
  title?: string | null;
  url?: string;
}

/** Item hasil pencarian — bentuk minimal yang dibutuhkan modul ini. */
export type OutcomeItem = OutcomeItemShape;

/** Hasil lengkap satu sumber. */
export interface SourceOutcome<TItem = OutcomeItemShape> {
  /** Kode sumber. */
  source: OutcomeSource;
  /** Label human-readable. */
  label: string;
  /** Status sumber. */
  status: SourceStatus;
  /** Jumlah item yang ditemukan (tidak pernah negatif). */
  count: number;
  /** Item yang ditemukan. */
  items: TItem[];
  /** Penjelasan singkat kalau ada masalah. */
  message: string | null;
  /** Jalur publik dipakai, kelengkapan data berkurang. */
  degraded: boolean;
}

/** Masukan klasifikasi — hasil scraping mentah sebuah sumber. */
export interface SourceOutcomeInput<TItem = OutcomeItemShape> {
  count: number;
  items?: TItem[];
  /** Sumber butuh login tapi tak punya sesi. */
  needsLogin?: boolean;
  /** Sumber gagal. */
  error?: string | null;
  /** Override pesan untuk kasus khusus (mis. sumber tak tersedia). */
  message?: string | null;
  /** Hanya jalur publik yang bisa dipakai. */
  degraded?: boolean;
}

/* -------------------------------------------------------------------------
 * Klasifikasi
 * ---------------------------------------------------------------------- */

/**
 * Menggolongkan hasil mentah sebuah sumber menjadi status yang bisa
 * ditampilkan.
 *
 * Urutan pemeriksaan penting: error Didahulukan atas "butuh login",
 * karena error yang terjadi tak boleh disamarkan jadi permintaan login.
 */
export function classifySourceOutcome<TItem = OutcomeItemShape>(
  source: OutcomeSource,
  input: SourceOutcomeInput<TItem>
): SourceOutcome<TItem> {
  const items = input.items ?? [];
  const degraded = input.degraded === true;

  // Jumlah harus konsisten dengan isi. Kalau daftar item diberikan, itu
  // yang jadi acuan — input yang tak konsisten (count 2 tapi 1 item)
  // akan membuat panel menampilkan angka yang tak cocok dengan isi.
  const count =
    input.items !== undefined
      ? items.length
      : Math.max(0, input.count ?? 0);

  // 1. Error → status ERROR.
  if (input.error) {
    return {
      source,
      label: SOURCE_LABELS[source],
      status: "ERROR",
      count,
      items,
      message: input.message ?? input.error,
      degraded,
    };
  }

  // 2. Ada hasil → OK, apa pun kondisi lainnya.
  if (count > 0) {
    return {
      source,
      label: SOURCE_LABELS[source],
      status: "OK",
      count,
      items,
      message: null,
      degraded,
    };
  }

  // 3. Kosong tapi butuh login → BUTUH_LOGIN.
  if (input.needsLogin) {
    return {
      source,
      label: SOURCE_LABELS[source],
      status: "BUTUH_LOGIN",
      count,
      items,
      message:
        input.message ??
        (SOURCES_NEEDING_LOGIN.includes(source)
          ? `${SOURCE_LABELS[source]} butuh sesi login untuk pencarian penuh.`
          : `${SOURCE_LABELS[source]} butuh sesi login.`),
      degraded,
    };
  }

  // 4. Kosong normal → GAGAL_SUNYI.
  return {
    source,
    label: SOURCE_LABELS[source],
    status: "GAGAL_SUNYI",
    count,
    items,
    message: `${SOURCE_LABELS[source]} tidak menemukan hasil untuk kata kunci ini.`,
    degraded,
  };
}

/**
 * Membangun outcome lengkap untuk sebuah sumber.
 *
 * Fungsi ini adalah pintasan yang dipakai orkestrator: hasil scraping
 * mentah langsung diklasifikasi menjadi outcome siap tampil.
 */
export function buildSourceOutcome<TItem = OutcomeItemShape>(
  source: OutcomeSource,
  input: SourceOutcomeInput<TItem>
): SourceOutcome<TItem> {
  return classifySourceOutcome(source, input);
}
