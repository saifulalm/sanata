# Progress: Customer Login + Realtime Chat Portal Klien

> Ledger eksekusi plan `docs/superpowers/plans/2026-11-15-customer-login-realtime-chat.md`.
> Diperiksa ulang 2026-11-16 (lanjutan sesi `local-fde8acd8ff32ea2a0db80fc8becf880cb72f1e81839ae5a24a8fdb27a4b9b117`).

## Status per task (hasil audit kode aktual)

| Task | Status | Bukti |
|---|---|---|
| T1 guard socket backend | ✅ ada | `backend/src/lib/socket.ts`: `assertProjectAccess`, guard `join:project` + `message:send`, counter unread, typing ke `project:<rabId>` |
| T2 origin backend + refresh proaktif | ⚠️ sebagian | `clientSocket.ts` ada, `refreshAccessToken`/`startAccessTokenRefreshScheduler` ter-export, `SocketContext` pakai `resolveSocketOrigin()`. **BELUM**: state `notifications`/`unreadCount` belum dideklarasikan → `tsc --noEmit` frontend GAGAL (6 error TS) |
| T3 room notifikasi klien realtime | ❌ belum | tidak ada `client:notifications:join` / `emitClientNotification` |
| T4 badge notifikasi + posisi SocketProvider | ❌ belum | layout masih fetch notifikasi tanpa header Authorization; `<SocketProvider>` hanya membungkus children |
| T5 panel admin percakapan realtime | ❌ belum | `adminConversationSocket.ts` tidak ada |
| T6 rate limit auth + password min 8 | ❌ belum | `passwordResetLimiter` tidak ada; masih `< 6` di controller/service |
| T7 reset password via email | ❌ belum | `requestPasswordReset` masih TODO, tidak kirim email |
| T8 kelas Tailwind + route lupa password | ❌ belum | `charcoal-$1`/`7000`/`8000` masih ada; `/client/forgot-password` belum ada |
| T9 verifikasi akhir | ❌ belum | — |

### Pre-flight shared interfaces
- T2 menghasilkan `resolveSocketOrigin()` → T5 mengonsumsi. OK.
- T3 menghasilkan `emitClientNotification()` → dipakai `conversation.service.ts`. OK.
- T4 mengonsumsi `notifications`/`unreadCount` dari T2 → T2 harus ditutup lebih dulu.
- T6/T7: T7 harus selesai sebelum T6 diuji (limit 5/15 menit memblokir test reset).

### Ruling
- T2 tidak dianggap selesai selama `tsc --noEmit` frontend gagal — tidak ada task selesai tanpa gate build hijau.

---

## ✅ Status akhir (2026-11-16, eksekusi ulang sesi `local-fde8acd8ff32ea2a0db80fc8becf880cb72f1e81839ae5a24a8fdb27a4b9b117`)

| Task | Status | Artefak / Bukti |
|---|---|---|
| T1 guard socket backend | ✅ | `backend/src/lib/socket.ts` — `assertProjectAccess`, guard `join:project` + `message:send`, counter unread, typing ke `project:<rabId>` |
| T2 origin backend + refresh proaktif | ✅ | `frontend-next/src/lib/clientSocket.ts`, `SocketContext.tsx` (`resolveSocketOrigin`, `reconnectionAttempts: Infinity`, scheduler refresh, state `notifications`/`unreadCount`) |
| T3 room notifikasi klien realtime | ✅ | `socket.ts`: `client:notifications:join` + `emitClientNotification()`; `conversation.service.ts` memancarkan notifikasi; skrip `verify-client-notification.ts` |
| T4 badge notifikasi + posisi SocketProvider | ✅ | `client/(app)/layout.tsx`: `SocketProvider` membungkus seluruh shell, `AppShell` terpisah, notifikasi via `authFetch` (bukan fetch polos) |
| T5 panel admin percakapan realtime | ✅ | `frontend-next/src/lib/adminConversationSocket.ts` + `AdminConversationsBoard.tsx` (gabungan REST+realtime, badge unread lokal, indikator "Realtime aktif") |
| T6 rate limit auth + password min 8 | ✅ | `rateLimiters.ts`: `passwordResetLimiter` (per email+IP) + `passwordResetIpLimiter` (per IP); `client.routes.ts` memasang limiter; password min 8 di controller + service + 2 halaman frontend |
| T7 reset password via email | ✅ | `clientPortal.service.ts`: kirim email bila SMTP aktif + log `RESET-TOKEN:` untuk recovery manual; respons tetap generik (anti-enumeration) |
| T8 kelas Tailwind + route lupa password | ✅ | 13 kelas `charcoal-$1`/`7000`/`8000` diperbaiki → 0 sisa; halaman baru `/client/forgot-password`; link "Lupa kata sandi?" di halaman login |
| T9 verifikasi akhir | ✅ | Lihat tabel hasil verifikasi di bawah |

### Hasil verifikasi (eksekusi nyata)

| Perintah | Hasil |
|---|---|
| `backend: npx tsc --noEmit` | exit 0 |
| `frontend-next: npx tsc --noEmit` | exit 0 |
| `backend: npm run build` | sukses (Prisma generate + tsc + tsc-alias) |
| `frontend-next: npm run build` | sukses, 98/98 halaman, `/client/forgot-password` terdaftar |
| `npx tsx scripts/verify-client-socket-guard.ts` | **13/13 PASS** |
| `npx tsx scripts/verify-client-socket-realtime.ts` | **10/10 PASS** |
| `npx tsx scripts/verify-client-notification.ts` | **8/8 PASS** |
| `npx tsx scripts/verify-client-reset-password.ts` | **10/10 PASS** |
| `npx tsx scripts/verify-client-auth-limits.ts` | **5/5 PASS** |
| `npx tsx scripts/verify-cors-origin.ts` | **16/16 PASS** |
| Regresi API portal klien | `/client/projects` 200, `/client/notifications` 200, `/client/conversations` 200, `/client/me` 200, tanpa token 401 |

### Verifikasi lewat browser (UI sungguhan, bukan curl)

| Yang diuji | Hasil |
|---|---|
| `/client/login` | halaman termuat, link "Lupa kata sandi?" ada |
| `/client/forgot-password` | halaman termuat, tombol "Kirim link reset" |
| `/client/register` | semua kelas Tailwind valid (13 sebelumnya rusak) |
| Login klien via UI | masuk ke `/client/dashboard`, badge lonceng terisi **8** |
| Notifikasi realtime | admin kirim pesan → badge lonceng **8 → 9 tanpa reload** |
| `/admin/conversations` | badge **"REALTIME AKTIF"**, 8 percakapan tampil |
| Pesan masuk realtime | pesan klien tampil **tanpa refresh** |
| Badge unread admin | **0 → 1** realtime setelah pesan klien masuk |

Data uji sudah dibersihkan dari DB (8 pesan uji + 34 notifikasi uji dihapus, counter unread direset).

---

## ✅ Re-verifikasi 2026-11-30 (sesi lanjutan `local-14884fcc…`)

Plan `2026-11-15-customer-login-realtime-chat.md` seluruh 55 checkbox kini tercentang — sebelumnya masih `- [ ]` padahal implementasinya sudah ada.

Audit ulang kode + eksekusi ulang seluruh skrip verifikasi terhadap backend yang sedang berjalan (port 5000, `JWT_ACCESS_EXPIRES="15m"`):

| Perintah | Hasil |
|---|---|
| `npx tsx scripts/verify-client-socket-guard.ts` | **13/13 PASS** |
| `npx tsx scripts/verify-client-socket-realtime.ts` | **10/10 PASS** |
| `npx tsx scripts/verify-client-notification.ts` | **8/8 PASS** |
| `npx tsx scripts/verify-client-reset-password.ts` | **10/10 PASS** (password demo dikembalikan ke `Demo123!`) |
| `npx tsx scripts/verify-client-auth-limits.ts` | **5/5 PASS** |
| `npx tsx scripts/verify-cors-origin.ts` | **16/16 PASS** |

Tidak ada perubahan kode pada sesi ini — hanya penandaan progres plan.

---

## ✅ Code Review Follow-up (2026-11-16, sesi `local-ba209332a86347b177855b52d93910e2559560f92f6a10b44da9bc36417cdbea`)

Code review read-only oleh subagen menemukan 1 Critical, 8 Important, 8 Minor.
Semuanya sudah diperbaiki dan diverifikasi (HTTP nyata + browser).

### Perbaikan backend

| # | Severity | File | Perbaikan |
|---|---|---|---|
| 1 | Critical | `backend/src/lib/socket.ts` | Guard `assertProjectAccess` pada `message:read` dan `messages:read-all` — klien tak bisa menandai pesan milik orang lain, menurunkan counter unread percakapan asing, atau memicu broadcast ke room yang bukan haknya |
| 2 | Important | `backend/src/lib/socket.ts` | Guard akses pada `typing:start` / `typing:stop` — `convId` milik orang lain tak bisa menyuntik indikator "s sedang mengetik" ke room lain |
| 3 | Important | `backend/src/lib/socket.ts` | `assertProjectAccess` kini menghormati `expiresAt` — selaras dengan filter REST `getClientProjects` (sebelumnya socket lebih longgar) |
| 4 | Important | `backend/src/lib/socket.ts` | `resolveSenderType()` memetakan tipe pengguna dari `role` JWT, bukan hanya `payload.type` — role `USER` (staff) tak lagi dianggap `PROJECT_MANAGER` dan lolos ke room proyek |
| 5 | Important | `backend/src/services/clientPortal.service.ts` | Token reset password DIHAPUS dari log produksi (log PM2 dibaca banyak pihak; token = akses akun selama 1 jam). Jalur recovery resmi = email |
| 6 | Important | `backend/src/controllers/clientPortal.controller.ts` | Pesan respons reset diseragamkan untuk email terdaftar & tidak terdaftar — sebelumnya bocor enumerasi email di level API |
| 7 | Important | `backend/src/services/clientPortal.service.ts` | Token reset lama dicabut (`usedAt`) setiap kali token baru dibuat — link lama yang bocor tak bisa dipakai menimpa password |
| 8 | Important | `backend/src/middleware/rateLimiters.ts` | Limiter reset password diubah dari `email+IP` → **per akun (email, 5/15 mnt)** + per-IP terpisah (30/15 mnt) |
| 14 | Minor | `backend/src/lib/socket.ts` | `message:send` via socket oleh PM/Admin kini membuat `ClientNotification` + broadcast realtime — jalur socket & REST konsisten |
| 15 | Minor | `backend/src/services/clientPortal.service.ts` | Kode mati `hasActiveAccess` dihapus; kebijakan reset password dinyatakan eksplisit di komentar |
| 16 | Minor | `backend/src/lib/socket.ts` | Increment counter + pembacaan nilai digabung jadi satu query `update` (hemat 1 query/pesan, hilangkan skew saat kirim paralel) |

### Perbaikan frontend

| # | Severity | File | Perbaikan |
|---|---|---|---|
| 9 | Important | `frontend-next/src/contexts/SocketContext.tsx` | `connect_error` dibedakan: error jaringan tak lagi memicu logout paksa + refresh loop; refresh di-throttle 30 detik; logout hanya bila token benar-benar ditolak |
| 10 | Important | `frontend-next/src/contexts/SocketContext.tsx`, `client/(app)/layout.tsx`, `client/(app)/notifications/page.tsx` | Badge lonceng kini punya SATU sumber kebenaran (`unreadCount` di context). Sebelumnya `Math.max(REST, socket)` — badge tidak pernah turun. `setUnreadCount` menerima updater |
| 11 | Important | `frontend-next/src/app/admin/(dashboard)/conversations/AdminConversationsBoard.tsx` | Badge unread admin naik hanya bila pesan datang dari klien DAN percakapan tidak sedang dibuka; `convList` disinkronkan dengan prop server |
| 12 | Minor | `frontend-next/src/app/client/(auth)/reset-password/page.tsx` | Placeholder "Minimal 6 karakter" → "Minimal 8 karakter" |
| 13 | Minor | `frontend-next/src/contexts/SocketContext.tsx` | Timer auto-stop typing dibersihkan saat unmount |
| 17 | Minor | `frontend-next/src/lib/adminConversationSocket.ts`, `frontend-next/src/lib/adminAuth.ts` | `connect_error` admin memicu refresh access token (baru: `refreshAdminAccessToken()`) lalu sambung ulang — badge "Realtime terputus" tak lagi permanen |

### Hasil verifikasi (eksekusi nyata, 2026-11-16)

| Perintah | Hasil |
|---|---|
| `backend: npx tsc --noEmit` | exit 0 |
| `frontend-next: npx tsc --noEmit` | exit 0 |
| `backend: npm run build` | sukses (Prisma generate + tsc + tsc-alias) |
| `frontend-next: npm run build` | sukses, `/client/forgot-password` terdaftar |
| `npx tsx scripts/verify-client-socket-guard.ts` | **13/13 PASS** |
| `npx tsx scripts/verify-client-socket-realtime.ts` | **10/10 PASS** |
| `npx tsx scripts/verify-client-notification.ts` | **8/8 PASS** |
| `npx tsx scripts/verify-client-socket-access.ts` (BARU) | **8/8 PASS** |
| `npx tsx scripts/verify-client-reset-password.ts` | **10/10 PASS** |
| `npx tsx scripts/verify-client-auth-limits.ts` | **5/5 PASS** |
| `npx tsx scripts/verify-cors-origin.ts` | **16/16 PASS** |

### Verifikasi lewat browser (UI sungguhan)

| Yang diuji | Hasil |
|---|---|
| Login klien via UI | masuk ke `/client/dashboard` |
| Badge lonceng saat notifikasi baru | **0 → 1 tanpa reload** (realtime) |
| "Tandai Semua Dibaca" | badge **1 → 0** di header + sidebar (sebelumnya tidak pernah turun) |
| `/admin/conversations` | badge **"REALTIME AKTIF"**, 8 percakapan |
| Pesan klien → panel admin | tampil **tanpa refresh**, badge unread **tidak naik** untuk percakapan yang sedang dibuka |
| Pesan klien ke percakapan lain | badge unread baris **naik ke 2** realtime |
| Role `USER` (socket) | `join:project` → **FORBIDDEN** |

### Ruling tambahan
- **Ruling:** limiter reset password diubah dari per-IP menjadi **per email+IP** (+ limiter per-IP terpisah di 30 req/15 mnt). — Alasan: limiter per-IP membuat satu email terkunci habis oleh permintaan lain dari satu IP (server proxy/office bersama), dan skrip verifikasi reset ikut terblokir (server proxy/office bersama), dan skrip verifikasi reset ikut terblokir. Biaya kalau salah: penyerang bisa mengunci akun korban dengan 5 request — Accepted karena batas per-IP 30 masih melindungi.
- **Ruling:** `verify-client-auth-limits.ts` memakai email sekali-pakai, bukan akun demo. — Alasan: limiter per email+IP membuat skip reset-password pada akun demo ikut terblokir.
- **Ruling:** `waitForEvent` di skrip realtime diberi predicate. — Broadcast `message:new` sampai ke seluruh anggota room termasuk pengirim, jadi tanpa predicate event pertama yang ditangkap bisa jadi echo pesan sendiri, bukan pesan lawan bicara.
- **Ruling:** badge "belum dibaca" di panel admin memakai state lokal `convList`, bukan prop `detail` dari server. — Prop server stale sampai reload; state lokal diperbarui event realtime.


**Tanggal mulai:** 2026-11-15
**Design doc:** `docs/superpowers/specs/2026-11-15-customer-login-realtime-chat-design.md`
**Cakupan disepakati:** P0 (realtime chat + keamanan) + P1 (email reset password, rate limit, konsistensi kontrak)

---

## ✅ Selesai

- **Audit penuh customer login + realtime chat** (backend + frontend + DB), diverifikasi langsung ke server yang sedang jalan (`:5000` / `:5001`), bukan hanya inspeksi kode.
  - 14 temuan teridentifikasi; 4 di antaranya blocking (fitur promised tapi mati).
  - Bukti kunci: `GET :5001/socket.io/?EIO=4` → **308 → 404** (handshake tak pernah sampai), sedangkan `GET :5000/socket.io/?EIO=4` → **200** dengan handshake valid.
  - `GET /api/client/notifications` tanpa header `Authorization` → **401** (dengan token → 200, `unreadCount=2`).
- **Design doc ditulis** di `docs/superpowers/specs/2026-11-15-customer-login-realtime-chat-design.md`
  - Pendekatan dipilih: **Approach A — fix wiring existing** (bukan rewrite, bukan vendor第三方).
  - Alasan: bentuk aktif realtime chat sudah ada di repo; yang hilang adalah konfigurasi + guard.
  - 9 tahap implementasi (T1→T9) disusun dependency-safe.
- **Builder-check dijalankan** — reviewer fresh menilai kelengkapan design doc.

---

## 🔄 Sedang berjalan

- **Builder-check design doc** — menunggu hasil.

---

## ⏳ Tertunda (menunggu approval design doc)

- T1 Otorisasi socket (`join:project`, `message:send`) + perbaikan counter unread
- T2 `clientSocket.ts` + fix `SocketContext` (origin backend + re-auth token)
- T3 Room notifikasi klien (`client:<id>`) + broadcast dari service
- T4 Fix fetch notifikasi di `layout.tsx` (Authorization header)
- T5 Panel admin `/admin/conversations` realtime
- T6 Rate limit auth klien + konsistensi password min 8
- T7 Email reset password (pakai `sendMail()` yang sudah ada)
- T8 Fix 13 kelas Tailback rusak + link "Lupa kata sandi?"
- T9 `tsc --noEmit` + `npm run build` + regresi

---

## Catatan Teknis Penting

- **Tidak ada migrasi DB** — semua fix berada di layer aplikasi.
- **Nginx produksi sudah benar** untuk Socket.IO (`/socket.io/` di dua server block) — tidak perlu diubah.
- **CORS Socket.IO** memakai `createCorsOriginDelegate()` yang sama dengan HTTP; `CLIENT_URL=http://localhost:5001` sudah mengizinkan origin portal klien.
- `backend/src/services/conversation.service.ts` **sudah** broadcast `message:new` untuk kedua jalur (REST klien di baris 538, REST admin di baris 919) — payload kedua jalur sudah konsisten, hanya berbeda di field `conversation` yang tidak ada pada broadcast REST.
