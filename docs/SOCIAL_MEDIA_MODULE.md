# Modul Media Sosial Open Source (Instagram / Threads / Facebook)

> Panel admin untuk mengelola akun media sosial Sanata — **tanpa API key berbayar**.
> Semua pustaka yang dipakai bersifat **open source (MIT)** dan rely pada sesi login
> akun Sanata sendiri, bukan token developer berbayar.

---

## Daftar Isi

1. [Ringkasan](#ringkasan)
2. [Pustaka Open Source yang Digunakan](#pustaka-open-source-yang-digunakan)
3. [Fitur](#fitur)
4. [Arsitektur](#arsitektur)
5. [Struktur File](#struktur-file)
6. [Instalasi & Setup](#instalasi--setup)
7. [Panduan Penggunaan](#panduan-penggunaan)
8. [API Reference](#api-reference)
9. [Model Database](#model-database)
10. [Integrasi dengan Modul Broadcast](#integrasi-dengan-modul-broadcast)
11. [Keamanan](#keamanan)
12. [Troubleshooting](#troubleshooting)
13. [Keterbatasan yang Diketahui](#keterbatasan-yang-diketahui)
14. [Skrip Uji](#skrip-uji)
15. [Lisensi](#lisensi)

---

## Ringkasan

Modul ini menambah kapabilitas **media sosial** ke Sanata Construction yang sebelumnya
hanya mendukung broadcast lewat kanal resmi (Meta Graph API, Telegram Bot API, SMTP).

| Kapabilitas | Instagram | Threads | Facebook |
|---|:---:|:---:|:---:|
| Baca profil | ✅ | ✅ | ⚠️ metadata saja |
| Baca / sinkron post | ✅ | ✅ | ⚠️ tautan post publik |
| Publish post | ✅ | ✅ | ❌ butuh app review |
| Scraping halaman publik | ✅ | ✅ | ✅ |
| Scrapping by handle (profil + post) | ✅ | ✅ | ⚠️ metadata saja |
| Scrapping detail satu post | ✅ | ✅ | ❌ |
| Butuh login | ✅ | ✅ | ❌ |

Panel admin tersedia di: **`/admin/social-media`** (menu *Prospek → Media Sosial*).

---

## Pustaka Open Source yang Digunakan

Semua pustaka terpasang otomatis lewat `npm install` di workspace `backend`.

| Pustaka | Versi | Lisensi | Fungsi |
|---|---|---|---|
| [`threads-api`](https://github.com/jaredpalmer/threads-api) | `^1.6.3` | MIT | Baca & tulis Threads lewat endpoint internal Meta |
| [`instagram-private-api`](https://github.com/dilaraengin/instagram-private-api) | `^1.46.1` | MIT | Baca & tulis Instagram lewat API seluler (endpoint mobile) |
| [`puppeteer`](https://github.com/puppeteer/puppeteer) | (transitif) | Apache-2.0 | Chromium headless untuk scraping halaman publik |
| [`cheerio`](https://github.com/cheeriojs/cheerio) | `^1.2.0` | MIT | Parsing HTML (dipakai modul lain) |

> **Tidak ada API key berbayar.** Tidak ada pendaftaran developer app, tidak ada review,
> tidak ada tagihan. Yang dibutuhkan hanyalah kredensial akun media sosial Sanata.

### Mengapa bisa begitu?

Instagram dan Threads sama-sama memakai GraphQL internal milik Meta yang
juga dipakai oleh aplikasi mobile resminya. Dua pustaka di atas membungkus endpoint
tersebut. Facebook, berbeda, memaksa login untuk timeline sehingga modul ini hanya
bisa mengambil metadata profil (`og:` tags) dan tautan post publik.

---

## Fitur

### 1. Manajemen Akun
- Tambah akun (platform, username, password opsional, label).
- Password **opsional** — platform yang bisa dibaca tanpa login tetap bisa Scrape.
- Status sesi: `CONNECTED` / `DISCONNECTED` / `ERROR`.
- Aktif/nonaktifkan akun tanpa menghapus kredensial.
- Login ulang kapan saja (tombol **Login**).
- Logout untuk menghapus sesi tersimpan.
- Hapus akun (post yang terkait ikut dibersihkan).

### 2. Sinkronisasi Post
- Tarik post terbaru dari platform (maks. 50 per sinkronisasi).
- Simpan ke tabel `SocialPost` dengan `upsert` pada `(platform, externalId)` —
  aman dijalankan berulang kali, tidak menghasilkan duplikat.
- Simpan metrik: like, komentar, repost, view, waktu publikasi, media & thumbnail.

### 3. Publish Post
- Kirim teks + gambar + tautan ke Threads atau Instagram.
- Post yang berhasil kirim otomatis tersimpan di riwayat `SocialPost`.

### 4. Scraping Halaman Publik (On-the-fly)
- Ambil judul, deskripsi, gambar, cuplikan teks, dan daftar tautan post
  dari halaman publik mana pun tanpa login.
- Berguna untuk riset kompetitor dan monitoring media sosial.

### 4b. Scrapping Instagram & Threads (Panel Terpisah)
Panel baru **"Scrapping Instagram & Threads"** di halaman `/admin/social-media`
menyediakan dua jalur baca data tanpa perlu mendaftarkan akun lebih dulu:

| Jalur | Input | Keluaran |
|---|---|---|
| **Berdasarkan handle** | Platform + username (tanpa `@`) + jumlah post | Profil (nama, follower, jumlah post, bio, avatar) + daftar post lengkap (caption, like, komentar, tanggal, media) |
| **Berdasarkan URL post** | URL satu post | Caption, author, like, tanggal publikasi, media, status `notFound` |

Semua operasi memakai pustaka open source (Puppeteer/Chromium, `threads-api`,
`instagram-private-api`) — **tanpa API key berbayar**. Publikasi tetap lewat
Meta Graph API resmi (koneksi broadcast), bukan lewat panel ini.

Opsi **Simpan ke Riwayat** (`persist: true`) menyimpan hasil scraping ke tabel
`SocialPost` sehingga bisa dianalisis ulang tanpa scrap ulang.

### 5. Integrasi Broadcast
- Akun media sosial bisa dijadikan **sender** pada koneksi broadcast.
- Kontak bisa menyimpan `threadsHandle` untuk mention/balasan.

---

## Arsitektur

```
┌─────────────────────────────────────────────────────────────────┐
│  Admin Panel  /admin/social-media                                │
│  (Next.js 16 App Router — SocialMediaCenter.tsx)                │
└───────────────────────────┬─────────────────────────────────────┘
                            │ adminFetch (JWT cookie)
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  Express API   /api/social/*                                     │
│  routes/social.routes.ts   → requireAuth + requireRole(ADMIN,EDITOR)
│  controllers/social.controller.ts → validasi Zod + audit log     │
│  services/social.service.ts  → logika inti                       │
└───────────────────────────┬─────────────────────────────────────┘
                            │
        ┌───────────────────┼────────────────────┐
        ▼                   ▼                    ▼
┌───────────────┐   ┌──────────────────┐   ┌────────────────┐
│ threads-api   │   │instagram-private │   │  puppeteer     │
│ (MIT)         │   │-api (MIT)        │   │  (Apache-2.0)  │
│ baca + tulis  │   │ baca + tulis     │   │  scrape publik │
└───────┬───────┘   └────────┬─────────┘   └───────┬────────┘
        │                    │                     │
        └────────────────────┴──────────┬──────────┘
                                       ▼
                          ┌────────────────────────┐
                          │  PostgreSQL            │
                          │  SocialAccount         │
                          │  SocialPost            │
                          └────────────────────────┘
```

### Prinsip desain

| Prinsip | Implementasi |
|---|---|
| **MVC** | Route → Controller → Service → Prisma |
| **ES Modules + async/await** | Backend dikompilasi `tsc` ke CommonJS; semua I/O `async` |
| **Komentar berbahasa Indonesia** | Seluruh `src/**` memakai komentar Indonesia |
| **Validasi berlapis** | Zod di controller, TYPE di service, constraint DB di Prisma |
| **Tidak ada data mock** | Panel menampilkan empty state, bukan data palsu |
| **Kredensial terenkripsi** | AES-256-GCM via `@/lib/secretCrypto` |

---

## Struktur File

### Backend

```
backend/
├── prisma/
│   ├── schema.prisma                              # + model SocialAccount & SocialPost
│   └── migrations/
│       ├── 20261109000000_add_social_enums/       # enum SocialPlatform, SocialSessionStatus
│       └── 20261109000001_add_social_media_opensource/  # tabel + relasi
├── src/
│   ├── routes/social.routes.ts                    # 13 endpoint
│   ├── controllers/social.controller.ts           # parse → service → audit → respond
│   ├── services/social.service.ts                 # 1385 baris logika inti
│   ├── validators/social.validator.ts             # 8 schema Zod
│   └── config/openapi.ts                          # dokumentasi OpenAPI
└── scripts/
    ├── test-social-scrape.ts                      # uji scraping via CLI
    └── test-social-api.ts                         # uji end-to-end endpoint
```

### Frontend

```
frontend-next/src/
├── lib/
│   ├── socialResources.ts    # tipe + helper query (aman server & client)
│   ├── socialApi.ts          # client API server-side (adminFetch)
│   └── socialClient.ts       # client API browser-side (adminApi.client)
├── components/admin/AdminShell.tsx            # + menu "Media Sosial"
└── app/admin/(dashboard)/social-media/
    ├── page.tsx               # RSC — proteksi role + data awal
    ├── SocialMediaCenter.tsx  # panel interaktif (client component)
    └── SocialScrapePanel.tsx  # panel scrapping Instagram & Threads (client)
```

---

## Instalasi & Setup

### Prasyarat
- Node.js 20.9+ (Next.js 16 minimum)
- PostgreSQL 14+ aktif
- Chromium untuk Puppeteer (biasanya terunduh otomatis oleh `npm install`)

### Langkah

```bash
# 1. Install dependency (termasuk threads-api, instagram-private-api, puppeteer)
npm install

# 2. Pastikan database sudah ada & migration terpasang
cd backend && npx prisma migrate deploy

# 3. Jalankan backend
npm run dev:backend        # http://localhost:5000

# 4. Jalankan frontend
npm run dev:web            # http://localhost:5001
```

### Verifikasi cepat

```bash
# Pastikan endpoint hidup (butuh token)
curl http://localhost:5000/api/social/platforms
# → {"success":false,"message":"Missing access token"}
```

Buka `http://localhost:5001/admin/social-media` dan login sebagai admin.

---

## Panduan Penggunaan

### A. Menambah Akun

1. Buka **Admin → Prospek → Media Sosial**.
2. Klik **Tambah Akun**.
3. Isi formulir:

| Field | Wajib | Keterangan |
|---|:---:|---|
| Platform | ✅ | Threads / Instagram / Facebook |
| Username / Handle | ✅ | Tanpa tanda `@`, mis. `sanata.construction` |
| Password | ❌ | Wajib untuk **publish**. Kosongkan bila hanya ingin scrape. |
| Label | ❌ | Nama internal, mis. "Akun Utama Sanata" |

4. Klik **Simpan Akun**. Akun muncul di tabel **Akun Terdaftar** dengan status
   `DISCONNECTED`.

> ⚠️ **Penting:** modul ini memakai kredensial akun Sanata. Pastikan akun yang dipakai
> bukan akun pribadi you'd like to keep private, dan aktifkan 2FA di sisi Meta
> sebagai lapisan pengaman.

### B. Login & Sinkronisasi

1. Klik ikon **Login** (ikon masuk) pada baris akun.
2. Backend menjalankan proses login lewat pustaka platform.
3. Status berubah:
   - `CONNECTED` — sesi aktif, siap sync & publish
   - `ERROR` — kredensial salah atau Meta memblokir; lihat `statusMessage`
   - `DISCONNECTED` — belum login
4. Klik ikon **Sinkron** untuk menarik post terbaru.
   - Hasil: `{ created, updated, total }`
   - Post baru otomatis tersimpan di tabel **Post Tersimpan**.

### C. Publish Post

1. Klik ikon **Send** pada baris akun.
2. Isi **Teks/Kaption** (wajib), **URL Gambar** (opsional), **URL Tautan** (opsional).
3. Klik **Kirim Post**.
4. Panel menampilkan URL post yang berhasil dipublikasikan.

> Instagram API seluler menolak upload gambar dari URL — backend mengunduh gambar
> ke buffer lalu mengirimkannya sebagai biner. Pastikan URL gambar dapat diakses
> publik (tanpa login) dan stabil.

### D. Scraping Halaman Publik

1. Scroll ke panel **Scraping Halaman Publik**.
2. Tempel URL, mis. `https://www.threads.net/@sanata.construction`.
3. Klik **Scrape**.
4. Hasil menampilkan judul, deskripsi, dan daftar tautan post yang ditemukan.

> Scraping memakai Chromium headless. pada halaman yang memaksa login
> (seperti timeline Facebook), yang bisa diambil hanya metadata profil.

### D2. Scrapping Instagram & Threads (Panel Terpisah)

Panel **"Scrapping Instagram & Threads"** berada di bawah daftar akun pada
halaman `/admin/social-media`.

**Cara pakai — berdasarkan handle:**

1. Pilih platform (Threads / Instagram / Facebook).
2. Isi **Username/Handle** **tanpa `@`** — contoh `sanata.construction`.
3. Atur **Jumlah Post** (maks 25).
4. Centang **Simpan ke Riwayat** bila ingin post tersimpan di tabel `SocialPost`.
5. Klik **Scrape Profil**.
6. Panel menampilkan kartu profil (nama, follower, jumlah post, bio) dan
   tabel post berisi caption, like, komentar, tanggal publikasi, dan tautan media.

**Cara pakai — detail satu post:**

1. Tempel URL post di kolom **URL Post**.
2. Klik **Scrape Detail**.
3. Hasil menampilkan caption lengkap, author, jumlah like, tanggal, dan media.

| Platform | Yang bisa diambil |
|---|---|
| Threads | Profil + post (caption, like, komentar, repost, view, tanggal, media) |
| Instagram | Profil + post (caption, like, komentar, tanggal, media) |
| Facebook | Hanya metadata profil — timeline berada di balik login wall |

> **Tanpa API key.** Semua pembacaan memakai pustaka open source
> (Puppeteer/Chromium + `threads-api` + `instagram-private-api`). Cocok untuk
> monitoring dan riset, **bukan** untuk volume tinggi.
>
> Panel ini hanya **membaca**. Untuk mempublikasikan, gunakan koneksi broadcast
> dengan Meta Graph API resmi.

### E. Menghapus Akun

Klik ikon **Trash** → dialog konfirmasi → **Hapus**.
Akun dan seluruh post yang terkait dihapus permanen.

---

## API Reference

Semua endpoint berada di bawah `/api/social`, dilindungi **JWT** dan **role
ADMIN/EDITOR**.

### Platform

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/api/social/platforms` | Daftar platform + kapabilitasnya |

### Akun

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/api/social/accounts` | List akun (`platform`, `search`, `page`, `limit`) |
| `POST` | `/api/social/accounts` | Daftarkan akun baru |
| `GET` | `/api/social/accounts/:id` | Detail akun |
| `PATCH` | `/api/social/accounts/:id` | Update (password, label, `isEnabled`, `relogin`) |
| `DELETE` | `/api/social/accounts/:id` | Hapus akun + post terkait |
| `POST` | `/api/social/accounts/:id/login` | Jalankan login sesi |
| `POST` | `/api/social/accounts/:id/logout` | Hapus sesi login |
| `POST` | `/api/social/accounts/:id/sync` | Tarik post terbaru (`limit`, maks 50) |
| `POST` | `/api/social/accounts/:id/publish` | Publish post (`text`, `imageUrl`, `linkUrl`) |

### Post & Scraping

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/api/social/posts` | List post tersimpan (`platform`, `accountId`, `search`, `page`, `limit`) |
| `POST` | `/api/social/scrape` | Scraping 1 URL halaman publik (`url`, `platform?`) |
| `POST` | `/api/social/scrape/handle` | Scrapping profil + daftar post berdasarkan handle (`platform`, `username`, `limit?`, `persist?`, `accountId?`) |
| `POST` | `/api/social/scrape/post` | Scrapping detail satu halaman post (`url`) |

> `POST /api/social/scrape` menerima **URL bebas** (dibatasi allowlist domain).
> Dua endpoint `scrape/handle` dan `scrape/post` sengaja dipisah agar payload
> terstruktur — tidak bisa disamarkan sebagai URL dan lolos validasi.

### Contoh — Scrapping Berdasarkan Handle

```bash
curl -X POST http://localhost:5000/api/social/scrape/handle \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "THREADS",
    "username": "sanata.construction",
    "limit": 5,
    "persist": false
  }'
```

### Contoh — Scrapping Detail Post

```bash
curl -X POST http://localhost:5000/api/social/scrape/post \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.threads.net/@sanata.construction/post/ABC123"}'
```

### Contoh — Daftarkan Akun

```bash
curl -X POST http://localhost:5000/api/social/accounts \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "THREADS",
    "username": "sanata.construction",
    "password": "••••••••",
    "label": "Akun Utama Sanata",
    "isEnabled": true
  }'
```

### Contoh — Scraping

```bash
curl -X POST http://localhost:5000/api/social/scrape \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.threads.net/@sanata.construction"}'
```

---

## Model Database

### `SocialAccount`

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `String` | PK, cuid |
| `platform` | `SocialPlatform` | `INSTAGRAM` \| `THREADS` \| `FACEBOOK` |
| `username` | `String` | Handle tanpa `@` |
| `externalUserId` | `String?` | ID user dari platform |
| `displayName` | `String?` | Nama tampilan |
| `avatarUrl` | `String?` | URL foto profil |
| `credentials` | `String?` | Password **terenkripsi** (AES-256-GCM) |
| `sessionState` | `String?` | State sesi **terenkripsi** (JSON) |
| `sessionStatus` | `SocialSessionStatus` | `CONNECTED` \| `DISCONNECTED` \| `ERROR` |
| `statusMessage` | `String?` | Pesan error terakhir (sudah disanitasi) |
| `isEnabled` | `Boolean` | Saklar aktif/nonaktif |
| `lastSyncedAt` | `DateTime?` | Waktu sinkronisasi terakhir |
| `lastUsedAt` | `DateTime?` | Waktu dipakai terakhir |

Unique: `(platform, username)` · Index: `(platform, sessionStatus)`, `isEnabled`

### `SocialPost`

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `String` | PK, cuid |
| `platform` | `SocialPlatform` | Platform asal |
| `externalId` | `String` | ID post dari platform |
| `url` | `String` | URL post |
| `authorHandle` / `authorName` | `String?` | Penulis |
| `caption` | `String?` | Teks post |
| `mediaUrl` / `thumbnailUrl` | `String?` | Media |
| `likeCount` / `commentCount` / `repostCount` / `viewCount` | `Int?` | Metrik |
| `postedAt` | `DateTime?` | Waktu publikasi asli |
| `raw` | `Json?` | Payload mentah dari platform |
| `accountId` | `String?` | Relasi ke `SocialAccount` (`onDelete: SetNull`) |

Unique: `(platform, externalId)` · Index: `(platform, publishedAt)`, `accountId`, `authorHandle`

### Relasi ke Broadcast

| Tabel | Kolom | Relasi |
|---|---|---|
| `BroadcastChannelConnection` | `socialAccountId` | Sender account untuk kanal Instagram/Threads opensource |
| `BroadcastCampaign` | `socialAccountId` | Akun pengirim yang dipakai sebuah campaign |
| `BroadcastContact` | `threadsHandle` | Handle untuk mention/balasan Threads |

---

## Integrasi dengan Modul Broadcast

Koneksi broadcast bertipe `INSTAGRAM`/`FACEBOOK` dengan provider opensource
(`INSTAGRAM_OPEN_SOURCE` / `THREADS_OPEN_SOURCE`) memakai kolom `socialAccountId`
untuk menunjuk akun di `SocialAccount`.

```jsonc
// config koneksi broadcast
{
  "channel": "INSTAGRAM",
  "provider": "INSTAGRAM_OPEN_SOURCE",
  "socialAccountId": "<id dari SocialAccount>",
  "isEnabled": true
}
```

Backend menguji koneksi dengan membaca `SocialAccount` tersebut dan memeriksa
status sesinya.

---

## Keamanan

| Aspek | Implementasi |
|---|---|
| **Autentikasi** | JWT access + refresh cookie, `requireAuth` di router |
| **Otorisasi** | `requireRole("ADMIN", "EDITOR")` — semua endpoint |
| **Validasi input** | Zod schema di validator, pertanyaan SQL parameterized |
| **Enkripsi kredensial** | AES-256-GCM (`@/lib/secretCrypto`) untuk password & session state |
| **Sanitasi log** | `safeErrorMessage()` menyensor `Bearer`, `sessionid`, `ds_user_id`, `password`, `token` |
| **Timeout jaringan** | 30 detik per request (`withTimeout`) |
| **Audit log** | CREATE/UPDATE/DELETE akun & publish tercatat di `AuditLog` |
| **Rate limit** | Router global Express + `writeLimiter` pada mutasi |
| **Anti-SSRF dasar** | URL scraping divalidasi format `z.string().url()` |

> ⚠️ **Catatan produksi:** untuk deployment internet-facing, tambahkan allowlist
> domain pada endpoint `/api/social/scrape` agar tidak dipakai sebagai proxy SSRF.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `ReferenceError: __name is not defined` saat scrape | Helper esbuild ikut terserialisasi ke konteks browser | **Sudah diperbaiki** — skrip browser kini ditulis sebagai string murni, bukan arrow function |
| Login gagal: `Sync login experiment failed` | Password salah, 2FA aktif, atau Meta memblokir IP/datacenter | Verifikasi password di aplikasi resminya; coba dari IP residential; nonaktifkan 2FA sementara untuk akun ini |
| `Login Facebook belum didukung` | Timeline FB berada di balik login wall & butuh app review | Publish Facebook lewat Meta Graph API (koneksi `FACEBOOK_META`) |
| Scrape mengembalikan halaman "Log in" | Halaman tersebut memaksa login | readership publik memang terbatas; pakai fitur **Sinkron** dengan akun yang sudah login |
| Upload gambar ditolak Instagram | API seluler butuh biner, bukan URL | Backend sudah mengunduh otomatis; pastikan URL gambar publik & stabil |
| `Missing access token` saat panggil API | Belum login admin / token kedaluwarsa | Login ulang di `/admin/login` |
| Chromium gagal start | Chromium belum terunduh / tidak ada izin | `npx puppeteer browsers install chrome`; tambahkan `--no-sandbox` (sudah ada di kode) |
| Tabel `SocialAccount` tidak ada | Migration belum dijalankan | `cd backend && npx prisma migrate deploy` |

---

## Keterbatasan yang Diketahui

1. **Publish Facebook tidak tersedia** di modul opensource — butuh Meta Graph API
   + app review.
2. **Login bisa gagal** bila Meta mengubah endpoint internal atau memblokir
   IP server. Pustaka komunitas biasanya diperbarui menyusul, tapi tidak dijamin.
3. **Tidak ada undo.** Menghapus akun menghapus post yang tersimpan permanen.
4. **Tidak ada penjadwalan.** Publish dilakukan manual dari panel.
5. **Tidak ada analitik engagement.** Metrik hanya berasal dari snapshot saat sinkronisasi.
6. **Hash/session state bersifat platform-spesifik.** Pustaka harus di-update bila
   Meta mengubah protokol.

---

## Skrip Uji

```bash
# Uji scraping langsung (tanpa server)
cd backend && npx tsx scripts/test-social-scrape.ts "https://www.threads.net/@sanata.construction"

# Uji end-to-end endpoint (butuh backend jalan + kredensial admin)
cd backend && npx tsx scripts/test-social-api.ts
```

Variabel lingkungan untuk skrip API:

| Variabel | Default |
|---|---|
| `SOCIAL_TEST_BASE` | `http://localhost:5000/api` |
| `SOCIAL_TEST_EMAIL` | `admin@sanatagroup.id` |
| `SOCIAL_TEST_PASSWORD` | `admin123` |

Skrip `test-social-api.ts` menjalankan siklus penuh: login → platforms → accounts →
scrape → create account → login → delete account → posts, lalu membersihkan
akun uji yang dibuat.

---

## Lisensi

Modul ini bagian dari proyek Sanata Construction.

Pustaka pihak ketiga yang digunakan:

| Pustaka | Lisensi |
|---|---|
| `threads-api` | MIT |
| `instagram-private-api` | MIT |
| `puppeteer` | Apache-2.0 |
| `cheerio` | MIT |

> Sanata Construction. Seluruh hak cipta dilindungi.

---

*Kembali ke [README utama](../README.md) · Dokumentasi menu admin: [docs/admin-panel/](../docs/admin-panel/)*
