# Perbaikan Sesi Login & RBAC Panel Admin Sanata — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menjamin sesi login admin bertahan melewati kedaluwarsa token akses, dan memastikan role ADMIN/EDITOR di panel admin bekerja benar-benar (bukan hanya tersembunyi di UI).

**Architecture:** Perbaikan berlapis di dua sisi. Sisi server: token refresh dibuat unik per issuance (menghilangkan bentrok `tokenHash` 409) dan endpoint refresh mengembalikan refresh token baru secara eksplisit. Sisi client: satu helper refresh tunggal menyimpan access token **dan** refresh token baru ke cookie, dipakai bersama oleh jalur server (RSC) dan browser.

**Tech Stack:** Next.js 16.2.12 (App Router, React 19.2), TypeScript, Express 5 (backend CommonJS), Prisma 6 + PostgreSQL, jsonwebtoken, bcryptjs, Vitest (frontend), Node `node:test` (backend).

**Spec:** Tidak ada dokumen spec terpisah. Sumber kebenaran = temuan audit terverifikasi di bagian "Bukti Audit" bawah, yang seluruhnya sudah dibuktikan lewat HTTP nyata terhadap backend yang sedang berjalan.

## Global Constraints

- Bahasa Indonesia untuk seluruh komentar kode, pesan error, dan label UI. Kode (identifier) tetap bahasa Inggris.
- Tidak mengubah skema database pada Tasks 1–4. Task 5 bersifat opsional dan harus lewat migrasi Prisma.
- `backend/` memakai CommonJS (`module: "commonjs"`) — jangan pakai `import.meta` di backend. `frontend-next/` adalah ESM-ish Next.js — boleh pakai `import` modern.
- Semua route admin di backend wajib `requireAuth` + `requireRole(...)`. Pola yang sudah dipakai repo: `router.use(requireAuth, requireRole("ADMIN", "EDITOR"))` untuk modul umum, `requireRole("ADMIN")` tambahan pada route destruktif.
- Refresh token **tidak boleh** masuk `document.cookie` — harus `httpOnly: true`.
- Access token cookie `admin_access` tetap `httpOnly: false` (dipakai SPA/browser) dengan `maxAge` 15 menit.
- Verifikasi wajib lewat HTTP nyata, bukan hanya `tsc`.(build frontend = `npx next build` exit 0 + `.next/BUILD_ID` berubah; build backend = `npm run build` + restart + cek endpoint nyata).
- Jalankan `next build` TIDAK paralel. Jalankan `prisma generate` setelah backend dimatikan (EPERM Windows).

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata dan BELUM tercakup tes mana pun:

1. **Sesi mati tepat setelah 15 menit** — access token kadaluarsa, refresh dipanggil, access token baru dipakai untuk retry, tapi cookie browser/server TIDAK pernah diperbarui. Request berikutnya masih memakai token lama → 401 → login ulang paksa.
2. **Refresh token berubah setiap.putaran** — backend membatalkan token lama saat refresh berhasil. Kalau frontend menyimpan token baru, cookie lama harus benar-benar ditimpa, dan DB harus mencabut token lama (replay).
3. **Refresh yang dilakukan < 1 detik setelah login** — dua token issuance dalam detik yang sama menghasilkan JWT refresh identik → hash SHA256 identik → melanggar unique `tokenHash` → HTTP 409. Admin yang login lalu langsung refresh (atau dua tab) kena.
4. **Role USER (tanpa akses panel) berhasil login lewat API dan mendapat access token** — harus ditolak sebelum token diterbitkan, bukan hanya disembunyikan menu.
5. **Editor melihat tombol admin-only di UI** — tombol "Hapus"/"Issue" yang backend-nya 403. Admin klik → error generik. UI harus menyembunyikan aksi yang memang ditolak server.

---

## Bukti Audit (hasil eksekusi nyata, bukan asumsi)

Semua baris di bawah sudah dijalankan terhadap backend yang hidup di `http://localhost:5000`.

| # | Temuan | Bukti | File sumber |
|---|---|---|---|
| F1 | Refresh token **tidak pernah disimpan** setelah rotate → sesi mati setelah 1x refresh | Refresh #1 → 200; Refresh #2 pakai token lama → **401 "Refresh token expired or revoked"** | `frontend-next/src/lib/adminAuth.ts:151` (`refreshWithExpress` hanya ambil `accessToken`, abaikan `newRefreshToken`) |
| F2 | Refresh < 1 detik setelah login → **409** | `POST /api/auth/refresh` langsung setelah login → **409 "Duplicate value for field: tokenHash"** | `backend/src/lib/jwt.ts:114` `signRefreshToken` tanpa `jti`/random; payload `{sub,type}` identik dalam 1 detik → JWT identik → hash bentrok |
| F3 | Server-side refresh **tidak menulis cookie baru** | `store.set(ACCESS_COOKIE, ...)` hanya ada di `login/actions.ts`; `adminApi.ts:89` hanya set variabel lokal `token` | `frontend-next/src/lib/adminApi.ts:86-105` |
| F4 | Role `USER` tetap mendapat token dari `/api/auth/login` | `loginSchema` tak membatasi role; service meng-issue token untuk role apa pun yang aktif | `backend/src/services/auth.service.ts:66-87` |
| F5 | 46 halaman admin tak punya cek role | `getAdminSession()` tanpa `requireAdminRole` di seluruh modul `workforce/*`, `signatories`, `referensi-harga/new`, `rab/multi-schedule` | `frontend-next/src/app/admin/(dashboard)/**/page.tsx` |
| F6 | RBAC **backend sudah benar** (baseline sehat) | 11 probe HTTP: EDITOR→`/users` 403, EDITOR→`/audit-logs` 403, EDITOR→`/workforce-roles` 403, EDITOR→`DELETE /signatories/:id` 403, ADMIN→`GET /users` 200, tanpa token → 401 | `backend/src/middleware/auth.ts`, `backend/src/routes/*.routes.ts` |
| F7 | `middleware.ts` deprecated di Next 16 | Build log: `ƒ Proxy (Middleware)`; docs Next 16: "`middleware` filename is deprecated, renamed to `proxy`" | `frontend-next/middleware.ts` |
| F8 | Token access bocor ke log server | `auth.ts:45` log 40 karakter pertama header Authorization; `auth.ts:62` log 30 karakter token | `backend/src/middleware/auth.ts:45,62` |
| F9 | `clientApi.ts` take refresh cookie dari `document.cookie` — mustahil | Cookie `sanata_refresh` di-set `httpOnly: true`; `getRefreshTokenFromCookie()` selalu `null` → `tryRefreshToken()` selalu gagal | `frontend-next/src/lib/clientApi.ts:30-35,59-79` |
| F10 | Refresh token menumpuk tanpa pernah dibersihkan | `RefreshToken` berisi **622 baris** | tabel `RefreshToken` |

### RBAC backend — matriks hasil probe (baseline yang HARUS dipertahankan)

| Endpoint | ADMIN | EDITOR | Tanpa token |
|---|---|---|---|
| `GET /users` | 200 | 403 | 401 |
| `GET /audit-logs` | 200 | 403 | 401 |
| `GET /workforce-roles` | 200 | 403 | 401 |
| `GET /dashboard/summary` | 200 | 200 | 401 |
| `GET /rab` | 200 | 200 | 401 |
| `GET /signatories` | 200 | 200 | 401 |
| `DELETE /signatories/:id` | 404 (id salah,(role lolos) | **403** | 401 |

---

## Struktur File

```
backend/
├── src/
│   ├── lib/jwt.ts                 (MODIFIKASI) — signRefreshToken jadi unik per issuance
│   ├── services/auth.service.ts   (MODIFIKASI) — refresh mengembalikan refreshToken baru
│   ├── controllers/auth.controller.ts (MODIFIKASI) — kirim refreshToken baru di body + cookie
│   ├── middleware/auth.ts         (MODIFIKASI) — hentikan log token
│   └── scripts/
│       ├── verify-auth-session.ts (BARU) — probe HTTP untuk sesi & RBAC
│       └── verify-rbac-matrix.ts  (BARU) — probe matriks role
└── prisma/
    └── migrations/                (Task 5, opsional) — bersihkan RefreshToken kedaluwarsa

frontend-next/
├── src/lib/
│   ├── adminAuth.ts               (MODIFIKASI) — refreshTokenStorage terpusat
│   ├── adminApi.ts                (MODIFIKASI) — tulis cookie baru setelah refresh
│   └── clientApi.ts               (MODIFIKASI) — hapus jalur refresh via document.cookie
├── middleware.ts → proxy.ts       (MODIFIKASI + RENAME) — konvensi Next 16
├── src/app/admin/(dashboard)/
│   ├── page.tsx                   (MODIFIKASI) — guard USER di dashboard
│   └── **/page.tsx                (MODIFIKASI) — guard role di 46 halaman
└── src/lib/__tests__/             (BARU) — tes helper refresh
```

**Prinsip pemisahan:** `adminAuth.ts` menjadi SATU sumber kebenaran untuk Obtain-and-store refresh token. `adminApi.ts` (server) dan `clientApi.ts` (browser) sama-sama memakainya. Tidak ada lagi implementasi refresh terpisah di dua tempat.

---

## Task 1: Refresh Token Unik Per Issuance (Backend)

**Files:**
- Modify: `backend/src/lib/jwt.ts:114-118` (fungsi `signRefreshToken`)
- Modify: `backend/src/services/auth.service.ts:89-139` (fungsi `refresh`)
- Test: `backend/src/scripts/verify-auth-session.ts` (baru)

**Interfaces:**
- Consumes: `env.jwt.refreshSecret`, `env.jwt.refreshExpiresDays` (sudah ada di `backend/src/config/env.ts`)
- Produces:
  - `signRefreshToken(userId: string, type?: "client" | "admin"): string` — **perilaku berubah**: payload kini berisi `jti` acak, sehingga token selalu unik per pemanggilan. Tanda tangan sama.
  - `auth.service.refresh(refreshToken: string): Promise<{ user: PublicUser; accessToken: string; refreshToken: string }>` — **perilaku berubah**: kini mengembalikan refresh token BARU (rotasi), bukan hanya access token.

- [x] **Step 1: Tulis probe pembuktian bug 409 (test gagal lebih dulu)**

Buat `backend/src/scripts/verify-auth-session.ts` — skrip Node yang mengirim HTTP nyata ke `API_BASE` (default `http://localhost:5000/api`) dan mencetak hasil per skenario. Skrip harus:

1. `POST /auth/login` dengan `{email:"admin@sanatagroup.id", password:"admin123"}` → simpan `accessToken` dan cookie `sanata_refresh` dari header `Set-Cookie`.
2. **Skenario A (regresi 409)**: `POST /auth/refresh` dengan cookie refresh **pada detik yang sama** dengan login → harus `200`. Baseline saat ini: `409`.
3. **Skenario B (regresi rotasi)**: refresh lagi dengan token hasil skenario A → harus `200` dan mengembalikan refresh token baru yang **berbeda** dari token lama.
4. **Skenario C (replay)**: refresh lagi memakai refresh token LAMA (yang sudah dipakai di skenario B) → harus `401` dengan pesan "expired or revoked". Ini membuktikan token lama benar-benar dicabut.
5. **Skenario D (access token)**: `GET /users` memakai access token dari skenario B → harus `200`.
6. Cetak tabel `SKENARIO | STATUS | HARAP | DAPAT | HASIL` dan keluar dengan `process.exit(1)` bila ada skenario yang meleset.

Helper yang dipakai skrip:

```ts
function extractRefreshCookie(headers: Headers): string | null {
  const raw = headers.getSetCookie?.() ?? [];
  for (const line of raw) {
    const match = line.match(/sanata_refresh=([^;]+)/);
    if (match) return match[1];
  }
  return null;
}
```

Jalankan skrip: `cd backend && npx tsx src/scripts/verify-auth-session.ts`
Harus gagal pada Skenario A dengan 409 — inilah bukti bug-nya ada.

- [x] **Step 2: Jadikan refresh token unik per issuance**

Di `backend/src/lib/jwt.ts`, ubah `signRefreshToken` agar setiap pemanggilan menghasilkan token berbeda. Tambahkan `jti` acak:

```ts
export function signRefreshToken(userId: string, type?: "client" | "admin"): string {
  return jwt.sign(
    { sub: userId, type, jti: crypto.randomUUID() },
    env.jwt.refreshSecret,
    { expiresIn: `${env.jwt.refreshExpiresDays}d` as SignOptions["expiresIn"] },
  );
}
```

Tambahkan `import crypto from "crypto";` di bagian atas file.

**Mengapa `jti` dan bukan hanya `iat`:** `iat` bergranularitas detik, jadi dua issuance dalam detik yang sama tetap identik. `jti` (UUID) unik tanpa bergantung waktu.

- [x] **Step 3: Kembalikan refresh token baru dari service refresh**

Di `backend/src/services/auth.service.ts`, fungsi `refresh` sudah memanggil `issueTokens(user)` yang mengembalikan `{accessToken, refreshToken}`. Yang perlu diubah: **balas refresh token baru ke pemanggil** dan pastikan token lama dicabut.

Pada baris `const tokens = await issueTokens(user);` di dalam `refresh`, pastikan refresh token ikut dikembalikan. Karena `issueTokens` sudah mengembalikan `{accessToken, refreshToken}`, kembalikan keduanya lewat spread:

```ts
  await prisma.refreshToken.update({ where: { tokenHash }, data: { revokedAt: new Date() } });
  const tokens = await issueTokens(user);
  console.log("[AuthService/refresh] SUCCESS: New tokens issued");
  return { user: publicUser(user), ...tokens };
```

Kode di atas sudah mengembalikan `refreshToken` lewat `...tokens` — **tetapkah begitu**. Yang wajib dijamin: `issueTokens` benar-benar mengembalikan `refreshToken`, dan token lama dicabut **sebelum** token baru dibuat (baris `update revokedAt` harus berada di atas `issueTokens`).

Verifikasi dengan membaca ulang file: urutan harus `update revokedAt` → `issueTokens` → `return`.

- [x] **Step 4: Backend membalas refresh token baru di body JSON**

Di `backend/src/controllers/auth.controller.ts`, fungsi `refresh` sekarang membalas `{ success: true, data: { user, accessToken } }` — **tanpa** refresh token. Frontend butuh refresh token baru untuk menyimpan ke cookie.

Ubah agar body memuat `refreshToken`:

```ts
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const bodyToken = typeof body?.refreshToken === "string" ? body.refreshToken : undefined;
  const cookieToken = req.cookies?.[REFRESH_COOKIE];
  const token = bodyToken || cookieToken;

  if (!token) {
    throw ApiError.unauthorized("Missing refresh token");
  }

  const { accessToken, refreshToken: newRefreshToken, user } = await authService.refresh(token);
  setRefreshCookie(res, newRefreshToken);
  res.json({ success: true, data: { user, accessToken, refreshToken: newRefreshToken } });
});
```

**Catatan keamanan:** body JSON hanya dibaca oleh frontend server-side (RSC) yang sudah memegang cookie httpOnly. Browser membaca refresh token lewat cookie yang sudah di-set backend lewat `setRefreshCookie` — jalur itu tetap `httpOnly: true`.

- [x] **Step 5: Jalankan probe — harus lulus semua skenario**

Pastikan backend dibangun & restart dulu (lihat sub-section "Build & Restart Backend" di bawah). Lalu jalankan:

`cd backend && npx tsx src/scripts/verify-auth-session.ts`

Harus: Skenario A 200, B 200 dengan token baru berbeda, C 401, D 200. Jika masih 409 → `signRefreshToken` belum ter-deploy (backend masih jalan kode lama).

- [x] **Step 6: Commit**

```bash
git add backend/src/lib/jwt.ts backend/src/services/auth.service.ts backend/src/controllers/auth.controller.ts backend/src/scripts/verify-auth-session.ts
git commit -m "fix(auth): refresh token unik per issuance dan rotasi dikembalikan ke klien"
```

---

## Task 2: Penyimpanan Sesi Terpusat di Frontend

**Files:**
- Modify: `frontend-next/src/lib/adminAuth.ts` (tambah `persistSessionTokens`, ubah `refreshWithExpress`)
- Modify: `frontend-next/src/lib/adminApi.ts:82-119` (pakai helper baru)
- Modify: `frontend-next/src/lib/clientApi.ts:30-79` (hapus jalur refresh via `document.cookie`)
- Test: `frontend-next/src/lib/__tests__/adminAuth.test.ts` (baru)

**Interfaces:**
- Consumes: `ACCESS_COOKIE`, `REFRESH_COOKIE` (konstanta yang sudah ada di `adminAuth.ts`)
- Produces:
  - `refreshWithExpress(refreshToken: string): Promise<{ ok: true; accessToken: string; refreshToken: string | null; user: AdminUser } | { ok: false }>` — **perilaku berubah**: kini mengembalikan `refreshToken` baru dari body backend (bukan hanya dari header `Set-Cookie`).
  - `persistAccessToken(token: string): Promise<void>` — **baru**, di `adminApi.ts` saja (server-side). Menyimpan access token baru ke cookie `admin_access` setelah refresh sukses. Tidak ada helper refresh token di sisi browser karena cookie refresh httpOnly tak bisa ditulis dari JavaScript — lihat tabel di bawah.

**Keputusan desain penting — di mana refresh token disimpan:**

Cookie `sanata_refresh` di frontend Next.js **httpOnly**, jadi JavaScript browser TIDAK bisa membacanya. Dua jalur berbeda harus ditangani secara berbeda:

| Jalur | Akses ke refresh token | Cara menyimpan token baru |
|---|---|---|
| **Server (RSC)** — `adminApi.ts` | `cookies().get(REFRESH_COOKIE)` → ada | Panggil `POST /api/auth/refresh` dengan body `{refreshToken}`; backend membalas `refreshToken` baru di body; simpan via `store.set(REFRESH_COOKIE, ...)` (Server Component BISA menulis cookie) |
| **Browser** — `clientApi.ts`, `adminApi.client.ts` | Tidak bisa baca cookie httpOnly | Panggil `POST /api/auth/refresh` dengan `credentials: "include"` (browser kirim cookie otomatis); backend membalas `Set-Cookie` httpOnly baru + `refreshToken` di body; **frontend cukup menulis access token** ke `document.cookie` — refresh token sudah terpasang oleh browser dari `Set-Cookie` |

Ini menjelaskan kenapa `getRefreshTokenFromCookie()` di `clientApi.ts` selalu `null` — bukan bug yang perlu "diperbaiki" dengan membaca cookie, tapi **desain yang salah** yang harus diganti.

- [x] **Step 1: Tulis tes gagal untuk refresh yang menyimpan token baru**

Buat `frontend-next/src/lib/__tests__/adminAuth.test.ts`. Vitest sudah terpasang (`vitest: ^4.1.12`). Tes butuh `document.cookie` — pakai environment `jsdom` (sudah jadi devDependency).

Tes yang harus ada:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { refreshWithExpress, ACCESS_COOKIE } from "@/lib/adminAuth";

describe("refreshWithExpress", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = `${ACCESS_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });

  it("mengembalikan refresh token baru dari body backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      json: async () => ({
        success: true,
        data: {
          accessToken: "access-baru",
          refreshToken: "refresh-baru",
          user: { id: "u1", name: "Admin", email: "a@b.c", role: "ADMIN", avatarUrl: null, twoFactorEnabled: false },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await refreshWithExpress("refresh-lama");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.accessToken).toBe("access-baru");
      expect(result.refreshToken).toBe("refresh-baru");
    }
  });
});
```

Jalankan: `cd frontend-next && npx vitest run src/lib/__tests__/adminAuth.test.ts`
Harus GAGAL: `result.refreshToken` saat ini `undefined`/`null` karena `refreshWithExpress` hanya mengambil `accessToken` dari body dan `newRefreshToken` dari header `Set-Cookie` yang di-mock kosong.

- [x] **Step 2: Ubah `refreshWithExpress` agar mengembalikan refresh token baru**

Di `frontend-next/src/lib/adminAuth.ts`, fungsi `refreshWithExpress` saat ini membaca body dengan tipe:

```ts
const json = await readJsonSafely<{ success?: boolean; data?: { accessToken: string; user: AdminUser } }>(res);
```

Ubah tipe body agar memuat `refreshToken`, dan ubah baris return agar mengutamakan body:

```ts
const json = await readJsonSafely<{
  success?: boolean;
  data?: { accessToken: string; refreshToken?: string; user: AdminUser };
}>(res);
```

Lalu di blok return sukses, ubah:

```ts
    return {
      ok: true as const,
      accessToken: json.data.accessToken,
      refreshToken: json.data.refreshToken ?? newRefreshToken ?? refreshToken,
      user: json.data.user,
    };
```

**Prioritas sumber refresh token:** body backend (Task 1 mengirimnya) → header `Set-Cookie` (fallback) → token lama (fallback terakhir, hanya bila backend tidak mengirim apa pun).

- [x] **Step 3: Tulis cookie access token baru di jalur server**

Di `frontend-next/src/lib/adminApi.ts`, pada blok retry 401 (sekitar baris 86-105), saat refresh sukses, cookie `admin_access` **tidak pernah** diperbarui — itu inti bug sesi. Tambahkan penulisan cookie.

Tambahkan helper private di `adminApi.ts`:

```ts
/**
 * Simpan access token baru ke cookie browser.
 *
 * Cookie `admin_access` sengaja httpOnly:false agar request dari komponen
 * client bisa membaca dan mengirimnya sebagai header Authorization. Tanpa
 * penulisan ini, request berikutnya masih memakai token lama yang sudah
 * kedaluwarsa → 401 → admin dipaksa login ulang.
 */
async function persistAccessToken(token: string) {
  const store = await cookies();
  store.set(ACCESS_COOKIE, token, {
    httpOnly: false,
    sameSite: "lax",
    maxAge: 15 * 60,
    path: "/",
  });
}
```

Lalu di blok `if (fresh.ok)`, tambahkan dua pemanggilan:

```ts
      if (fresh.ok) {
        console.log("[adminFetch] Token refresh succeeded, retrying request...");
        token = fresh.accessToken;

        // Cookie access token harus diperbarui, kalau tidak request
        // berikutnya masih memakai token lama yang sudah kedaluwarsa.
        await persistAccessToken(fresh.accessToken);

        // Refresh token juga dirotasi backend — simpan yang baru supaya
        // putaran refresh berikutnya tidak memakai token yang sudah dicabut.
        if (fresh.refreshToken) {
          const store = await cookies();
          store.set(REFRESH_COOKIE, fresh.refreshToken, {
            httpOnly: true,
            sameSite: "lax",
            maxAge: 7 * 24 * 60 * 60,
            path: "/",
          });
        }

        // Retry the request with new token
        ...
```

**Penting:** `cookies()` dari `next/headers` mengembalikan Promise di Next 16 — gunakan `await cookies()`. Karena `persistAccessToken` dipanggil dalam konteks async, jadikan `async` dan `await` di dalamnya.

- [x] **Step 4: Hapus jalur refresh mustahil di `clientApi.ts`**

Di `frontend-next/src/lib/clientApi.ts`:
1. Hapus fungsi `getRefreshTokenFromCookie()` (selalu `null`).
2. Hapus fungsi `tryRefreshToken()` yang bergantung padanya.
3. Ganti dengan versi yang benar — browser mengirim cookie httpOnly otomatis:

```ts
/**
 * Minta access token baru ke backend.
 *
 * Cookie refresh (`sanata_refresh`) httpOnly sehingga tidak bisa dibaca
 * JavaScript — tapi browser mengirimnya otomatis bila request memakai
 * `credentials: "include"`. Backend membalas access token baru di body dan
 * sekaligus memasang cookie refresh yang baru lewat header Set-Cookie.
 */
async function tryRefreshToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const token = data?.data?.accessToken;
    return typeof token === "string" ? token : null;
  } catch {
    return null;
  }
}
```

4. Di `request()`, ganti pemakaian `tryRefreshToken()` (yang balikannya `boolean`) dengan versi string, dan tulis access token baru ke `document.cookie`:

```ts
  if (!isTokenValid()) {
    const fresh = await tryRefreshToken();
    if (!fresh) {
      redirectToLogin();
      throw new Error("Session expired. Silakan login ulang.");
    }
    setAccessTokenCookie(fresh, 15 * 60);
  }
```

Dan di blok penanganan 401:

```ts
  if (res.status === 401) {
    const fresh = await tryRefreshToken();
    if (fresh) {
      setAccessTokenCookie(fresh, 15 * 60);
      const retryRes = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fresh}`,
          ...options.headers,
        },
        credentials: "include",
      });
      if (retryRes.ok) return retryRes.json();
      if (retryRes.status === 401) {
        redirectToLogin();
        throw new Error("Unauthorized. Silakan login ulang.");
      }
    }
    redirectToLogin();
    const errorData = await res.json().catch(() => ({ message: "Unauthorized" }));
    throw new Error(errorData.message || "Unauthorized. Silakan login ulang.");
  }
```

**Kenapa `clientApi.ts` perlu diperbaiki meski bukan prioritas utama:** file ini dipakai oleh `ScraperPanel.tsx` dan `SEOAIPanel.tsx`. Perfanya saat ini: begitu access token kedaluwarsa, `tryRefreshToken()` pasti gagal → `redirectToLogin()` → admin terlempar ke halaman login dari tengah operasi yang belum selesai.

**Catatan soal refresh token di jalur browser:** `tryRefreshToken()` versi baru TIDAK mengirim body `{refreshToken}` dan TIDAK membaca cookie — browser otomatis mengirim cookie `sanata_refresh` httpOnly lewat `credentials: "include"`. Backend membalas `Set-Cookie` dengan refresh token baru, dan browser **otomatis** menimpanya. Jadi dari sisi JavaScript, satu-satunya yang perlu ditulis adalah access token.

- [x] **Step 5: Jalankan tes — harus lulus**

`cd frontend-next && npx vitest run src/lib/__tests__/adminAuth.test.ts`
Harus PASS.

- [x] **Step 6: Build frontend sebagai gerbang**

`cd frontend-next && npx next build > ../frontend-build.log 2>&1; echo "EXIT=$?"`

Harus `EXIT=0` **dan** `.next/BUILD_ID` berubah **dan** log memuat tabel route. Jangan jalankan dua build paralel.

- [x] **Step 7: Commit**

```bash
git add frontend-next/src/lib/adminAuth.ts frontend-next/src/lib/adminApi.ts frontend-next/src/lib/clientApi.ts frontend-next/src/lib/__tests__/adminAuth.test.ts
git commit -m "fix(auth): simpan access dan refresh token baru setelah rotasi sesi"
```

---

## Task 3: Tolak Role USER di Backend Login

**Files:**
- Modify: `backend/src/services/auth.service.ts:66-87` (fungsi `login`)
- Modify: `backend/src/validators/auth.validator.ts` (opsional — normalisasi role)
- Test: `backend/src/scripts/verify-rbac-matrix.ts` (baru)

**Interfaces:**
- Consumes: `Role` enum Prisma (`ADMIN` | `EDITOR` | `USER`)
- Produces: `login(input: LoginInput & { totpCode?: string })` — **perilaku berubah**: menolak role `USER` dengan HTTP 403 dan pesan berbahasa Indonesia sebelum token diterbitkan.

**Konteks:** saat ini `/api/auth/login` menerbitkan access token untuk role apa pun yang aktif, termasuk `USER`. Frontend menolak role `USER` *setelah* login (`login/actions.ts:39`) — tapi token sudah terbit. Kalau ada klien lain (mobile, integrasi) yang memanggil API login secara langsung, akun `USER` bisa mendapat token yang kemampuannya tidak dibatasi.

**Kenapa `USER` ditolak di backend dan bukan disembunyikan di UI saja:** aturan "role `USER` tidak punya akses panel admin" adalah aturan keamanan, bukan preferensi tampilan. Menegakkannya di server berarti satu titik kebenaran; menyembunyikan tombol di UI selalu bisa dilewati.

- [x] **Step 1: Tulis probe matriks RBAC (test gagal lebih dulu)**

Buat `backend/src/scripts/verify-rbac-matrix.ts`. Skrip ini memverifikasi SELURUH matriks role yang tercatat di bagian "Bukti Audit", plus role `USER`.

Isi skrip:
1. Helper `login(email, password)` → `{ token, role }`.
2. Helper `call(method, path, token)` → status.
3. Tabel pengujian — untuk tiap (role, endpoint, expectStatus):

| Role | Endpoint | Method | Expect |
|---|---|---|---|
| ADMIN | `/users` | GET | 200 |
| EDITOR | `/users` | GET | 403 |
| EDITOR | `/audit-logs` | GET | 403 |
| EDITOR | `/workforce-roles` | GET | 403 |
| EDITOR | `/dashboard/summary` | GET | 200 |
| EDITOR | `/rab` | GET | 200 |
| EDITOR | `/signatories` | GET | 200 |
| EDITOR | `/signatories/tidak-ada` | DELETE | 403 |
| ADMIN | `/signatories/tidak-ada` | DELETE | 404 |
| (tanpa token) | `/users` | GET | 401 |
| (token rusak) | `/users` | GET | 401 |

4. **Tambahan khusus Task 3:** `POST /auth/login` dengan kredensial role `USER` → harus **403** dengan pesan "tidak memiliki akses ke panel admin".

Untuk menguji role `USER`, skrip butuh akun ber-role `USER` yang aktif. Kalau tidak ada di DB, skrip harus membuatnya lewat Prisma Client (skrip backend sudah punya akses Prisma), lalu **membersihkannya di blok `finally`** — dan WAJIB memakai penanda yang mustahil ditiru data asli (lihat skill `sanata-project-ops`: jangan pakai `email contains "test"`, pakai prefiks sintetis). Gunakan email `uji-rbac-user@localhost.invalid` (domain `.invalid` tidak mungkin dipakai orang sungguhan) dan hapus di `finally` dengan `deleteMany({ email: "uji-rbac-user@localhost.invalid" })`.

5. Cetak tabel `PENGUJIAN | ROLE | STATUS | HARAP | HASIL` dan `process.exit(1)` bila ada yang meleset.

Jalankan: `cd backend && npx tsx src/scripts/verify-rbac-matrix.ts`
Baseline: semua pengujian role ADMIN/EDITOR harus LULUS (RBAC backend sudah benar — F6), tapi pengujian role `USER` harus GAGAL (login USER kini mengembalikan 200).

- [x] **Step 2: Tolak role USER di service login**

Di `backend/src/services/auth.service.ts`, di dalam `login`, tambahkan pengecekan role **setelah** verifikasi password (supaya tidak membocorkan keberadaan akun) tapi **sebelum** `issueTokens`:

```ts
export async function login(input: LoginInput & { totpCode?: string }) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !user.isActive) throw ApiError.unauthorized("Invalid email or password");

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) throw ApiError.unauthorized("Invalid email or password");

  // Akun role USER bukan pengguna panel admin. Tolak sebelum token
  // diterbitkan supaya token akses tidak pernah ada di tangan pihak yang
  // memang tak boleh masuk panel.
  if (user.role === "USER") {
    throw ApiError.forbidden("Akun ini tidak memiliki akses ke panel admin.");
  }

  if (user.twoFactorEnabled) {
    ...
  }
  ...
}
```

**Catatan:** `ApiError.forbidden` sudah ada di `backend/src/utils/ApiError.ts` dan menghasilkan HTTP 403 dengan `{success:false, message}`. `errorHandler` sudah meneruskan `ApiError` apa adanya.

- [x] **Step 3: Selaraskan pesan frontend**

Di `frontend-next/src/app/admin/login/actions.ts:39-41`, saat ini:

```ts
  if (result.user.role === "USER") {
    return { status: "error", message: "Akun Anda tidak memiliki akses ke panel admin." };
  }
```

Kode ini masih benar sebagai jaring pengaman (frontend tak pernah melihat `result.user` untuk role USER karena backend sudah menolak). **Tidak perlu diubah** — tapi pesan backend yang sama harus dipakai agar konsisten. Pastikan pesan backend: "Akun ini tidak memiliki akses ke panel admin."

- [x] **Step 4: Jalankan probe — harus lulus semua**

`cd backend && npx tsx src/scripts/verify-rbac-matrix.ts`
Harus: semua baris "OK", termasuk login role `USER` → 403.

- [x] **Step 5: Commit**

```bash
git add backend/src/services/auth.service.ts backend/src/scripts/verify-rbac-matrix.ts
git commit -m "fix(auth): tolak akun role USER di endpoint login admin"
```

---

## Task 4: Guard Role di 46 Halaman Admin + Hardening

**Files:**
- Modify: 46 file `frontend-next/src/app/admin/(dashboard)/**/page.tsx` (ubah `getAdminSession()` → `requireAdminRole(...)`)
- Modify: `backend/src/middleware/auth.ts:44-45,61-62` (hentikan log token)
- Test: `frontend-next/src/lib/__tests__/adminRoleGuard.test.ts` (baru)

**Interfaces:**
- Consumes: `requireAdminRole(...roles: Array<"ADMIN" | "EDITOR" | "USER">): Promise<AdminSession>` dari `@/lib/adminApi` (sudah ada)
- Produces: `ADMIN_ROLE_GUARDS: Record<string, readonly ("ADMIN" | "EDITOR")[]>` — **baru**, di file `frontend-next/src/lib/adminRoleGuards.ts`. Memetakan prefix path admin → role yang diizinkan. Halaman cukup memanggil `requireAdminRole(...allowedRolesForPath("/admin/xyz"))`.

**Strategi — konstanta terpusat, bukan 46 edit manual:**

Guard per-halaman dengan string literal di setiap file prone error (salah ketik path, role terlewat) dan sulit diaudit. Lebih baik satu konstanta yang bisa diuji.

Tambahkan di `frontend-next/src/lib/adminApi.ts`:

```ts
/**
 * Role yang diizinkan untuk setiap bagian panel admin.
 *
 * Ini satu-satunya sumber kebenaran gating role di sisi frontend. Backend
 * tetap menjadi penjaga sesungguhnya (lihat `requireRole` di
 * `backend/src/middleware/auth.ts`) — daftar ini hanya mencegah admin
 * melihat halaman yang pasti akan menolak aksinya dengan 403.
 *
 * Nilai "ADMIN" berarti hanya admin; "EDITOR" berarti admin DAN editor
 * boleh masuk (admin selalu boleh, apa pun daftar itsinya).
 */
export const ADMIN_ROLE_GUARDS: Record<string, readonly ("ADMIN" | "EDITOR")[]> = {
  "/admin/users": ["ADMIN"],
  "/admin/roles": ["ADMIN"],
  "/admin/audit-log": ["ADMIN"],
  "/admin/workforce": ["ADMIN", "EDITOR"],
  "/admin/signatories": ["ADMIN", "EDITOR"],
  "/admin/referensi-harga": ["ADMIN", "EDITOR"],
  "/admin/security": ["ADMIN", "EDITOR"],
  "/admin/contents": ["ADMIN", "EDITOR"],
  "/admin/categories": ["ADMIN", "EDITOR"],
  "/admin/products": ["ADMIN", "EDITOR"],
  "/admin/media": ["ADMIN", "EDITOR"],
  "/admin/site-content": ["ADMIN", "EDITOR"],
  "/admin/price-items": ["ADMIN", "EDITOR"],
  "/admin/ahsp": ["ADMIN", "EDITOR"],
  "/admin/rab": ["ADMIN", "EDITOR"],
  "/admin/quotations": ["ADMIN", "EDITOR"],
  "/admin/submissions": ["ADMIN", "EDITOR"],
  "/admin/inquiries": ["ADMIN", "EDITOR"],
  "/admin/broadcasts": ["ADMIN", "EDITOR"],
  "/admin/marketing": ["ADMIN", "EDITOR"],
  "/admin/growth-engine": ["ADMIN", "EDITOR"],
  "/admin/social-media": ["ADMIN", "EDITOR"],
  "/admin/social-topics": ["ADMIN", "EDITOR"],
  "/admin/conversations": ["ADMIN", "EDITOR"],
  "/admin/admin-notifications": ["ADMIN", "EDITOR"],
  "/admin/devices": ["ADMIN", "EDITOR"],
  "/admin/scraper": ["ADMIN", "EDITOR"],
  "/admin/seo": ["ADMIN", "EDITOR"],
  "/admin/daily-reports": ["ADMIN", "EDITOR"],
};
```

Tambahkan fungsi resolver:

```ts
/**
 * Ambil daftar role yang diizinkan untuk sebuah path panel admin.
 *
 * Path yang tak terdaftar dianggap milik ADMIN — cukup untuk modul yang
 * hanya boleh dikelola admin (mis. pengguna, audit log, jabatan). Dengan
 * begitu halaman baru default-nya aman, bukan terbuka.
 */
export function allowedRolesForPath(pathname: string): readonly ("ADMIN" | "EDITOR")[] {
  const match = Object.keys(ADMIN_ROLE_GUARDS)
    .filter((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return match ? ADMIN_ROLE_GUARDS[match] : ["ADMIN"];
}
```

**Perhatikan:** `ADMIN_ROLE_GUARDS` memuat awalan `/admin` sendiri? Tidak — `/admin` (dashboard) sudah dijaga `requireAdminRole("ADMIN", "EDITOR")` di `page.tsx`.

- [x] **Step 1: Tulis tes gagal untuk resolver role**

Buat `frontend-next/src/lib/__tests__/adminRoleGuard.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { allowedRolesForPath } from "@/lib/adminApi";

describe("allowedRolesForPath", () => {
  it("halaman khusus admin hanya boleh untuk ADMIN", () => {
    expect(allowedRolesForPath("/admin/users")).toEqual(["ADMIN"]);
    expect(allowedRolesForPath("/admin/roles")).toEqual(["ADMIN"]);
    expect(allowedRolesForPath("/admin/audit-log")).toEqual(["ADMIN"]);
  });

  it("halaman umum boleh untuk admin dan editor", () => {
    expect(allowedRolesForPath("/admin/rab")).toEqual(["ADMIN", "EDITOR"]);
    expect(allowedRolesForPath("/admin/workforce/workers")).toEqual(["ADMIN", "EDITOR"]);
  });

  it("path tak terdaftar default ke ADMIN", () => {
    expect(allowedRolesForPath("/admin/fitur-baru-yang-belum-ada")).toEqual(["ADMIN"]);
  });

  it("prefix terpanjang menang", () => {
    expect(allowedRolesForPath("/admin/users/abc")).toEqual(["ADMIN"]);
  });
});
```

Jalankan: `cd frontend-next && npx vitest run src/lib/__tests__/adminRoleGuard.test.ts`
Harus GAGAL: `allowedRolesForPath` belum ada.

- [x] **Step 2: Implementasikan konstanta + resolver**

Tambahkan kode dari Interfaces ke `frontend-next/src/lib/adminApi.ts` (di atas `getAdminSession`).

**Penting:** `adminApi.ts` punya `import "server-only";` di baris paling atas. Tes Vitest yang mengimpornya akan gagal karena `server-only` melempar error di luar RSC. Solusinya: pindahkan `ADMIN_ROLE_GUARDS` dan `allowedRolesForPath` ke file baru **`frontend-next/src/lib/adminRoleGuards.ts`** yang TIDAK punya `import "server-only"`, lalu re-export dari `adminApi.ts` bila perlu.

Buat `frontend-next/src/lib/adminRoleGuards.ts` berisi konstanta + resolver (tanpa `server-only`), dan di `adminApi.ts` tambahkan:

```ts
export { ADMIN_ROLE_GUARDS, allowedRolesForPath } from "@/lib/adminRoleGuards";
```

Ubah import di tes menjadi `from "@/lib/adminRoleGuards"`.

- [x] **Step 3: Terapkan guard ke halaman admin**

Untuk setiap halaman admin yang saat ini memanggil `getAdminSession()` atau tidak memanggil guard sama sekali, ganti/tambahkan guard.

**Pola untuk halaman yang sudah punya `getAdminSession()` dan butuh `session` (mis. `categories`, `contents`, `products`, `ahsp`, `rab`, `price-items`):**

```ts
// SEBELUM
const session = await getAdminSession();
// SESUDAH
const session = await requireAdminRole(...allowedRolesForPath("/admin/categories"));
```

**Pola untuk halaman yang butuh session tapi path-nya dinamis (mis. `workforce/workers/[id]`):**

```ts
const session = await requireAdminRole(...allowedRolesForPath("/admin/workforce"));
```

**Pola untuk halaman yang tidak butuh objek session sama sekali:**

```ts
await requireAdminRole(...allowedRolesForPath("/admin/referensi-harga/new"));
```

Daftar file yang wajib diperbarui (46 file — diverifikasi lewat `find "src/app/admin" -name "page.tsx"` + filter `requireAdminRole`):

```
(dashboard)/categories/page.tsx
(dashboard)/contents/page.tsx
(dashboard)/products/page.tsx
(dashboard)/qc/[id]/page.tsx
(dashboard)/rab/multi-schedule/page.tsx
(dashboard)/referensi-harga/[id]/edit/page.tsx
(dashboard)/referensi-harga/new/page.tsx
(dashboard)/referensi-harga/online/page.tsx
(dashboard)/security/page.tsx
(dashboard)/signatories/page.tsx
(dashboard)/workforce/assessments/[id]/edit/page.tsx
(dashboard)/workforce/assessments/[id]/page.tsx
(dashboard)/workforce/assessments/new/page.tsx
(dashboard)/workforce/assessments/page.tsx
(dashboard)/workforce/assignments/[id]/edit/page.tsx
(dashboard)/workforce/assignments/[id]/page.tsx
(dashboard)/workforce/assignments/new/page.tsx
(dashboard)/workforce/assignments/page.tsx
(dashboard)/workforce/executions/[id]/edit/page.tsx
(dashboard)/workforce/executions/[id]/page.tsx
(dashboard)/workforce/executions/new/page.tsx
(dashboard)/workforce/executions/page.tsx
(dashboard)/workforce/kpi/page.tsx
(dashboard)/workforce/lesson-learned/page.tsx
(dashboard)/workforce/loans/page.tsx
(dashboard)/workforce/method-statements/[id]/edit/page.tsx
(dashboard)/workforce/method-statements/[id]/page.tsx
(dashboard)/workforce/method-statements/new/page.tsx
(dashboard)/workforce/method-statements/page.tsx
(dashboard)/workforce/page.tsx
(dashboard)/workforce/qc/[id]/page.tsx
(dashboard)/workforce/qc/new/page.tsx
(dashboard)/workforce/qc/page.tsx
(dashboard)/workforce/qc-templates/[id]/edit/page.tsx
(dashboard)/workforce/qc-templates/[id]/page.tsx
(dashboard)/workforce/qc-templates/new/page.tsx
(dashboard)/workforce/qc-templates/page.tsx
(dashboard)/workforce/tools/[id]/edit/page.tsx
(dashboard)/workforce/tools/[id]/loan/page.tsx
(dashboard)/workforce/tools/[id]/page.tsx
(dashboard)/workforce/tools/new/page.tsx
(dashboard)/workforce/tools/page.tsx
(dashboard)/workforce/workers/[id]/edit/page.tsx
(dashboard)/workforce/workers/[id]/page.tsx
(dashboard)/workforce/workers/new/page.tsx
(dashboard)/workforce/workers/page.tsx
```

Halaman yang **sudah** punya guard benar — jangan diubah: `users/page.tsx`, `roles/page.tsx`, `audit-log/page.tsx`, `dashboard/page.tsx`, dan seluruh halaman `rab/[id]/*` yang sudah memakai `requireAdminRole("ADMIN","EDITOR")`.

**Cara memverifikasi tidak ada yang terlewat** (WAJIB dijalankan setelah edit):

```bash
cd frontend-next && for f in $(find "src/app/admin" -name "page.tsx" | grep -v "login/page.tsx"); do
  if ! grep -q "requireAdminRole" "$f"; then echo "MASIH TANPA GUARD: $f"; fi
done
```

Harus: **tidak ada output** (kecuali `login/page.tsx` yang memang publik).

- [x] **Step 4: Hentikan kebocoran token ke log server**

Di `backend/src/middleware/auth.ts`, hapus penulisan token parsial ke log:

```ts
  console.log("[Auth Middleware] === REQUEST INCOMING ===");
  console.log("[Auth Middleware] Authorization header:", authHeader ? `Bearer ${authHeader.substring(0, 40)}...` : "MISSING");
```

Ganti dengan:

```ts
  console.log("[Auth Middleware] === REQUEST INCOMING ===");
  // Jangan pernah menuliskan isi token ke log — header Authorization dan
  // token preview adalah rahasia yang cukup untuk menyamar sebagai admin.
  console.log("[Auth Middleware] Authorization header:", authHeader ? "ADA" : "MISSING");
```

Dan:

```ts
  console.log("[Auth Middleware] Token length:", token.length);
  console.log("[Auth Middleware] Token preview:", token.substring(0, 30) + "...");
```

Ganti dengan:

```ts
  console.log("[Auth Middleware] Token length:", token.length);
```

**Bonus — `backend/src/lib/jwt.ts`** juga mencetak 30 karakter token di `signAccessToken` (baris 78) dan `verifyAccessToken` (baris 86). Hapus juga cetakan itu:

```ts
export function signAccessToken(payload: AccessTokenPayload): string {
  const token = jwt.sign(payload, env.jwt.accessSecret, {
    expiresIn: env.jwt.accessExpires as SignOptions["expiresIn"],
  });
  return token;
}
```

Di `verifyAccessToken`, hapus `console.log("[JWT] === VERIFY CALLED ===")`, `console.log("[JWT] Token preview:", ...)`, dan `console.log("[JWT] Token length:", ...)`. Pertahankan log error saja.

- [x] **Step 5: Jalankan tes + build**

```bash
cd frontend-next && npx vitest run src/lib/__tests__/adminRoleGuard.test.ts src/lib/__tests__/adminAuth.test.ts
```

Harus PASS semua. Lalu:

```bash
cd frontend-next && npx next build > ../frontend-build.log 2>&1; echo "EXIT=$?"
```

Harus `EXIT=0` dan `.next/BUILD_ID` berubah.

- [x] **Step 6: Commit**

```bash
git add frontend-next/src/lib/adminRoleGuards.ts frontend-next/src/lib/adminApi.ts frontend-next/src/app/admin backend/src/middleware/auth.ts backend/src/lib/jwt.ts frontend-next/src/lib/__tests__
git commit -m "feat(auth): guard role terpusat di halaman admin dan hentikan log token"
```

---

## Task 5: Migrasi `middleware.ts` → `proxy.ts` + Gating UI Role

**Files:**
- Rename: `frontend-next/middleware.ts` → `frontend-next/proxy.ts` (pakai `git mv`)
- Modify: `frontend-next/proxy.ts` (ganti nama export `middleware` → `proxy`, perbaiki daftar route)
- Modify: `frontend-next/src/components/admin/navRegistry.ts` (tandai `adminOnly` untuk entri admin)
- Modify: `frontend-next/src/app/admin/(dashboard)/**/` (sembunyikan tombol admin-only dari editor)

**Interfaces:**
- Consumes: `NavItem.adminOnly?: boolean` (sudah ada di `navRegistry.ts`)
- Produces: `export function proxy(request: NextRequest): NextResponse` — konvensi Next 16.

**Konteks:** Next.js 16.2.12 mendeklarasikan `middleware` deprecated dan menggantinya dengan `proxy` (docs: "`middleware` filename is deprecated, and has been renamed to `proxy`"). Build log repo masih menampilkan "ƒ Proxy (Middleware)" — artinya middleware masih jalan, jadi **belum rusak**, tapi berada di jalur yang akan dihapus.

**Catatan runtime proxy:** runtime `proxy` di Next 16 adalah **nodejs**, bukan `edge`. Kode saat ini memakai `Buffer.from(...)` untuk decode payload JWT — `Buffer` tersedia di runtime nodejs, jadi aman.

- [x] **Step 1: Rename file dengan `git mv`**

```bash
cd frontend-next && git mv middleware.ts proxy.ts
```

JANGAN pakai `mv` biasa — `git mv` mempertahankan history (lihat skill `sanata-project-ops`).

- [x] **Step 2: Ganti nama export dan perbaiki daftar route**

Di `frontend-next/proxy.ts`:
1. Ubah `export function middleware(request: NextRequest)` → `export function proxy(request: NextRequest)`.
2. Perbarui daftar `PROTECTED_ADMIN_ROUTES` — saat ini `/admin` ada sebagai entri pertama dan pencocokan memakai `pathname.startsWith(route)`, jadi `/admin` sudah mencakup semua sub-path. **Hapus daftar duplikat** (`/admin/admin-notifications`, `/admin/ahsp`, dst.) dan sisakan:

```ts
// Seluruh panel admin di bawah /admin dilindungi. Satu entri "/admin"
// sudah mencakup semua sub-path karena pencocokan memakai startsWith.
const PROTECTED_ADMIN_ROUTES = ["/admin"];
```

3. **Cakupan route `/admin/print`** — hasil audit menunjukkan `/admin/print/*` (6 halaman) TIDAK terdaftar di daftar protected sama sekali. Pages `print/quotation/[id]`, `print/rab/[id]`, `print/daily-report/[id]` punya `requireAdminRole` sendiri di halaman (bagus), tapi tetap harus diblokir di proxy agar tidak sempat render.

Dengan daftar ringkas `/admin`, route print otomatis tercakup — inilah keuntungan menyederhanakan daftar.

4. Verifikasi tidak ada lagi `export function middleware` di file.

- [x] **Step 3: Tandai entri menu admin-only**

Di `frontend-next/src/components/admin/navRegistry.ts`, entri yang sudah `adminOnly: true`: `/admin/users`, `/admin/roles`. Yang **hilang** tapi sebenarnya admin-only: `/admin/audit-log` (backend `requireRole("ADMIN")`).

Tambahkan `adminOnly: true` pada entri `/admin/audit-log`:

```ts
      {
        href: "/admin/audit-log",
        label: "Audit Log",
        icon: ScrollText,
        adminOnly: true,
        keywords: "audit jejak riwayat log aktivitas",
      },
```

`AdminShell.tsx` sudah menyaring `adminOnly` otomatis (`session.role === "ADMIN"`), dan `CommandPalette` memakai daftar yang sama — jadi perubahan ini berlaku di sidebar desktop, drawer mobile, dan command palette tanpa edit tambahan.

- [x] **Step 4: Sembunyikan tombol admin-only dari editor**

Backend menolak aksi berikut untuk EDITOR dengan 403 (lihat matriks di Bukti Audit dan `backend/src/routes/*.routes.ts`):
- `DELETE /signatories/:id` (roles page)
- `DELETE /users/:id` (users page — sudah `adminOnly`)
- `DELETE /rab/:id`
- `POST /rab/:id/billings` (issue billing)
- `PUT /letter/:id/issue`
- `POST /rab/progress/:id/review`
- `POST /submissions/:id/review`, `/forward`, `/client-decision`, `/apply-schedule`
- `DELETE /harga-referensi/schedules/:id`
- `PUT /workforce-roles/:id/toggle` — halaman roles sudah `ADMIN`-only, jadi aman.

Audit UI saat ini (dari `grep` pada `RabList.tsx:266`): tombol hapus RAB **sudah** disembunyikan lewat `{isAdmin && (...)}`. Halaman lain yang perlu diperiksa satu per satu saat implementasi: `quotations/QuotationBoard.tsx` (tombol `Trash2` di-import tapi pemakaiannya perlu dicek), `rab/[id]/billings/BillingBoard.tsx`, `rab/[id]/letters/LetterBoard.tsx`, `rab/[id]/submissions/SubmissionBoard.tsx`, `referensi-harga` (jadwal).

Untuk tiap halaman, pola yang dipakai repo (lihat `RabList.tsx`) adalah: terima prop `isAdmin` dari `page.tsx` (yang sudah punya `session`), lalu bungkus tombol destruktif dengan `{isAdmin && (...)}`.

Contoh untuk `quotations/QuotationBoard.tsx` — ensure `page.tsx` meneruskan `isAdmin`:

```tsx
// quotations/page.tsx
const session = await requireAdminRole(...allowedRolesForPath("/admin/quotations"));
...
<QuotationBoard quotations={...} isAdmin={session.role === "ADMIN"} />
```

Lalu di `QuotationBoard.tsx`, bungkus tombol hapus:

```tsx
{isAdmin && (
  <button onClick={() => remove(q)} title="Hapus">
    <Trash2 size={13} />
  </button>
)}
```

**Setiap halaman harus diverifikasi lewat UI sungguhan** (browser), bukan hanya dengan membaca kode — skill `fullstack-admin-integration` menyebut ini eksplisit: "API yang benar tidak menjamin tombolnya terpasang".

- [x] **Step 5: Build + verifikasi proxy masih berfungsi**

```bash
cd frontend-next && npx next build > ../frontend-build.log 2>&1; echo "EXIT=$?"
```

Lalu cek build log memuat baris `ƒ Proxy` (bukan `ƒ Middleware`).

- [x] **Step 6: Commit**

```bash
git add frontend-next/proxy.ts frontend-next/middleware.ts frontend-next/src/components/admin/navRegistry.ts frontend-next/src/app/admin
git commit -m "refactor(next): migrasi middleware ke proxy dan sembunyikan aksi admin-only dari editor"
```

---

## Task 6: Verifikasi End-to-End di Browser

**Files:**
- Test: `backend/src/scripts/verify-auth-session.ts` (Task 1 — dipakai ulang)
- Test: `backend/src/scripts/verify-rbac-matrix.ts` (Task 3 — dipakai ulang)
- Verify manual: panel admin di `http://localhost:5001/admin`

**Interfaces:**
- Consumes: seluruh perubahan Task 1–5
- Produces: bukti eksekusi bahwa sesi bertahan melewati kedaluwarsa token dan role berperilaku benar di UI.

Task ini tidak mengubah kode. Semuanya adalah pembuktian.

- [x] **Step 1: Build dan restart backend**

Backend harus rebuilt dan di-restart agar `dist/` berisi kode terbaru:

```bash
cd backend && npm run build
```

Jika `npm run build` gagal dengan `EPERM ... query_engine-windows.dll.node`, backend masih jalan dan mengunci file tersebut. Urutannya:

```bash
# 1. Matikan backend yang sedang jalan
MSYS_NO_PATHCONV=1 taskkill /IM node.exe /F   # atau taskkill per PID backend
# 2. Tunggu 3-4 detik
# 3. Hapus file engine yang terkunci
rm -f node_modules/.prisma/client/query_engine-windows.dll.node
# 4. Build ulang
cd backend && npm run build
```

Jalankan backend: `cd backend && node dist/index.js` (butuh pty — tanpa TTY proses keluar dengan "stdin is not a tty").

Verifikasi: `curl -s http://localhost:5000/health` → `{"success":true,...}`

- [x] **Step 2: Jalankan kedua probe backend**

```bash
cd backend && npx tsx src/scripts/verify-auth-session.ts
cd backend && npx tsx src/scripts/verify-rbac-matrix.ts
```

Keduanya harus keluar dengan kode 0 dan semua baris "OK".

- [x] **Step 3: Build dan restart frontend**

```bash
cd frontend-next && npx next build > ../frontend-build.log 2>&1; echo "EXIT=$?"
```

Verifikasi `.next/BUILD_ID` berubah. Lalu restart `next start` (dari `frontend-next/`, path relatif: `../node_modules/next/dist/bin/next start -p 5001`).

**Penting:** `next start` menyajikan build LAMA kalau tidak di-restart.

- [x] **Step 4: Uji sesi lewat browser**

Login ke `http://localhost:5001/admin/login` sebagai `admin@sanatagroup.id` / `admin123`.

Lalu periksa lewat browser (pakai `browser_exec`):

1. **Sesi bertahan:** devtools → Application → Cookies, catat nilai `admin_access`. Tunggu **lebih dari 15 menit** (atau percepat dengan mengubah `JWT_ACCESS_EXPIRES` backend ke `30s`, build ulang, restart, login ulang — lebih praktis). Setelah access token kedaluwarsa, navigasi ke `/admin/rab`. Harus: halaman **tampil normal**, TIDAK terlempar ke `/admin/login`, dan cookie `admin_access` berisi token baru.
2. **Login ulang tidak perlu:** setelah refresh berhasil, refresh **lagi** (reload berkali-kali). Tidak boleh gagal dengan 401.
3. **Role gating UI:** login sebagai `editor@sanatagroup.id` / `admin123`. Periksa:
   - Sidebar **tidak** memuat entri "Pengguna", "Jabatan & Penanda Tangan", "Audit Log".
   - Navigasi langsung ke `/admin/users` → dialihkan (bukan 403 atau crash).
   - Halaman `/admin/rab` → tombol "Hapus RAB" **tidak** terlihat.
4. **Login role USER ditolak:** (butuh akun USER aktif — buat sementara via Prisma, lalu hapus) attempt login → pesan "Akun ini tidak memiliki akses ke panel admin."

**Penting —-tab harus terlihat:** halaman admin Next.js memakai streaming reveal via `requestAnimationFrame`. Tab browser tersembunyi (`document.visibilityState === "hidden"`) membuat halaman tertahan di skeleton selamanya — itu bukan bug aplikasi. Sebelum mengukur, panggil `cdp('Page.bringToFront')` dan `cdp('Emulation.setFocusEmulationEnabled', enabled=True)`.

- [x] **Step 5: Bersihkan artefak verifikasi**

Hapus file log build dan skrip probe yang tak perlu disimpan:

```bash
rm -f frontend-build.log
```

Pastikan `git status` bersih — tak boleh ada artefak sementara yang tertinggal di repo.

- [x] **Step 6: Laporan akhir**

Satu tabel:

| Item | Status | Bukti eksekusi |
|---|---|---|
| Refresh < 1 detik (bug 409) | | status HTTP dari `verify-auth-session.ts` |
| Rotasi refresh token | | |
| Penyimpanan cookie setelah refresh | | nilai cookie `admin_access` sebelum/sesudah |
| Login role USER ditolak | | status HTTP + pesan |
| Guard role 46 halaman | | output loop verifikasi (kosong = lulus) |
| Gating tombol admin-only | | screenshot / observasi browser |
| Matriks RBAC backend | | output `verify-rbac-matrix.ts` |
| Proxy Next 16 | | baris `ƒ Proxy` di build log |

---

## Build & Restart Backend (rujukan)

Routines ini dipakai ulang di beberapa task. **Jangan skip** — backend yang jalan dari build lama akan membuat probe tetap gagal padahal kodenya sudah benar.

```bash
# 1. Hentikan backend yang sedang jalan
MSYS_NO_PATHCONV=1 taskkill /PID <pid> /F

# 2. Tunggu 3-4 detik agar file engine dilepas
sleep 4

# 3. Hapus file query engine yang terkunci (EPERM)
rm -f node_modules/.prisma/client/query_engine-windows.dll.node

# 4. Build
cd backend && npm run build

# 5. Jalankan (butuh pty)
cd backend && node dist/index.js

# 6. Verifikasi
curl -s http://localhost:5000/health
```

**Gejala yang menandakan backend masih kode lama:** endpoint yang diperbaiki masih balas 500/409, atau route baru tak ada (`ls -la dist/routes/*.js` vs timestamp `src/`).

---

## Catatan Pelaksanaan

- **Jangan jalankan `next build` paralel.** Dua build bersamaan → "Another next build process is already running" dan exit code tetap 0 walau build gagal. Jalankan satu per satu, output ke file log, verifikasi `.next/BUILD_ID` berubah.
- **`exit code 0` bukan bukti build sukses.** Yang membuktikan: isi build log memuat tabel route + `.next/BUILD_ID` baru.
- **Rate limiter bisa menyamar jadi kegagalan.** `writeLimiter` = 120 request tulis/15 menit/IP; `globalApiLimiter` = 300/15 menit. Skrip verifikasi yang agresif bisa memicu 429. Restart backend untuk reset store, atau beri jeda. Tandai 429 sebagai "LIMITER/SKIP", bukan GAGAL.
- **Jangan edit `.env`.** `backend/.env` sudah berisi `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET`. Kalau perlu token akses lebih pendek untuk uji, ubah `JWT_ACCESS_EXPIRES` di file itu sementara lalu kembalikan — jangan menyalin nilainya ke tempat lain.
- **Skeleton frontend ≠ bug.** Halaman yang tertahan di skeleton saat diuji lewat browser hampir selalu karena tab tak terlihat (`visibilityState === "hidden"`), bukan karena kodenya rusak.
- **Bersihkan artefak.** File log build, skrip probe sekali pakai, dan screenshot tidak boleh tertinggal di repo. Skrip `verify-*.ts` yang dipakai Task 6 boleh tetap ada — ia adalah alat verifikasi yang bisa dijalankan ulang.

---

## Temuan Sesi Lanjutan (2026-11-29, sesi `local-14884fcc`)

Sesi sebelumnya tertahan di Task 6 Step 4 dengan diagnosis "cookie refresh bernama
`token`". Diagnosis itu **salah** — cookie di browser tidak dibatasi port, jadi
cookie `token` milik aplikasi localhost lain. Nama cookie refresh yang benar
memang `sanata_refresh`, dan backend sudah menerbitkannya dengan benar.

### Akar masalah sebenarnya

**Balapan rotasi refresh token pada request paralel.**

Backend mencabut refresh token lama setiap kali rotasi berhasil (replay
protection). Browser mengirim beberapa request secara bersamaan — navigasi
utama plus prefetch RSC dari sidebar — yang semuanya masih membawa refresh
token LAMA. Hanya satu request yang berhasil merotasi; sisanya menerima
401 `Refresh token expired or revoked` karena tokennya sudah dicabut. Proxy
lalu menganggap sesi mati, **menghapus cookie `sanata_refresh`**, dan admin
yang baru saja login terlempar ke `/admin/login`.

Bukti (lewat `Network.responseReceivedExtraInfo`, korelasi `requestId`):

```
status 303  /admin/login            → Set-Cookie admin_access + sanata_refresh (benar)
status 200  /admin/contents?_rsc=…  → Set-Cookie sanata_refresh Expires=1970 (DIHAPUS)
status 200  /admin/rab/new?_rsc=…    → Set-Cookie sanata_refresh Expires=1970 (DIHAPUS)
```

### Perbaikan

| Berkas | Perubahan |
|---|---|
| `frontend-next/src/lib/refreshRotationCache.ts` (BARU) | Cache rotasi (`globalThis`) + helper single-flight |
| `frontend-next/src/proxy.ts` | Cek cache rotasi sebelum memanggil backend; rotasi lewat single-flight |
| `frontend-next/src/app/api/auth/refresh/route.ts` | Proteksi yang sama pada jalur Route Handler |
| `frontend-next/src/lib/__tests__/proxyRefreshRace.test.ts` (BARU) | Tes balapan: 3 request paralel → 1 rotasi, sesi tetap hidup |

Cache disimpan di `globalThis` karena Next.js membundel proxy dan route handler
ke bundle terpisah — cache di modul biasa akan terduplikasi dan tak saling
melihat. TTL sengaja 60 detik: cukup untuk menutup balapan prefetch (milidetik)
tanpa melonggarkan proteksi replay backend lebih dari yang diperlukan.

### Catatan tambahan

- **`JWT_ACCESS_EXPIRES` bisa dioverride dari luar.** Backend dijalankan dengan
  `JWT_ACCESS_EXPIRES="30s"` di baris perintah — variabel shell menang atas
  `backend/.env` (dotenv tak menimpa variabel yang sudah ada). Efeknya setiap
  request memicu refresh dan membuat balapan muncul terus-menerus. Untuk uji
  produksi, jalankan backend **tanpa** override tersebut.
- **Cache global butuh isolasi antar tes.** Cache rotasi bersifat proses-global;
  file tes yang memakai token sama harus memanggil `clearRotationCache()` di
  `beforeEach`/`afterEach`, atau hasil satu tes bocor ke tes lain.
- **Server Component tak boleh menulis cookie saat render.** `cookies().set` di
  RSC gagal SENGAJA tanpa error — cookie browser tak pernah berganti. Refresh
  harus lewat Route Handler (untuk browser) atau Proxy (untuk RSC/navigasi).

