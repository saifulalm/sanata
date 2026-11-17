/**
 * Pembaca secret webhook OpenWA untuk skrip verifikasi.
 *
 * MASALAH
 * -------
 * Backend membaca secret lewat resolver kredensial terpusat
 * (`credentialResolver.service.ts`):
 *
 *   1. Baris `ApiCredential` dengan `key = "openwa.webhook_secret"` — ini
 *      sumber kebenaran utama, dikelola admin lewat panel.
 *   2. Variabel environment `OPENWA_WEBHOOK_SECRET` sebagai cadangan.
 *
 * Skrip verifikasi lama membaca `.env` saja. Begitu admin memindahkan secret
 * ke panel admin, seluruh skrip verifikasi gagal dengan "Signature webhook
 * tidak valid" (401) — gejalanya seperti fitur rusak, padahal hanya
 * konfigurasi skrip yang salah.
 *
 * SOLUSI
 * ------
 * Modul ini memakai resolver yang SAMA dengan backend, jadi selalu sama
 * dengan yang dipakai server. `OPENWA_WEBHOOK_SECRET` dari environment tetap
 * dipakai sebagai cadangan terakhir.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Ambil secret webhook OpenWA yang aktif.
 *
 * @returns Secret, atau string kosong bila tidak ditemukan di mana pun.
 * @throws Error bila secret tidak ditemukan sama sekali. Melanjutkan dengan
 * secret kosong berarti menandatangani payload dengan HMAC kosong — webhook
 * palsu akan terkirim ke server (mungkin produksi). Itu lebih buruk daripada
 * gagal cepat.
 */
export async function readOpenwaWebhookSecret(): Promise<string> {
  // 1. Sumber yang sama dengan backend: panel admin lebih diutamakan.
  try {
    const { resolveCredential, CREDENTIAL_SLOTS } = await import(
      "@/services/credentialResolver.service"
    );
    const value = await resolveCredential(CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET);
    if (value && value.length > 0) return value;
  } catch (error) {
    // Modul tidak bisa dimuat (mis. dipanggil di luar konteks backend) —
    // lanjut ke pembacaan .env manual.
    //
    // Catatan keamanan: pesan error dicetak tanpa nilai rahasia. Error dari
    // driver DB atau `env.ts` bisa memuat isi environment, jadi isinya TIDAK
    // boleh ikut dicetak mentah-mentah.
    console.error(
      `[verify] Gagal membaca secret via resolver: ${
        error instanceof Error ? error.name : "Error"
      }`
    );
  }

  // 2. Cadangan: baca dari backend/.env (env fallback yang sama).
  const fromEnv = readEnvValue("OPENWA_WEBHOOK_SECRET");
  if (fromEnv && fromEnv.length > 0) return fromEnv;

  // 3. Tidak ada secret di mana pun — gagal cepat.
  throw new Error(
    "Secret webhook OpenWA tidak ditemukan. Set OPENWA_WEBHOOK_SECRET di backend/.env " +
      "atau simpan kredensial 'openwa.webhook_secret' lewat panel admin."
  );
}

/**
 * Ambil nilai variabel dari `backend/.env`.
 *
 * @param key Nama variabel.
 * @returns Nilai tanpa tanda kutip, atau string kosong.
 */
export function readEnvValue(key: string): string {
  try {
    const content = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    const match = content.match(
      new RegExp(`^\\s*${key}\\s*=\\s*["']?([^"'\\n]+)`, "m")
    );
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
}

/**
 * Entrypoint mandiri: `npx tsx scripts/lib/openwaWebhookSecret.ts --print-secret`.
 *
 * Dipakai skrip verifikasi Python yang tidak bisa mengimpor modul
 * TypeScript secara langsung. Secret ditulis ke stdout — jadi skrip
 * pemanggil jangan pernah mencetak keluaran itu ke log.
 */
async function main(): Promise<void> {
  const secret = await readOpenwaWebhookSecret();
  process.stdout.write(secret);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(
      error instanceof Error ? error.message : "Secret webhook tidak tersedia."
    );
    process.exit(1);
  });
}
