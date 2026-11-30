/**
 * setup-env.js — menyalin file .env.example menjadi .env (versi nyata).
 *
 * Dipakai sekali setelah clone repo, supaya developer tidak perlu menyalin
 * file secara manual dan tidak salah menimpa .env yang sudah ada.
 *
 * Perilaku:
 *   - File tujuan sudah ada  -> dilewati (tidak menimpa, tidak menghapus).
 *   - File contoh tidak ada -> dilewati dengan peringatan.
 *   - Tidak pernah menyalin nilai rahasia: file contoh sudah berisi nilai
 *     placeholder, jadi aman untuk masuk repository.
 *
 * Pemakaian:
 *   node scripts/setup-env.js
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

/** Pasangan (file contoh, file tujuan) yang harus disalin. */
const TARGETS = [
  { from: "backend/.env.example", to: "backend/.env" },
  { from: "frontend-next/.env.example", to: "frontend-next/.env.local" },
];

let dibuat = 0;
let dilewati = 0;

for (const target of TARGETS) {
  const from = path.join(ROOT, target.from);
  const to = path.join(ROOT, target.to);

  if (!fs.existsSync(from)) {
    console.warn(`[lewati] File contoh tidak ditemukan: ${target.from}`);
    dilewati += 1;
    continue;
  }

  if (fs.existsSync(to)) {
    console.log(`[lewati] Sudah ada, tidak ditimpa: ${target.to}`);
    dilewati += 1;
    continue;
  }

  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(`[buat  ] ${target.from} -> ${target.to}`);
  dibuat += 1;
}

console.log("");
console.log(`Selesai. ${dibuat} file dibuat, ${dilewati} dilewati.`);
console.log("Langkah berikutnya:");
console.log("  1. Edit backend/.env — ganti DATABASE_URL, JWT_ACCESS_SECRET,");
console.log("     JWT_REFRESH_SECRET (lihat komentar di dalam file).");
console.log("  2. node startDatabase.js setup");
console.log("  3. npm run dev:backend  dan  npm run dev:web");
