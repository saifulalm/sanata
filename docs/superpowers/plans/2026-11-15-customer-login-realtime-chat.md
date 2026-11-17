# Customer Login + Realtime Chat Portal Klien — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membuat chat realtime portal klien benar-benar berfungsi end-to-end, menutup celah otorisasi Socket.IO, menghidupkan reset password via email, dan menyamakan kontrak password.

**Architecture:** Approach A — fix wiring yang sudah ada. Backend Socket.IO (`backend/src/lib/socket.ts`) sudah punya seluruh handler; yang hilang adalah guard otorisasi dan perbaikan counter/room. Frontend menyambung ke origin backend (bukan host Next.js) memakai pola yang sudah terbukti di `marketingChatSocket.ts`. Tanpa migrasi DB.

**Tech Stack:** Node 18+, Express 4, Socket.IO 4.8.4, Prisma 5 + PostgreSQL, Next.js 16 App Router, React 19, Tailwind v4, TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-11-15-customer-login-realtime-chat-design.md`

## Global Constraints

- **Tidak ada migrasi DB.** Semua perubahan berada di layer aplikasi.
- **Tidak mengubah nginx** — `location /socket.io/` sudah ada di kedua server block produksi (`nginx-centos.conf:130`, `:250`).
- **Tidak mengubah env produksi.** `CLIENT_URL`, `NEXT_PUBLIC_API_URL`, `JWT_ACCESS_EXPIRES` tetap.
- **Semua komentar kode dan penjelasan logika berbahasa Indonesia.**
- **ES Modules + async/await** di frontend; **CommonJS + async/await** di backend (`backend/package.json` → `"type": "commonjs"`).
- **Tidak ada framework test di backend.** Verifikasi memakai skrip `backend/scripts/verify-*.ts` yang dijalankan via `npx tsx` — pola yang sudah dipakai repo (`verify-marketing-chat-socket.ts`).
- **Tidak commit** kecuali diminta user. Progres dicatat di `backend/progress-customer-login-realtime-chat-2026-11-15.md`.
- **Server dev sudah berjalan**: backend `:5000`, Next.js `:5001`. Perubahan backend butuh restart untuk aktif.

## Review Focus

Lima kelas input/kondisi yang paling mungkin menggigit pengguna nyata — masing-masing harus punya uji yang mem-pin-nya:

1. **Klien yang juntar room proyek yang bukan haknya** (`rabId` tebakan/bocor) → harus ditolak, bukan Allowed.
2. **Klien yang mengirim pesan ke `convId` percakapan orang lain** → harus ditolak, pesan tidak boleh masuk DB.
3. **Socket yang reconnect setelah access token 15 menit kedaluwarsa** → harus tetap bisa connect dan menerima `message:new`, bukan mati permanen.
4. **Admin yang tidak sedang membuka percakapan tertentu saat pesan klien masuk** → daftar + badge unread harus tetap ter-update tanpa refresh.
5. **SMTP tidak terkonfigurasi** (`SMTP_HOST=""` di repo ini) → request reset password harus tetap sukses dengan pesan generik, token tersedia untuk recovery manual.

---

### Task 1: Guard otorisasi + counter unread + room typing (backend)

**Files:**
- Modify: `backend/src/lib/socket.ts` (helper baru ~baris 128; `join:project` ~138; `message:send` ~182; `message:read` ~289; `typing:start`/`typing:stop` ~388/402)
- Create: `backend/scripts/verify-client-socket-guard.ts`

**Interfaces:**
- Produces: `assertProjectAccess(userId: string, userType: SenderType, rabId: string): Promise<boolean>` — internal ke `socket.ts`, tidak diekspor keluar file.

- [ ] **Step 1: Tulis skrip verifikasi yang gagal**

Buat `backend/scripts/verify-client-socket-guard.ts` dengan pola `verify-marketing-chat-socket.ts`:
- Login klien via `POST ${API}/client/login` (email `demo@sanatagroup.id`, password `Demo123!`).
- Login admin via `POST ${API}/auth/login` (`admin@sanatagroup.id` / `admin123`) untuk token admin.
- Ambil `GET ${API}/client/conversations` → daftar `{ id, rabId }`.
- Uji A (guard join): socket klien emit `join:project` dengan `rabId` **asing** (string acak `verify-guard-<ts>`) → tunggu event `error` → assertion `code === "FORBIDDEN"`.
- Uji B (guard send): socket klien emit `message:send` dengan `convId` **asing** (`verify-guard-conv-<ts>`) → tunggu event `error` → assertion `code` ∈ {`FORBIDDEN`, `NOT_FOUND`}; lalu `GET ${API}/client/conversations/${convId}/messages` dan pastikan pesan tidak ada.
- Uji C (typing room): socket klien (punya akses ke rabId nyata) emit `typing:start` `{ convId }`; socket admin join `project:${rabId}` → admin harus menerima `typing:update` dengan `convId` yang benar, dalam timeout 5 detik.
- Uji D (counter read): setelah klien kirim pesan, PM/admin membaca → `unreadClientCount` naik 1; setelah klien membaca balasan PM → `unreadClientCount` turun 1.

Setiap assertion mencetak `[PASS]`/`[FAIL]` dan set `process.exitCode = 1` bila ada FAIL.

- [ ] **Step 2: Jalankan skrip, pastikan gagal**

Run: `cd backend && npx tsx scripts/verify-client-socket-guard.ts`
Expected: FAIL pada Uji A (klien berhasil masuk room asing → tidak ada error event) dan Uji C (tidak ada `typing:update` diterima).

- [ ] **Step 3: Implementasi guard di `backend/src/lib/socket.ts`**

Tambahkan helper di atas blok `io.on("connection", ...)`:

```ts
/**
 * Cek apakah pengguna berhak mengakses room proyek.
 *
 * - CLIENT: harus punya ClientProjectAccess berstatus ACTIVE.
 * - PROJECT_MANAGER / ADMIN: bebas (sudah dibatasi requireAuth di jalur REST).
 */
async function assertProjectAccess(
  userId: string,
  userType: SenderType,
  rabId: string
): Promise<boolean> {
  if (userType !== "CLIENT") return true;
  const access = await prisma.clientProjectAccess.findUnique({
    where: { clientId_rabId: { clientId: userId, rabId } },
    select: { status: true },
  });
  return access?.status === "ACTIVE";
}
```

Di `join:project`: sebelum `socket.join(roomName)`, bila `!(await assertProjectAccess(userId!, userType, data.rabId))` → `socket.emit("error", { code: "FORBIDDEN", message: "Akses ditolak" }); return;`.

Di `message:send`: setelah fetch `conv` (tambahkan `select: { rabId: true }` ke `include.rab`), bila `!(await assertProjectAccess(userId!, userType, conv.rabId))` → `socket.emit("error", { code: "FORBIDDEN", message: "Akses ditolak" }); return;`.

Di `message:read`: perbaiki pencabutan counter — cabang CLIENT decrement `unreadClientCount` (bukan `unreadPMCount`), cabang non-CLIENT decrement `unreadPMCount`.

Di `message:send`: hitung counter **setelah** increment. Ganti query `prisma.conversation.update` kedua dengan pola: update dengan `increment`, lalu `findUnique` untuk membaca nilai terbaru, dan gunakan nilai itu di payload `conversation`.

Di `typing:start` dan `typing:stop`: ambil `rabId` via `prisma.conversation.findUnique({ where: { id: data.convId }, select: { rabId: true } })`, lalu broadcast ke `project:${rabId}` (bukan `project:${data.convId}`). Bentuk payload `typing:update` **tidak** diubah.

- [ ] **Step 4: Jalankan skrip, pastikan lulus**

Run: `cd backend && npx tsx scripts/verify-client-socket-guard.ts`
Expected: semua `[PASS]`, exit code 0.

- [ ] **Step 5: Restart backend dev agar perubahan aktif**

Run: `cd backend && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Catat progres**

Tambahkan baris "✅ T1 selesai" ke `backend/progress-customer-login-realtime-chat-2026-11-15.md`.

---

### Task 2: Koneksi socket ke origin backend + refresh token proaktif

**Files:**
- Create: `frontend-next/src/lib/clientSocket.ts`
- Modify: `frontend-next/src/contexts/SocketContext.tsx` (baris 99-112 origin; `connect_error` handler ~124; `reconnectionAttempts` ~106)
- Modify: `frontend-next/src/lib/clientPortal.ts` (`refreshAccessToken` baris 229 → export; tambah `startAccessTokenRefreshScheduler`)
- Create: `backend/scripts/verify-client-socket-realtime.ts`

**Interfaces:**
- Produces: `resolveSocketOrigin(): string` di `frontend-next/src/lib/clientSocket.ts` — membuang suffix `/api` dari `NEXT_PUBLIC_API_URL`.
- Produces: `refreshAccessToken(): Promise<boolean>` (export) di `frontend-next/src/lib/clientPortal.ts`.
- Produces: `startAccessTokenRefreshScheduler(): () => void` di `frontend-next/src/lib/clientPortal.ts` — mengembalikan fungsi stop.

- [ ] **Step 1: Tulis skrip verifikasi realtime yang gagal**

Buat `backend/scripts/verify-client-socket-realtime.ts`:
- Login klien + admin (pola Task 1).
- Socket admin → `join:project` `{ rabId }` (punya akses penuh).
- Socket klien → `join:project` `{ rabId }` (punya akses).
- Klien emit `message:send` → admin harus menerima `message:new` dalam 5 detik.
- Admin balas via REST `POST ${API}/admin/conversations/${convId}/messages` → klien harus menerima `message:new` dalam 5 detik.
- Klien emit `typing:start` → admin menerima `typing:update`.
- Klien emit `message:read` untuk pesan admin → admin menerima `message:read`.

- [ ] **Step 2: Jalankan skrip terhadap backend yang sedang berjalan — ini menguji backend saja**

Run: `cd backend && npx tsx scripts/verify-client-socket-realtime.ts`
Expected: PASS untuk broadcast (broadcast backend sudah ada sejak awal) — ini membuktikan backend siap dan skrip benar.

- [ ] **Step 3: Implementasi `frontend-next/src/lib/clientSocket.ts`**

```ts
"use client";

/**
 * Resolver origin backend untuk koneksi Socket.IO.
 *
 * `NEXT_PUBLIC_API_URL` bernilai `http://localhost:5000/api`, sedangkan
 * Socket.IO berada di root origin (`http://localhost:5000`). Next.js hanya
 * mem-proxy path `/api/*`; handshake Socket.IO memakai `/socket.io/*` sehingga
 * kalau disambungkan ke host Next.js permintaannya tidak pernah sampai ke
 * server Socket.IO (hasilnya 308 → 404).
 */
export function resolveSocketOrigin(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}
```

- [ ] **Step 4: Ubah `SocketContext.tsx`**

- Ganti blok `const apiUrl = typeof window !== "undefined" ? ... : "http://localhost:5000";` dengan `const apiUrl = resolveSocketOrigin();` dan tambahkan import.
- `reconnectionAttempts: 5` → `reconnectionAttempts: Infinity`.
- Handler `connect_error` menjadi async: panggil `refreshAccessToken()`; bila sukses → `newSocket.auth = { token: getAccessToken() }; newSocket.connect();` bila gagal → `clearAccessToken()` + `window.location.href = "/client/login"`.
- Mount scheduler: `const stopScheduler = startAccessTokenRefreshScheduler();` di dalam `useEffect`, `return () => { stopScheduler(); ... }`.

- [ ] **Step 5: Ubah `frontend-next/src/lib/clientPortal.ts`**

- Ubah `async function refreshAccessToken()` → `export async function refreshAccessToken()`.
- Tambah:

```ts
/**
 * Jadwalkan refresh access token secara proaktif.
 *
 * Refresh hanya terjadi lazy di `authFetch()` saat respons 401 — tanpa timer,
 * socket yang reconnect memakai token kedaluwarsa dan ditolak backend.
 * Scheduler ini menjaga token tetap segar sebelum kedaluwarsa.
 */
export function startAccessTokenRefreshScheduler(): () => void {
  const intervalMs = 5 * 60 * 1000;
  const timer = setInterval(() => {
    const data = getAccessTokenData();
    if (!data) return;
    const secondsLeft = data.expiresAt - Date.now() / 1000;
    if (secondsLeft > 300) return;
    void refreshAccessToken().then((ok) => {
      if (!ok) {
        clearAccessToken();
        if (typeof window !== "undefined") window.location.href = "/client/login";
      }
    });
  }, intervalMs);
  return () => clearInterval(timer);
}
```

- [ ] **Step 6: Build frontend**

Run: `cd frontend-next && npm run build`
Expected: exit 0.

- [ ] **Step 7: Verifikasi origin socket benar-benar menunjuk backend**

Run: `cd frontend-next && node -e "const {resolveSocketOrigin}=require('./src/lib/clientSocket.ts')"` — tidak bisa (TS). Gunakan verifikasi lewat build artifact + cek manual file: `grep -n "resolveSocketOrigin" src/contexts/SocketContext.tsx` harus mengembalikan 1 baris import + 1 baris pemakaian.

- [ ] **Step 8: Catat progres**

Tambahkan baris "✅ T2 selesai" ke file progres.

---

### Task 3: Room notifikasi klien realtime

**Files:**
- Modify: `backend/src/lib/socket.ts` (tambah `emitClientNotification` export; tambah handler `client:notifications:join`)
- Modify: `backend/src/services/conversation.service.ts` (baris ~945 setelah `clientNotification.create`)

**Interfaces:**
- Produces: `emitClientNotification(clientId: string, payload: { id: string; type: string; title: string; message: string; link?: string | null; rabId?: string | null; createdAt: Date | string }): void` — diekspor dari `backend/src/lib/socket.ts`.

- [ ] **Step 1: Implementasi room + event di `backend/src/lib/socket.ts`**

Tambah di dalam `io.on("connection", ...)`:

```ts
/**
 * Klien bergabung ke room notifikasi pribadinya supaya lonceng
 * notifikasi di portal klien ter-update tanpa reload halaman.
 */
socket.on("client:notifications:join", () => {
  if (userType !== "CLIENT") return;
  void socket.join(`client:${userId}`);
});
```

Tambah fungsi export di luar:

```ts
/**
 * Pancarkan notifikasi ke room klien tertentu.
 *
 * Room notifikasi bersifat privat per klien — hanya klien itu yang
 * menjadi anggota, sehingga isi notifikasi tidak bocor ke klien lain.
 */
export function emitClientNotification(
  clientId: string,
  payload: {
    id: string;
    type: string;
    title: string;
    message: string;
    link?: string | null;
    rabId?: string | null;
    createdAt: Date | string;
  }
) {
  if (!io) return;
  io.to(`client:${clientId}`).emit("client:notification", payload);
}
```

- [ ] **Step 2: Panggil dari `conversation.service.ts`**

Setelah `prisma.clientNotification.create({ ... })` di sekitar baris 945, tambahkan:

```ts
// Notifikasi realtime ke klien yang sedang online di portal.
emitClientNotification(a.clientId, {
  id: notification.id,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  link: notification.link,
  rabId: notification.rabId,
  createdAt: notification.createdAt,
});
```

Import `emitClientNotification` dari `@/lib/socket` (file sudah mengimpor `broadcastToProject` dari sana — tambahkan ke import yang sama). Strukturkan ulang loop agar id notifikasi hasil `create` dipakai.

- [ ] **Step 3: Tulis skrip verifikasi notifikasi realtime**

Buat `backend/scripts/verify-client-notification.ts`:
- Login admin + klien.
- Socket klien → connect, tunggu, emit `client:notifications:join`.
- Admin kirim pesan via REST `POST ${API}/admin/conversations/${convId}/messages`.
- Klien harus menerima event `client:notification` dalam 5 detik dengan `title` yang memuat nama pengirim.

- [ ] **Step 4: Jalankan skrip**

Run: `cd backend && npx tsx scripts/verify-client-notification.ts`
Expected: semua `[PASS]`.

- [ ] **Step 5: Catat progres**

---

### Task 4: Badge notifikasi + posisi SocketProvider di layout klien

**Files:**
- Modify: `frontend-next/src/app/client/(app)/layout.tsx` (baris 278-316 auth check; baris 333-354 render)

**Interfaces:**
- Consumes: `authFetch` dari `@/lib/clientPortal` (sudah export).
- Produces: unread count tersedia di Header/Sidebar via SocketContext (dirichlet di Task 2).

- [ ] **Step 1: Perbaiki fetch notifikasi**

Di `layout.tsx`, ganti:

```ts
const notifRes = await fetch("/api/client/notifications");
if (notifRes.ok) {
  const notifData = await notifRes.json();
  setUnreadCount(notifData.data?.unreadCount || 0);
}
```

dengan pemakaian `authFetch` yang membawa header `Authorization` otomatis:

```ts
const notifData = await authFetch<{ data?: { unreadCount?: number } }>(
  "/client/notifications"
).catch(() => null);
if (notifData?.data) setUnreadCount(notifData.data.unreadCount || 0);
```

Tambahkan import `authFetch` dari `@/lib/clientPortal`.

- [ ] **Step 2: Pindahkan `<SocketProvider>` ke atas Header/Sidebar**

Saat ini provider hanya membungkus `children` sehingga Header/Sidebar tidak bisa membaca context. restructure render:

```tsx
return (
  <SocketProvider>
    <div className="min-h-screen flex flex-col bg-charcoal-800 text-charcoal-100">
      <Header ... />
      <div className="flex flex-1">
        <Sidebar ... />
        <main className="flex-1 min-h-[calc(100vh-4rem)]">
          <div className="px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-7xl mx-auto w-full">
            {isLoading ? (...) : children}
          </div>
          <Footer />
        </main>
      </div>
    </div>
  </SocketProvider>
);
```

- [ ] **Step 3: Verifikasi lewat HTTP**

Run: `curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/client/notifications` → **401** (tanpa token, harus tetap 401).
Run: dengan token dari login → **200**.

- [ ] **Step 4: Build frontend**

Run: `cd frontend-next && npm run build` → exit 0.

- [ ] **Step 5: Catat progres**

---

### Task 5: Panel admin percakapan realtime

**Files:**
- Create: `frontend-next/src/lib/adminConversationSocket.ts`
- Modify: `frontend-next/src/app/admin/(dashboard)/conversations/AdminConversationsBoard.tsx` (baris 108-146)

**Interfaces:**
- Consumes: `resolveSocketOrigin()` dari `@/lib/clientSocket`; `getAccessToken()` dari `@/lib/adminAuth` (cookie `admin_access`).
- Produces: `useAdminConversationSocket(options: { conversations: { rabId: string }[]; onMessage: (payload: { message: AdminMessage; conversation?: { id: string; rabId: string; unreadClientCount: number; unreadPMCount: number } }) => void; onRead: (payload: { convId: string }) => void; onReadAll: (payload: { convId: string }) => void }): { isConnected: boolean }`.

- [ ] **Step 1: Implementasi `adminConversationSocket.ts`**

Pola dari `marketingChatSocket.ts`:
- `io(resolveSocketOrigin(), { auth: { token }, transports: ["websocket", "polling"], reconnection: true, reconnectionAttempts: Infinity })`.
- Simpan token di ref agar tidak memicu reconnect berulang.
- `useEffect` yang memetakan `rabId` aktif: simpan `Set` ref `joinedRooms`; saat daftar berubah, emit `join:project` untuk rabId baru dan `leave:project` untuk rabId yang hilang.
- Listener `message:new`, `message:read`, `messages:read-all` → teruskan ke callback via ref (agar tidak reinstall listener tiap render).

- [ ] **Step 2: Integrasikan ke `AdminConversationsBoard.tsx`**

- Panggil hook dengan `conversations` (list dari props) dan callback yang: menambah pesan ke `messages` bila `convId` == yang aktif; memperbarui baris daftar percakapan (last message + unread).
- Ganti `router.refresh()` setelah kirim (baris 141) dengan pembaruan state lokal saja;pertahankan `router.refresh()` hanya bila `!isConnected`.

- [ ] **Step 3: Build frontend**

Run: `cd frontend-next && npm run build` → exit 0.

- [ ] **Step 4: Verifikasi realtime lintas role**

Jalankan `backend/scripts/verify-client-socket-realtime.ts` (dari Task 2) — admin socket menerima `message:new` dari klien.

- [ ] **Step 5: Catat progres**

---

### Task 6: Rate limit auth klien + konsistensi password 8 karakter

**Files:**
- Modify: `backend/src/middleware/rateLimiters.ts` (tambah `passwordResetLimiter`)
- Modify: `backend/src/routes/client.routes.ts` (baris 13-20 pasang limiter)
- Modify: `backend/src/controllers/clientPortal.controller.ts` (baris 29 register, baris 189 confirmReset → min 8)
- Modify: `backend/src/services/clientPortal.service.ts` (baris 1607 `changeClientPassword` → min 8)

**Interfaces:**
- Produces: `passwordResetLimiter` — 5 permintaan / 15 menit / IP.

- [ ] **Step 1: Tambah limiter**

Di `backend/src/middleware/rateLimiters.ts`:

```ts
/**
 * Limit permintaan reset password klien.
 *
 * Maksimal 5 permintaan per 15 menit per IP — lebih ketat dari login
 * karena setiap request memicu pengiriman email.
 */
export const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak permintaan reset password. Silakan coba lagi nanti.",
  },
});
```

- [ ] **Step 2: Pasang limiter di routes**

Di `backend/src/routes/client.routes.ts`:

```ts
router.post("/register", registerLimiter, clientController.register);
router.post("/login", loginLimiter, clientController.login);
router.post("/password/reset/request", passwordResetLimiter, clientController.requestReset);
```

Import `{ loginLimiter, registerLimiter, passwordResetLimiter }` dari `@/middleware/rateLimiters`.

- [ ] **Step 3: Samakan validasi password ke 8 karakter**

- `clientPortal.controller.ts` register (baris ~29): `password.length < 6` → `< 8`, pesan `"Password minimal 8 karakter"`.
- `clientPortal.controller.ts` confirmReset (baris ~189): sama.
- `clientPortal.service.ts` `changeClientPassword` (baris ~1607): samakan ke 8 dan pesan Bahasa Indonesia.

- [ ] **Step 4: Tulis skrip verifikasi**

Buat `backend/scripts/verify-client-auth-limits.ts`:
- Register dengan password 7 karakter → 400.
- Request reset 6 kali → request ke-6 → 429 dan pesannya sama dengan respons normal (generic).

**Catatan urutan:** jalankan skrip ini **setelah** Task 7 (reset end-to-end) agar test reset tidak terkena limit.

- [ ] **Step 5: Jalankan skrip**

Run: `cd backend && npx tsx scripts/verify-client-auth-limits.ts` → semua `[PASS]`.

- [ ] **Step 6: `tsc --noEmit`**

Run: `cd backend && npx tsc --noEmit` → exit 0.

- [ ] **Step 7: Catat progres**

---

### Task 7: Reset password via email + log token

**Files:**
- Modify: `backend/src/services/clientPortal.service.ts` (`requestPasswordReset` baris 206-243)
- Modify: `backend/src/controllers/clientPortal.controller.ts` (`requestReset` baris 157-179)

**Interfaces:**
- Consumes: `sendMail(options: { to: string; subject: string; html: string; replyTo?: string })` dari `@/lib/mailer`; `isMailEnabled()` dari `@/lib/mailer`; `env.clientUrl` dari `@/config/env`.

- [ ] **Step 1: Implementasi pengiriman email + log token**

Di `clientPortal.service.ts`, ubah `requestPasswordReset` agar setelah membuat record token:

```ts
  // Log token agar ada jalur recovery manual ketika SMTP belum dikonfigurasi.
  // Prefix ini dipakai skrip verifikasi otomatis.
  logger.info(`[client-reset] token=${resetToken} email=${email}`);

  // Kirim email bila SMTP terkonfigurasi. Bila belum, request tetap dianggap
  // berhasil — pesan respons generik mencegah email enumeration, dan token
  // masih bisa dipakai lewat kanal recovery manual.
  if (isMailEnabled()) {
    const resetUrl = `${env.clientUrl}/client/reset-password?token=${resetToken}`;
    await sendMail({
      to: email,
      subject: "Reset Kata Sandi Portal Klien SANATA",
      html: `<p>Halo,</p><p>Kami menerima permintaan reset kata sandi untuk akun Anda.</p><p><a href="${resetUrl}">Atur kata sandi baru</a></p><p>Link berlaku 1 jam. Abaikan email ini bila bukan Anda.</p>`,
    }).catch((err) => {
      logger.error("Gagal mengirim email reset password:", err);
    });
  }

  return { token: resetToken };
```

Tambahkan import `sendMail`, `isMailEnabled` dari `@/lib/mailer` dan `logger` dari `@/lib/logger` bila belum ada.

- [ ] **Step 2: Pastikan controller tetap mengembalikan pesan generik**

Controller `requestReset` **tidak diubah** — pesannya sudah generik ("Link reset password telah dikirim ke email Anda" / "Jika email terdaftar..."). Jangan bocorkan token di respons.

- [ ] **Step 3: Tulis skrip verifikasi reset end-to-end**

Buat `backend/scripts/verify-client-reset-password.ts`:
- Request reset untuk `demo@sanatagroup.id` → 200, pesan generik.
- Ambil token: query DB via Prisma (`prisma.clientPasswordResetToken.findFirst({ where: { client: { email } }, orderBy: { createdAt: "desc" } })`) — token plaintext tersimpan di kolom `token`.
- `POST ${API}/client/password/reset/confirm` dengan token + password baru 12 karakter → 200.
- `POST ${API}/client/login` dengan password baru → 200.
- `POST ${API}/client/login` dengan password lama → 401.

**WAJIB:** script mengembalikan password demo ke nilai semula di akhir eksekusi (`Demo123!`) agar akun seed tetap bisa dipakai.

- [ ] **Step 4: Jalankan skrip**

Run: `cd backend && npx tsx scripts/verify-client-reset-password.ts` → semua `[PASS]`.

- [ ] **Step 5: `tsc --noEmit`**

Run: `cd backend && npx tsc --noEmit` → exit 0.

- [ ] **Step 6: Catat progres**

---

### Task 8: Kelas Tailwind rusak + route lupa password

**Files:**
- Modify: `frontend-next/src/app/client/(auth)/register/page.tsx` (15 baris)
- Modify: `frontend-next/src/app/client/(auth)/reset-password/page.tsx` (baris 123 → min 8)
- Modify: `frontend-next/src/app/client/(auth)/login/page.tsx` (tambah link lupa password)
- Create: `frontend-next/src/app/client/(auth)/forgot-password/page.tsx`
- Modify: `frontend-next/src/lib/clientPortal.ts` (pastikan `requestPasswordReset` export — cek baris ~334)

**Interfaces:**
- Consumes: `requestPasswordReset(email)` dari `@/lib/clientPortal`.
- Produces: route `/client/forgot-password`.

- [ ] **Step 1: Perbaiki 15 kelas Tailwind**

Di `register/page.tsx`, ganti:
- `bg-charcoal-$1` → `bg-charcoal-700`
- `bg-charcoal-7000` → `bg-charcoal-700`
- `bg-charcoal-8000` → `bg-charcoal-800`

Juga `text-charcoal-$1` → `text-charcoal-400`, `border-charcoal-$1` → `border-charcoal-700`.

- [ ] **Step 2: Verifikasi grep = 0**

Run: `cd frontend-next && grep -c 'charcoal-\$1\|charcoal-7000\|charcoal-8000' "src/app/client/(auth)/register/page.tsx"` → **0**.

- [ ] **Step 3: Samakan validasi reset-password ke 8**

Di `reset-password/page.tsx` baris 123: `password.length < 6` → `< 8`, pesan `"Password minimal 8 karakter"`.

- [ ] **Step 4: Buat halaman `/client/forgot-password`**

File baru `frontend-next/src/app/client/(auth)/forgot-password/page.tsx` — "use client",主题 charcoal + desert seperti halaman login:
- Input email, tombol "Kirim link reset".
- Panggil `requestPasswordReset(email)`.
- Setelah sukses: tampilkan pesan "Jika email terdaftar, kami telah mengirimkan link reset ke email Anda." dengan tombol "Kembali ke halaman masuk".
- **Jangan** menampilkan pesan berbeda antara email terdaftar dan tidak (anti-enumeration).

- [ ] **Step 5: Tambah link di halaman login**

Di `login/page.tsx`, tambahkan link "Lupa kata sandi?" menuju `/client/forgot-password` di bawah tombol Masuk.

- [ ] **Step 6: Build frontend**

Run: `cd frontend-next && npm run build` → exit 0.

- [ ] **Step 7: Catat progres**

---

### Task 9: Verifikasi akhir

**Files:**
- Modify: `backend/progress-customer-login-realtime-chat-2026-11-15.md`

- [ ] **Step 1: Backend type-check**

Run: `cd backend && npx tsc --noEmit` → exit 0.

- [ ] **Step 2: Frontend build**

Run: `cd frontend-next && npm run build` → exit 0.

- [ ] **Step 3: Jalankan seluruh skrip verifikasi**

```bash
cd backend
npx tsx scripts/verify-client-socket-guard.ts
npx tsx scripts/verify-client-socket-realtime.ts
npx tsx scripts/verify-client-notification.ts
npx tsx scripts/verify-client-reset-password.ts
npx tsx scripts/verify-client-auth-limits.ts
npx tsx scripts/verify-cors-origin.ts
```
Expected: semua `[PASS]`, tanpa `[FAIL]`.

**Urutan wajib:** `verify-client-reset-password.ts` **sebelum** `verify-client-auth-limits.ts` (limit 5/15 menit akan memblokir reset test bila dibalik).

- [ ] **Step 4: Regresi API portal klien**

Run (dengan token klien):
- `GET /api/client/projects` → 200
- `GET /api/client/notifications` → 200
- `GET /api/client/conversations` → 200
- `GET /api/client/notifications` tanpa token → 401

- [ ] **Step 5: Update file progres**

Tandai semua T1→T9 selesai beserta hasil verifikasi aktual.
