/**
 * Verifikasi live endpoint pantauan proyek.
 *
 * Jalankan: node scripts/verify-project-monitor-api.js
 * Membutuhkan backend yang sudah jalan di http://localhost:5000.
 */

// `undici` sudah jadi modul internal Node (>=18) — tak perlu di-require
// secara terpisah. Node 26 bahkan menolak `require("node:undici")`
// karena tak ada builtin dengan nama itu.
const { Agent } = require("undici");

const BASE = process.env.API_BASE ?? "http://localhost:5000";

// Undici punya `bodyTimeout` default 300 detik — siklus pantauan
// (Puppeteer per post) bisa memakan waktu lebih lama dari itu, sehingga
// respons terputus dengan "fetch failed". Timeout diperpanjang.
const DISPATCHER = new Agent({ bodyTimeout: 30 * 60 * 1000, headersTimeout: 30 * 60 * 1000 });
const EMAIL = process.env.ADMIN_EMAIL ?? "admin@sanatagroup.id";
const PASSWORD = process.env.ADMIN_PASSWORD ?? "admin123";

async function call(method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    dispatcher: DISPATCHER,
  });

  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

async function main() {
  const login = await call("POST", "/api/auth/login", {
    email: EMAIL,
    password: PASSWORD,
  });
  if (login.status !== 200) {
    throw new Error(`Login gagal: ${login.status} ${JSON.stringify(login.body)}`);
  }
  const token = login.body.data.accessToken;
  console.log(`Login OK (${login.body.data.user.role})`);

  // 1) Status sumber — harus memuat sumber yang DITOLAK eksplisit.
  const status = await call("GET", "/api/project-monitor/sources/status", undefined, token);
  console.log(`\n[1] GET /sources/status → ${status.status}`);
  for (const row of status.body.data ?? []) {
    console.log(`    [${row.status}] ${row.label}`);
  }
  const fb = (status.body.data ?? []).find((r) => r.platform === "FACEBOOK");
  if (fb?.status !== "TIDAK_DIIZINKAN") {
    throw new Error("Facebook harus berstatus TIDAK_DIIZINKAN.");
  }
  const pinterest = (status.body.data ?? []).find((r) => r.platform === "PINTEREST");
  if (pinterest?.status !== "TIDAK_DIIZINKAN") {
    throw new Error("Pinterest harus berstatus TIDAK_DIIZINKAN.");
  }

  // 2) Buat watch.
  const created = await call(
    "POST",
    "/api/project-monitor/watches",
    {
      name: `Uji Pantauan ${new Date().toISOString().slice(0, 19)}`,
      keyword: "bangun rumah",
      instagramHandles: ["@sudutsipil", "@rumahsimple"],
    },
    token
  );
  console.log(`\n[2] POST /watches → ${created.status}`);
  const watchId = created.body?.data?.id;
  console.log(`    id=${watchId} tags=${JSON.stringify(created.body?.data?.tags)} handles=${JSON.stringify(created.body?.data?.instagramHandles)}`);
  if (!watchId) throw new Error("Watch tak dibuat.");

  // 3) Jalankan satu siklus (lama — Puppeteer).
  console.log(`\n[3] POST /watches/:id/run (lama, Puppeteer)...`);
  const run = await call(
    "POST",
    `/api/project-monitor/watches/${watchId}/run`,
    { limit: 4, maxComments: 2 },
    token
  );
  console.log(`    → ${run.status}`);
  if (run.status !== 200) {
    console.log(JSON.stringify(run.body).slice(0, 500));
  } else {
    console.log(`    persist: ${JSON.stringify(run.body.data.persist)}`);
    for (const outcome of run.body.data.outcomes) {
      console.log(`    [${outcome.status}] ${outcome.label} → ${outcome.itemCount} ${outcome.message ?? ""}`);
    }
  }

  // 4) Daftar signal.
  const signals = await call("GET", "/api/project-monitor/signals?limit=20", undefined, token);
  console.log(`\n[4] GET /signals → ${signals.status} meta=${JSON.stringify(signals.body?.meta)}`);
  for (const row of signals.body?.data ?? []) {
    console.log(
      `    [${row.intentLabel}/${row.role}] ${row.platform} @${row.username} skor=${row.intentScore} lead=${row.leadProfileId ?? "-"}`
    );
    console.log(`      "${row.evidenceText.slice(0, 100).replace(/\n/g, " ")}"`);
  }

  // 5) Promosikan signal GENERAL_DISCUSSION pertama (bila ada).
  const general = (signals.body?.data ?? []).find(
    (row) => row.intentLabel === "GENERAL_DISCUSSION" && !row.leadProfileId
  );
  if (general) {
    const promoted = await call(
      "POST",
      `/api/project-monitor/signals/${general.id}/promote`,
      undefined,
      token
    );
    console.log(`\n[5] POST /signals/:id/promote → ${promoted.status} ${JSON.stringify(promoted.body)}`);
  } else {
    console.log(`\n[5] Tidak ada signal GENERAL_DISCUSSION tanpa prospek untuk dipromosikan.`);
  }

  // 6) Hapus watch uji.
  const deleted = await call("DELETE", `/api/project-monitor/watches/${watchId}`, undefined, token);
  console.log(`\n[6] DELETE /watches/:id → ${deleted.status}`);

  console.log("\nVERIFIKASI SELESAI.");
}

main().catch((error) => {
  console.error("GAGAL:", error instanceof Error ? error.message : error);
  process.exit(1);
});
