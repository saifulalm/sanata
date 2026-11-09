# 39. Media Sosial

**URL**: `/admin/social-media`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` + `requireAuth` di router backend  
**Menu**: Prospek → Media Sosial  
**Pustaka**: `threads-api` (MIT), `instagram-private-api` (MIT), `puppeteer` (Apache-2.0)

---

## Gambaran Umum

Panel admin untuk mengelola akun **Instagram**, **Threads**, dan **Facebook** Sanata
**tanpa API key berbayar**. Modul ini memakai pustaka komunitas open source yang
meng_wrap endpoint internal Meta — tidak ada pendaftaran developer app, tidak ada
review, tidak ada tagihan. Yang dibutuhkan hanya kredensial akun media sosial Sanata
sendiri.

Dokumentasi lengkap modul: [`../SOCIAL_MEDIA_MODULE.md`](../SOCIAL_MEDIA_MODULE.md).

---

## Kapabilitas per Platform

| Platform | Baca Profil | Sinkron Post | Publish | Butuh Login |
|---|:---:|:---:|:---:|:---:|
| Threads | ✅ | ✅ | ✅ | ✅ |
| Instagram | ✅ | ✅ | ✅ | ✅ |
| Facebook | ⚠️ metadata saja | ⚠️ tautan publik | ❌ | ❌ |

> Facebook tidak mendukung publish lewat modul opensource — publish FB tetap
> lewat Meta Graph API (koneksi broadcast `FACEBOOK_META`).

---

## Ringkasan Angka (Kartu Statistik)

| Kartu | Sumber |
|---|---|
| **Total Akun** | jumlah baris `SocialAccount` |
| **Sesi Aktif** | akun dengan `sessionStatus = CONNECTED` |
| **Total Post** | `meta.total` dari `GET /social/posts` |
| **Per Platform** | agregasi post per platform |

---

## Panel 1 — Tambah Akun

Tombol **Tambah Akun** di header membuka formulir.

| Field | Wajib | Keterangan |
|---|:---:|---|
| **Platform** | ✅ | Threads / Instagram / Facebook |
| **Username / Handle** | ✅ | Tanpa `@`, mis. `sanata.construction` |
| **Password** | ❌ | Wajib untuk publish. Kosongkan bila hanya scrape. |
| **Label** | ❌ | Nama internal, mis. "Akun Utama Sanata" |

Di bawah formulir tampil panel petunjuk kapabilitas platform terpilih, termasuk
nama pustaka yang dipakai (mis. `threads-api (MIT)`).

---

## Panel 2 — Akun Terdaftar

| Kolom | Keterangan |
|-------|------------|
| **Platform** | Badge dengan ikon platform |
| **Username** | `@handle` + nama tampilan bila ada |
| **Sesi** | `CONNECTED` / `DISCONNECTED` / `ERROR` |
| **Kredensial** | `Tersimpan` / `Belum ada` (password tidak pernah dikirim ke klien) |
| **Post** | jumlah post tersimpan untuk akun |
| **Aktif** | `YA` / `TIDAK` |
| **Sinkron Terakhir** | timestamp `lastSyncedAt` |

**Filter**: dropdown platform (Semua / Instagram / Threads / Facebook).

### Aksi per baris (ikon)

| Ikon | Aksi | Endpoint |
|---|---|---|
| Masuk | Jalankan login sesi | `POST /social/accounts/:id/login` |
| Unduh | Sinkronkan post terbaru | `POST /social/accounts/:id/sync` |
| Kirim | Buka form publish | `POST /social/accounts/:id/publish` |
| Refresh | Aktif/nonaktifkan akun | `PATCH /social/accounts/:id` |
| Keluar | Hapus sesi login | `POST /social/accounts/:id/logout` |
| Sampah | Hapus akun + post | `DELETE /social/accounts/:id` |

---

## Panel 3 — Publish Post

Terbuka lewat ikon **Kirim** pada baris akun.

| Field | Wajib | Keterangan |
|---|:---:|---|
| **Teks / Kaption** | ✅ | Maks 3000 karakter |
| **URL Gambar** | ❌ | Instagram/Threads — diunduh backend lalu dikirim sebagai biner |
| **URL Tautan** | ❌ | Disertakan sebagai attachment |

Setelah sukses, panel menampilkan URL post yang dipublikasikan dan post otomatis
masuk ke daftar **Post Tersimpan**.

---

## Panel 4 — Scraping Halaman Publik

| Field | Wajib | Keterangan |
|---|:---:|---|
| **URL** | ✅ | Halaman publik Instagram/Threads/Facebook |

Hasil yang ditampilkan:

| Bagian | Sumber |
|--------|--------|
| **Judul** | `document.title` |
| **Deskripsi** | meta `og:description` (fallback `description`) |
| **Tautan Post** | anchor `href*="/p/"`, `"/post/"`, `"/posts/"` (maks 20) |

> Backend memakai Chromium headless (Puppeteer). Halaman yang memaksa login
> hanya menghasilkan metadata profil.

---

## Panel 5 — Post Tersimpan

| Kolom | Keterangan |
|-------|------------|
| **Platform** | Badge ikon platform |
| **Penulis** | `@authorHandle` |
| **Caption** | Cuplikan teks post (clamp 2 baris) |
| **Engagement** | like · komentar · repost |
| **Waktu** | `postedAt` |
| **Tautan** | link "Buka" ke post asli |

**Pencarian**: kolom cari caption (Enter atau tombol **Cari**).
**Filter**: mengikuti filter platform panel Akun Terdaftar.

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/social/platforms` | Platform + kapabilitas |
| GET | `/api/social/accounts` | List akun (`platform`, `search`, `page`, `limit`) |
| POST | `/api/social/accounts` | Tambah akun |
| GET | `/api/social/accounts/:id` | Detail akun |
| PATCH | `/api/social/accounts/:id` | Update akun |
| DELETE | `/api/social/accounts/:id` | Hapus akun + post |
| POST | `/api/social/accounts/:id/login` | Login sesi |
| POST | `/api/social/accounts/:id/logout` | Logout |
| POST | `/api/social/accounts/:id/sync` | Sinkron post (`limit` 1–50) |
| POST | `/api/social/accounts/:id/publish` | Publish post |
| GET | `/api/social/posts` | List post (`platform`, `accountId`, `search`, `page`, `limit`) |
| POST | `/api/social/scrape` | Scraping 1 URL |

---

## Database

| Tabel | Isi |
|-------|------|
| `SocialAccount` | Akun per platform; kredensial & state sesi **terenkripsi** (AES-256-GCM) |
| `SocialPost` | Post hasil sinkronisasi; unique pada `(platform, externalId)` |

Relasi ke broadcast:
- `BroadcastChannelConnection.socialAccountId` → sender account
- `BroadcastCampaign.socialAccountId` → akun pengirim campaign
- `BroadcastContact.threadsHandle` → handle untuk mention

---

## Tips

1. **Pakai akun khusus** — jangan memakai akun pribadi yang mungkin ingin dijaga
   privasinya. Aktifkan 2FA di sisi Meta sebagai pengaman tambahan.
2. **Sinkron berkala** — jalankan **Sinkron** setelah setiap kali ingin melihat
   post terbaru. Tidak ada penjadwalan otomatis.
3. **Cek Kredensial** — badge "Belum ada" berarti password belum tersimpan;
   publish akan ditolak sampai kredensial tersedia.
4. **Login dari IP server** — Meta memblokir IP datacenter. Bila login gagal
   dengan `Sync login experiment failed`, coba dari IP residential.
5. **Hapus akun = hapus post** — post yang tersimpan ikut terhapus permanen.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|---------|----------|--------|
| `ReferenceError: __name is not defined` | Helper esbuild masuk ke konteks browser | Sudah diperbaiki — skrip browser ditulis sebagai string murni |
| Login gagal: `Sync login experiment failed` | Password salah / 2FA aktif / IP diblokir | Verifikasi password, nonaktifkan 2FA sementara, coba IP residential |
| `Publish Facebook belum didukung` | Butuh app review Graph API | Gunakan koneksi broadcast `FACEBOOK_META` |
| Scrape dapat halaman "Log in" | Halaman memaksa login | readership publik terbatas — pakai fitur **Sinkron** |
| Upload gambar ditolak | API seluler butuh biner | Backend sudah mengunduh otomatis; pastikan URL gambar publik & stabil |
| `Missing access token` | Belum login admin | Login ulang di `/admin/login` |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./38-login.md)*
