/**
 * verifikasi-env.js — memastikan file .env.example punya semua variabel yang
 * dibutuhkan aplikasi, dan tidak memuat nilai rahasia yang nyata.
 *
 * Dijalankan sebagai bagian dari verifikasi README/env example.
 *   node scripts/verify-env-example.js
 */

const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const ROOT = path.resolve(__dirname, "..");

/** Variabel yang WAJIB ada dan wajib diisi nilai non-placeholder. */
const REQUIRED = [
  "DATABASE_URL",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "CLIENT_URL",
];

/** Variabel opsional yang juga sebaiknya ada di file contoh. */
const OPTIONAL = [
  "PORT",
  "NODE_ENV",
  "ADDITIONAL_CLIENT_URLS",
  "UPLOAD_DIR",
  "REDIS_URL",
  "STORAGE_DRIVER",
  "DOCUMENT_ORG_CODE",
  "AI_API_URL",
  "AI_MODEL",
  "AI_API_KEY",
  "BLUEPACK_API_URL",
  "BLUEPACK_API_KEY",
  "BLUEPACK_MODEL",
  "OPENWA_BASE_URL",
  "OPENWA_API_KEY",
  "OPENWA_WEBHOOK_SECRET",
  "OPENWA_WEBHOOK_URL",
  "OPENWA_TIMEOUT_MS",
  "OPENWA_START_TIMEOUT_MS",
  "META_APP_SECRET",
  "META_VERIFY_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "INQUIRY_NOTIFY_TO",
  "S3_BUCKET",
  "S3_REGION",
  "S3_ENDPOINT",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_PUBLIC_BASE_URL",
  "S3_KEY_PREFIX",
  "SCRAPE_ALLOWED_HOSTS",
  "POSTIZ_API_KEY",
];

const FRONTEND_REQUIRED = [
  "NEXT_PUBLIC_API_URL",
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_MAINTENANCE_MODE",
];

/** Nilai yang menandakan belum diisi — dipakai untuk deteksi kebocoran rahasia. */
const PLACEHOLDERS = ["change-me", "ganti-", "your-", "xxx", "todo"];

let gagal = 0;

// --- Backend ----------------------------------------------------------------
const backendExample = path.join(ROOT, "backend/.env.example");
console.log("backend/.env.example");
const backend = dotenv.parse(fs.readFileSync(backendExample, "utf8"));

for (const key of REQUIRED) {
  const nilai = backend[key];
  if (nilai === undefined || nilai === "") {
    console.error(`  [GAGAL] ${key} tidak ada / kosong di file contoh.`);
    gagal += 1;
    continue;
  }
  console.log(`  [OK]    ${key}`);
}

for (const key of OPTIONAL) {
  if (!(key in backend)) {
    console.error(`  [GAGAL] ${key} tidak ada di file contoh.`);
    gagal += 1;
  }
}
console.log("");

// --- Frontend ---------------------------------------------------------------
const frontendExample = path.join(ROOT, "frontend-next/.env.example");
console.log("frontend-next/.env.example");
const frontend = dotenv.parse(fs.readFileSync(frontendExample, "utf8"));
for (const key of FRONTEND_REQUIRED) {
  const nilai = frontend[key];
  if (nilai === undefined || nilai === "") {
    console.error(`  [GAGAL] ${key} tidak ada / kosong di file contoh.`);
    gagal += 1;
    continue;
  }
  console.log(`  [OK]    ${key}`);
}
console.log("");

// --- Sanity: tidak ada rahasia nyata yang bocor ke file contoh ---------------
const bocor = [];
for (const [key, value] of Object.entries(backend)) {
  if (!value) continue;
  if (/^(AI_API_KEY|BLUEPACK_API_KEY|OPENWA_API_KEY|OPENWA_WEBHOOK_SECRET|META_APP_SECRET|META_VERIFY_TOKEN|TELEGRAM_WEBHOOK_SECRET|SMTP_PASS|S3_SECRET_ACCESS_KEY|S3_ACCESS_KEY_ID|DATABASE_URL|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET)$/.test(key)) {
    // Nilai placeholder boleh, nilai acak yang panjang tidak.
    if (value.length >= 20 && !PLACEHOLDERS.some((p) => value.toLowerCase().includes(p.toLowerCase()))) {
      bocor.push(key);
    }
  }
}
if (bocor.length > 0) {
  console.error(`[GAGAL] File contoh memuat nilai yang terlihat seperti rahasia nyata: ${bocor.join(", ")}`);
  gagal += 1;
} else {
  console.log("[OK]    Tidak ada nilai rahasia nyata di file contoh.");
}

console.log("");
if (gagal > 0) {
  console.error(`Verifikasi GAGAL: ${gagal} masalah.`);
  process.exit(1);
}
console.log("Verifikasi OK: seluruh file .env.example lengkap dan aman.");
