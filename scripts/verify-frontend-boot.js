/**
 * verify-frontend-boot.js — membuktikan bahwa konfigurasi dari
 * `frontend-next/.env.example` cukup untuk menjalankan situs Next.js.
 *
 * Cara kerja (TIDAK menyentuh `frontend-next/.env.local`):
 *   1. Parse `frontend-next/.env.example` sebagai environment.
 *   2. Jalankan `next start` di port bebas memakai hasil build yang ada.
 *   3. Cek respons HTTP untuk `/`, `/admin/login`, dan `/client/login`.
 *   4. Matikan prosesnya.
 *
 * Variabel yang di-prefix NEXT_PUBLIC_ di-bundle saat build, jadi kalau
 * `.next` belum dibangun, skrip ini hanya memvalidasi sisi runtime.
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const http = require("http");

const ROOT = path.resolve(__dirname, "..");
const FRONTEND = path.join(ROOT, "frontend-next");
const EXAMPLE_FILE = path.join(FRONTEND, ".env.example");

const PORT = 5098;
const RUTE = ["/", "/admin/login", "/client/login"];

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

/** Tunggu server menjawab route tertentu. */
function cekRoute(port, route, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const coba = () => {
      const req = http.get(
        { host: "127.0.0.1", port, path: route, timeout: 5000 },
        (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode, panjang: body.length }));
        }
      );
      req.on("error", () => setTimeout(coba, 1000));
      req.on("timeout", () => {
        req.destroy();
        setTimeout(coba, 1000);
      });
    };
    setTimeout(() => reject(new Error(`timeout menunggu ${route}`)), timeoutMs);
    coba();
  });
}

(async () => {
  const contoh = fs.readFileSync(EXAMPLE_FILE, "utf8");
  const envProses = { ...process.env, ...parseBaris(contoh), PORT: String(PORT) };

  // Binary `next` bisa berada di node_modules workspace atau di root repo
  // (npm workspaces hoist ke atas).
  const kandidat = [
    path.join(FRONTEND, "node_modules", "next", "dist", "bin", "next"),
    path.join(ROOT, "node_modules", "next", "dist", "bin", "next"),
  ];
  const binNext = kandidat.find((p) => fs.existsSync(p));
  if (!binNext) {
    console.error("Binary `next` tidak ditemukan — jalankan `npm install` dulu.");
    process.exit(1);
  }

  const anak = spawn(
    process.execPath,
    [binNext, "start", "-p", String(PORT)],
    { cwd: FRONTEND, env: envProses, stdio: ["ignore", "pipe", "pipe"] }
  );

  let log = "";
  anak.stdout.on("data", (d) => (log += d.toString()));
  anak.stderr.on("data", (d) => (log += d.toString()));

  const hasil = {};
  let gagal = false;

  try {
    for (const route of RUTE) {
      const r = await cekRoute(PORT, route);
      hasil[route] = r;
      if (r.status !== 200) gagal = true;
    }
  } catch (err) {
    console.error(err.message);
    console.error(log.slice(-2000));
    gagal = true;
  } finally {
    anak.kill();
    await new Promise((r) => setTimeout(r, 800));
  }

  if (gagal) {
    console.error("GAGAL: frontend tidak merespons normal memakai .env.example.");
    process.exit(1);
  }

  console.log("Frontend menyala memakai konfigurasi dari .env.example.");
  for (const route of RUTE) {
    console.log(`  GET ${route} -> ${hasil[route].status} (${hasil[route].panjang} byte)`);
  }
  console.log("  frontend-next/.env.local tidak diubah.");
})();
