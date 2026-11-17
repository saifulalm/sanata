/**
 * Helper status koneksi akun pengirim.
 *
 * Modul ini SENGAJA tidak memakai `server-only` supaya bisa diimpor oleh
 * komponen client (formulir kampanye). Modul `marketing.ts` tetap
 * `server-only` karena ia memanggil API backend.
 */

import type { MarketingConnection } from "@/lib/marketing";

/**
 * Koneksi yang benar-benar bisa dipakai untuk mengirim pesan.
 *
 * Koneksi harus aktif DAN tersambung ke gateway. Koneksi berstatus ERROR
 * atau DISCONNECTED tetap ditampilkan ke admin — supaya ia tahu akun itu
 * bermasalah — tapi tidak boleh dipilih sebagai pengirim.
 */
export function isUsableForSending(connection: MarketingConnection): boolean {
  return connection.isEnabled && connection.status === "CONNECTED";
}

/** Label status koneksi yang dipahami admin. */
export function connectionStatusLabel(connection: MarketingConnection): string {
  switch (connection.status) {
    case "CONNECTED":
      return "Tersambung";
    case "CONNECTING":
      return "Menyambung";
    case "QR_READY":
      return "Siap-taut QR";
    case "ERROR":
      return "Perlu perhatian";
    case "DISCONNECTED":
      return "Terputus";
    default:
      return connection.status || "Belum diperiksa";
  }
}
