/**
 * Tipe bersama untuk fitur "Pantau Proyek Konstruksi".
 *
 * Modul ini purely type — tanpa logika, tanpa I/O. Dipakai oleh lapisan
 * deteksi sinyal (Task 1) sampai lapisan penyimpanan prospek (Task 7).
 */

/** Status pengambilan data dari satu sumber penemuan (Threads, Instagram, dsb). */
export type ProjectSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "TIDAK_DIIZINKAN"
  | "TIDAK_TERSEDIA"
  | "ERROR";

/** Peran orang yang sedang membangun, menurut jenis framanya. */
export type ProjectRole =
  | "PEMILIK_PROYEK"
  | "KONTRAKTOR"
  | "MATERIAL"
  | "KOMENTATOR";

/** Saluran dari mana bukti teks sebuah signal berasal. */
export type ProjectEvidenceChannel = "POST" | "COMMENT" | "BIO" | "ARTICLE";

/**
 * Satu item mentah hasil penemuan, sebelum diklasifikasi.
 *
 * `evidenceText` adalah potongan teks yang jadi bukti orang ini sedang
 * membangun; `bioText` & `externalUrl` hanya sumber kontak yang sah.
 */
export interface RawDiscoveryItem {
  platform: string;
  username: string;
  displayName: string | null;
  profileUrl: string | null;
  evidenceText: string;
  evidenceChannel: ProjectEvidenceChannel;
  evidenceUrl: string | null;
  publishedAt: Date | null;
  bioText?: string | null;
  externalUrl?: string | null;
}

/** Hasil pengambilan data dari satu sumber penemuan. */
export interface ProjectSourceOutcome {
  label: string;
  platform: string;
  status: ProjectSourceStatus;
  itemCount: number;
  message?: string;
}

/** Hasil klasifikasi intensi & peran dari satu teks bukti. */
export interface ProjectSignalAnalysis {
  role: ProjectRole;
  intentScore: number;
  intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  locationText: string | null;
  matchedPhrases: string[];
}
