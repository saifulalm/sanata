/**
 * Verifikasi rate limit auth + konsistensi panjang password portal klien.
 *
 * Alur yang diuji:
 * 1. Registrasi dengan password 7 karakter → 400 (minimal 8).
 * 2. Request reset password melebihi batas → 429 dengan pesan yang bisa dibaca.
 * 3. Confirm reset dengan password 7 karakter → 400 (minimal 8).
 *
 * CATATAN URUTAN: jalankan skrip ini SETELAH `verify-client-reset-password.ts`,
 * karena limit reset 5/15 menit akan memblokir skrip reset bila dibalik.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-auth-limits.ts
 */

const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
const API = `${BASE}/api`;

// Email sekali pakai — limiter reset dihitung per email, jadi skrip ini
// TIDAK boleh memakai akun demo (bisa memblokir skrip reset-password).
const TARGET_EMAIL = `verify-limit-${Date.now().toString(36)}@sanatagroup.id`;
const SHORT_PASSWORD = "Abc1234"; // 7 karakter

const results: Array<{ status: string; name: string; detail: string }> = [];

function check(name: string, condition: boolean, detail = ""): boolean {
  const status = condition ? "PASS" : "FAIL";
  results.push({ status, name, detail });
  console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ""}`);
  return condition;
}

async function httpJson(
  method: string,
  url: string,
  body?: unknown
): Promise<{ status: number; payload: any }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let payload: any = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  return { status: res.status, payload };
}

async function main() {
  console.log(`\n=== Verifikasi rate limit & konsistensi password klien ===\n`);

  // --- 1. Registrasi dengan password pendek → 400 -------------------------
  const registerRes = await httpJson("POST", `${API}/client/register`, {
    email: `verify-limit-${Date.now().toString(36)}@sanatagroup.id`,
    password: SHORT_PASSWORD,
    name: "Uji Rate Limit",
  });
  check(
    "Registrasi dengan password 7 karakter ditolak",
    registerRes.status === 400,
    `status ${registerRes.status} ${registerRes.payload?.message ?? ""}`
  );
  check(
    "Pesan error menyebut minimal 8 karakter",
    /8\s*karakter/i.test(registerRes.payload?.message ?? ""),
    registerRes.payload?.message ?? "-"
  );

  // --- 2. Confirm reset dengan password pendek → 400 ----------------------
  const confirmRes = await httpJson("POST", `${API}/client/password/reset/confirm`, {
    token: "verify-token-tidak-ada",
    password: SHORT_PASSWORD,
  });
  check(
    "Confirm reset dengan password 7 karakter ditolak",
    confirmRes.status === 400,
    `status ${confirmRes.status} ${confirmRes.payload?.message ?? ""}`
  );

  // --- 3. Rate limit request reset ----------------------------------------
  //
  // Batas 5 permintaan / 15 menit. Kirim 8 kali; permintaan ke-6 ke atas
  // harus dibalas 429.
  let sawTooMany = false;
  let tooManyStatus = 0;
  let tooManyMessage = "";

  for (let i = 1; i <= 8; i++) {
    const res = await httpJson("POST", `${API}/client/password/reset/request`, {
      email: TARGET_EMAIL,
    });
    if (res.status === 429) {
      sawTooMany = true;
      tooManyStatus = res.status;
      tooManyMessage = res.payload?.message ?? "";
      break;
    }
  }

  check(
    "Request reset melewati batas dibalas 429",
    sawTooMany,
    sawTooMany ? `status ${tooManyStatus}` : "tidak pernah 429 dalam 8 percobaan"
  );
  check(
    "Pesan 429 terbaca oleh pengguna",
    typeof tooManyMessage === "string" && tooManyMessage.length > 0,
    tooManyMessage || "-"
  );

  const failed = results.filter((r) => r.status === "FAIL");
  console.log(`\n=== Ringkasan: ${results.length - failed.length}/${results.length} PASS ===`);
  if (failed.length > 0) {
    console.log("Gagal:");
    failed.forEach((f) => console.log(`  - ${f.name} ${f.detail}`));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Error menjalankan verifikasi:", err);
  process.exitCode = 1;
});
