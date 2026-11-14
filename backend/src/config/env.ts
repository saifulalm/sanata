import "dotenv/config";

// Explicit path untuk production deployment
import path from "path";
const envPath = path.resolve(__dirname, "../../.env");
require("dotenv").config({ path: envPath });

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
  // - apiKey   : kunci API OpenWA (header `X-API-Key`). Diteruskan juga
  //              sebagai fallback kalau kunci disimpan lewat encrypted
  //              credential admin (`ApiCredential`).
  // - webhookSecret : kunci HMAC-SHA256 yang dipakai OpenWA untuk menandatangani
  //              setiap delivery webhook (header `X-OpenWA-Signature`).
  //              WAJIB diisi di produksi — tanpa ini delivery webhook tidak
  //              bertanda tangan dan backend tidak bisa memverifikasinya.
  // - webhookUrl    : URL publik backend yang menerima event OpenWA.
  //              Harus bisa dijangkau OpenWA (HTTPS di produksi).
  openwa: {
    baseUrl: (process.env.OPENWA_BASE_URL ?? "http://localhost:2785").replace(/\/+$/, ""),
    apiKey: process.env.OPENWA_API_KEY ?? "",
    webhookSecret: process.env.OPENWA_WEBHOOK_SECRET ?? "",
    webhookUrl: process.env.OPENWA_WEBHOOK_URL ?? "",
    timeoutMs: Number(process.env.OPENWA_TIMEOUT_MS ?? 20000),
  },
  // Callback (webhook) kanal media sosial non-WhatsApp.
  //
  // - metaAppSecret : app secret Meta. Dipakai memverifikasi tanda tangan
  //                   `X-Hub-Signature-256` pada setiap delivery dari
  //                   Messenger/Instagram. Tanpa ini, delivery Meta hanya
  //                   bisa dicek lewat `hub.verify_token` saat pendaftaran —
  //                   setelah itu tidak ada verifikasi payload sama sekali.
  // - metaVerifyToken : token yang Meta kirim saat verifikasi callback
  //                   (query `hub.verify_token`). Boleh berbeda dari app
  //                   secret.
  // - telegramSecret : secret token yang diminta saat mendaftarkan webhook
  //                   bot Telegram. Telegram mengirimkannya di header
  //                   `X-Telegram-Bot-Api-Secret-Token`.
  //
  // Semua nilai bersifat opsional: bila kosong, route callback menolak
  // delivery (aman) alih-alih menerima payload tanpa verifikasi.
  social: {
    metaAppSecret: process.env.META_APP_SECRET ?? "",
    metaVerifyToken: process.env.META_VERIFY_TOKEN ?? "",
    telegramSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? "",
  },
  // Opsional: bila kosong, notifikasi email dilewati tanpa mengganggu API.
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "Sanata Construction <no-reply@sanatagroup.id>",
    notifyTo: process.env.INQUIRY_NOTIFY_TO ?? "",
  },
  // Layanan AI untuk chatbot widget & bantuan konten (protokol OpenAI-compatible).
  // Nama variabel AI_* diprioritaskan; BLUEPACK_* dipertahankan untuk kompatibilitas
  // dengan berkas .env yang sudah berjalan.
  ai: {
    apiUrl: (process.env.AI_API_URL ?? process.env.BLUEPACK_API_URL ?? "https://ai.bluepack.my.id/v1").replace(/\/+$/, ""),
    apiKey: process.env.AI_API_KEY ?? process.env.BLUEPACK_API_KEY ?? "",
    model: process.env.AI_MODEL ?? process.env.BLUEPACK_MODEL ?? "bluepack-coding",
  },
};
