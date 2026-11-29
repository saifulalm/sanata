/**
 * Probe Verifikasi Sesi Login & Rotasi Refresh Token
 * Jalankan: cd backend && npx tsx src/scripts/verify-auth-session.ts
 *
 * Mengirim HTTP nyata ke backend yang hidup (default http://localhost:5000/api).
 * Skenario:
 *  A - Refresh pada detik yang sama dengan login (regresi 409)
 *  B - Refresh lagi dengan token hasil skenario A (rotasi, token baru berbeda)
 *  C - Replay refresh token lama (harus 401 "expired or revoked")
 *  D - Access token hasil skenario B untuk GET /users (harus 200)
 */

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";

const LOGIN_EMAIL = "admin@sanatagroup.id";
const LOGIN_PASSWORD = "admin123";

type Hasil = {
  skenario: string;
  status: number | 0;
  harap: string;
  dapat: string;
  lulus: boolean;
  catatan: string;
};

const hasil: Hasil[] = [];

/** Ambil nilai cookie sanata_refresh dari header Set-Cookie */
function extractRefreshCookie(headers: Headers): string | null {
  const raw = headers.getSetCookie?.() ?? [];
  for (const line of raw) {
    const match = line.match(/sanata_refresh=([^;]+)/);
    if (match) return match[1];
  }
  return null;
}

/** Ambil refresh token dari body JSON (kalau ada), fallback ke Set-Cookie */
function ambilRefreshToken(json: any, headers: Headers): string | null {
  if (json && typeof json.data?.refreshToken === "string") return json.data.refreshToken;
  return extractRefreshCookie(headers);
}

async function jsonSafe(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function catat(skenario: string, status: number | 0, harap: string, dapat: string, lulus: boolean, catatan = "") {
  hasil.push({ skenario, status, harap, dapat, lulus, catatan });
  console.log(`[${lulus ? "LULUS" : "GAGAL"}] ${skenario}: status=${status} harap=${harap} dapat=${dapat}${catatan ? " | " + catatan : ""}`);
}

async function main() {
  console.log("=".repeat(78));
  console.log("PROBE SESI LOGIN & ROTASI REFRESH TOKEN");
  console.log(`API_BASE: ${API_BASE}`);
  console.log("=".repeat(78));

  // ---- Login ----
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
  });
  const loginJson = await jsonSafe(loginRes);
  const accessTokenAwal: string | undefined = loginJson?.data?.accessToken;
  const refreshAwal = ambilRefreshToken(loginJson, loginRes.headers);

  console.log(`\n[LOGIN] status=${loginRes.status}`);
  if (!accessTokenAwal || !refreshAwal) {
    console.error("Login gagal: accessToken/refresh cookie tidak ditemukan.");
    console.error("Respons:", JSON.stringify(loginJson));
    process.exit(1);
  }
  console.log(`[LOGIN] accessToken acquired (len=${accessTokenAwal.length}), refresh cookie acquired (len=${refreshAwal.length})`);

  // ---- Skenario A: refresh pada detik yang sama dengan login ----
  const resA = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `sanata_refresh=${refreshAwal}` },
    body: JSON.stringify({}),
  });
  const jsonA = await jsonSafe(resA);
  const refreshSetelahA = ambilRefreshToken(jsonA, resA.headers);
  const lulusA = resA.status === 200;
  catat(
    "A - refresh saat login (regresi 409)",
    resA.status,
    "200",
    String(resA.status),
    lulusA,
    lulusA ? "rotasi berhasil" : `pesan=${JSON.stringify(jsonA?.message ?? jsonA)}`,
  );

  // ---- Skenario B: refresh lagi dengan token hasil skenario A ----
  const tokenUntukB = refreshSetelahA ?? refreshAwal;
  const resB = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `sanata_refresh=${tokenUntukB}` },
    body: JSON.stringify({}),
  });
  const jsonB = await jsonSafe(resB);
  const refreshBaru = ambilRefreshToken(jsonB, resB.headers);
  const accessTokenB: string | undefined = jsonB?.data?.accessToken;
  const tokenBerbeda = !!refreshBaru && refreshBaru !== tokenUntukB;
  const lulusB = resB.status === 200 && tokenBerbeda;
  catat(
    "B - refresh ulang (rotasi token baru)",
    resB.status,
    "200 + token berbeda",
    `${resB.status}${tokenBerbeda ? " + token berbeda" : " + token SAMA/tidak ada"}`,
    lulusB,
    `body.refreshToken=${typeof jsonB?.data?.refreshToken === "string" ? "ada" : "tidak ada"}`,
  );

  // ---- Skenario C: replay refresh token lama ----
  const resC = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `sanata_refresh=${tokenUntukB}` },
    body: JSON.stringify({}),
  });
  const jsonC = await jsonSafe(resC);
  const pesanC = String(jsonC?.message ?? jsonC?.error?.message ?? "");
  const lulusC = resC.status === 401 && /expired or revoked/i.test(pesanC);
  catat(
    "C - replay refresh token lama",
    resC.status,
    "401 expired or revoked",
    `${resC.status} ${pesanC}`,
    lulusC,
  );

  // ---- Skenario D: access token dari skenario B untuk GET /users ----
  const tokenUntukD = accessTokenB ?? accessTokenAwal;
  const resD = await fetch(`${API_BASE}/users`, {
    method: "GET",
    headers: { Authorization: `Bearer ${tokenUntukD}` },
  });
  const jsonD = await jsonSafe(resD);
  const lulusD = resD.status === 200;
  catat(
    "D - GET /users dengan access token",
    resD.status,
    "200",
    String(resD.status),
    lulusD,
    lulusD ? `user=${jsonD?.data?.user?.email ?? jsonD?.data?.email ?? "tidak dibaca"}` : `pesan=${JSON.stringify(jsonD?.message ?? jsonD)}`,
  );

  // ---- Tabel ringkasan ----
  console.log("\n" + "=".repeat(78));
  console.log("SKENARIO | STATUS | HARAP | DAPAT | HASIL");
  console.log("-".repeat(78));
  for (const h of hasil) {
    console.log(`${h.skenario} | ${h.status} | ${h.harap} | ${h.dapat} | ${h.lulus ? "LULUS" : "GAGAL"}`);
  }
  console.log("-".repeat(78));

  const gagal = hasil.filter((h) => !h.lulus);
  if (gagal.length > 0) {
    console.error(`\n${gagal.length} skenario GAGAL.`);
    process.exit(1);
  }
  console.log("\nSemua skenario LULUS.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Probe gagal dijalankan:", err);
  process.exit(1);
});
