/**
 * Probe Verifikasi Refresh Non-Rotasi (Task 2c)
 * Jalankan: cd backend && npx tsx src/scripts/verify-refresh-rotate.ts
 *
 * Mengirim HTTP nyata ke backend yang hidup (default http://localhost:5000/api).
 *
 * Latar belakang: jalur Server Component (RSC) me-refresh token sendiri saat
 * backend membalas 401. Hasil refresh itu TIDAK pernah sampai ke browser,
 * sehingga kalau backend me-revoke refresh token yang dipunyai browser, sesi
 * ikut mati pada request berikutnya. Karena itu backend harus mendukung
 * refresh NON-ROTASI (`rotate: false`) untuk jalur RSC, sementara Proxy dan
 * Route Handler tetap memakai rotasi (hasilnya langsung masuk cookie browser).
 *
 * Skenario:
 *  1. Login admin -> refresh token A.
 *  2. POST /auth/refresh { refreshToken: A, rotate: false }  -> 200 (tak dicabut).
 *  3. POST /auth/refresh { refreshToken: A, rotate: false }  -> 200 (masih hidup).
 *  4. POST /auth/refresh { refreshToken: A } (default/rotasi) -> 200 + token B != A.
 *  5. POST /auth/refresh { refreshToken: A } lagi             -> 401 (rotasi mencabut).
 *  6. Jumlah refresh token aktif di DB tak bertambah setelah langkah 2-3.
 *
 * Data uji (refresh token hasil probe) SELALU dihapus di blok finally.
 */

import { prisma } from "@/lib/prisma";

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";

const ADMIN_EMAIL = "admin@sanatagroup.id";
const ADMIN_PASSWORD = "admin123";

type Baris = {
  skenario: string;
  status: number | 0;
  harap: string;
  dapat: string;
  lulus: boolean;
};

const baris: Baris[] = [];

function catat(skenario: string, status: number | 0, harap: string, dapat: string, lulus: boolean) {
  baris.push({ skenario, status, harap, dapat, lulus });
  console.log(
    `[${lulus ? "LULUS" : "GAGAL"}] ${skenario} | status=${status} | harap=${harap} | dapat=${dapat}`
  );
}

async function jsonSafe(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Ambil refresh token dari header Set-Cookie. */
function extractRefreshCookie(headers: Headers): string | null {
  const raw = headers.getSetCookie?.() ?? [];
  for (const line of raw) {
    const match = line.match(/sanata_refresh=([^;]+)/);
    if (match) return match[1];
  }
  return null;
}

/** Ambil refresh token dari body JSON (fallback ke Set-Cookie). */
function ambilRefreshToken(json: any, headers: Headers): string | null {
  if (json && typeof json.data?.refreshToken === "string") return json.data.refreshToken;
  return extractRefreshCookie(headers);
}

/** Panggil endpoint refresh backend dengan body tertentu. */
async function panggilRefresh(body: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await jsonSafe(res);
  return { status: res.status, json, headers: res.headers };
}

function pesanError(json: any): string {
  return String(json?.message ?? json?.error?.message ?? JSON.stringify(json ?? {}));
}

/** Hash refresh token seperti yang dipakai backend (sha256 hex). */
async function hashToken(token: string): Promise<string> {
  const crypto = await import("crypto");
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function main() {
  console.log("=".repeat(96));
  console.log("PROBE REFRESH NON-ROTASI (TASK 2c)");
  console.log(`API_BASE: ${API_BASE}`);
  console.log("=".repeat(96));

  // Semua refresh token yang dibuat selama probe ini dicatat agar bisa
  // dibersihkan di blok finally tanpa menyentuh token milik admin lain.
  const tokenUji: string[] = [];
  let userIdUji: string | null = null;

  try {
    // ---- Login admin, ambil refresh token A ----
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    const loginJson = await jsonSafe(loginRes);
    const refreshA = ambilRefreshToken(loginJson, loginRes.headers);
    userIdUji = typeof loginJson?.data?.user?.id === "string" ? loginJson.data.user.id : null;

    console.log(`[LOGIN] status=${loginRes.status} refreshToken=${refreshA ? "ada" : "tidak ada"}`);
    if (!refreshA || !userIdUji) {
      console.error("Login gagal: refresh token / id user tidak ditemukan.");
      console.error("Respons:", JSON.stringify(loginJson));
      process.exit(1);
    }
    tokenUji.push(refreshA);

    const aktifAwal = await prisma.refreshToken.count({
      where: { userId: userIdUji, revokedAt: null },
    });
    console.log(`[DB] refresh token aktif sebelum probe: ${aktifAwal}`);

    // ---- Skenario 1: refresh non-rotasi (rotate: false) ----
    const s1 = await panggilRefresh({ refreshToken: refreshA, rotate: false });
    const refreshDariS1 = ambilRefreshToken(s1.json, s1.headers);
    if (refreshDariS1) tokenUji.push(refreshDariS1);
    const s1Lulus = s1.status === 200;
    catat(
      "1 - refresh dengan rotate:false (tak mencabut)",
      s1.status,
      "200",
      s1Lulus ? "200" : `${s1.status} ${pesanError(s1.json)}`,
      s1Lulus
    );

    // ---- Skenario 2: pakai token A LAGI dengan rotate: false ----
    const s2 = await panggilRefresh({ refreshToken: refreshA, rotate: false });
    const refreshDariS2 = ambilRefreshToken(s2.json, s2.headers);
    if (refreshDariS2) tokenUji.push(refreshDariS2);
    const s2Lulus = s2.status === 200;
    catat(
      "2 - refresh ulang token sama dengan rotate:false",
      s2.status,
      "200 (token lama tak dicabut)",
      s2Lulus ? "200" : `${s2.status} ${pesanError(s2.json)}`,
      s2Lulus
    );

    // ---- Skenario 3: jumlah token aktif tak bertambah ----
    const aktifSesudah = await prisma.refreshToken.count({
      where: { userId: userIdUji, revokedAt: null },
    });
    const s3Lulus = aktifSesudah <= aktifAwal;
    catat(
      "3 - jumlah token aktif tak bertambah setelah rotate:false",
      aktifSesudah,
      `<= ${aktifAwal}`,
      String(aktifSesudah),
      s3Lulus
    );

    // ---- Skenario 4: refresh dengan rotasi (default) -> token B berbeda ----
    const s4 = await panggilRefresh({ refreshToken: refreshA });
    const refreshB = ambilRefreshToken(s4.json, s4.headers);
    if (refreshB) tokenUji.push(refreshB);
    const tokenBerbeda = !!refreshB && refreshB !== refreshA;
    const s4Lulus = s4.status === 200 && tokenBerbeda;
    catat(
      "4 - refresh default (rotasi) menghasilkan token baru",
      s4.status,
      "200 + token berbeda",
      s4Lulus ? "200 + token berbeda" : `${s4.status} ${pesanError(s4.json)}`,
      s4Lulus
    );

    // ---- Skenario 5: token A dicabut oleh rotasi -> 401 ----
    const s5 = await panggilRefresh({ refreshToken: refreshA });
    const pesan5 = pesanError(s5.json);
    const s5Lulus = s5.status === 401 && /expired or revoked/i.test(pesan5);
    catat(
      "5 - token A dicabut setelah rotasi",
      s5.status,
      "401 expired or revoked",
      s5Lulus ? `401 ${pesan5}` : `${s5.status} ${pesan5}`,
      s5Lulus
    );
  } finally {
    // ---- Bersihkan data uji ----
    const hashes = await Promise.all(tokenUji.map(hashToken));
    const terhapus = await prisma.refreshToken.deleteMany({
      where: { tokenHash: { in: hashes } },
    });
    console.log(
      `[CLEANUP] Refresh token uji dihapus (jumlah=${terhapus.count}) dari ${tokenUji.length} token.`
    );
  }

  // ---- Tabel ringkasan ----
  console.log("\n" + "=".repeat(96));
  console.log("SKENARIO | STATUS | HARAP | DAPAT | HASIL");
  console.log("-".repeat(96));
  for (const b of baris) {
    console.log(`${b.skenario} | ${b.status} | ${b.harap} | ${b.dapat} | ${b.lulus ? "LULUS" : "GAGAL"}`);
  }
  console.log("-".repeat(96));

  const gagal = baris.filter((b) => !b.lulus);
  if (gagal.length > 0) {
    console.error(`\n${gagal.length} skenario GAGAL.`);
    process.exit(1);
  }
  console.log("\nSemua skenario LULUS.");
  process.exit(0);
}

main().catch(async (err) => {
  console.error("Probe gagal dijalankan:", err);
  try {
    await prisma.$disconnect();
  } catch {
    // abaikan
  }
  process.exit(1);
});
