# Progress Tracker — Modul Media Sosial Open Source

> Modul medsos untuk Sanata Construction (Instagram / Threads / Facebook)
> menggunakan pustaka komunitas MIT, tanpa API key berbayar.

**Halaman admin:** `/admin/social-media`
**Endpoint API:** `/api/social/*`

---

## ✅ Done

### Backend — audited & terverifikasi
- ✅ `backend/src/routes/social.routes.ts` — 13 endpoint, `requireAuth` + `requireRole("ADMIN","EDITOR")`
- ✅ `backend/src/controllers/social.controller.ts` — validasi Zod + audit log per mutasi
- ✅ `backend/src/services/social.service.ts` — 1385 baris, logika inti 3 platform
- ✅ `backend/src/validators/social.validator.ts` — 8 schema Zod (create/update/list/posts/sync/publish/scrape/platform)
- ✅ `backend/src/routes/index.ts` — mount `@ "/social"`
- ✅ `backend/src/config/openapi.ts` — dokumentasi OpenAPI 13 endpoint (tag `Social`)
- ✅ Dependency terpasang: `threads-api@^1.6.3` (MIT), `instagram-private-api@^1.46.1` (MIT), `puppeteer` (Apache-2.0)

### Database — terpasang di DB nyata
- ✅ `backend/prisma/migrations/20261109000000_add_social_enums/` — enum `SocialPlatform`, `SocialSessionStatus`
- ✅ `backend/prisma/migrations/20261109000001_add_social_media_opensource/` — tabel `SocialAccount`, `SocialPost` + relasi broadcast
- ✅ `npx prisma migrate status` → *"Database schema is up to date!"* (11 migrations)
- ✅ Verifikasi koneksi SQL nyata → `DB OK [ { db: 'sanata' } ]`
- ✅ Tabel `SocialAccount` & `SocialPost` terverifikasi ada via `information_schema`

### Bug fix — Puppeteer `__name is not defined`
- ✅ **Akar masalah**: `page.evaluate(arrowFn)` — tsx/esbuild menyisipkan helper `__name`
  ke dalam arrow function, dan helper itu tidak ada di konteks browser.
- ✅ **Perbaikan**: skrip browser ditulis sebagai **string murni** (`(() => { ... })()`),
  tipe `evaluate` diperluas menerima `string`.
- ✅ **Verifikasi**: `npx tsx scripts/test-social-scrape.ts` → judul & deskripsi Threads
  berhasil diambil, tanpa error.

### Frontend — baru dibuat
- ✅ `frontend-next/src/lib/socialResources.ts` — tipe + `buildSocialQuery`
- ✅ `frontend-next/src/lib/socialApi.ts` — client API server-side (`adminFetch`)
- ✅ `frontend-next/src/lib/socialClient.ts` — client API browser-side (`adminApi.client`)
- ✅ `frontend-next/src/app/admin/(dashboard)/social-media/page.tsx` — RSC + `requireAdminRole`
- ✅ `frontend-next/src/app/admin/(dashboard)/social-media/SocialMediaCenter.tsx` — panel interaktif
- ✅ `frontend-next/src/components/admin/AdminShell.tsx` — menu *Prospek → Media Sosial*

### Build & verifikasi
- ✅ `backend: npx tsc -p tsconfig.json` → 0 error
- ✅ `backend: npx tsc-alias -p tsconfig.json` → alias ter-resolve
- ✅ `frontend: npx tsc --noEmit -p tsconfig.json` → 0 error
- ✅ `frontend: npm run build` → sukses, route `/admin/social-media` terdaftar (ƒ Dynamic)
- ✅ `scripts/test-social-api.ts` → siklus penuh: login → platforms → accounts → scrape →
  create → login → delete → posts. Semua respons 200/201 sesuai harapan.

### Integrasi navigasi (tambahan)
- ✅ `frontend-next/middleware.ts` — `/admin/social-media` masuk `PROTECTED_ADMIN_ROUTES`
- ✅ `frontend-next/src/app/admin/(dashboard)/page.tsx` — quick action "Media Sosial" di dashboard
- ✅ `frontend-next/src/components/admin/ActivityTimeline.tsx` — `Share2` ditambahkan ke `ICON_MAP`
- ✅ Command palette (`⌘K`) otomatis memuat entri baru dari `navGroups` — tanpa perubahan kode

### Perbaikan tipe dari hasil audit subagent
- ✅ `SocialAccount` frontend kini punya `postCount: number` dan `hasCredentials: boolean`
  (backend sudah mengirim keduanya; sebelumnya tidak dideklarasikan)
- ✅ Tipe return `loginSocialAccount` diperbaiki: backend mengembalikan
  `{ account, session }` — sebelumnya frontend mengharapkan `{ account, message }`
- ✅ `SocialSessionState` ditambahkan ke tipe bersama
- ✅ Panel menampilkan kolom **Kredensial** (Tersimpan/Belum ada) & **Post** (jumlah)
- ✅ Password tidak pernah di-prefill — backend hanya mengirim boolean `hasCredentials`

### Dokumentasi
- ✅ `docs/SOCIAL_MEDIA_MODULE.md` — README lengkap modul (15 bagian, 500 baris)
- ✅ `docs/admin-panel/39-media-sosial.md` — dokumentasi menu admin #39
- ✅ `docs/admin-panel/README.md` — baris tabel menu #39
- ✅ `README.md` (root) — section "Media sosial open source" + update struktur folder, route, tabel DB, section Documentation

---

## 🔄 In Progress

- (tidak ada)

---

## ⏳ Blocked / Batasan yang Diketahui

| Item | Status | Catatan |
|---|---|---|
| Publish Facebook | ❌ | Butuh Meta Graph API + app review. Lewat koneksi `FACEBOOK_META` yang sudah ada. |
| Login Threads/Instagram dari IP server | ⚠️ | Meta memblokir IP datacenter. Butuh IP residential. Kredensial uji (`hermes.test.*`) menghasilkan `Sync login experiment failed` — perilaku normal, bukan bug kode. |
| Halaman yang memaksa login | ⚠️ | Scraping hanya bisa mengambil metadata `og:` + tautan post publik. |
| Endpoint `/api/social/scrape` | ⚠️ | Perlu allowlist domain untuk deployment internet-facing (anti-SSRF). |
| Jadwal scraping otomatis | ✅ | Terimplementasikan (13 Nov 2026) — cron per jadwal, eksekusi manual + otomatis, log riwayat. Lihat `progress-jadwal-topik-sosial-2026-11-13.md`. |
| Analitik engagement | ❌ | Metrik hanya dari snapshot saat sinkronisasi. |

---

## 📋 Catatan Arsitektur

1. **Prinsip MVC ditegakkan** — route → controller → service → Prisma.
2. **Komentar berbahasa Indonesia** di seluruh kode baru backend & frontend.
3. **Tidak ada data mock** — panel menampilkan empty state, bukan data palsu.
4. **Kredensial terenkripsi** AES-256-GCM (`@/lib/secretCrypto`).
5. **Sanitasi log** — `safeErrorMessage()` menyensor `Bearer`, `sessionid`, `ds_user_id`,
   `password`, `token`.
6. **Upsert aman** pada `SocialPost` via `(platform, externalId)` — sinkronisasi berulang
   tidak menghasilkan duplikat.

---

*Terakhir diperbarui: 9 November 2026*
