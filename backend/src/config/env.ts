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
  // Gateway WhatsApp berbasis Baileys berjalan di dalam proses backend.
  // Tidak ada URL gateway atau API key — admin cukup memberi nama perangkat
  // lalu memindai QR. Folder session diatur lewat WHATSAPP_SESSIONS_DIR.
  baileys: {
    sessionsDir: process.env.WHATSAPP_SESSIONS_DIR ?? "./whatsapp-sessions",
  },
  // Opsional: bila kosong, notifikasi email dilewati tanpa mengganggu API.
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "Sanata Construction <no-reply@sanata.id>",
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
