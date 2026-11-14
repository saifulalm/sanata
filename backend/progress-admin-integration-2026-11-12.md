# Progress — Integrasi Lanjutan Admin Panel (12 November 2026)

Lanjutan dari sesi migrasi WhatsApp ke OpenWA. Fokus sesi ini: menyelesaikan
lapisan UI yang tertinggal untuk fitur backend yang sudah jadi, serta menutup
beberapa bug runtime yang ditemukan saat verifikasi.

---

## ✅ Done — Bug Runtime yang Ditemukan & Diperbaiki

| # | Bug | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | `getConversationAdmin` memanggil `getOrCreateConversation(clientId, rabId)` | `GET /api/admin/conversations/:id` → **500** | Service baru `getConversationForAdmin(convId)` (lookup by `id`) | 200 + ID salah → 404 |
| 2 | `markReadAdmin` bergantung efek samping `getMessagesForAdmin()` | Logika takofa tersembunyi, prone error | Tandai-read dibuat eksplisit | Code path bersih |
| 3 | `admin-notifications/page.tsx` = `"use client"` + `async function PageContent()` | Async client component tidak didukung React → halaman gagal render | `page.tsx` jadi Server Component; interaksi dipindah ke `AdminNotificationTable.tsx` | Halaman termuat, tandai-dibaca jalan |
| 4 | `const [searchParams] = useSearchParams()` | Tuple `[string,string]` → `searchParams.get()` undefined, TS2339 | `const searchParams = useSearchParams()` | `tsc --noEmit` exit 0 |
| 5 | Route `/admin/*` baru tidak masuk `PROTECTED_ADMIN_ROUTES` | Halaman admin bisa diakses tanpa login | Tambah 6 route baru ke `middleware.ts` | Tanpa cookie → 307 ke login |
| 6 | Lencana notifikasi tidak ada di sidebar | Notifikasi internal tak terlihat | `getUnreadAdminNotificationCount()` di admin layout → prop `badges` | Lencana "1" tampil |

---

## ✅ Done — Fitur Baru (UI)

| Fitur | Route | File utama |
|---|---|---|
| **Percakapan Klien** | `/admin/conversations` | `conversations/page.tsx` + `AdminConversationsBoard.tsx` |
| **Notifikasi Admin** | `/admin/admin-notifications` | `admin-notifications/page.tsx` + `AdminNotificationTable.tsx` |
| **Riset Topik** | `/admin/social-topics` | sudah ada; kini masuk menu + middleware |

### Percakapan Klien (baru, endpoint backend sudah ada tapi tanpa UI)

- Backend: `GET /api/admin/conversations` sudah ada tapi tidak ada UI sama sekali.
- Konten: `conversationAdminApi.ts` (server), `conversationAdminClient.ts` (client),
  `conversationAdminResources.ts` (tipe).
- UI dua kolom: daftar percakapan + thread pesan + kirim balasan (Enter kirim).
- Membuka percakapan otomatis menandai pesan klien sebagai dibaca.

---

## ✅ Done — Navigasi & Dokumentasi

- `AdminShell.tsx` — 3 menu baru di grup "Prospek" (Riset Topik, Percakapan Klien, Notifikasi Admin).
- `middleware.ts` — 6 route admin baru masuk daftar terlindungi.
- `layout.tsx` admin — lencana notifikasi belum dibaca.
- Dokumentasi baru: `docs/admin-panel/40-riset-topik.md`, `41-notifikasi-admin.md`,
  `42-percakapan-klien.md` + baris tabel di `docs/admin-panel/README.md`.

---

## 🔄 In Progress

- (tidak ada)

---

## ⏳ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Notifikasi klien | ⚠️ | 4 notifikasi dibuat per balasan (1 per klien yang punya akses). Hanya notifikasi untuk klien dengan `notifyMessages = true` yang dikirim, tapi record tetap dibuat untuk semua akses. |
| Percakapan "Belum ada pesan" | ⚠️ | Conversation seed punya 0 message — panel menampilkan empty state yang benar. |
| Jadwal scraping topik | ✅ | Terimplementasikan (13 Nov 2026) — tabel `SocialTopicSchedule` + `SocialTopicScheduleRun`, scheduler cron terpisah, UI `/admin/social-topics/jadwal`. Lihat `progress-jadwal-topik-sosial-2026-11-13.md`. |
| SSR endpoint `/social-topics/scrape` | ⚠️ | Perlu allowlist domain untuk deployment internet-facing (anti-SSRF). |

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` (prisma generate + tsc + tsc-alias) | sukses |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | EXIT=0, 4 route baru terdaftar di `routes-manifest.json` |
| `prisma migrate status` | 19 migrations, database up to date |
| Uji API (admin token) | `/admin/conversations` 200, `/admin-notifications/unread-count` 200, `/social-topics/sources` 200 |
| Uji proteksi route | `/api/admin/conversations` tanpa token → 401; `/api/client/admin/conversations` → 404 (tidak bocor) |
| Uji browser (UI nyata) | 3 halaman admin termuat tanpa error; tandai-dibaca mengubah status; kirim pesan tersimpan di DB + 4 notifikasi klien terpicu |
| Uji portal klien | `/client/documents` termuat, 17 dokumen tampil |

### Pitfall yang ditemukan saat verifikasi

- **`prisma generate` EPERM** → dev server memegang `query_engine-windows.dll.node`.
  Solusi: hentikan backend, hapus `.tmp*`, generate ulang, build, restart.
- **Turbopack "next/font/google queries have exactly one entry"** → `.next/cache`
  korup karena `next start` masih memegang `.next` saat build. Solusi: hentikan
  `next start`, `rm -rf .next/cache`, build ulang.
- **Backend jalan dari build lama** → `tsc` lolos tapi endpoint masih balas 500.
  Selalu restart backend setelah patch service/controller.

---

*Terakhir diperbarui: 12 November 2026*
