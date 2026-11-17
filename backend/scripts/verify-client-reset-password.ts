/**
 * Verifikasi reset password portal klien end-to-end.
 *
 * Alur yang diuji:
 * 1. Request reset password → 200 dengan pesan generik (anti-enumeration).
 * 2. Token diambil dari database (kolom `token` masih plaintext).
 * 3. Confirm reset dengan password baru 12 karakter → 200.
 * 4. Login dengan password baru → 200.
 * 5. Login dengan password lama → 401.
 *
 * WAJIB: password akun demo dikembalikan ke nilai semula di akhir eksekusi
 * supaya akun seed tetap bisa dipakai.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-reset-password.ts
 */

import { PrismaClient } from "@prisma/client";

const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
const API = `${BASE}/api`;

const CLIENT_EMAIL = "demo@sanatagroup.id";
const ORIGINAL_PASSWORD = "Demo123!";
const NEW_PASSWORD = "VerifyReset#2026";

const prisma = new PrismaClient();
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
  console.log(`\n=== Verifikasi reset password portal klien ===\n`);

  // --- 1. Request reset ---------------------------------------------------
  const requestRes = await httpJson("POST", `${API}/client/password/reset/request`, {
    email: CLIENT_EMAIL,
  });
  check(
    "Request reset password dibalas 200",
    requestRes.status === 200,
    `status ${requestRes.status}`
  );
  check(
    "Pesan respons generik (tidak membocorkan keberadaan email)",
    typeof requestRes.payload?.message === "string" &&
      requestRes.payload.message.length > 0 &&
    !/tidak terdaftar|not found|tidak ditemukan/i.test(requestRes.payload.message),
    requestRes.payload?.message ?? "-"
  );
  check(
    "Token reset TIDAK dibocorkan di respons",
    !requestRes.payload?.data?.token && !requestRes.payload?.token,
    "-"
  );

  // --- 2. Ambil token dari database ---------------------------------------
  const tokenRecord = await prisma.clientPasswordResetToken.findFirst({
    where: { client: { email: CLIENT_EMAIL }, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!check("Token reset tersimpan di database", !!tokenRecord?.token)) {
    process.exitCode = 1;
    await prisma.$disconnect();
    return;
  }
  const token = tokenRecord!.token;

  // --- 3. Confirm reset ---------------------------------------------------
  const confirmRes = await httpJson("POST", `${API}/client/password/reset/confirm`, {
    token,
    password: NEW_PASSWORD,
  });
  check(
    "Confirm reset dengan password baru berhasil",
    confirmRes.status === 200,
    `status ${confirmRes.status} ${confirmRes.payload?.message ?? ""}`
  );

  // --- 4. Login dengan password baru --------------------------------------
  const loginNew = await httpJson("POST", `${API}/client/login`, {
    email: CLIENT_EMAIL,
    password: NEW_PASSWORD,
  });
  check(
    "Login dengan password baru berhasil",
    loginNew.status === 200,
    `status ${loginNew.status}`
  );

  // --- 5. Login dengan password lama harus ditolak -------------------------
  const loginOld = await httpJson("POST", `${API}/client/login`, {
    email: CLIENT_EMAIL,
    password: ORIGINAL_PASSWORD,
  });
  check(
    "Login dengan password lama ditolak",
    loginOld.status === 401,
    `status ${loginOld.status}`
  );

  // --- 6. Kembalikan password demo ke nilai semula ------------------------
  //
  // Token reset bersifat sekali pakai (`usedAt` diisi setelah dipakai),
  // jadi pemulihan harus memakai token BARU: request reset sekali lagi
  // lalu confirm dengan password asli.
  const restoreRequest = await httpJson("POST", `${API}/client/password/reset/request`, {
    email: CLIENT_EMAIL,
  });
  check(
    "Request reset kedua (untuk pemulihan) berhasil",
    restoreRequest.status === 200,
    `status ${restoreRequest.status}`
  );

  const restoreToken = await prisma.clientPasswordResetToken.findFirst({
    where: { client: { email: CLIENT_EMAIL }, usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  const restore = await httpJson("POST", `${API}/client/password/reset/confirm`, {
    token: restoreToken?.token ?? "",
    password: ORIGINAL_PASSWORD,
  });
  check(
    "Password demo dikembalikan ke nilai semula",
    restore.status === 200,
    `status ${restore.status} ${restore.payload?.message ?? ""}`
  );

  const loginRestored = await httpJson("POST", `${API}/client/login`, {
    email: CLIENT_EMAIL,
    password: ORIGINAL_PASSWORD,
  });
  check(
    "Login dengan password asli kembali berhasil",
    loginRestored.status === 200,
    `status ${loginRestored.status}`
  );

  await prisma.$disconnect();

  const failed = results.filter((r) => r.status === "FAIL");
  console.log(`\n=== Ringkasan: ${results.length - failed.length}/${results.length} PASS ===`);
  if (failed.length > 0) {
    console.log("Gagal:");
    failed.forEach((f) => console.log(`  - ${f.name} ${f.detail}`));
    process.exitCode = 1;
  }
}

main().catch(async (err) => {
  console.error("Error menjalankan verifikasi:", err);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = 1;
});
