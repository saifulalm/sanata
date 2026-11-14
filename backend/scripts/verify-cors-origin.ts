/**
 * Verifikasi resolver origin CORS.
 *
 * Menutup kelas bug yang ditemukan pada sesi 13 Nov 2026: opsi `origin`
 * pada paket `cors` (dan Socket.IO)-BAWAAN regexp/string, sehingga
 * `localhost` vs `127.0.0.1` memblokir permintaan saat panel admin
 * diakses lewat loopback yang berbeda.
 *
 * Jalankan dari folder `backend`:
 *    npx tsx scripts/verify-cors-origin.ts
 */

import {
  createCorsOriginDelegate,
  createOriginChecker,
  resolveAllowedOrigins,
} from "../src/config/cors";

let checks = 0;
const failures: string[] = [];

function check(label: string, condition: boolean, detail = ""): void {
  checks += 1;
  if (condition) {
    console.log(`  OK   ${label}`);
  } else {
    console.log(`  FAIL ${label} — ${detail}`);
    failures.push(label);
  }
}

async function main(): Promise<void> {
console.log("=== Verifikasi resolver origin CORS ===\n");

// ------------------------------------------------- 1. daftar origin
console.log("[1] resolveAllowedOrigins()");
const origins = resolveAllowedOrigins();
check("memuat CLIENT_URL", origins.includes("http://localhost:5001"), origins.join(", "));
check(
  "memuat varian loopback 127.0.0.1",
  origins.some((o) => o.includes("127.0.0.1")),
  origins.join(", ")
);
check("tanpa duplikat", new Set(origins).size === origins.length, origins.join(", "));

// -------------------------------------------------------- 2. checker
console.log("\n[2] createOriginChecker()");
const checker = createOriginChecker();

check("localhost:5001 diizinkan", checker("http://localhost:5001"));
check("127.0.0.1:5001 diizinkan", checker("http://127.0.0.1:5001"));
check("[::1]:5001 diizinkan", checker("http://[::1]:5001"));
check("tanpa Origin (curl/SSR) diizinkan", checker(undefined));
check("domain asing DITOLAK", !checker("https://evil.example.com"));
check("port lain DITOLAK", !checker("http://localhost:9999"));
check("origin rusak DITOLAK", !checker("bukan-url"));

// ----------------------------------------------------- 3. delegate
console.log("\n[3] createCorsOriginDelegate() — kontrak (origin, callback)");
const delegate = createCorsOriginDelegate();

async function allowFor(origin: string | undefined): Promise<boolean> {
  return new Promise((resolve) => {
    delegate(origin, (err, allow) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(Boolean(allow));
    });
  });
}

check("callback dipanggil untuk origin valid", await allowFor("http://localhost:5001"));
check("callback menolak domain asing", !(await allowFor("https://evil.example.com")));
check("callback menerima origin kosong", await allowFor(undefined));

// --------------------------------------- 4. simulasi middleware cors
console.log("\n[4] Simulasi paket cors 2.8.x (origin(requestOrigin, callback))");
const http = require("http") as typeof import("http");

const mockReq = {
  headers: { origin: "http://127.0.0.1:5001" },
  method: "GET",
};

let delegateCalled = false;
await new Promise<void>((resolve) => {
  delegate(mockReq.headers.origin, (err, allow) => {
    delegateCalled = true;
    check("tidak ada error", err === null, String(err));
    check("allow = true untuk loopback", allow === true, String(allow));
    resolve();
  });
});
check("delegate benar-benar dipanggil", delegateCalled);

// ------------------------------------------------------------ 5. ringkasan
console.log("\n" + "=".repeat(60));
if (failures.length > 0) {
  console.log(`GAGAL: ${failures.length}/${checks} pemeriksaan gagal`);
  for (const item of failures) console.log(`  - ${item}`);
  process.exit(1);
}

console.log(`SEMUA LOLOS: ${checks}/${checks} pemeriksaan`);
process.exit(0);
}

void main();
