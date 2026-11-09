/**
 * Enkripsi kredensial media sosial.
 *
 * Kredensial Instagram/Threads (password, token, cookies) tidak boleh disimpan
 * mentah di database maupun bocor ke log. Modul ini memakai AES-256-GCM dengan
 * kunci turunan dari `JWT_ACCESS_SECRET` sehingga tidak perlu menambah
 * variabel environment baru di server produksi.
 *
 * Format ciphertext: `<iv-base64>:<authTag-base64>:<payload-base64>`.
 */

import crypto from "crypto";
import { env } from "@/config/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

let cachedKey: Buffer | null = null;

/**
 * Turunkan kunci 32 byte dari secret aplikasi memakai SHA-256.
 * `env.jwt.accessSecret` dijamin ada karena `config/env` memvalidasinya saat boot.
 */
function getKey(): Buffer {
  if (!cachedKey) {
    cachedKey = crypto.createHash("sha256").update(env.jwt.accessSecret).digest();
  }
  return cachedKey;
}

/**
 * Enkripsi string biasa menjadi ciphertext AES-256-GCM.
 * Mengembalikan `null` bila input kosong agar kolom DB tetap null.
 */
export function encryptSecret(plain: string | null | undefined): string | null {
  if (plain === null || plain === undefined || plain === "") return null;

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv.toString("base64"), authTag.toString("base64"), encrypted.toString("base64")].join(":");
}

/**
 * Dekripsi ciphertext hasil `encryptSecret`.
 * Mengembalikan `null` bila input kosong. Melempar error bila ciphertext rusak
 * atau bukan dibuat dengan secret yang sama.
 */
export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;

  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Format ciphertext tidak valid.");
  }

  const [ivPart, tagPart, dataPart] = parts;
  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivPart, "base64"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new Error("Gagal mendekripsi kredensial. Secret server mungkin berubah.");
  }
}

/** Enkripsi objek JSON (mis. cookies / state sesi). */
export function encryptJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return encryptSecret(JSON.stringify(value));
}

/** Dekripsi objek JSON hasil `encryptJson`. */
export function decryptJson<T = unknown>(payload: string | null | undefined): T | null {
  const raw = decryptSecret(payload);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Masking untuk ditampilkan di UI — jangan pernah kirim nilai penuh ke klien.
 * Contoh: `abcd****wxyz`.
 */
export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 4) return "****";
  return `${value.slice(0, 2)}****${value.slice(-2)}`;
}
