/**
 * Probe Verifikasi Matriks RBAC Backend
 * Jalankan: cd backend && npx tsx src/scripts/verify-rbac-matrix.ts
 *
 * Mengirim HTTP nyata ke backend yang hidup (default http://localhost:5000/api).
 * Cakupan:
 *  - Matriks role ADMIN/EDITOR atas endpoint admin (dari "Bukti Audit").
 *  - Kasus tanpa token dan token rusak → 401.
 *  - Task 3: POST /auth/login dengan akun role USER harus 403.
 *
 * Akun uji role USER dibuat langsung lewat Prisma Client dan SELALU dihapus
 * di blok finally. Email uji memakai domain `.invalid` (RFC 2606) sehingga
 * mustahil meniru data asli.
 */

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";

const ADMIN_EMAIL = "admin@sanatagroup.id";
const EDITOR_EMAIL = "editor@sanatagroup.id";
const DEV_PASSWORD = "admin123";

// Email uji sintetis — domain `.invalid` tidak pernah dipakai orang sungguhan.
const EMAIL_UJI_USER = "uji-rbac-user@localhost.invalid";
const PASSWORD_UJI_USER = "UjiRbacUser123!";

type Baris = {
  pengujian: string;
  role: string;
  status: number | 0;
  harap: string;
  hasil: string;
  lulus: boolean;
};

const baris: Baris[] = [];

function catat(
  pengujian: string,
  role: string,
  status: number | 0,
  harap: string,
  hasil: string,
  lulus: boolean
) {
  baris.push({ pengujian, role, status, harap, hasil, lulus });
  console.log(
    `[${lulus ? "LULUS" : "GAGAL"}] ${pengujian} | role=${role} | status=${status} | harap=${harap} | hasil=${hasil}`
  );
}

async function jsonSafe(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Login dan kembalikan { token, role } atau null bila gagal. */
async function login(email: string, password: string): Promise<{ token: string; role: string } | null> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const json = await jsonSafe(res);
  const token = json?.data?.accessToken;
  const role = json?.data?.user?.role;
  if (!token) return null;
  return { token, role: String(role ?? "") };
}

/** Panggil endpoint dengan bearer token (token undefined = tanpa token). */
async function call(
  method: string,
  path: string,
  token?: string
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { method, headers });
  return { status: res.status, json: await jsonSafe(res) };
}

function pesanError(json: any): string {
  return String(json?.message ?? json?.error?.message ?? JSON.stringify(json ?? {}));
}

async function main() {
  console.log("=".repeat(96));
  console.log("PROBE MATRIKS RBAC BACKEND");
  console.log(`API_BASE: ${API_BASE}`);
  console.log("=".repeat(96));

  // ---- Login ADMIN & EDITOR ----
  const admin = await login(ADMIN_EMAIL, DEV_PASSWORD);
  if (!admin) {
    console.error(`Login ADMIN gagal (${ADMIN_EMAIL}). Kredensial dev tidak valid?`);
    process.exit(1);
  }
  console.log(`[LOGIN] ADMIN ok (role=${admin.role})`);

  const editor = await login(EDITOR_EMAIL, DEV_PASSWORD);
  if (!editor) {
    console.error(`Login EDITOR gagal (${EDITOR_EMAIL}). Kredensial dev tidak valid?`);
    process.exit(1);
  }
  console.log(`[LOGIN] EDITOR ok (role=${editor.role})`);

  // ---- Matriks RBAC ADMIN / EDITOR ----
  const matriks: Array<{
    pengujian: string;
    role: "ADMIN" | "EDITOR";
    method: string;
    path: string;
    harap: number;
  }> = [
    { pengujian: "ADMIN GET /users", role: "ADMIN", method: "GET", path: "/users", harap: 200 },
    { pengujian: "EDITOR GET /users", role: "EDITOR", method: "GET", path: "/users", harap: 403 },
    { pengujian: "EDITOR GET /audit-logs", role: "EDITOR", method: "GET", path: "/audit-logs", harap: 403 },
    { pengujian: "EDITOR GET /workforce-roles", role: "EDITOR", method: "GET", path: "/workforce-roles", harap: 403 },
    { pengujian: "EDITOR GET /dashboard/summary", role: "EDITOR", method: "GET", path: "/dashboard/summary", harap: 200 },
    { pengujian: "EDITOR GET /rab", role: "EDITOR", method: "GET", path: "/rab", harap: 200 },
    { pengujian: "EDITOR GET /signatories", role: "EDITOR", method: "GET", path: "/signatories", harap: 200 },
    { pengujian: "EDITOR DELETE /signatories/tidak-ada", role: "EDITOR", method: "DELETE", path: "/signatories/tidak-ada", harap: 403 },
    { pengujian: "ADMIN DELETE /signatories/tidak-ada", role: "ADMIN", method: "DELETE", path: "/signatories/tidak-ada", harap: 404 },
  ];

  for (const m of matriks) {
    const token = m.role === "ADMIN" ? admin.token : editor.token;
    const { status, json } = await call(m.method, m.path, token);
    const lulus = status === m.harap;
    catat(m.pengujian, m.role, status, String(m.harap), lulus ? String(status) : `${status} ${pesanError(json)}`, lulus);
  }

  // ---- Tanpa token & token rusak ----
  const tanpaToken = await call("GET", "/users");
  catat(
    "Tanpa token GET /users",
    "(tanpa token)",
    tanpaToken.status,
    "401",
    tanpaToken.status === 401 ? String(tanpaToken.status) : `${tanpaToken.status} ${pesanError(tanpaToken.json)}`,
    tanpaToken.status === 401
  );

  const tokenRusak = await call("GET", "/users", "token.rusak.abc");
  catat(
    "Token rusak GET /users",
    "(token rusak)",
    tokenRusak.status,
    "401",
    tokenRusak.status === 401 ? String(tokenRusak.status) : `${tokenRusak.status} ${pesanError(tokenRusak.json)}`,
    tokenRusak.status === 401
  );

  // ---- TASK 3: akun role USER harus DITOLAK saat login ----
  const hash = await bcrypt.hash(PASSWORD_UJI_USER, 12);
  await prisma.user.upsert({
    where: { email: EMAIL_UJI_USER },
    update: { passwordHash: hash, role: "USER", isActive: true },
    create: {
      name: "Uji RBAC User",
      email: EMAIL_UJI_USER,
      passwordHash: hash,
      role: "USER",
      isActive: true,
    },
  });

  try {
    const resUser = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: EMAIL_UJI_USER, password: PASSWORD_UJI_USER }),
    });
    const jsonUser = await jsonSafe(resUser);
    const pesan = pesanError(jsonUser);
    const lulus = resUser.status === 403 && /tidak memiliki akses ke panel admin/i.test(pesan);
    catat(
      "USER POST /auth/login (harus ditolak)",
      "USER",
      resUser.status,
      "403 + 'tidak memiliki akses ke panel admin'",
      lulus ? `403 ${pesan}` : `${resUser.status} ${pesan}`,
      lulus
    );
  } finally {
    // Selalu bersihkan akun uji.
    const terhapus = await prisma.user.deleteMany({ where: { email: EMAIL_UJI_USER } });
    console.log(`[CLEANUP] Akun uji ${EMAIL_UJI_USER} dihapus (jumlah=${terhapus.count}).`);
  }

  // ---- Tabel ringkasan ----
  console.log("\n" + "=".repeat(96));
  console.log("PENGUJIAN | ROLE | STATUS | HARAP | HASIL");
  console.log("-".repeat(96));
  for (const b of baris) {
    console.log(`${b.pengujian} | ${b.role} | ${b.status} | ${b.harap} | ${b.lulus ? "LULUS" : "GAGAL"}`);
  }
  console.log("-".repeat(96));

  const gagal = baris.filter((b) => !b.lulus);
  if (gagal.length > 0) {
    console.error(`\n${gagal.length} pengujian GAGAL.`);
    process.exit(1);
  }
  console.log("\nSemua pengujian LULUS.");
  process.exit(0);
}

main()
  .catch(async (err) => {
    console.error("Probe gagal dijalankan:", err);
    // Pastikan akun uji tidak tertinggal bila terjadi error tak terduga.
    try {
      await prisma.user.deleteMany({ where: { email: EMAIL_UJI_USER } });
      console.log(`[CLEANUP] Akun uji ${EMAIL_UJI_USER} dihapus (jalur error).`);
    } catch {
      console.error(`[CLEANUP] Gagal menghapus akun uji ${EMAIL_UJI_USER}.`);
    }
    process.exit(1);
  });
