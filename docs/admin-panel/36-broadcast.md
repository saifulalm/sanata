# 36. Broadcast Center

**URL**: `/admin/broadcasts`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Panel broadcast terpadu untuk mengirim pesan massal ke **6 kanal**: WhatsApp,
Email, Telegram, Instagram, Threads, dan Facebook. Halaman disusun sebagai
**6 tab** supaya tiap alur bisa dipindai tanpa menggulir halaman panjang.

| Tab | Isi |
|-----|-----|
| **Perangkat** | Akun pengirim per kanal + gerbang QR WhatsApp |
| **Kampanye** | Composer bertahap (kanal → pengirim → audiens → pesan) |
| **Antrean** | Daftar kampanye + detail pengiriman per penerima |
| **Audiens** | Kontak broadcast + pencarian + filter consent |
| **Template** | Template pesan WhatsApp yang dipakai bersama |
| **Stack OSS** | Rekomendasi pustaka open source per kanal & lapisan |

Dokumentasi riset lengkap pustaka open source:
[`docs/BROADCAST-OSS-STACK.md`](../../BROADCAST-OSS-STACK.md).

---

## 1. Tab Perangkat

### Kartu akun pengirim

Setiap koneksi ditampilkan sebagai **kartu ringkas** yang bisa dibuka
(Kelola) — form konfigurasi lengkap hanya muncul saat dibuka, supaya tampilan
default bisa dibaca dalam 3 detik.

| Kolom | Keterangan |
|-------|------------|
| **Label** | Nama akun yang dikenali admin |
| **Status** | Terhubung / Belum tertaut / Perlu perhatian |
| **Aktif** | Badge AKTIF / NONAKTIF |
| **Utama** | Badge UTAMA untuk pengirim default |
| **Provider** | Badge provider (SMTP, Telegram Bot, OpenWA, Meta) |
| **Account key** | Kunci internal koneksi |
| **Identitas** | Email / nomor telepon pengirim |
| **Metrik** | Jumlah kampanye & terkirim |
| **Diperiksa** | Waktu terakhir tes koneksi |

### Aksi

| Aksi | Endpoint |
|------|----------|
| Uji koneksi | `POST /api/broadcasts/connections/:id/test` |
| Kelola (form) | `PATCH /api/broadcasts/connections/:id` |
| Hapus | `DELETE /api/broadcasts/connections/:id` |
| Taut WhatsApp (QR) | `POST /api/broadcasts/connections/whatsapp/quick-connect` |

### Field form koneksi

| Field | Tipe | Keterangan |
|-------|------|------------|
| **Nama akun** | text | Wajib |
| **Identitas pengirim** | text | Email / nomor |
| **Provider** | select | Tergantung kanal |
| **Mode** | select | Production / Experimental |
| **Prioritas** | number | Auto-route memakai nilai lebih tinggi lebih dulu |
| **Bobot** | number | Proporsi pembagian kiriman |
| **Limit / jam** | number | Batas kirim per jam |
| **Limit / hari** | number | Batas kirim per hari |
| **Aktifkan akun ini** | checkbox | |
| **Jadikan pengirim utama** | checkbox | |

### Gerbang WhatsApp

Tautan WhatsApp **tidak lewat JSON** — cukup nama perangkat lalu pindai QR
(atau kode pairing 8 karakter).

| Metode | Keterangan |
|--------|------------|
| **QR** | Tampil sebagai gambar, auto-refresh saat kedaluwarsa |
| **Kode pairing** | Untuk perangkat tanpa kamera |

---

## 2. Tab Kampanye (Composer)

Empat langkah berurutan:

| Langkah | Isi |
|---------|-----|
| **1 — Kanal** | Pilih kanal (6 tombol), tampil jumlah akun aktif per kanal |
| **2 — Pengirim & Audiens** | Akun pengirim (atau auto-route), tipe audiens, filter tag |
| **3 — Pesan** | Judul, subjek (Email), template (WhatsApp), isi pesan, URL media |
| **4 — Ringkasan** | Panel samping: kanal, pengirim, audiens, panjang pesan, media |

### Tipe audiens

| Nilai | Label |
|-------|-------|
| `CONSENTED_ONLY` | Hanya yang menyetujui |
| `ALL_CONTACTS` | Semua kontak |
| `TAGGED` | Kontak bertag |

### Aturan penting

- **Media wajib** untuk Instagram (modul opensource hanya bisa mengunggah foto).
- **Template WhatsApp** mengisi isi pesan otomatis — admin tetap bisa menyunting.
- Kanal dikirim lewat **hidden input** `name="channel"` (pilihan visual memakai
  tombol React, bukan `<select>`).

---

## 3. Tab Antrean

Daftar kampanye dengan filter status:

| Filter | Arti |
|--------|------|
| Semua / Draft / Terkirim / Sebagian / Gagal / Mengirim | |

Tiap kartu menampilkan statistik **Target / Terkirim / Gagal / Terakhir kirim**,
tombol **Kirim**, **Hapus** (dengan dialog konfirmasi), dan **Detail Pengiriman**.

### Detail pengiriman

Tabel per penerima: penerima, status, akun pengirim, alasan gagal. Filter
status: Semua / Terkirim / Gagal / Dilewati / Menunggu.

---

## 4. Tab Audiens

- Form tambah kontak manual: nama, email, WhatsApp, Telegram Chat ID, kanal
  utama, tag, consent.
- **Pencarian** mencakup nama, email, nomor, dan tag.
- **Filter consent**: Semua · Consent · Tanpa consent.
- Tiap baris punya aksi **Nonaktifkan** (soft delete — riwayat pengiriman
  tetap disimpan untuk audit).

---

## 5. Tab Template

Template pesan WhatsApp yang dipakai bersama seluruh perangkat tertaut.

| Field | Keterangan |
|-------|------------|
| Nama template | Wajib |
| Kategori | Opsional |
| Variabel | Dipisah koma, mis. `nama, proyek` |
| Isi pesan | Mendukung placeholder `{{nama}}` |

---

## 6. Tab Stack OSS

Rekomendasi pustaka open source untuk lapisan broadcast, dikelompokkan per
adopsi:

| Kategori | Arti |
|----------|------|
| **Dipakai** | Sudah terpasang di aplikasi |
| **API Resmi** | API resmi vendor (Graph API, dll.) |
| **Rekomendasi** | Alternatif yang lebih sehat |
| **Perlu migrasi** | Pustaka berhenti develops / di-arsipkan |
| **Hindari** | Lisensi tidak permisif |

Panel menampilkan ringkasan jumlah per kategori, peringatan lisensi
(Hippocratic / AGPL / BSL), dan filter per kanal.

### Rekomendasi utama

| Lapisan | Rekomendasi | Lisensi | Alasan |
|---------|-------------|---------|--------|
| Antrean kerja | **pg-boss** | MIT | Queue di PostgreSQL — nol infra baru (adapter Prisma, cron/RRULE, dead-letter) |
| Antrean kerja | BullMQ + bull-board | MIT | Kalau Redis tersedia; dashboard di `/admin/queues` |
| Gateway WhatsApp | **WAHA** | Apache-2.0 | API session/QR paling mirip OpenWA, lisensi Apache-2.0 murni |
| Email | MJML + Mailpit | MIT | Template responsif + QA tanpa kirim sungguhan |
| Telegram | grammY / telegram-bot-api | MIT / BSL-1.0 | Bot framework atau server lokal |
| Media sosial | Meta Graph API | API resmi | `instagram_content_publish`, `threads_content_publish` |
| Scheduler | node-cron (ada) / Croner | ISC / MIT | Anti-overlap + timezone Asia/Jakarta |
| Notifikasi admin | ntfy | Apache-2.0 | Alert kegagalan kampanye, integrasi 1 curl |
| AI content | Ollama + LiteLLM | MIT | Draft caption lokal — data klien tak keluar ke pihak ketiga |

### Pustaka yang perlu dihindari

| Pustaka | Masalah |
|---------|---------|
| `open-wa / wa-automate` | Lisensi Hippocratic + Do Not Harm — kewajiban non-komersial |
| `threads-api` | Di-arsipkan atas permintaan Meta |
| `instagram-private-api` | Commit terakhir 2024-08-09 |

---

## API Endpoints

### Broadcast

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/broadcasts/overview` | Ringkasan + koneksi + kontak + kampanye |
| GET | `/api/broadcasts/campaigns` | Daftar kampanye |
| POST | `/api/broadcasts/campaigns` | Buat draft kampanye |
| PATCH | `/api/broadcasts/campaigns/:id` | Update kampanye |
| DELETE | `/api/broadcasts/campaigns/:id` | Hapus kampanye |
| POST | `/api/broadcasts/campaigns/:id/send` | Kirim kampanye |
| GET | `/api/broadcasts/campaigns/:id/deliveries` | Detail pengiriman per penerima |

> **Penting** — route `/campaigns/:id/deliveries` harus didaftarkan **sebelum**
> `/campaigns/:id`, karena Express mencocokkan path berurutan.

### Koneksi

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/broadcasts/connections` | Daftar akun pengirim |
| POST | `/api/broadcasts/connections` | Tambah akun |
| POST | `/api/broadcasts/connections/whatsapp/quick-connect` | Buat perangkat WhatsApp |
| PATCH | `/api/broadcasts/connections/:id` | Update akun |
| DELETE | `/api/broadcasts/connections/:id` | Hapus akun |
| POST | `/api/broadcasts/connections/:id/test` | Tes koneksi |
| GET | `/api/broadcasts/connections/:id/session` | Status session |
| POST | `/api/broadcasts/connections/:id/session` | Mulai session |
| POST | `/api/broadcasts/connections/:id/session/refresh` | Refresh QR |
| POST | `/api/broadcasts/connections/:id/session/pair` | Kode pairing |
| DELETE | `/api/broadcasts/connections/:id/session` | Putuskan session |

### Kontak & Template

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/broadcasts/contacts` | Daftar kontak |
| POST | `/api/broadcasts/contacts` | Tambah kontak |
| PATCH | `/api/broadcasts/contacts/:id` | Update kontak |
| DELETE | `/api/broadcasts/contacts/:id` | Nonaktifkan kontak |
| GET | `/api/whatsapp-templates` | Daftar template |
| POST | `/api/whatsapp-templates` | Buat template |
| PUT | `/api/whatsapp-templates/:id` | Update template |
| DELETE | `/api/whatsapp-templates/:id` | Hapus template |

---

## Catatan Teknis

| Item | Keterangan |
|------|------------|
| Autentikasi | JWT + role ADMIN/EDITOR (semua endpoint) |
| Rate limit | Write limiter pada operasi tulis |
| Pengiriman | Bertahap per batch, jeda antar akun, auto-fallback bila satu akun gagal |
| Audit | Riwayat pengiriman tetap ada walau kontak/kampanye dihapus |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./35-broadcast-lists.md) | [Menu Berikutnya](./37-inquiries.md)*
