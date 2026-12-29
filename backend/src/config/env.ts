/**
 * Sumber konfigurasi server — SATU TEMPAT.
 *
 * Semua variabel environment backend dibaca dari `backend/.env`. Tidak ada
 * lagi pembacaan dari root repo: dulu modul ini memuat `dotenv/config`
 * (yang mencari `.env` di folder kerja saat proses dijalankan) sekaligus
 * path eksplisit `backend/.env`. Karena `dotenv` tidak menimpa variabel yang
 * sudah ada, file di folder kerja selalu menang — artinya ada dua sumber
 * kebenaran, dan yangMana yang dipakai bergantung pada folder dari mana
 * backend dijalankan. Itu sumber bug konfigurasi yang membingungkan.
 *
 * Sekarang hanya `backend/.env` yang dimuat, apa pun folder kerjanya.
 */

import path from "path";
import dotenv from "dotenv";

// Path absolut menuju `backend/.env`.
//
// - Mode pengembangan: `src/config/env.ts` → `../../.env` = `backend/.env`.
// - Mode produksi (build): `dist/config/env.js` → `../../.env` = `backend/.env`.
//
// Kedua path menghasilkan lokasi yang sama, jadi tidak ada cabang.
const envPath = path.resolve(__dirname, "../../.env");
dotenv.config({ path: envPath });

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 5000),
  clientUrl: required("CLIENT_URL", "http://localhost:5001"),
  // Origin tambahan yang diizinkan untuk CORS, dipisah koma.
  //
  // Contoh: "https://sanatagroup.id,https://www.sanatagroup.id".
  // Kosongkan bila hanya `CLIENT_URL` yang boleh memanggil API.
  additionalClientUrls: (process.env.ADDITIONAL_CLIENT_URLS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0),
  databaseUrl: required("DATABASE_URL"),
  /**
   * Redirect URI untuk OAuth Meta (Facebook Login).
   *
   * Harus SAMA PERSIS dengan yang terdaftar di Meta for Developers, kalau
   * tidak Meta menolak dengan `redirect_uri_mismatch`. Kosongkan untuk
   * memakai origin request (cocok untuk dev lokal); di produksi sebaiknya
   * diisi eksplisit.
   */
  META_OAUTH_REDIRECT_URI: process.env.META_OAUTH_REDIRECT_URI ?? "",
  jwt: {
    accessSecret: required("JWT_ACCESS_SECRET"),
    refreshSecret: required("JWT_REFRESH_SECRET"),
    accessExpires: process.env.JWT_ACCESS_EXPIRES ?? "15m",
    refreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS ?? 7),
  },
  uploadDir: process.env.UPLOAD_DIR ?? "uploads",
  // Penyimpanan berkas: "local" (bawaan) atau "s3" untuk S3/Cloudflare R2.
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? "local") as "local" | "s3",
    bucket: process.env.S3_BUCKET ?? "",
    region: process.env.S3_REGION ?? "auto",
    endpoint: process.env.S3_ENDPOINT ?? "",
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL ?? "",
    keyPrefix: process.env.S3_KEY_PREFIX ?? "",
  },
  redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
  // Gateway WhatsApp OpenWA (self-hosted, REST API + webhook).
  //
  // Berbeda dengan generasi sebelumnya yang menjalankan socket Baileys di
  // dalam proses backend, OpenWA berjalan sebagai layanan terpisah. Backend
  // hanya jadi klien HTTP: satu panggilan REST untuk membuat/menjalankan
  // session, mengambil QR, dan mengirim pesan.
  //
  // - baseUrl  : origin OpenWA. Prefix `/api` ditambahkan otomatis oleh
  //              client, jadi isi hanya scheme + host + port.
  // - webhookUrl    : URL publik backend yang menerima event OpenWA.
  //              Harus bisa dijangkau OpenWA (HTTPS di produksi).
  // - timeoutMs     : tenggat umum untuk panggilan REST biasa (20 detik).
  // - startTimeoutMs: tenggat khusus "jalankan engine". Boot WhatsApp Web
  //              butuh 10-60 detik, jadi tenggat umum akan membatalkan
  //              sesi yang sebenarnya sedang berjalan.
  //
  // RAHASIA TIDAK ADA DI SINI. Kunci API dan kunci tanda tangan webhook
  // dibaca lewat resolver kredensial terpusat
  // (`services/credentialResolver.service.ts`) pada slot
  // `openwa.api_key` dan `openwa.webhook_secret`. Menyimpannya di sini
  // akan membuat dua sumber kebenaran untuk nilai yang sama.
  openwa: {
    baseUrl: (process.env.OPENWA_BASE_URL ?? "http://localhost:2785").replace(/\/+$/, ""),
    webhookUrl: process.env.OPENWA_WEBHOOK_URL ?? "",
    timeoutMs: Number(process.env.OPENWA_TIMEOUT_MS ?? 20000),
    startTimeoutMs: Number(process.env.OPENWA_START_TIMEOUT_MS ?? 90000),
  },
  // Callback (webhook) kanal media sosial non-WhatsApp.
  //
  // Rahasia Meta (app secret + verify token) dan Telegram (secret token)
  // TIDAK lagi dibaca di sini — semuanya lewat resolver kredensial terpusat
  // pada slot `meta.app_secret`, `meta.verify_token`, dan
  // `telegram.webhook_secret`.
  //
  // Semua nilai bersifat opsional: bila kosong, route callback menolak
  // delivery (aman) alih-alih menerima payload tanpa verifikasi.
  //
  // Notifikasi email. Password SMTP juga lewat resolver kredensial terpusat
  // (slot `smtp.password`) — host, port, dan pengguna tetap di sini karena
  // bukan rahasia. Bila host kosong, notifikasi email dilewati tanpa
  // mengganggu API.
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    from: process.env.SMTP_FROM ?? "Sanata Construction <no-reply@sanatagroup.id>",
    notifyTo: process.env.INQUIRY_NOTIFY_TO ?? "",
  },
  // Layanan AI untuk chatbot widget & bantuan konten (protokol OpenAI-compatible).
  //
  // Base URL dan model bukan rahasia, jadi tetap dibaca dari environment.
  // API key TIDAK lagi dibaca di sini — nilainya lewat resolver kredensial
  // terpusat (slot `ai.primary`), yang menggabungkan kredensial panel dan
  // environment.
  ai: {
    apiUrl: (process.env.AI_API_URL ?? process.env.BLUEPACK_API_URL ?? "https://ai.bluepack.my.id/v1").replace(/\/+$/, ""),
    model: process.env.AI_MODEL ?? process.env.BLUEPACK_MODEL ?? "bluepack-coding",
  },
};
