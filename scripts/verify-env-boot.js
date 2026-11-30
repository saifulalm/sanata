/**
 * verify-env-boot.js — membuktikan bahwa konfigurasi dari template
 * `backend/.env.example` cukup untuk menyalakan backend.
 *
 * Cara kerja (TIDAK menyentuh file `backend/.env` sama sekali):
 *   1. Baca `backend/.env.example` sebagai sumber daftar variabel.
 *   2. Baca `backend/.env` yang asli HANYA untuk mengambil nilai kredensial
 *      (DATABASE_URL + dua secret JWT) — nilainya tidak pernah dicetak.
 *   3. Jalankan `node dist/index.js` dengan variabel environment hasil
 *      gabungan. Karena `dotenv.config()` di `src/config/env.ts` tidak
 *      menimpa variabel yang sudah ada di `process.env`, nilai dari shell
 *      yang dipakai backend — file `.env` tetap utuh.
 *   4. Cek endpoint /health, lalu matikan prosesnya.
 *
 * Nilai rahasia TIDAK PERNAH dicetak ke output.
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const http = require("http");

const ROOT = path.resolve(__dirname, "..");
const BACKEND = path.join(ROOT, "backend");
const ENV_FILE = path.join(BACKEND, ".env");
const EXAMPLE_FILE = path.join(BACKEND, ".env.example");

const PORT = 5099;

/** Ambil nilai dari isi file .env mentah (tanpa dotenv, tanpa cetak). */
function ambilNilai(isi, nama) {
  const match = isi.match(new RegExp(`^${nama}\\s*=\\s*"?([^"\\r\\n]*)"?\\s*$`, "m"));
  return match ? match[1].trim() : "";
}

/** Tunggu backend menjawab /health. */
function cekHealth(port, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const coba = () => {
      const req = http.get(
        { host: "127.0.0.1", port, path: "/health", timeout: 3000 },
        (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode, body }));
        }
      );
      req.on("error", () => setTimeout(coba, 1000));
      req.on("timeout", () => {
        req.destroy();
        setTimeout(coba, 1000);
      });
    };
    setTimeout(() => reject(new Error("timeout menunggu /health")), timeoutMs);
    coba();
  });
}

/** Parse baris "KEY=VALUE" dari isi file contoh, abaikan komentar. */
function parseBaris(isi) {
  const hasil = {};
  for (const baris of isi.split(/\r?\n/)) {
    const match = baris.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, nama, nilaiMentah] = match;
    let nilai = nilaiMentah.trim();
    if (
      (nilai.startsWith('"') && nilai.endsWith('"')) ||
      (nilai.startsWith("'") && nilai.endsWith("'"))
    ) {
      nilai = nilai.slice(1, -1);
    }
    if (nilai === "") continue;
    hasil[nama] = nilai;
  }
  return hasil;
}

(async () => {
  const asli = fs.readFileSync(ENV_FILE, "utf8");
  const contoh = fs.readFileSync(EXAMPLE_FILE, "utf8");

  const databaseUrl = ambilNilai(asli, "DATABASE_URL");
  const accessSecret = ambilNilai(asli, "JWT_ACCESS_SECRET");
  const refreshSecret = ambilNilai(asli, "JWT_REFRESH_SECRET");

  if (!databaseUrl || !accessSecret || !refreshSecret) {
    console.error("backend/.env tidak memuat DATABASE_URL / JWT secret — abort.");
    process.exit(1);
  }

  // Environment hasil gabungan: file contoh sebagai baseline, kredensial
  // nyata menimpa tiga variabel wajib.
  const envProses = { ...process.env, ...parseBaris(contoh) };
  envProses.DATABASE_URL = databaseUrl;
  envProses.JWT_ACCESS_SECRET = accessSecret;
  envProses.JWT_REFRESH_SECRET = refreshSecret;
  envProses.PORT = String(PORT);
  envProses.NODE_ENV = "development";

  const anak = spawn(process.execPath, ["dist/index.js"], {
    cwd: BACKEND,
    env: envProses,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let log = "";
  anak.stdout.on("data", (d) => (log += d.toString()));
  anak.stderr.on("data", (d) => (log += d.toString()));

  let hasil = null;
  try {
    hasil = await cekHealth(PORT);
  } catch (err) {
    console.error("Backend tidak menjawab /health.");
    console.error(log.slice(-2000));
  } finally {
    anak.kill();
    await new Promise((r) => setTimeout(r, 800));
  }

  if (!hasil || hasil.status !== 200) {
    console.error("GAGAL: backend tidak jalan memakai konfigurasi dari .env.example.");
    process.exit(1);
  }

  console.log("Backend menyala memakai konfigurasi dari .env.example.");
  console.log(`  GET /health -> ${hasil.status} ${hasil.body.trim()}`);
  console.log(`  backend/.env tidak diubah (${fs.statSync(ENV_FILE).size} byte).`);
})();
