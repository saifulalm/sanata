import type { LeadIntent } from "@/services/socialRadar/LeadProfileEnricher";

/**
 * Tipe bersama untuk fitur "Pantau Proyek Konstruksi".
 *
 * Modul ini purely type — tanpa logika, tanpa I/O. Dipakai oleh lapisan
 * deteksi sinyal (Task 1) sampai lapisan penyimpanan prospek (Task 7).
 */

/**
 * Status pengambilan data dari satu sumber penemuan (Threads, Instagram, dsb).
 *
 * `BELUM_DIJALANKAN` berarti sumbernya belum pernah dijalankan — bukan
 * sumbernya gagal. Status ini dipakai supaya panel admin bisa
 * membedakan "belum ada siklus" dari "sumber mati".
 */
export type ProjectSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "TIDAK_DIIZINKAN"
  | "TIDAK_TERSEDIA"
  | "BELUM_DIJALANKAN"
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

/**
 * Field dasar yang dipakai bersama oleh kedua cabang union
 * `ProjectSourceOutcome`.
 */
interface ProjectSourceOutcomeBase {
  label: string;
  platform: string;
  itemCount: number;
}

/**
 * Hasil pengambilan data dari satu sumber penemuan.
 *
 * Union diskriminan: `message` WAJIB ada saat status bukan "OK" supaya
 * tidak ada sumber gagal yang lolos tanpa penjelasan.
 */
export type ProjectSourceOutcome =
  | (ProjectSourceOutcomeBase & {
      status: "OK";
      message?: string;
    })
  | (ProjectSourceOutcomeBase & {
      status: Exclude<ProjectSourceStatus, "OK">;
      message: string;
    });

/** Hasil klasifikasi intensi & peran dari satu teks bukti. */
export interface ProjectSignalAnalysis {
  role: ProjectRole;
  intentScore: number;
  intentLabel: LeadIntent;
  locationText: string | null;
  matchedPhrases: string[];
}
