# Design: Customer Login + Realtime Chat Portal Klien SANATA

**Tanggal:** 2026-11-15
**Status:** Menunggu approval
**Cakupan:** P0 (realtime chat benar-benar jalan + keamanan) + P1 (email reset password, rate limit, konsistensi kontrak)

---

## 1. Intent & Mengapa

Permintaan asli: *"update rekomendasi terkait customer login, maksimalkan seperti senior developer, hati-hati dalam implementasi, dan setidaknya bisa chat realtime."*

Audit terhadap kode yang berjalan (bukan sekadar baca kode) menunjukkan hal penting: **fitur chat realtime SUDAH dirancang dan dibangun lengkap di backend + frontend, tapi tidak pernah menyala** karena satu baris konfigurasi yang salah target.ulet我一个 senior developer 应该做的是把「已设计但失效」的功能救活，并堵住随之暴露的安全缺口，而不是堆砌新功能。

**Tujuan:**
1. Membuat chat realtime portal klien benar-benar bekerja end-to-end (Socket.IO handshake, pesan, read-receipt, typing indicator, presence).
2. Menutup celah otorisasi pada event Socket.IO (`join:project`, `message:send`) yang memungkinkan klien menyontek room/proyek yang bukan haknya.
3. Membuat panel admin `/admin/conversations` ikut realtime (PM melihat pesan klien tanpa refresh manual).
4. Men.notifikasi klien secara realtime saat ada update (badge lonceng + toast), bukan hanya saat reload halaman.
5. Menghidupkan fitur "lupa kata sandi" yang saat ini mati total karena email tidak pernah dikirim.
6. Menyamakan kontrak password dan menambahkan rate limit pada endpoint auth klien.

**Bukan tujuan (anti-goal):**
- Tidak mengubah arsitektur: Next.js 16 App Router + Express + Prisma + Socket.IO tetap.
- Tidak mengganti token strategy. Access token tetap JWT di `localStorage`, refresh token tetap httpOnly cookie.
- Tidak menambah fitur produk baru di luar daftar di atas (mis. attachment upload, video call, live tracking lapangan).
- Tidak melakukan refactor besar pada `clientPortal.service.ts` (1935 baris) — hanya patch terarah.

---

## 2. Kondisi Saat Ini (terverifikasi live, 2026-11-15)

Server backend (`:5000`) dan Next.js (`:5001`) aktif. Verifikasi memakai HTTP nyata, bukan asumsi.

### Yang sudah benar (tidak diubah)
| Area | Bukti |
|---|---|
| Login/register/refresh/logout + refresh cookie httpOnly | `POST /api/client/login` → 200, token + `Set-Cookie` |
| REST percakapan (list, messages, send, read, delete, unread count) | `GET /api/client/conversations` → 200, 3 percakapan |
| Pagination pesan + read receipt + broadcast `message:deleted` | `conversation.service.ts:611` |
| Chat tertanam di halaman detail proyek (tab `chat`) | `project/[id]/page.tsx:1985` |
| Room admin terpisah (tidak bocor ke `/api/client/*`) | `conversation-admin.routes.ts` |
| Brand/theme portal klien (charcoal + desert) | Konsisten dengan brand guideline |

### Yang rusak (semua terverifikasi)

| # | Temuan | Bukti |
|---|---|---|
| 1 | Socket.IO klien menyambung ke host Next.js | `GET :5001/socket.io/?EIO=4` → **308 → 404**; `GET :5000/socket.io/?EIO=4` → **200** handshake valid. `SocketContext.tsx:101` = `window.location.host` |
| 2 | Badge unread notifikasi selalu 0 | `layout.tsx:303` fetch **tanpa** `Authorization` → **401**; dengan token → 200, `unreadCount=2` |
| 3 | Reset password mati | `requestPasswordReset()` return `{token}`, controller membuangnya (`TODO: Send email`). `sendMail()` tersedia tapi tak dipanggil |
| 4 | 13 kelas Tailback invalid | `bg-charcoal-$1`, `bg-charcoal-7000`, `bg-charcoal-8000` di `register/page.tsx` |
| 5 | `join:project` tanpa cek `ClientProjectAccess` | `socket.ts:138-150` |
| 6 | `message:send` hanya cek conversation ada | `socket.ts:193-203` |
| 7 | Endpoint auth klien tanpa rate limit | `client.routes.ts` bandingkan `auth.routes.ts` yang pakai `loginLimiter` |
| 8 | Password min 6 (backend) vs 8 (UI) | `clientPortal.controller.ts:30` vs `register/page.tsx:487` |
| 9 | `message:read` decrement counter terbalik | `socket.ts:322-333` — client baca → turunkan `unreadPMCount`, harusnya `unreadClientCount` |
| 10 | Broadcast `message:send` pakai counter pre-increment | `socket.ts:262-266` → off-by-one |
| 11 | Tidak ada room notifikasi klien | grep `client:notif` → kosong |
| 12 | Admin panel tidak realtime | `AdminConversationsBoard` hanya `router.refresh()` manual |
| 13 | Socket tak pernah re-auth saat token di-refresh | access token 15m (`env.ts:52`), `SocketContext` connect sekali di mount |
| 14 | `client_remember_email` dibaca tapi tak pernah ditulis | `login/page.tsx:39` |
| 15 | **Typing indicator broadcast ke room yang salah** — `typing:start`/`typing:stop` menyiarkan ke `project:${data.convId}` (convId), padahal room proyek adalah `project:<rabId>`. Room itu tidak pernah ada → typing indicator **mati** | `socket.ts:393` dan `socket.ts:407` |

---

## 3. Pendekatan yang Dipertimbangkan

### Approach A — "Fix wiring existing" (DIPILIH)
Perbaiki konfigurasi & guard yang salah di kode yang sudah ada, tambah hanya potongan yang benar-benar hilang (room notifikasi klien, socket admin, email reset).

**Trade-off:** Perubahan terarah, risiko rendah, tidak ada migrasi DB, bisa diverifikasi per bagian.IVE — tapi triumphant.

### Approach B — "Rewrite messaging layer"
Bangun ulang dari nol:通道 (channel) message, ack pattern, presence, reconnection.

**Trade-off:** Lebih rapi secara teoretis, tapi membuang 90% kode yang sudah jalan (REST message CRUD, pagination, read receipt, delete broadcast). Risiko regresi tinggi, effort besar,收益 minimal.

### Approach C — "Tambah dependency realtime third-party" (Ably/Pusher/Supabase Realtime)
**Trade-off:** Ditolak. Menambah vendor, biaya, latensi, dan mengikatkan identitas proyek pada layanan eksternal. Repo ini sudah punya Socket.IO yang berfungsi di sisi marketing chat (`marketingChatSocket.ts`) — pola yang benar sudah ada di dalam repo, tinggal diterapkan.

### Keputusan
**Approach A.** Alasan: aturan main repo (skill `sanata-project-ops`) — "Before implementing anything new, the active shape already exists upstream. Grep the symbol first." Bentuk aktif realtime chat sudah ada; yang hilang adalah konfigurasi dan guard-nya.

---

## 4. Komponen yang Diubah

### 4.1 Backend — `backend/src/lib/socket.ts`

**a) Guard otorisasi (tutup #5, #6)**

Helper baru:

```ts
/**
 * Cek apakah pengguna berhak mengakses room proyek.
 * - CLIENT: harus punya ClientProjectAccess berstatus ACTIVE
 * - PROJECT_MANAGER / ADMIN: bebas (sudah dibatasi oleh requireAuth di REST)
 */
async function assertProjectAccess(
  userId: string,
  userType: SenderType,
  rabId: string
): Promise<boolean>
```

- `join:project` → tolak dengan `socket.emit("error", { code: "FORBIDDEN" })` bila tak berhak.
- `message:send` → sama, dengan `conv.rabId` (bukan `convId`).
- `leave:project` → tidak perlu guard (keluar dari room sendiri selalu aman).

**b) Room notifikasi klien (tutup #11)**

Room per klien: `client:<clientId>`. Event: `client:notification`.

```ts
socket.on("client:notifications:join", () => {
  if (userType === "CLIENT") {
    void socket.join(`client:${userId}`);
  }
});
```

Fungsi ekspor `emitClientNotification(clientId, payload)` untuk dipakai service.

**c) Perbaikan counter (tutup #9, #10)**

- `message:read`: klien yang membaca pesan dari PM → decrement `unreadClientCount`. PM yang membaca pesan dari klien → decrement `unreadPMCount`.
- `message:send`: hitung counter baru **sebelum** broadcast, atau broadcast `unreadClientCount`/`unreadPMCount` hasil increment.

**d) Perbaikan room typing indicator (tutup #15)**

`typing:start`/`typing:stop` saat menyiarkan ke `project:${data.convId}` — room itu tidak pernah ada karena room proyek memakai `rabId`. Perbaikan: ambil `rabId` dari `prisma.conversation.findUnique({ where: { id: convId }, select: { rabId: true } })`, lalu broadcast ke `project:${rabId}`.

**Payload `typing:update` TIDAK berubah** — tetap `{ userId, userType, userName, convId, isTyping }`. Yang diubah hanya room tujuan. Klien menyaring berdasarkan `convId` seperti sekarang (`ChatPanel.tsx:467-476`), jadi bentuk payload harus dipertahankan.

**e) Re-auth token (tutup #13)**

Backend tidak perlu berubah — yang berubah adalah sisi klien: socket connect ulang dengan token baru. Backend sudah menolak token expired dengan benar.

### 4.2 Backend — `backend/src/services/conversation.service.ts`

- **Normalisasi bentuk broadcast `message:new` di DUA tempat** — `createMessage` (baris 538, jalur klien) dan `createMessageFromAdmin` (baris 919, jalur admin). Keduanya sudah broadcast, tapi **tidak menyertakan field `conversation`** yang ada di kontrak §5. Normalisasi: hitung counter **setelah** increment, lalu sertakan `conversation: { id, rabId, unreadClientCount, unreadPMCount }`.
- Setelah `prisma.clientNotification.create(...)` — di **dua lokasi**: `conversation.service.ts:945` (pesan dari PM/Admin) dan `socket.ts:548` (push notification saat klien mengirim pesan) — panggil `emitClientNotification(clientId, {...})` agar klien langsung tahu secara realtime.

### 4.3 Backend — `backend/src/services/clientPortal.service.ts` + controller

**Reset password via email (tutup #3)**

- `requestPasswordReset()` tetap mengembalikan `{ token }` (dipakai log dev).
- Service/controller: kirim email memakai `sendMail()` yang sudah ada (`backend/src/lib/mailer.ts:68`).
- Isi email: link `${env.clientUrl}/client/reset-password?token=<token>`.
- **Bila SMTP tidak dikonfigurasi** (`isMailEnabled()` false — di repo ini `SMTP_HOST=""`, jadi `backend/.env` memang kosong): **tidak** gagalkan request. Balas pesan generik yang sama (anti-enumeration), dan **token dicatat di log server** dengan prefix yang jelas: `[client-reset] token=<token> email=<email>`. Ini memberi jalur recovery manual tanpa_mailbox, dan memberi sumber token untuk verifikasi otomatis.
- Pesan respons tetap generik untuk mencegah email enumeration (sudah ada, dipertahankan).

**Konsistensi password (tutup #8)** — **empat titik**, bukan dua:
- `clientPortal.controller.ts:29` (register): min **8**.
- `clientPortal.controller.ts:189` (confirmReset): min **8**.
- `clientPortal.service.ts:1607` (`changeClientPassword`): min **8**.
- `frontend-next/src/app/client/(auth)/reset-password/page.tsx:123` (validasi UI): min **8**.
- Pesan error berbahasa Indonesia.

**Catatan `CLIENT_URL`:** `env.clientUrl` (`backend/src/config/env.ts:39`) dipakai untuk menyusun link reset. Nilainya harus menunjuk origin portal klien yang **sama** dengan host frontend produksi (`https://sanatagroup.id`), karena link itu dibuka di browser klien — bukan ke origin backend.

### 4.4 Backend — `backend/src/routes/client.routes.ts`

```ts
router.post("/register", registerLimiter, clientController.register);
router.post("/login", loginLimiter, clientController.login);
router.post("/password/reset/request", passwordResetLimiter, clientController.requestReset);
```

`passwordResetLimiter` baru di `middleware/rateLimiters.ts`: 5 permintaan / 15 menit / IP.

### 4.5 Frontend — `frontend-next/src/lib/clientSocket.ts` (BARU)

Pola diambil dari `marketingChatSocket.ts` yang sudah terbukti bekerja.

```ts
/**
 * Ambil origin backend dari env API.
 * Socket.IO berada di root origin (http://localhost:5000), bukan di host Next.js.
 * Next.js hanya mem-proxy path /api/* — handshake /socket.io/* akan 404.
 */
export function resolveSocketOrigin(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}
```

**Kenapa ini penting:** di produksi, nginx sudah punya `location /socket.io/` yang proxy ke backend pada kedua server block (`nginx-centos.conf:130` dan `:250`), sehingga origin sama dengan host → aman. Di dev, backend ada di port 5000 → wajib pakai origin backend.

### 4.6 Frontend — `frontend-next/src/contexts/SocketContext.tsx` + `frontend-next/src/lib/clientPortal.ts`

**a) Origin backend (tutup #1)**

Pakai `resolveSocketOrigin()` dari `clientSocket.ts` (bukan `window.location.host`).

**b) Refresh token PROAKTIF (tutup #13) — dua mekanisme, keduanya wajib**

Builder-check menandai bahwa refresh di repo ini **hanya lazy** (di `authFetch()` saat 401, `clientPortal.ts:279-286`). Tidak ada timer. Akibatnya socket yang *reconnect* (network flap, reload, atau `reconnectionAttempts: 5` habis) melakukan handshake dengan token yang **sudah kedaluwarsa** → `jwt.verify` gagal → `connect_error` → socket mati permanen. CLAIM "socket tetap hidup melewati pergantian token" hanya berlaku untuk sesi yang tidak pernah reconnect.

Karena itu dua mekanisme ini **keduanya** diperlukan:

**(b1) Refresh proaktif — di `frontend-next/src/lib/clientPortal.ts`**

- `refreshAccessToken()` yang sudah ada (`clientPortal.ts:229-253`) dibuat **exportable** (sekarang private).
- Fungsi baru `startAccessTokenRefreshScheduler()`:
  - Interval **5 menit** (jauh di bawah `JWT_ACCESS_EXPIRES` 15 menit).
  - Setiap tick: baca `getAccessTokenData()`; bila `expiresAt - now < 5 menit` (yaitu token akan segera kedaluwarsa), panggil `refreshAccessToken()`.
  - Bila refresh gagal → `clearAccessToken()` + redirect ke `/client/login` (konsisten dengan `authFetch`).
  - Dipanggil dari `SocketProvider` saat mount, dan di-stop saat unmount.
- **File ini (`clientPortal.ts`) masuk daftar file yang boleh diubah** — sebelumnya tidak disebut.

**(b2) Recovery saat `connect_error` — di `SocketContext.tsx`**

- Handler `connect_error`:
  1. Panggil `refreshAccessToken()` (ekspor dari `clientPortal.ts`).
  2. Bila sukses → `socket.auth = { token: baru }; socket.connect();`
  3. Bila gagal → `clearAccessToken()` + redirect login.
- `reconnectionAttempts` diubah dari **5 → Infinity**, karena selama token bisa di-refresh, socket tidak boleh menyerah permanen.

**(c) Sinyal event token (tidak wajib, tapi memperjelas)**

- `setAccessToken()` memancarkan `window.dispatchEvent(new CustomEvent("client:token-refreshed"))` — **hanya saat refresh, bukan saat login** (saat login socket baru connect, tidak perlu).
- `clearAccessToken()` memancarkan `client:token-cleared` → SocketContext disconnect saat logout.

**d) Room notifikasi klien + handler realtime**

- Socket connect → emit `client:notifications:join` (otomatis, tidak perlu UI memanggil).
- Handler `client:notification` → simpan notifikasi terbaru + increment unread counter, expose lewat context.

### 4.7 Frontend — `frontend-next/src/app/client/(app)/layout.tsx`

- **Pindahkan `<SocketProvider>` ke atas `<Header>`/`<Sidebar>`.** Saat ini provider hanya membungkus `children` (`layout.tsx:339-350`), sedangkan Header dan Sidebar adalah sibling **di luar** provider — badge unread di Header/Sidebar tidak bisa membaca context realtime. Provider dipindah ke pembungkus terluar di dalam layout supaya ketiganya berada di bawahnya.
- Fetch notifikasi **dengan** header `Authorization: Bearer ${token}` (perbaiki #2). specifically: `GET /api/client/me` **sudah** ber-Authorization (`layout.tsx:288-290`) — hanya `GET /api/client/notifications` (`layout.tsx:303`) yang belum.
- Gunakan helper `authFetch` dari `@/lib/clientPortal` agar refresh token otomatis tertangani.
- Header + Sidebar membaca unread count dari context realtime, bukan state lokal yang basi.

### 4.8 Frontend — `frontend-next/src/lib/adminConversationSocket.ts` (BARU) + `AdminConversationsBoard.tsx`

**Model yang dipilih: admin join SEMUA room proyek yang ada di daftar percakapan.**

Builder-check menandai bahwa model "join satu room saja (saat percakapan dipilih)" **tidak memenuhi** tujuan #3: pesan yang masuk untuk percakapan **yang tidak sedang dibuka** hilang dari jalur socket, sehingga daftar percakapan dan badge unread admin tak pernah ter-update realtime.

Keputusan: **admin join room `project:<rabId>` untuk SETIAP percakapan yang tampil di daftar.** `leave:project` hanya dipanggil saat percakapan dihapus dari daftar (bukan saat berganti tab). Dengan begitu:
- Thread yang sedang dibuka → live.
- Daftar + badge unread → live, karena admin tetap jadi anggota room proyeknya.

**Beban socket:** jumlah room = jumlah percakapan yang di-assign ke PM. Untuk skala repo ini (puluhan percakapan) ini aman. Kalau jumlah percakapan tumbuh jadi ratusan, pola ini perlu dievaluasi ulang (opsi: satu room `admin:<userId>` dengan broadcast terfilter di backend).

**Implementasi:**

- Koneksi Socket.IO admin ke origin backend dengan token dari cookie `admin_access` (`ACCESS_COOKIE` di `@/lib/adminAuth` — cookie ini sengaja `httpOnly: false` agar bisa dibaca client-side; `marketingChatSocket.ts` sudah memakai pola ini).
- `useAdminConversationSocket({ conversations, onMessage, onRead })`:
  - Saat daftar percakapan berubah → hitung selisih `rabId` yang baru/berkurang → emit `join:project` / `leave:project` sesuai selisih (bukan join ulang semuanya).
  - Listen `message:new` → bila `convId` milik percakapan yang **sedang dibuka** → tambah pesan ke thread; **selalu** perbarui baris di daftar percakapan (last message + unread badge).
  - Listen `message:read` → update centang "dibaca klien" pada pesan yang relevan.
  - Listen `messages:read-all` → reset unread count baris terkait.
- `AdminConversationsBoard.tsx`: hapus `router.refresh()` yang dipanggil setelah kirim (baris 141) — Realtime event yang akan memperbarui state. Pertahankan `router.refresh()` hanya bila socket tidak terhubung (fallback).
- Fallback: kalau socket tak terhubung, tombol "Muat ulang" tetap berfungsi (tidak merusak alur manual yang sudah ada).

### 4.9 Frontend — `frontend-next/src/app/client/(auth)/login/page.tsx` + register + halaman baru

- Tambah link **"Lupa kata sandi?"** → **`/client/forgot-password`** (route BARU, file `frontend-next/src/app/client/(auth)/forgot-password/page.tsx`).
  - Keputusan tegas: **buat route baru**. Halaman `/client/reset-password` yang ada khusus untuk **konfirmasi token** (sudah membaca `searchParams.get("token")` — kompatibel dengan format link `?token=`). Menggabungkan dua alur dalam satu route membuat UX ambigu (halaman mana yang ditampilkan tanpa token?).
  - Halaman baru memanggil `requestPasswordReset()` yang sudah ada di `frontend-next/src/lib/clientPortal.ts:334`.
  - Tampilan: "Jika email terdaftar, kami telah mengirimkan link reset ke email Anda." — pesan generik anti-enumeration.
- Perbaiki **15 kemunculan** kelas Tailwind rusak di `register/page.tsx` (baris 35, 72, 73, 74, 109, 140, 404, 430, 682, 754, 756, 758, 762, 777, 783).
  - Palette `charcoal` hanya punya 50–950 (`frontend-next/tailwind.config.ts:10-25`) — `charcoal-7000`, `charcoal-8000`, `charcoal-$1` **bukan** token valid dan tidak akan di-generate CSS.
  - Substitusi: `charcoal-$1` → `charcoal-700`; `charcoal-7000` → `charcoal-700`; `charcoal-8000` → `charcoal-800`.
  - **Verifikasi objektif (bukan "build lulus"):** `next build` tetap exit 0 untuk kelas tak dikenal. Yang diuji: `grep -c 'charcoal-\$1\|charcoal-7000\|charcoal-8000' src/app/client/\(auth\)/register/page.tsx` = **0**.

### 4.10 Frontend — `frontend-next/src/app/client/(auth)/reset-password/page.tsx` + `changeClientPassword`

- Validasi password di halaman reset-password: `password.length < 6` (`reset-password/page.tsx:123`) → **8**, sudah sesuai label di meter (`reset-password/page.tsx:30` sudah menyebut "Minimal 8 karakter").
- `changeClientPassword` di `backend/src/services/clientPortal.service.ts:1607` — samakan ke 8 karakter.

---

## 5. Kontrak Event (bentuk payload)

| Event | Arah | Payload |
|---|---|---|
| `join:project` | client/admin → server | `{ rabId }` |
| `leave:project` | client/admin → server | `{ rabId }` |
| `message:send` | client/admin → server | `{ convId, content, messageType?, attachments?, replyToId? }` |
| `message:new` | server → room | `{ message: Message, conversation: { id, rabId, unreadClientCount, unreadPMCount } }` |
| `message:read` | server → room | `{ messageId, readBy: { userId, userType, userName }, readAt }` |
| `messages:read-all` | server → room | `{ convId, readBy }` |
| `message:deleted` | server → room | `{ messageId, deletedBy }` |
| `typing:start` / `typing:stop` | client/admin → server | `{ convId }` |
| `typing:update` | server → room `project:<rabId>` | `{ userId, userType, userName, convId, isTyping }` |
| `presence:online/offline` | server → room | `{ userId, userType, userName }` |
| `client:notifications:join` | client → server | `{}` — otomatis saat `connect`, room `client:<clientId>` |
| `client:notification` | server → `client:<id>` | `{ id, type, title, message, link, rabId, createdAt }` |
| `error` | server → socket | `{ code, message }` — `code`: `NOT_FOUND` \| `FORBIDDEN` \| `SERVER_ERROR` |

Semua broadcast `message:new` wajib memakai bentuk identik apakah dikirim via Socket.IO maupun REST, agar dua jalur tidak menghasilkan payload berbeda. Field `conversation` pada broadcast **wajib** (broadcast REST saat ini belum menyertakannya — lihat §4.2).

**Room tujuan `typing:update` berubah** dari `project:<convId>` menjadi `project:<rabId>` (§4.1d). Bentuk payload `typing:update` **tidak** berubah.

---

## 6. Batasan & KonstRAINT

- **Tidak ada migrasi DB.** Semua fix berada di kode aplikasi.
- **Nginx produksi sudah benar** untuk Socket.IO (`/socket.io/` di kedua server block) — tidak perlu diubah.
- **CORS Socket.IO** memakai `createCorsOriginDelegate()` yang sama dengan HTTP, dan `CLIENT_URL=http://localhost:5001` sudah mengizinkan origin portal klien → tidak perlu perubahan env.
- **Akses token 15 menit.** Setelah fix re-auth, socket tetap hidup melewati pergantian token.
- Risiko utama: **perubahan pada `socket.ts` menyentuh alur yang juga dipakai panel admin.** Mitigasi: guard bersifat *menolak*, bukan mengubah alur yang berhasil.
- `backend/src/lib/socket.ts` menjadi besar (>550 baris). Tidak dipecah sekarang (meng-inducing diff besar); pemecahan adalah pekerjaan terpisah.

---

## 7. Verifikasi

**Wajib lulus (dua-duanya):**
```bash
cd backend && npx tsc --noEmit          # exit 0
cd frontend-next && npm run build        # exit 0
```

**Cara menjalankan skrip verifikasi Socket.IO di repo ini:** jalankan **dari folder `backend`** (`cd backend && npx tsx scripts/verify-xxx.ts`), mengikuti pola `backend/scripts/verify-marketing-chat-socket.ts`. `socket.io-client` **bukan** dependency `backend/package.json` — ia ter-hoist dari root `node_modules` (v4.8.4, sudah terpasang). Verified: `require.resolve('socket.io-client')` dari `backend/` → `D:\laragon\www\sanata\node_modules\socket.io-client\build\cjs\index.js`. Jangan rely pada hoisting tanpa lock — jika script perlu dijalankan di CI, tambahkan `socket.io-client` ke `devDependencies` backend.

**Verifikasi fungsional — URUTAN WAJIB (reset end-to-end SEBELUM rate-limit):**

| # | Uji | Cara | Ekspektasi |
|---|---|---|---|
| 1 | Login klien | `POST /api/client/login` | 200 + token |
| 2 | List percakapan | `GET /api/client/conversations` (dengan token) | 200 |
| 3 | Notifikasi **dengan** token | `GET /api/client/notifications` | 200, `unreadCount` > 0 |
| 4 | **Notifikasi tanpa** token | `GET /api/client/notifications` (tanpa header) | 401 (membuktikan header wajib) |
| 5 | **Reset password end-to-end** (DULU) | request → token diambil dari **log server** prefix `[client-reset] token=` (SMTP kosong di repo ini) → `POST /api/client/password/reset/confirm` → `POST /api/client/login` dengan password baru | 200 / 200 / 200 |
| 6 | Konsistensi password | register dengan password **7** karakter | 400 |
| 7 | **Rate limit reset** (SESUDAH #5) | 6× `POST /api/client/password/reset/request` | request ke-6 → **429**, pesan generik yang sama |
| 8 | Socket.IO end-to-end | script 2-klien: klien + admin menyambung ke `:5000`, join `project:<rabId>`, kirim pesan | event `message:new` diterima kedua sisi |
| 9 | **Guard otorisasi** | socket klien `join:project` dengan `rabId` **yang tidak di-access** | event `error` `{ code: "FORBIDDEN" }`, tidak masuk room |
| 10 | **Guard `message:send`** | socket klien kirim pesan ke `convId` percakapan orang lain | event `error` `{ code: "FORBIDDEN" }`, pesan **tidak** tersimpan |
| 11 | **Typing indicator** | klien emit `typing:start` → socket PM di room proyek sama | PM menerima `typing:update` dengan `convId` yang benar |
| 12 | **Re-auth token** | paksa disconnect socket setelah access token kedaluwarsa (>15 menit idle), atau refresh paksa | socket reconnect sukses, tetap menerima `message:new` |
| 13 | **Admin realtime — percakapan TIDAK dibuka** | pesan klien masuk ke percakapan yang tidak sedang dibuka di admin | baris di **daftar** admin + badge unread ter-update tanpa refresh |
| 14 | **Kelas Tailwind rusak** | `grep -c 'charcoal-\$1\|charcoal-7000\|charcoal-8000' "src/app/client/(auth)/register/page.tsx"` | **0** |
| 15 | **Notifikasi realtime klien** | PM kirim pesan via admin → klien online | klien menerima event `client:notification` |

**Mengapa urutan #5 sebelum #7:** limit reset password 5/15 menit/IP. Kalau #7 (rate limit) dijalankan lebih dulu, request pada #5 ikut kena 429 di IP yang sama dan test reset mustahil dijalankan. besides itu `backend/src/app.ts:28` sudah melakukan `app.set("trust proxy", 1)`, jadi skrip bisa memakai header `X-Forwarded-For` berbeda untuk menguji limit tanpa mengganggu test lain — **opsional**, urutan di atas sudah cukup.

**Sumber token saat SMTP mati:** `SMTP_HOST=""` di `backend/.env` → `isMailEnabled()` false. Token **tetap** disimpan di DB (`ClientPasswordResetToken.token` plaintext + `tokenHash`), jadi skrip juga bisa membacanya langsung dari database. Sumber yang dipakai skrip: **log server** prefix `[client-reset] token=`.

**Regresi yang harus tetap hijau:**
- `GET /api/client/projects`, `/projects/:rabId/progress`, `/projects/:rabId/documents` → 200.
- `cd backend && npx tsx scripts/verify-cors-origin.ts` (regresi CORS yang sudah ada di repo).
- `GET /api/client/notifications` **tanpa** token tetap 401 (tidak boleh dilonggarkan).

---

## 8. Urutan Pelaksanaan (dependency-safe)

| Tahap | Isi | Verifikasi |
|---|---|---|
| **T1** | Otorisasi socket (#5, #6) + counter (#9, #10) + room typing (#15) | Uji #9, #10, #11 |
| **T2** | `clientSocket.ts` + fix `SocketContext` (#1) + refresh proaktif & recovery (#13) | Uji #8, #12 |
| **T3** | Room notifikasi klien (#11) + broadcast `client:notification` dari dua lokasi | Uji #15 |
| **T4** | Fix fetch notifikasi di `layout.tsx` (#2) + pindahkan `SocketProvider` ke atas Header/Sidebar | Uji #3, #4 |
| **T5** | Admin realtime: `adminConversationSocket.ts` + `AdminConversationsBoard` (#12) | Uji #8, #13 |
| **T6** | Rate limit + konsistensi password 8 char di 4 titik (#7, #8) | Uji #6, #7 |
| **T7** | Email reset password + log token (#3) | Uji #5 |
| **T8** | Fix 15 kelas Tailwind + route `/client/forgot-password` + link lupa password (#4, #14) | Uji #14 |
| **T9** | `tsc --noEmit` + `npm run build` + seluruh regresi | Semua hijau |

Setiap tahap commit-able dan dapat di-rollback sendiri.

---

## 9. Yang Tersisa untuk Build

Tidak ada keputusan terbuka yang memerlukan jawaban manusia. Yang tersisa adalah eksekusi T1→T9 sesuai urutan di atas, dengan verifikasi nyata di setiap tahap.

**Keputusan saya (keputusan teknis, bukan pertanyaan ke pengguna — sudah dicatat di §4 dan §7):**
- Password minimum **8** karakter di 4 titik (mengikuti UI + strength meter yang sudah ada).
- Rate limit reset password **5/15 menit** (lebih ketat dari login 20/15m karena endpoint ini mengirim email).
- Room notifikasi klien = `client:<clientId>` (konsisten pola `project:<rabId>`).
- Admin join **semua** room proyek dalam daftar percakapan (bukan hanya yang sedang dibuka) — supaya daftar + badge ikut realtime (§4.8).
- Refresh token: **proaktif (timer 5 menit) + recovery saat `connect_error`**, keduanya wajib; `reconnectionAttempts` 5 → Infinity (§4.6b).
- `typing:update` — bentuk payload tetap, room tujuan diubah ke `project:<rabId>` (§4.1d).
- Route lupa password = **route baru** `/client/forgot-password`; `/client/reset-password` khusus konfirmasi token (§4.9).
- Sumber token reset untuk verifikasi = **log server** prefix `[client-reset] token=` (§7).
- Broadcast `message:new` dinormalisasi di dua jalur (klien + admin) agar sama-sama memuat field `conversation` (§4.2).
- `socket.io-client` untuk skrip verifikasi dijalankan dari folder `backend`, mengandalkan hoisting root `node_modules` v4.8.4 (§7).
