---
name: sanata-admin-documentation
description: Dokumentasi lengkap Admin Panel Sanata Construction Management System
version: 1.0
last_updated: 2026-09-29
---

# Dokumentasi Admin Panel — Sanata Construction

> Dokumen ini **dibangun otomatis** oleh `backend/scripts/build-admin-docs.ts`
> dari 49 berkas per-menu di folder `docs/admin-panel/`.
> Jangan mengedit berkas ini secara manual — edit berkas per-menu lalu jalankan
> ulang publisher.

## Daftar Isi

| No | Menu | Lokasi | Peran |
|----|------|--------|-------|
| 1 | [Dashboard](#1-dashboard) | `/admin` | Semua (ADMIN, EDITOR, USER) |
| 2 | [Proyek & RAB](#2-proyek--rab) | `/admin/rab` | ADMIN, EDITOR |
| 3 | [Import RAB dari Excel](#3-import-rab-dari-excel) | `/admin/rab/import` | ADMIN, EDITOR |
| 4 | [Perbandingan Kurva S](#4-perbandingan-kurva-s) | `/admin/rab/multi-schedule` | ADMIN, EDITOR |
| 5 | [Surat Penawaran](#5-surat-penawaran) | `/admin/quotations` | ADMIN, EDITOR |
| 6 | [Pengajuan](#6-pengajuan) | `/admin/submissions` | ADMIN, EDITOR |
| 7 | [Workforce Dashboard](#7-workforce-dashboard) | `/admin/workforce` | Semua (ADMIN, EDITOR, USER) |
| 8 | [Database Worker](#8-database-worker) | `/admin/workforce/workers` | ADMIN, EDITOR |
| 9 | [Assessment](#9-assessment) | `/admin/workforce/assessments` | ADMIN, EDITOR |
| 10 | [Penugasan (Assignments)](#10-penugasan-assignments) | `/admin/workforce/assignments` | ADMIN, EDITOR |
| 11 | [Execution & Dokumentasi](#11-execution--dokumentasi) | `/admin/workforce/executions` | ADMIN, EDITOR |
| 12 | [Quality Control (QC)](#12-quality-control-qc) | `/admin/workforce/qc` | ADMIN, EDITOR |
| 13 | [Method Statements](#13-method-statements) | `/admin/workforce/method-statements` | ADMIN, EDITOR |
| 14 | [QC Templates](#14-qc-templates) | `/admin/workforce/qc-templates` | ADMIN, EDITOR |
| 15 | [Lesson Learned](#15-lesson-learned) | `/admin/workforce/lesson-learned` | Semua (ADMIN, EDITOR, USER) |
| 16 | [KPI Performance](#16-kpi-performance) | `/admin/workforce/kpi` | ADMIN, EDITOR |
| 17 | [Tools & Inventory](#17-tools--inventory) | `/admin/workforce/tools` | ADMIN, EDITOR |
| 18 | [AHSP](#18-ahsp) | `/admin/ahsp` | ADMIN, EDITOR |
| 19 | [Harga Satuan](#19-harga-satuan) | `/admin/price-items` | ADMIN, EDITOR |
| 20 | [Konten Situs](#20-konten-situs) | `/admin/site-content` | ADMIN, EDITOR |
| 21 | [Artikel & Halaman](#21-artikel--halaman) | `/admin/contents` | ADMIN, EDITOR |
| 22 | [Article Scraper](#22-article-scraper) | `/admin/scraper` | ADMIN, EDITOR |
| 23 | [Pustaka Media](#23-pustaka-media) | `/admin/media` | ADMIN, EDITOR |
| 24 | [SEO](#24-seo) | `/admin/seo` | ADMIN, EDITOR |
| 25 | [Layanan](#25-layanan) | `/admin/products` | ADMIN, EDITOR |
| 26 | [Kategori](#26-kategori) | `/admin/categories` | ADMIN, EDITOR |
| 27 | [Pengguna](#27-pengguna) | `/admin/users` | ADMIN only |
| 28 | [Jabatan & Penanda Tangan](#28-jabatan--penanda-tangan) | `/admin/roles` | ADMIN only |
| 29 | [Keamanan](#29-keamanan) | `/admin/security` | ADMIN, EDITOR |
| 30 | [Audit Log](#30-audit-log) | `/admin/audit-log` | ADMIN only |
| 31 | [Laporan Harian](#31-laporan-harian) | `/admin/daily-reports` | ADMIN, EDITOR |
| 32 | [Marketing Dashboard](#32-marketing-dashboard) | `/admin/marketing` | ADMIN, EDITOR |
| 33 | [Campaigns](#33-campaigns) | `/admin/marketing/campaigns` | ADMIN, EDITOR |
| 34 | [Contacts](#34-contacts) | `/admin/marketing/contacts` | ADMIN, EDITOR |
| 35 | [Broadcast Lists](#35-broadcast-lists) | `/admin/marketing/broadcast` | ADMIN, EDITOR |
| 36 | [Broadcast Center](#36-broadcast-center) | `/admin/broadcasts` | ADMIN, EDITOR |
| 37 | [Pesan Masuk](#37-pesan-masuk) | `/admin/inquiries` | ADMIN, EDITOR |
| 38 | [Login Admin](#38-login-admin) | `/admin/login` | Semua (public page) |
| 39 | [Media Sosial](#39-media-sosial) | `/admin/social-media` | ADMIN, EDITOR |
| 40 | [Riset Topik Media Sosial](#40-riset-topik-media-sosial) | `/admin/social-topics` | ADMIN, EDITOR |
| 41 | [Notifikasi Admin](#41-notifikasi-admin) | `/admin/admin-notifications` | ADMIN, EDITOR |
| 42 | [Percakapan Klien](#42-percakapan-klien) | `/admin/conversations` | ADMIN, EDITOR |
| 43 | [Wilayah & Sumber Harga](#43-wilayah--sumber-harga) | `/admin/referensi-harga/wilayah` | ADMIN, EDITOR |
| 44 | [Harga Daerah pada AHSP](#44-harga-daerah-pada-ahsp) | `/admin/ahsp?regionId=<regionId> · /admin/referensi-harga/new · /admin/referensi-harga/[id]/edit` | ADMIN, EDITOR |
| 45 | [Jadwal Scraping Harga](#45-jadwal-scraping-harga) | `/admin/referensi-harga/jadwal` | ADMIN, EDITOR |
| 46 | [Master Harga Satuan per Daerah](#46-master-harga-satuan-per-daerah) | `-` | - |
| 47 | [Harga Daerah pada RAB & Takeoff](#47-harga-daerah-pada-rab--takeoff) | `/admin/rab · /admin/rab/[id] · /admin/rab/[id]/takeoff` | ADMIN, EDITOR |
| 48 | [Daerah Acuan Harga di Seluruh Alur RAB](#48-daerah-acuan-harga-di-seluruh-alur-rab) | `/admin/rab · /admin/rab/new · /admin/rab/import · /admin/print/rab/[id] · /admin/print/quotation/[id]` | ADMIN, EDITOR |
| 49 | [Percakapan WhatsApp (Marketing Chat)](#49-percakapan-whatsapp-marketing-chat) | `/admin/marketing/chat` | ADMIN, EDITOR |

---

Bagian ini dipakai bersama oleh semua menu: penjelasan otentikasi, struktur
navigasi, konvensi UI, daftar status, dan tips troubleshooting. Berkas ini
disisipkan otomatis oleh `backend/scripts/build-admin-docs.ts` ke dokumen
konsolidasi (`.md`/`.html`) dan ke `README.md`.



## Otentikasi & Autorisasi

### Login
- **URL**: `/admin/login`
- **Metode**: Form login dengan email + password
- **Default credentials** (seed data):
  - Admin: `admin@sanatagroup.id` / `admin123`
  - Editor: `editor@sanatagroup.id` / `admin123`
- **Token**: JWT access + refresh token disimpan sebagai HTTP-only cookie
- **Token refresh**: Otomatis saat access token expired (tanpa logout)

### Peran (Role)
| Role | Akses |
|------|-------|
| **ADMIN** | Semua menu termasuk `users`, `roles`, `audit-log` |
| **EDITOR** | Semua menu kecuali `users`, `roles` |
| **USER** | Hanya `workforce` dashboard (read-only) |

> **Catatan**: Menu `adminOnly` hanya terlihat oleh ADMIN. Role lain tidak melihat menu tersebut di sidebar.

---

## Navigasi & Struktur Menu

Menu sidebar admin panel dikelompokkan berdasarkan domain pekerjaan:

```
Dashboard
├── Proyek
│   ├── Proyek & RAB          (/admin/rab)
│   ├── Pengajuan              (/admin/submissions)
│   └── Surat Penawaran        (/admin/quotations)
├── SANTRA
│   ├── Workforce Dashboard    (/admin/workforce)
│   ├── Database Worker        (/admin/workforce/workers)
│   ├── Assessment            (/admin/workforce/assessments)
│   ├── Penugasan             (/admin/workforce/assignments)
│   ├── Execution             (/admin/workforce/executions)
│   ├── Quality Control       (/admin/workforce/qc)
│   ├── Method Statements     (/admin/workforce/method-statements)
│   ├── QC Templates          (/admin/workforce/qc-templates)
│   ├── Lesson Learned        (/admin/workforce/lesson-learned)
│   ├── KPI Performance       (/admin/workforce/kpi)
│   └── Tools & Inventory     (/admin/workforce/tools)
├── Pelaporan
│   ├── Laporan Harian        (/admin/daily-reports)
│   └── Audit Log             (/admin/audit-log)
├── Sistem
│   ├── Pengguna              (/admin/users)         ← Admin only
│   ├── Jabatan & Penanda Tangan (/admin/roles)     ← Admin only
│   └── Keamanan             (/admin/security)
├── Estimasi Biaya
│   ├── AHSP                  (/admin/ahsp)
│   └── Harga Satuan          (/admin/price-items)
├── Situs & Konten
│   ├── Konten Situs          (/admin/site-content)
│   ├── Artikel & Halaman     (/admin/contents)
│   ├── Article Scraper       (/admin/scraper)
│   ├── Pustaka Media         (/admin/media)
│   ├── SEO                   (/admin/seo)
│   ├── Layanan               (/admin/products)
│   └── Kategori              (/admin/categories)
├── Marketing
│   ├── Marketing Dashboard   (/admin/marketing)
│   ├── Campaigns             (/admin/marketing/campaigns)
│   ├── Contacts              (/admin/marketing/contacts)
│   ├── Templates             (/admin/marketing/templates)
│   ├── Offers                (/admin/marketing/offers)
│   ├── Broadcast Lists       (/admin/marketing/broadcast)
│   └── Analytics            (/admin/marketing/analytics)
└── Prospek
    ├── Pesan Masuk           (/admin/inquiries)
    └── Broadcast             (/admin/broadcasts)
```

---

## Konvensi UI

### Komponen UI
| Komponen | Keterangan |
|----------|------------|
| **StatCard** | Card statistik dengan nilai utama, hint, icon, dan tautan ke halaman detail |
| **Panel** | Container dengan header opsional, aksi tambahan, dan body |
| **Badge** | Label status dengan warna: `success` (hijau), `warning` (kuning), `danger` (merah), `neutral` (abu) |
| **ListRow** | Baris tabel/daftar dengan tautan, teks utama, teks sekunder, dan elemen trailing |
| **EmptyState** | Placeholder saat data kosong |
| **ConfirmDialog** | Modal konfirmasi untuk aksi berbahaya (delete) |
| **RichTextEditor** | Editor TipTap untuk konten HTML |
| **ImageUploadField** | Unggah gambar dengan drag-drop |
| **SearchableSelect** | Select dengan pencarian |
| **GpsInput** | Input koordinat GPS dengan validasi |
| **PhotoGallery** | Galeri foto dengan anotasi |

### Konvensi Aksi
- **POST** → form action (Server Action) atau `fetch` POST
- **DELETE** → selalu melalui `ConfirmDialog` dengan konfirmasi
- **Filter** → parameter URL query (`?status=APPROVED&search=gedung`)
- **Pagination** → `?page=1&size=20` (default: page=1, size=20)

### Format Tanggal & Mata Uang
- Tanggal: `DD MMM YYYY` (contoh: `29 Sep 2026`) via `formatDate()`
- Mata uang: `Rp X.XXX.XXX` (contoh: `Rp 125.000.000`) via `formatRupiah()`
- Nomor RAB: font monospace (`font-mono`)

---

## Status Reference

### RAB Status
| Status | Arti | Badge Tone |
|--------|------|------------|
| `DRAFT` | Belum diajukan | neutral |
| `REVIEW` | Sedang direview | warning |
| `APPROVED` | Disetujui | success |
| `REJECTED` | Ditolak | danger |
| `ARCHIVED` | Diarsipkan | neutral |

### Submission Status
| Status | Arti | Badge Tone |
|--------|------|------------|
| `PENDING` | Menunggu | warning |
| `APPROVED` | Disetujui | success |
| `REJECTED` | Ditolak | danger |
| `REVISION_REQUESTED` | Perlu revisi | warning |

### Submission Type
| Type | Arti |
|------|------|
| `BILLING` | Penagihan |
| `SCHEDULE_CHANGE` | Perubahan jadwal |
| `RAB_REVISION` | Revisi RAB |
| `CLAIM` | Klaim/permintaan |

### Inquiry Status
| Status | Arti |
|--------|------|
| `NEW` | Baru masuk (nilai default, bisa diedit) |
| `CONTACTED` | Sudah dihubungi |
| `CLOSED` | Ditutup |

### Content Status
| Status | Arti |
|--------|------|
| `DRAFT` | Simpanan draf |
| `PUBLISHED` | Terpublikasi di situs |
| `ARCHIVED` | Diarsipkan |

### Content Type
| Type | Arti |
|------|------|
| `PAGE` | Halaman (statis) |
| `POST` | Artikel (berita/blog) |

---

## Tips Troubleshooting

### Masalah Umum
1. **403 Unauthorized** → Pastikan login dan role sesuai. Refresh token dengan logout/login ulang.
2. **Form tidak submit** → Cek field required (biasanya ditandai dengan asterik `*`).
3. **Data tidak muncul** → Cek filter URL (`?status=...`, `?search=...`). Gunakan filter "Semua" untuk reset.
4. **Dashboard blank** → Pastikan backend berjalan di port 5000.

### Hard Refresh
Jika perubahan tidak terlihat setelah restart backend:
- **Browser**: `Ctrl + Shift + R` (hard refresh)
- **Vite cache**: Restart `npm run dev:web`

---

---

---

*Untuk detail setiap menu, lihat section masing-masing di bawah.*


---

# 1. Dashboard

**URL**: `/admin`  
**Peran**: Semua (ADMIN, EDITOR, USER)  

---

**URL**: `/admin`  
**Peran**: Semua (ADMIN, EDITOR, USER)  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` — USER mungkin hanya bisa lihat halaman tanpa data

---

## Gambaran Umum

Dashboard adalah halaman utama admin panel yang menampilkan ringkasan seluruh aktivitas sistem. Terdiri dari:

1. **Statistik Utama** (4 card)
2. **Statistik Sekunder** (3 card)
3. **Quick Actions** — pintasan ke fitur sering dipakai
4. **Aktivitas 7 Hari** — chart aktivitas
5. **Perlu Ditindaklanjuti** — pesan masuk terbaru
6. **Pipeline RAB** — grafik + daftar RAB terbaru
7. **Chart** — Status Konten + Konten Terpopuler
8. **Konten Terbaru & Layanan Terbaru**
9. **Aktivitas Terkini** — timeline aktivitas
10. **Notifications** — notifikasi sistem

---

## Statistik Utama

### Card 1: Pesan Baru
| Field | Keterangan |
|-------|------------|
| **Label** | Pesan Baru |
| **Value** | Jumlah inquiry dengan status NEW |
| **Hint** | `dari {totalInquiries} total pesan` |
| **Icon** | Inbox |
| **Tone** | `attention` jika ada pesan baru, `default` jika kosong |
| **Link** | `/admin/inquiries?status=NEW` |
| **Trend** | `{value: 12, direction: "up"}` vs kemarin |

### Card 2: Nilai RAB Disetujui
| Field | Keterangan |
|-------|------------|
| **Label** | Nilai RAB Disetujui |
| **Value** | `Rp {rabApprovedValue}` (hanya RAB APPROVED) |
| **Hint** | `{rabCount} RAB · total Rp {rabTotalValue}` |
| **Icon** | Calculator |
| **Link** | `/admin/rab` |
| **Trend** | `{value: 8, direction: "up"}` vs bulan lalu |

### Card 3: Database Estimasi
| Field | Keterangan |
|-------|------------|
| **Label** | Database Estimasi |
| **Value** | `{ahsp} AHSP` |
| **Hint** | `{priceItems} harga satuan dasar` |
| **Icon** | Layers |
| **Link** | `/admin/ahsp` |

### Card 4: Layanan Aktif
| Field | Keterangan |
|-------|------------|
| **Label** | Layanan Aktif |
| **Value** | `{activeProducts}/{products}` |
| **Icon** | ShoppingBag |
| **Link** | `/admin/products` |
| **Tone** | `attention` jika ada layanan non-aktif |

---

## Statistik Sekunder

| Card | Value | Icon | Link |
|------|-------|------|------|
| Total Konten | `{content}` (dengan hint `{publishedContent} terpublikasi`) | FileText | `/admin/contents` |
| Total Views | `Rp {totalViews}` (format rupiah tanpa mata uang) | Eye | - |
| Pengguna | `{users}` | Activity | `/admin/users` |

---

## Quick Actions

Pintasan dengan 6 tombol aksi cepat:

| Label | Icon | Link | Color |
|-------|------|------|-------|
| RAB Baru | Calculator | `/admin/rab/new` | Desert (primary) |
| Tulis Konten | FileText | `/admin/contents` | Emerald |
| Balas Pesan | MessageSquare | `/admin/inquiries?status=NEW` | Amber |
| Tambah Layanan | ShoppingBag | `/admin/products` | Purple |
| Kirim Broadcast | Send | `/admin/broadcasts` | Teal |
| Pengaturan | Settings | `/admin/security` | Slate |

---

## Perlu Ditindaklanjuti

Panel berisi maksimal 5 inquiry terbaru dengan status NEW. Setiap baris menampilkan:
- **Primary**: Nama pengirim
- **Secondary**: Layanan yang diminta (opsional)
- **Trailing**: Badge "Baru" + tanggal dibuat
- **Link**: Klik navigasi ke `/admin/inquiries?status=NEW`

Jika kosong: *"Tidak ada pesan yang menunggu tindakan."*

---

## Pipeline RAB

### Grafik
- **Tipe**: Bar chart horizontal atau kanban-style
- **Data**: RAB per status (DRAFT, REVIEW, APPROVED, REJECTED, ARCHIVED)
- **Library**: Recharts

### Daftar Terbaru
- Maksimal 3 RAB terbaru dengan:
  - **Primary**: Judul proyek
  - **Secondary**: Nomor RAB
  - **Trailing**: Badge status dengan warna sesuai

---

## Sumber Data

Data diambil dari `getDashboardSummary()` di `src/lib/adminResources.ts`:

```typescript
interface DashboardSummary {
  cards: {
    newInquiries: number;
    totalInquiries: number;
    rabApprovedValue: number;
    rabTotalValue: number;
    rabCount: number;
    ahsp: number;
    priceItems: number;
    activeProducts: number;
    products: number;
    content: number;
    publishedContent: number;
    totalViews: number;
    users: number;
  };
  recentInquiries: Inquiry[];
  rabByStatus: RabStatusCount[];
  recentRabs: Rab[];
  contentByStatus: ContentStatusCount[];
  topContent: ContentView[];
  recentContents: Content[];
  recentProducts: Product[];
}
```

---

## Tips Penggunaan

1. **Prioritas kerja**: Cek bagian "Perlu Ditindaklanjuti" setiap pagi
2. **Monitoring RAB**: Panel Pipeline RAB menunjukkan distribusi status semua proyek
3. **Quick Actions**: Gunakan pintasan untuk navigasi cepat ke fitur sering dipakai
4. **Notifikasi**: Badge merah di menu sidebar "Pesan Masuk" menunjukkan jumlah pesan baru

---

## API Endpoint

- `GET /api/dashboard/summary` → Mengambil semua data ringkasan

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./README.md) | [Menu Berikutnya](./02-rab.md)*


---

# 2. Proyek & RAB

**URL**: `/admin/rab`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/rab`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu **Proyek & RAB** adalah halaman utama untuk mengelola semua proyek konstruksi dan dokumen RAB (Rencana Anggaran Biaya). RAB adalah dokumen estimasi biaya yang dibuat per proyek.

---

## Daftar RAB

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nomor** | Nomor RAB (font monospace), contoh: `AWA-2025-001` |
| **Nama Pekerjaan** | Judul proyek + lokasi |
| **Pemilik** | Nama klien/pemberi tugas |
| **Status** | Badge status: DRAFT, REVIEW, APPROVED, REJECTED, ARCHIVED |
| **Nilai Total** | Total RAB dalam format Rp (dari item dengan harga) |
| **Tanggal** | Tanggal dibuat + nama pembuat |
| **Aksi** | Tombol: Lihat dokumen (icon Eye) + Hapus (icon Trash) |

### Filter & Pencarian

| Elemen | Keterangan |
|--------|------------|
| **Search** | Input teks: cari berdasarkan nomor, judul, atau pemilik |
| **Status Filter** | Tombol grup: Semua, Draf, Review, Disetujui, Ditolak, Diarsipkan |

### Aksi

| Aksi | Lokasi | Keterangan |
|------|--------|------------|
| **Bandingkan Kurva S** | Header, kanan | Navigasi ke `/admin/rab/multi-schedule` |
| **Import Excel** | Header, kanan | Navigasi ke `/admin/rab/import` |
| **RAB Baru** | Header, kanan | Navigasi ke `/admin/rab/new` |

### Pagination
- Default: page=1, size=20
- Navigasi: Previous, Next + nomor halaman

---

## RAB Detail

**URL**: `/admin/rab/[id]`  
**Peran**: ADMIN, EDITOR

Setiap RAB memiliki sub-menu/tab navigasi:

| Tab | URL | Keterangan |
|-----|-----|------------|
| **Overview** | `/admin/rab/[id]/overview` | Ringkasan RAB + metadata |
| **Schedule** | `/admin/rab/[id]/schedule` | Jadwal proyek (Kurva S) |
| **Takeoff** | `/admin/rab/[id]/takeoff` | Volume/quantity takeoff |
| **Billings** | `/admin/rab/[id]/billings` | Penagihan |
| **Daily Reports** | `/admin/rab/[id]/daily-reports` | Laporan harian proyek |
| **Letters** | `/admin/rab/[id]/letters` | Surat-surat proyek |
| **Logbook** | `/admin/rab/[id]/logbook` | Buku harian |
| **Memos** | `/admin/rab/[id]/memos` | Memo internal |
| **Reports** | `/admin/rab/[id]/reports` | Laporan proyek |
| **Submissions** | `/admin/rab/[id]/submissions` | Pengajuan/permintaan |

### Project Header
Setiap halaman detail RAB menampilkan header dengan:
- Judul proyek
- Nomor RAB
- Badge status
- Tombol Print
- Tombol Edit (jika role sesuai)

---

## Membuat RAB Baru

**URL**: `/admin/rab/new`  
**Peran**: ADMIN, EDITOR

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nomor RAB** | Ya | Auto-generated: `{PREFIX}-{YEAR}-{SEQUENCE}` atau input manual |
| **Nama Proyek** | Ya | Judul proyek (required) |
| **Nama Klien** | Tidak | Nama pemberi tugas/pemilik |
| **Lokasi** | Tidak | Alamat lokasi proyek |
| **Tanggal Mulai** | Ya | Tanggal mulai jadwal proyek |
| **Tanggal Selesai** | Tidak | Tanggal selesai (auto-kalkulasi dari schedule) |
| **Deskripsi** | Tidak | Catatan tambahan |
| **Status** | Ya | Default: DRAFT |

### Form Sections (RabEditor)

Setelah header disimpan, bisa menambah:

1. **Items** — Item pekerjaan dengan:
   - Section (kelompok pekerjaan, contoh: "I. PEKERJAAN PERSIAPAN")
   - Item (uraian pekerjaan)
   - Volume (jumlah)
   - Satuan (m2, m3, kg, dll)
   - Harga Satuan
   - Jumlah (auto: volume × harga)

2. **Schedule Items** — Jadwal dengan:
   - Nama komponen
   - Bobot (%)
   - Tanggal mulai (offset dari tanggal mulai proyek)
   - Durasi (hari)

3. **Signatories** — Penanda tangan:
   - Pilih dari daftar penanda tangan
   - Tanda tangan dengan role (Pemberi Tugas, Direksi, dll)

### Aksi Form

| Aksi | Keterangan |
|------|------------|
| **Simpan** | Simpan sebagai DRAFT |
| **Ajukan Review** | Kirim untuk direview (status → REVIEW) |
| **Export PDF** | Download RAB sebagai PDF |

---

## Workflow RAB

```
┌─────────┐    Simpan     ┌─────────┐   Submit   ┌─────────┐
│  DRAFT  │──────────────▶│  DRAFT  │───────────▶│ REVIEW  │
└─────────┘               └─────────┘            └─────────┘
                              ▲                       │
                              │                       ▼
                              │                  ┌─────────┐
                              └──────────────────│REJECTED │
                                                 └─────────┘
                                                       │
                                                       ▼
                                                  ┌──────────┐
                                                  │ APPROVED │
                                                  └──────────┘
                                                       │
                                                       ▼
                                                  ┌───────────┐
                                                  │ ARCHIVED  │
                                                  └───────────┘
```

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/rab` | Daftar RAB dengan pagination + filter |
| GET | `/api/rab/:id` | Detail RAB |
| POST | `/api/rab` | Buat RAB baru |
| PUT | `/api/rab/:id` | Update RAB |
| DELETE | `/api/rab/:id` | Hapus RAB |
| GET | `/api/rab/:id/schedule` | Schedule RAB |
| POST | `/api/rab/:id/schedule` | Tambah schedule item |
| GET | `/api/rab/:id/takeoff` | Takeoff items |

---

## Troubleshooting

1. **"Nomor RAB sudah ada"** → Gunakan nomor unik atau biarkan auto-generated
2. **Schedule tidak tampil** → Pastikan tanggal mulai sudah diisi
3. **Nilai total Rp 0** → Pastikan semua item memiliki harga satuan > 0
4. **Tidak bisa delete** → Cek apakah ada submissions terkait

---

## Tips

1. **Import Excel** → Gunakan `/admin/rab/import` untuk import dari file Excel yang sudah ada
2. **Bandingkan 2+ RAB** → Gunakan `/admin/rab/multi-schedule` untuk melihat kurva S beberapa proyek
3. **Auto-save** → Draft otomatis tersimpan saat mengedit
4. **Print** → Gunakan tombol Print di header detail untuk export PDF

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./01-dashboard.md) | [Menu Berikutnya](./03-import-rab.md)*


---

# 3. Import RAB dari Excel

**URL**: `/admin/rab/import`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/rab/import`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu Import RAB memungkinkan import data RAB dari file Excel (.xlsx) ke dalam sistem. Ini mempercepat pembuatan RAB karena tidak perlu input manual satu per satu.

---

## Alur Kerja Import

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  STEP 1      │     │  STEP 2       │     │  STEP 3      │
│  Upload      │ ──▶ │  Preview &    │ ──▶ │  Success     │
│  File Excel  │     │  Form Input   │     │  Confirmation│
└──────────────┘     └──────────────┘     └──────────────┘
```

---

## Step 1: Upload File

### Aksi
- **Download Template** → Download file template Excel kosong
- **Pilih File** → Upload file Excel (.xlsx) yang akan diimport

### Format File yang Didukung

Format import Excel yang didukung:

| File | Sheet | Struktur |
|------|-------|----------|
| RAB Rumah THE AWA 2-2.xlsx | `BQ L7` | Roman sections (I–XVII), item per baris |
| RAB STR-ARS Pondok Indah RAP | `rekap` + 9 work sheets | Header rekap + detail per sheet |

### Validasi Step 1
File harus:
- Format: `.xlsx`
- Terdapat data di sheet yang dikenali
- Kolom yang diperlukan tersedia

---

## Step 2: Preview & Form Input

### Preview Table

Setelah file diparse, ditampilkan preview dengan statistik:

| Item | Keterangan |
|------|------------|
| **Jumlah Section** | Berapa kelompok pekerjaan (misal: "I. PEKERJAAN PERSIAPAN") |
| **Jumlah Item** | Total item pekerjaan |
| **Nilai Total** | Total RAB dari semua item |
| **Total Bobot** | Total % bobot schedule |

### Errors & Warnings

Jika ada masalah dengan data, ditampilkan daftar:

| Tipe | Warna | Arti |
|------|-------|------|
| **Error** | Merah | Data wajib diperbaiki sebelum import |
| **Warning** | Kuning | Data boleh-import tapi perlu perhatian |

Contoh error:
- Volume = 0 tapi harga > 0
- Kolom numerik terkontaminasi teks ("By Owner")
- Section tanpa item

### Form Input

Setelah preview, perlu isi form:

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nomor RAB** | Ya | Nomor unik, contoh: `AWA-2025-001` |
| **Nama Proyek** | Ya | Judul proyek |
| **Nama Klien** | Tidak | Nama pemberi tugas |
| **Lokasi** | Tidak | Alamat lokasi |
| **Tanggal Mulai** | Ya | Tanggal mulai jadwal proyek |
| **Hari Libur** | Tidak | Array hari libur (default: [0] = Minggu) |

---

## Format Payload Import

Data yang di-submit ke backend mengikuti schema:

```json
{
  "number": "AWA-2025-001",
  "title": "Proyek Gedung A",
  "clientName": "PT XYZ",
  "location": "Jakarta",
  "scheduleStart": "2025-01-01",
  "restDays": [0],
  "sections": [
    {
      "name": "I. PEKERJAAN PERSIAPAN",
      "items": [
        {
          "description": "1. Uitzet / Bowplank",
          "unit": "m1",
          "volume": 128,
          "unitPrice": 23000,
          "amount": 2944000,
          "startOffsetDays": 0,
          "durationDays": 30
        }
      ]
    }
  ]
}
```

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/rab/import-template` | Download template Excel kosong |
| POST | `/api/rab/import-preview` | Parse + validasi file (multipart upload) |
| POST | `/api/rab/import-confirm` | Eksekusi import dengan payload yang sudah divalidasi |

### Contoh Request

**Preview:**
```
POST /api/rab/import-preview
Content-Type: multipart/form-data

file: <excel file>
```

**Confirm:**
```
POST /api/rab/import-confirm
Content-Type: application/json

{
  "number": "AWA-2025-001",
  "title": "Proyek Gedung A",
  ...
}
```

---

## Format Kolom Excel

### RAB Rumah THE AWA (BQ L7)

| Kolom | Index | Isi |
|-------|-------|-----|
| A | 0 | Nomor item |
| D | 3 | Unit / Sub Total |
| E | 4 | Satuan |
| F | 5 | Volume |
| G | 6 | Harga Satuan |
| H | 7 | Jumlah Grup |
| N | 13 | Harga Type 53 |
| O | 14 | Jumlah Type 53 |

### RAB STR-ARS Pondok Indah

| Kolom | Index | Isi |
|-------|-------|-----|
| A | 0 | No |
| B | 1 | Uraian |
| E | 4 | Satuan |
| T | 19 | Volume |
| U | 20 | Harga Satuan |
| W | 22 | Jumlah |

---

## Tips & Best Practice

1. **Gunakan template** → Download template dulu untuk memastikan format kolom benar
2. **Bersihkan data** → Hapus baris formula/Sub Total sebelum import
3. **Cek preview** → Selalu cek errors/warnings sebelum konfirmasi
4. **Validasi angka** → Pastikan semua kolom numerik tidak terkontaminasi teks
5. **Volume = 0** → Item dengan volume 0 akan diskip

---

## Troubleshooting

| Masalah | Solusi |
|---------|--------|
| "File tidak dikenali" | Pastikan format sesuai dengan template |
| "Kolom tidak ditemukan" | Cek header kolom di sheet yang benar |
| "Jumlah item 0" | Pastikan sheet dan range data benar |
| "Tanggal invalid" | Format tanggal: DD/MM/YY atau YYYY-MM-DD |
| Import gagal | Cek console backend untuk error detail |

---

## Known Issues

1. **Window location di success step** → Step 3 menggunakan `window.location` untuk redirect, tidak menggunakan Next.js router
2. **Formula rows** → Baris dengan formula Excel mungkin tidak terbaca (gunakan `data_only=True`)
3. **"#VALUE!" cells** → Sel dengan error formula akan diskip

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./02-rab.md) | [Menu Berikutnya](./04-multi-schedule.md)*


---

# 4. Perbandingan Kurva S

**URL**: `/admin/rab/multi-schedule`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/rab/multi-schedule`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu ini memungkinkan perbandingan jadwal (Kurva S) dari 2 atau lebih proyek RAB secara bersamaan. Berguna untuk:
- Membandingkan progress beberapa proyek
- Analisis overlap jadwal
- Planning resource alocation

---

## Fitur

### Multi-Select Proyek

| Elemen | Keterangan |
|--------|------------|
| **Dropdown/Checklist** | Pilih proyek RAB yang akan dibanding |
| **Minimum** | Pilih minimal 2 proyek |
| **Maximum** | Tidak terbatas (disarankan max 5 untuk keterbacaan) |

### Kurva S Comparison Chart

Grafik yang menampilkan:
- **Sumbu X**: Waktu (minggu/bulan)
- **Sumbu Y**: Bobot kumulatif (%)
- **Multiple lines**: Satu garis per proyek

### Tabel Ringkasan

| Kolom | Keterangan |
|-------|------------|
| **Proyek** | Nama + nomor RAB |
| **Tanggal Mulai** | Tanggal mulai schedule |
| **Tanggal Selesai** | Tanggal selesai schedule |
| **Durasi** | Total hari pelaksanaan |
| **Bobot Total** | Total % bobot |
| **Status** | Status RAB |

---

## Alur Kerja

1. **Pilih Proyek** → Checklist proyek yang akan dibanding
2. **Lihat Grafik** → Kurva S ditampilkan per proyek
3. **Analisis** → Bandingkan overlap dan progress

---

## API Endpoint

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/rab?status=APPROVED,DRAFT,REVIEW` | Daftar RAB untuk selector |
| GET | `/api/rab/:id/schedule` | Schedule detail per RAB |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./03-import-rab.md) | [Menu Berikutnya](./05-quotations.md)*


---

# 5. Surat Penawaran

**URL**: `/admin/quotations`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/quotations`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk membuat dan mengelola Surat Penawaran harga ke klien. Setiap quotation berisi detail harga, terms, dan penanda tangan.

---

## Daftar Surat Penawaran

### Tampilan Tabel (QuotationBoard)

| Kolom | Keterangan |
|-------|------------|
| **Nomor** | Nomor quotation (font monospace) |
| **Untuk** | Nama klien/pemberi tugas |
| **Perihal** | Judul/subjek penawaran |
| **Tanggal** | Tanggal quotation dibuat |
| **Berlaku Until** | Tanggal berakhirnya penawaran |
| **Nilai** | Total nilai penawaran (Rp) |
| **Status** | Status: DRAFT, SENT, APPROVED, REJECTED, EXPIRED |
| **Aksi** | View, Edit, Duplicate, Delete |

### Filter & Pencarian

| Elemen | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan nomor, klien, atau hal |
| **Status Filter** | Filter berdasarkan status |

---

## Membuat Surat Penawaran Baru

**URL**: `/admin/quotations/new`  
**Peran**: ADMIN, EDITOR

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nomor Quotation** | Ya | Auto-generated atau input manual |
| **Untuk** | Ya | Nama klien/pemberi tugas |
| **Alamat** | Tidak | Alamat klien |
| **Perihal** | Ya | Subjek penawaran |
| **Tanggal** | Ya | Tanggal quotation |
| **Berlaku Until** | Ya | Tanggal kadaluarsa |
| **Catatan** | Tidak | Catatan tambahan |

### Item Penawaran

Tabel item dengan:

| Kolom | Required | Keterangan |
|-------|----------|------------|
| **No** | Auto | Nomor urut |
| **Uraian** | Ya | Deskripsi item |
| **Qty** | Ya | Kuantitas |
| **Satuan** | Ya | Satuan (pcs, m2, dll) |
| **Harga Satuan** | Ya | Harga per unit |
| **Jumlah** | Auto | Qty × Harga Satuan |

**Aksi**: Tambah baris, Hapus baris

### Term & Conditions

| Field | Keterangan |
|-------|------------|
| **Payment Terms** | Contoh: "DP 30%,剩下 70%" |
| **Validitas** | Contoh: "Penawaran berlaku 30 hari" |
| **Pengiriman** | Contoh: "Pengiriman 14 hari kerja" |
| **Garansi** | Contoh: "Garansi 6 bulan" |

### Penanda Tangan

Pilih penanda tangan dari daftar yang tersedia:
- **Nama**: Nama lengkap
- **Jabatan**: Jabatan (Direksi Utama, Manajer Proyek, dll)
- **Tanda Tangan**: Upload gambar tanda tangan (opsional)

---

## Detail & Edit Quotation

**URL**: `/admin/quotations/[id]`  
**Peran**: ADMIN, EDITOR

Sama dengan form create, dengan data yang sudah terisi.

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Simpan** | Simpan sebagai DRAFT |
| **Kirim** | Kirim quotation ke klien (status → SENT) |
| **Print** | Export sebagai PDF |
| **Duplicate** | Buat salinan quotation baru |

---

## Status Quotation

| Status | Arti | Badge Tone |
|--------|------|------------|
| `DRAFT` | Belum dikirim | neutral |
| `SENT` | Sudah dikirim | warning |
| `APPROVED` | Disetujui klien | success |
| `REJECTED` | Ditolak klien | danger |
| `EXPIRED` | Kadaluarsa | danger |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/quotations` | Daftar quotation |
| GET | `/api/quotations/:id` | Detail quotation |
| POST | `/api/quotations` | Buat quotation baru |
| PUT | `/api/quotations/:id` | Update quotation |
| DELETE | `/api/quotations/:id` | Hapus quotation |
| GET | `/api/signatories` | Daftar penanda tangan |

---

## Tips

1. **Template** → Gunakan quotation existing dan klik "Duplicate" untuk bikin baru dengan data mirip
2. **Auto-numbering** → Sistem auto-generate nomor: `QT-{YEAR}-{SEQUENCE}`
3. **Print** → Quotation siap print dengan layout yang sudah diformat
4. **Expired check** → Quotation expired tidak bisa di-sent

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./04-multi-schedule.md) | [Menu Berikutnya](./06-submissions.md)*


---

# 6. Pengajuan

**URL**: `/admin/submissions`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/submissions`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu **Pengajuan** adalah inbox lintas-proyek yang menampilkan semua pengajuan/permintaan dari berbagai RAB. Berbeda dengan submissions per-proyek (`/admin/rab/[id]/submissions`), halaman ini aggregates semua pengajuan.

---

## Daftar Pengajuan

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nomor** | Nomor submission (font monospace) |
| **Proyek** | Judul + nomor RAB asal |
| **Jenis** | Tipe pengajuan |
| **Pemohon** | Nama yang mengajukan |
| **Tanggal** | Tanggal dibuat |
| **Status** | Badge: PENDING, APPROVED, REJECTED, REVISION_REQUESTED |
| **Nilai** | Jumlah nominal (jika applicable) |
| **Aksi** | View, Approve/Reject, Delete |

### Filter & Pencarian

| Elemen | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan nomor, proyek, atau pemohon |
| **Status Filter** | Semua, Pending, Disetujui, Ditolak, Revisi |
| **Type Filter** | Semua, BILLING, SCHEDULE_CHANGE, RAB_REVISION, CLAIM |

---

## Tipe Pengajuan

| Type | Arti | Keterangan |
|------|------|------------|
| `BILLING` | Penagihan | Permintaan pembayaran dari klien |
| `SCHEDULE_CHANGE` | Perubahan Jadwal | Revisi jadwal proyek |
| `RAB_REVISION` | Revisi RAB | Perubahan estimasi biaya |
| `CLAIM` | Klaim | Klaim dari pihak ketiga |

---

## Status Workflow

```
PENDING ──────────────────────────▶ APPROVED
   │                                    ▲
   │ (revisi)                           │
   ▼                                    │
REVISION_REQUESTED ────────────────────│
   │                                    │
   └──────── REJECTED ◀─────────────────┘
```

---

## Manajemen per Proyek

Pengajuan juga bisa dikelola per proyek melalui:
- `/admin/rab/[id]/submissions`

Halaman ini adalah aggregated view untuk review lintas-proyek.

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/submissions` | Daftar submission (cross-project) |
| GET | `/api/submissions/:id` | Detail submission |
| POST | `/api/submissions` | Buat submission baru |
| PUT | `/api/submissions/:id` | Update submission |
| PUT | `/api/submissions/:id/status` | Update status (approve/reject) |
| DELETE | `/api/submissions/:id` | Hapus submission |

---

## Tips

1. **Daily review** → Cek halaman ini setiap hari untuk menindaklanjuti pengajuan
2. **Filter by status** → Gunakan "Pending" untuk fokus pada yang perlu ditindaklanjuti
3. **Cross-project view** → Lihat semua pengajuan di satu halaman untuk prioritas kerja

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./05-quotations.md) | [Menu Berikutnya](./07-workforce.md)*


---

# 7. Workforce Dashboard

**URL**: `/admin/workforce`  
**Peran**: Semua (ADMIN, EDITOR, USER)  

---

**URL**: `/admin/workforce`  
**Peran**: Semua (ADMIN, EDITOR, USER)  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Workforce Dashboard adalah hub pusat untuk mengelola tenaga kerja (SANTRA - Santri/Tenaga Konstruksi). Menu ini menampilkan statistik agregat dan navigasi ke semua sub-modul workforce.

---

## Statistik Dashboard

### Statistik Utama

| Card | Value | Keterangan |
|------|-------|------------|
| **Total Workers** | `{total}` | Jumlah worker dalam database |
| **Available** | `{available}` | Worker yang sedang tidak ditugaskan |
| **On Assignment** | `{onAssignment}` | Worker yang sedang ditugaskan |
| **Total Tools** | `{tools}` | Jumlah alat dalam inventory |

### Breakdown Workers

| Kategori | Keterangan |
|----------|------------|
| **Active** | Worker dengan status aktif |
| **Inactive** | Worker yang tidak aktif |
| **By Role** | Distribusi berdasarkan jabatan |

---

## Navigasi Sub-Modul

Dashboard menyediakan tautan ke sub-modul:

| Modul | URL | Keterangan |
|-------|-----|------------|
| **Database Worker** | `/admin/workforce/workers` | Master data worker |
| **Assessment** | `/admin/workforce/assessments` | Penilaian skill & kompeteni |
| **Assignments** | `/admin/workforce/assignments` | Penugasan ke proyek |
| **Executions** | `/admin/workforce/executions` | Dokumentasi harian |
| **Quality Control** | `/admin/workforce/qc` | Inspeksi & QC |
| **Method Statements** | `/admin/workforce/method-statements` | Dokumen metode kerja |
| **QC Templates** | `/admin/workforce/qc-templates` | Template inspeksi |
| **Lesson Learned** | `/admin/workforce/lesson-learned` | Dokumentasi pembelajaran |
| **KPI Performance** | `/admin/workforce/kpi` | Tracking KPI |
| **Tools & Inventory** | `/admin/workforce/tools` | Manajemen alat |

---

## Quick Actions

| Aksi | Lokasi | Keterangan |
|------|--------|------------|
| **Tambah Worker** | Button | Navigasi ke `/admin/workforce/workers/new` |
| **Buat Assessment** | Button | Navigasi ke `/admin/workforce/assessments/new` |
| **Penugasan Baru** | Button | Navigasi ke `/admin/workforce/assignments/new` |
| **Buat Laporan** | Button | Navigasi ke `/admin/workforce/executions/new` |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/workforce/stats` | Statistik workforce |
| GET | `/api/workers` | Daftar worker |
| GET | `/api/assignments` | Statistik assignment |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./06-submissions.md) | [Menu Berikutnya](./08-workers.md)*


---

# 8. Database Worker

**URL**: `/admin/workforce/workers`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/workers`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola database master tenaga kerja (workers). Setiap worker memiliki data pribadi, skill, dan history penugasan.

---

## Daftar Worker

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama lengkap worker |
| **NIK** | Nomor Induk Kependudukan |
| **Jabatan** | Jabatan (Site Manager, Tukang Batu, dll) |
| **Kontak** | Nomor telepon |
| **Status** | Aktif / Non-aktif |
| **Tanggal Bergabung** | Tanggal mulai bekerja |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Elemen | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan nama atau NIK |
| **Status Filter** | Aktif, Non-aktif |
| **Role Filter** | Filter berdasarkan jabatan |

---

## Form Tambah/Edit Worker

**URL**: `/admin/workforce/workers/new` atau `/admin/workforce/workers/[id]/edit`

### Data Pribadi

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama Lengkap** | Ya | Nama sesuai KTP |
| **NIK** | Ya | 16 digit NIK (validasi angka) |
| **Tempat Lahir** | Tidak | Kota lahir |
| **Tanggal Lahir** | Tidak | Tanggal lahir |
| **Jenis Kelamin** | Tidak | Laki-laki / Perempuan |
| **Alamat** | Tidak | Alamat lengkap |
| **Kontak** | Tidak | Nomor telepon |

### Data Kepegawaian

| Field | Required | Keterangan |
|-------|----------|------------|
| **Jabatan** | Ya | Pilih dari daftar jabatan |
| **Status** | Ya | Aktif / Non-aktif |
| **Tanggal Bergabung** | Tidak | Tanggal mulai kerja |
| **照片** | Tidak | Upload foto worker |

### Skill & Kompetensi

| Field | Keterangan |
|-------|------------|
| **Keahlian** | Skill khusus (multi-select) |
| **Sertifikasi** | Sertifikat yang dimiliki |
| **Level** | Beginner / Intermediate / Advanced |

---

## Detail Worker

**URL**: `/admin/workforce/workers/[id]`

### Tab/Section

1. **Data Diri** — Informasi pribadi
2. **Penugasan** — Riwayat penugasan
3. **Assessment** — Hasil penilaian
4. **Dokumentasi** — Foto, Sertifikat
5. **QC Record** — Catatan QC

---

## Jabatan Worker (ProjectRole)

Daftar jabatan yang tersedia:

| Role | Arti |
|------|------|
| `DIREKTUR_UTAMA` | Direktur Utama |
| `DIREKTUR` | Direktur |
| `MANAGER_PROYEK` | Manajer Proyek |
| `SITE_MANAGER` | Site Manager |
| `PIMPINAN_PROYEK` | Pimpinan Proyek |
| `KEPALA_TUKANG` | Kepala Tukang |
| `TUKANG_BATU` | Tukang Batu |
| `TUKANG_KAYU` | Tukang Kayu |
| `TUKANG_BESI` | Tukang Besi |
| `OPERATOR` | Operator Alat |
| `MANDOR` | Mandor |
| `PEKERJA` | Pekerja |
| `STAF` | Staf Administrasi |
| `LAINNYA` | Lainnya |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/workers` | Daftar worker |
| GET | `/api/workers/:id` | Detail worker |
| POST | `/api/workers` | Tambah worker |
| PUT | `/api/workers/:id` | Update worker |
| DELETE | `/api/workers/:id` | Hapus worker |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./07-workforce.md) | [Menu Berikutnya](./09-assessments.md)*


---

# 9. Assessment

**URL**: `/admin/workforce/assessments`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/assessments`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mencatat dan mengelola penilaian (assessment) terhadap worker. Assessment mencakup skill assessment, evaluasi performa, dan kompetensi worker.

---

## Daftar Assessment

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **ID** | Nomor assessment |
| **Worker** | Nama worker yang dinilai |
| **Jenis** | Tipe assessment |
| **Tanggal** | Tanggal assessment |
| **Penilai** | Nama penilai |
| **Skor** | Nilai/rating |
| **Status** | DRAFT, COMPLETED |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Elemen | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan worker atau ID |
| **Date Range** | Filter berdasarkan tanggal |
| **Type Filter** | Filter berdasarkan jenis assessment |

---

## Membuat Assessment Baru

**URL**: `/admin/workforce/assessments/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Worker** | Ya | Pilih worker dari dropdown |
| **Jenis Assessment** | Ya | Pilih jenis (Skill, Safety, Quality, dll) |
| **Tanggal** | Ya | Tanggal assessment |
| **Penilai** | Ya | Nama penilai |
| **Skor** | Ya | Nilai numeric (0-100 atau skala lain) |

### Detail Assessment Items

Assessment bisa terdiri dari multiple items/kategori:

| Item | Bobot | Skor |
|------|-------|------|
| Safety Compliance | 20% | 85 |
| Quality of Work | 30% | 90 |
| Productivity | 25% | 80 |
| Teamwork | 15% | 95 |
| Communication | 10% | 88 |

**Total Score**: Di-kalkulasi dari weighted average

### Catatan

| Field | Keterangan |
|-------|------------|
| **Kekuatan** | Hal positif yang perlu dipertahankan |
| **Kelemahan** | Area yang perlu diperbaiki |
| **Rekomendasi** | Saran pengembangan |

---

## Detail Assessment

**URL**: `/admin/workforce/assessments/[id]`

Tampilan read-only dengan semua detail assessment termasuk:
- Worker info
- Detail items
- Notes
- History perubahan

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Edit** | Ubah assessment (jika status DRAFT) |
| **Finalize** | Selesaikan assessment (DRAFT → COMPLETED) |
| **Delete** | Hapus assessment |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/assessments` | Daftar assessment |
| GET | `/api/assessments/:id` | Detail assessment |
| POST | `/api/assessments` | Buat assessment baru |
| PUT | `/api/assessments/:id` | Update assessment |
| DELETE | `/api/assessments/:id` | Hapus assessment |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./08-workers.md) | [Menu Berikutnya](./10-assignments.md)*


---

# 10. Penugasan (Assignments)

**URL**: `/admin/workforce/assignments`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/assignments`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk membuat dan mengelola penugasan worker ke proyek. Menggunakan **kanban board** untuk visualisasi status penugasan.

---

## Kanban Board

### Kolom Status

| Kolom | Keterangan | Card Color |
|-------|------------|------------|
| **Available** | Worker yang siap ditugaskan | Default/Neutral |
| **Assigned** | Sudah ditugaskan, belum mulai | Blue |
| **In Progress** | Sedang berjalan | Yellow/Warning |
| **Completed** | Selesai | Green/Success |

### Assignment Card

Setiap kartu menampilkan:

| Field | Keterangan |
|-------|------------|
| **Worker** | Nama + foto worker |
| **Proyek** | Judul proyek penugasan |
| **Role** | Jabatan di proyek |
| **Periode** | Tanggal mulai - selesai |
| **Progress** | Progress bar (%) |
| **Status** | Badge status |

---

## Filter

| Filter | Keterangan |
|--------|------------|
| **Proyek** | Filter berdasarkan RAB/proyek |
| **Worker** | Filter berdasarkan worker |
| **Status** | Filter berdasarkan status |
| **Date Range** | Filter berdasarkan periode |

---

## Membuat Assignment Baru

**URL**: `/admin/workforce/assignments/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Worker** | Ya | Pilih worker |
| **Proyek (RAB)** | Ya | Pilih proyek RAB |
| **Role/Jabatan** | Ya | Jabatan di proyek |
| **Tanggal Mulai** | Ya | Tanggal mulai penugasan |
| **Tanggal Selesai** | Ya | Tanggal selesai penugasan |
| **Deskripsi** | Tidak | Detail tugas |
| **Target Output** | Tidak | Target yang harus dicapai |

### Resource Assignment

Jika penugasan memerlukan resources:

| Field | Keterangan |
|-------|------------|
| **Alat** | Alat yang diperlukan (dari inventory) |
| **Kendaraan** | Kendaraan jika diperlukan |
| **Material** | Material jika diperlukan |

---

## Edit Assignment

**URL**: `/admin/workforce/assignments/[id]/edit`

### Update Progress

| Field | Keterangan |
|-------|------------|
| **Progress %** | Update progress (0-100) |
| **Status** | Ubah status penugasan |
| **Catatan** | Update catatan progress |

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Simpan** | Simpan perubahan |
| **Mulai** | Set status ke In Progress |
| **Selesaikan** | Set status ke Completed |
| **Batal** | Cancel assignment |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/assignments` | Daftar assignment (support kanban) |
| GET | `/api/assignments/:id` | Detail assignment |
| POST | `/api/assignments` | Buat assignment baru |
| PUT | `/api/assignments/:id` | Update assignment |
| DELETE | `/api/assignments/:id` | Hapus assignment |
| PUT | `/api/assignments/:id/status` | Update status |

---

## Known Issues

1. **Pagination hardcoded** → Default ke page 1, size 20
2. **Error swallowed** → Error pada fetch tidak ditampilkan secara eksplisit

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./09-assessments.md) | [Menu Berikutnya](./11-executions.md)*


---

# 11. Execution & Dokumentasi

**URL**: `/admin/workforce/executions`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/executions`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mendokumentasikan pelaksanaan pekerjaan harian. Execution record mencakup progress, foto, GPS location, dan catatan harian.

---

## Daftar Execution

### Tampilan Tabel / Board

| Kolom | Keterangan |
|-------|------------|
| **Tanggal** | Tanggal pelaksanaan |
| **Proyek** | Nama proyek RAB |
| **Worker** | Worker yang melaksanakan |
| **Assignment** | Penugasan terkait |
| **Progress** | % progress saat itu |
| **Status** | DRAFT, SUBMITTED, APPROVED |
| **Foto** | Thumbnail foto dokumentasi |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Tanggal** | Range tanggal |
| **Proyek** | Filter berdasarkan RAB |
| **Worker** | Filter berdasarkan worker |
| **Status** | Filter berdasarkan status |

---

## Membuat Execution Baru

**URL**: `/admin/workforce/executions/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Tanggal** | Ya | Tanggal pelaksanaan |
| **Assignment** | Ya | Pilih penugasan |
| **Proyek** | Auto | Terisi otomatis dari assignment |
| **Worker** | Auto | Worker dari assignment |
| **Deskripsi** | Ya | Uraian pekerjaan hari itu |

### Progress Update

| Field | Required | Keterangan |
|-------|----------|------------|
| **Progress %** | Ya | Progress saat ini (0-100) |
| **Target Hari Ini** | Tidak | Target yang ingin dicapai |
| **Realisasi** | Tidak | Actual yang tercapai |

### Dokumentasi Foto

| Elemen | Keterangan |
|--------|------------|
| **Upload Foto** | Multiple foto (drag-drop atau browse) |
| **Caption** | Deskripsi tiap foto |
| **Annotasi** | Tandai area penting di foto |

### GPS Location

| Field | Keterangan |
|-------|------------|
| **Latitude** | Koordinat latitude |
| **Longitude** | Koordinat longitude |
| **Accuracy** | Akurasi GPS (meter) |

> **Catatan**: Fitur GPS memerlukan device dengan GPS dan permission browser.

---

## Detail Execution

**URL**: `/admin/workforce/executions/[id]`

### Informasi

- Tanggal dan waktu
- Worker yang melaksanakan
- Proyek dan assignment
- Progress saat itu

### Dokumentasi

- Gallery foto dengan caption
- GPS coordinates (jika ada)
- Peta lokasi (jika ada)

### Catatan

- Deskripsi pekerjaan
- Catatan dari site manager
- Issue/kendala yang ditemukan

---

## Edit Execution

**URL**: `/admin/workforce/executions/[id]/edit`

Sama dengan form create, dengan data pre-filled.

### Restriksi
- Mungkin tidak bisa edit jika status sudah APPROVED
- Edit mungkin terbatas hanya oleh admin atau site manager

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/executions` | Daftar execution |
| GET | `/api/executions/:id` | Detail execution |
| POST | `/api/executions` | Buat execution baru |
| PUT | `/api/executions/:id` | Update execution |
| DELETE | `/api/executions/:id` | Hapus execution |

---

## GPS Input Component

Komponen `GpsInput` digunakan untuk input koordinat:

```
┌─────────────────────────────────┐
│ 📍 Lokasi GPS                  │
├─────────────────────────────────┤
│ Latitude:  [-6.2087634      ]  │
│ Longitude: [106.845599       ]  │
│                                 │
│ [📍 Deteksi Otomatis]           │
│ Status: ● Akurat (±5m)        │
└─────────────────────────────────┘
```

Fitur:
- Input manual latitude/longitude
- Tombol "Deteksi Otomatis" untuk auto-detect via browser Geolocation API
- Validasi format koordinat
- Tampilan akurasi GPS

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./10-assignments.md) | [Menu Berikutnya](./12-qc.md)*


---

# 12. Quality Control (QC)

**URL**: `/admin/workforce/qc`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/qc`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu Quality Control untuk mencatat inspeksi dan kontrol kualitas di proyek. QC record mencakup checklist inspeksi, foto kondisi, dan finding/komplain.

---

## Daftar QC

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **ID** | Nomor QC record |
| **Proyek** | Nama proyek |
| **Tanggal** | Tanggal inspeksi |
| **Inspektor** | Nama inspektor |
| **Template** | Template QC yang digunakan |
| **Result** | PASS / FAIL / NEED_REVIEW |
| **Finding** | Jumlah finding |
| **Aksi** | View, Edit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Tanggal** | Range tanggal inspeksi |
| **Proyek** | Filter berdasarkan proyek |
| **Result** | PASS, FAIL, NEED_REVIEW |
| **Template** | Filter berdasarkan template |

---

## Membuat QC Baru

**URL**: `/admin/workforce/qc/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Proyek (RAB)** | Ya | Pilih proyek |
| **Tanggal** | Ya | Tanggal inspeksi |
| **Inspektor** | Ya | Nama inspektor |
| **Template** | Ya | Pilih template QC |
| **Lokasi** | Tidak | Lokasi spesifik inspeksi |
| **Catatan Umum** | Tidak | Catatan inspeksi |

### Checklist Items

Jika menggunakan template, checklist otomatis terisi dari template:

| Item | Check | Notes | Photo |
|------|-------|-------|-------|
| □ Pondasi sesuai spesifikasi | ☑ | Ok | [📷] |
| □ Beton sudah dicor | ☐ | - | - |
| □ Tulangan sesuai图纸 | ☑ | Ok | [📷] |

### Result

| Result | Arti |
|--------|------|
| **PASS** | Semua checklist sesuai spesifikasi |
| **FAIL** | Ada item yang tidak sesuai |
| **NEED_REVIEW** | Perlu review lebih lanjut |

### Finding/Komplain

Jika ada yang tidak sesuai, buat finding:

| Field | Required | Keterangan |
|-------|----------|------------|
| **Deskripsi** | Ya | Detail finding |
| **Severity** | Ya | Critical / Major / Minor |
| **Tenggat Perbaikan** | Tidak | Deadline perbaikan |
| **Foto** | Tidak | Foto evidence |
| **Status** | Ya | OPEN / IN_PROGRESS / CLOSED |

---

## Detail QC

**URL**: `/admin/workforce/qc/[id]`

### Tab/Section

1. **Overview** — Metadata QC
2. **Checklist** — Detail checklist items
3. **Findings** — Daftar finding
4. **Photos** — Gallery foto dokumentasi

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Edit** | Ubah QC record |
| **Tambah Finding** | Buat finding baru |
| **Close Finding** | Tutup finding (mark as resolved) |
| **Print** | Print QC report |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/qc` | Daftar QC records |
| GET | `/api/qc/:id` | Detail QC record |
| POST | `/api/qc` | Buat QC baru |
| PUT | `/api/qc/:id` | Update QC |
| DELETE | `/api/qc/:id` | Hapus QC |
| GET | `/api/qc-templates` | Daftar template |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./11-executions.md) | [Menu Berikutnya](./13-method-statements.md)*


---

# 13. Method Statements

**URL**: `/admin/workforce/method-statements`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/method-statements`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola Method Statement - dokumen yang menjelaskan metode dan prosedur pelaksanaan pekerjaan di proyek. Diperlukan untuk standarisasi dan compliance.

---

## Daftar Method Statement

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **ID** | Nomor method statement |
| **Judul** | Judul/thema metode |
| **Proyek** | Proyek terkait |
| **Versi** | Nomor versi |
| **Tanggal** | Tanggal dibuat/diapprove |
| **Status** | DRAFT, APPROVED, REVISION |
| **Aksi** | View, Edit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Proyek** | Filter berdasarkan proyek |
| **Status** | Filter berdasarkan status |

---

## Membuat Method Statement Baru

**URL**: `/admin/workforce/method-statements/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Judul** | Ya | Judul method statement |
| **Proyek (RAB)** | Ya | Proyek terkait |
| **Versi** | Ya | Nomor versi (format: v1.0) |
| **Tanggal** | Ya | Tanggal efektif |
| **Status** | Ya | DRAFT / APPROVED |

### Sections

Method statement biasanya terdiri dari sections:

| Section | Keterangan |
|---------|------------|
| **1. Tujuan** | Tujuan pekerjaan |
| **2. Ruang Lingkup** | Cakupan pekerjaan |
| **3. Referensi** | Standar, regulasi yang dipakai |
| **4. Definisi** | Istilah dan definisi |
| **5. Material & Alat** | Material dan peralatan yang diperlukan |
| **6. Langkah Kerja** | Prosedur pelaksanaan langkah per langkah |
| **7. Safety** | Prosedur K3 |
| **8. Quality Control** | Standar kualitas |
| **9. Lampiran** | Foto, gambar pendukung |

### Editor

Menggunakan **RichTextEditor** (TipTap) untuk formatted text, bullet points, numbered lists.

---

## Detail Method Statement

**URL**: `/admin/workforce/method-statements/[id]`

Tampilan read-only dengan semua sections.

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Edit** | Ubah content (jika status DRAFT) |
| **Approve** | Set status ke APPROVED |
| **Revisi** | Buat versi baru |
| **Print** | Print sebagai PDF |
| **Download** | Download sebagai DOCX/PDF |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/method-statements` | Daftar method statements |
| GET | `/api/method-statements/:id` | Detail method statement |
| POST | `/api/method-statements` | Buat baru |
| PUT | `/api/method-statements/:id` | Update |
| DELETE | `/api/method-statements/:id` | Hapus |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./12-qc.md) | [Menu Berikutnya](./14-qc-templates.md)*


---

# 14. QC Templates

**URL**: `/admin/workforce/qc-templates`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/qc-templates`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola template checklist Quality Control. Template digunakan saat membuat QC record baru untuk standarisasi inspeksi.

---

## Daftar Template

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama template |
| **Kategori** | Kategori (Pondasi, Struktur, Arsitektur, MEP, dll) |
| **Items** | Jumlah checklist items |
| **Versi** | Nomor versi |
| **Status** | ACTIVE / INACTIVE |
| **Aksi** | View, Edit, Delete |

---

## Membuat Template Baru

**URL**: `/admin/workforce/qc-templates/new`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama Template** | Ya | Nama template |
| **Kategori** | Ya | Kategori pekerjaan |
| **Versi** | Ya | Nomor versi |
| **Deskripsi** | Tidak | Deskripsi template |
| **Status** | Ya | ACTIVE / INACTIVE |

### Checklist Items

Template terdiri dari checklist items:

| Field | Required | Keterangan |
|-------|----------|------------|
| **Item** | Ya | Teks checklist |
| **Category** | Tidak | Sub-kategori |
| **Mandatory** | Ya | Wajib dicek (Y/N) |
| **Photo Required** | Ya | Perlu foto evidence (Y/N) |
| **Notes Required** | Ya | Perlu catatan (Y/N) |
| **Order** | Ya | Urutan tampil |

---

## Template Categories

| Kategori | Contoh Items |
|----------|-------------|
| **Pondasi** | Dimensi sesuai图纸, Mutu beton, Besi tulangan |
| **Struktur** | Kolom sesuai图纸, Beton sudah curing, Scaffolding aman |
| **Arsitektur** | Dinding sesuai spesifikasi, Cat rapi, Kusen terpasang |
| **MEP** | Instalasi listrik sesuai, Plumbing tidak bocor, AC terpasang |
| **Safety** | APD digunakan, Area kerja aman, Sirkulasi udara |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/qc-templates` | Daftar template |
| GET | `/api/qc-templates/:id` | Detail template |
| POST | `/api/qc-templates` | Buat template baru |
| PUT | `/api/qc-templates/:id` | Update template |
| DELETE | `/api/qc-templates/:id` | Hapus template |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./13-method-statements.md) | [Menu Berikutnya](./15-lesson-learned.md)*


---

# 15. Lesson Learned

**URL**: `/admin/workforce/lesson-learned`  
**Peran**: Semua (ADMIN, EDITOR, USER)  

---

**URL**: `/admin/workforce/lesson-learned`  
**Peran**: Semua (ADMIN, EDITOR, USER)  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mendokumentasikan pembelajaran dari pelaksanaan proyek. Lesson Learned menangkap pengetahuan yang diperoleh dari pengalaman (sukses maupun kegagalan) untuk improve di proyek masa depan.

---

## Daftar Lesson Learned

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **ID** | Nomor dokumen |
| **Judul** | Topik pembelajaran |
| **Kategori** | Kategori (Safety, Quality, Schedule, Cost, dll) |
| **Proyek** | Proyek asal |
| **Tanggal** | Tanggal dibuat |
| **Tipe** | POSITIVE / NEGATIVE |
| **Aksi** | View, Edit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Kategori** | Filter berdasarkan kategori |
| **Tipe** | POSITIVE / NEGATIVE |
| **Proyek** | Filter berdasarkan proyek |

---

## Kategori Lesson Learned

| Kategori | Arti |
|----------|------|
| **SAFETY** | Berkaitan dengan K3 |
| **QUALITY** | Berkaitan dengan kualitas |
| **SCHEDULE** | Berkaitan dengan waktu/jadwal |
| **COST** | Berkaitan dengan biaya |
| **ENVIRONMENT** | Berkaitan dengan lingkungan |
| **PROCESS** | Berkaitan dengan proses kerja |

---

## Membuat Lesson Learned Baru

**URL**: (biasanya inline dari list page)

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Judul** | Ya | Topik pembelajaran |
| **Kategori** | Ya | Pilih kategori |
| **Proyek** | Ya | Proyek asal |
| **Tipe** | Ya | POSITIVE (keberhasilan) / NEGATIVE (kegagalan) |
| **Tanggal** | Ya | Tanggal kejadian |
| **Deskripsi** | Ya | Penjelasan detail |
| **Penyebab** | Tidak | Penyebab kejadian (khusus NEGATIVE) |
| **Solusi** | Ya | Solusi/cara mengatasinya |
| **Rekomendasi** | Ya | Saran untuk proyek lain |

---

## Tipe Lesson Learned

| Tipe | Badge | Arti |
|------|-------|------|
| **POSITIVE** | Success (hijau) | Keberhasilan yang perlu direplikasi |
| **NEGATIVE** | Danger (merah) | Kegagalan yang perlu dihindari |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/lesson-learned` | Daftar lesson learned |
| GET | `/api/lesson-learned/:id` | Detail lesson learned |
| POST | `/api/lesson-learned` | Buat baru |
| PUT | `/api/lesson-learned/:id` | Update |
| DELETE | `/api/lesson-learned/:id` | Hapus |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./14-qc-templates.md) | [Menu Berikutnya](./16-kpi.md)*


---

# 16. KPI Performance

**URL**: `/admin/workforce/kpi`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/kpi`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk tracking Key Performance Indicator (KPI) tenaga kerja dan proyek. KPI mencakup metrik kualitas, produktivitas, kehadiran, dan safety.

---

## KPI Dashboard

### Metrik Utama

| KPI | Deskripsi | Target | Formula |
|-----|-----------|--------|---------|
| **Quality Score** | % pekerjaan sesuai spesifikasi | >95% | (Passed QC / Total QC) × 100 |
| **Productivity Index** | Rasio output vs target | >100% | (Actual / Target) × 100 |
| **Attendance Rate** | % kehadiran | >95% | (Hadir / Total Hari) × 100 |
| **Safety Score** | % compliance K3 | 100% | (No Incident / Total Task) × 100 |

---

## Worker KPI

### Tampilan per Worker

| Kolom | Keterangan |
|-------|------------|
| **Worker** | Nama worker |
| **Quality** | Score kualitas |
| **Productivity** | Index produktivitas |
| **Attendance** | Rate kehadiran |
| **Overall** | Score keseluruhan |
| **Trend** | Naik/Turun vs periode sebelumnya |

### Chart

- **Bar Chart**: Perbandingan KPI antar worker
- **Line Chart**: Trend KPI worker per periode
- **Radar Chart**: Overall performance worker

---

## Filter & Periode

| Filter | Keterangan |
|--------|------------|
| **Periode** | Mingguan / Bulanan / Quarterly |
| **Proyek** | Filter berdasarkan proyek |
| **Worker** | Filter berdasarkan worker |
| **Date Range** | Range tanggal |

---

## Target Setting

Menu untuk mengatur target KPI:

| Field | Required | Keterangan |
|-------|----------|------------|
| **KPI Type** | Ya | Jenis KPI |
| **Target Value** | Ya | Nilai target |
| **Min Value** | Ya | Batas minimum |
| **Max Value** | Ya | Batas maksimum |
| **Weight** | Ya | Bobot untuk overall score |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/kpi` | Daftar KPI records |
| GET | `/api/kpi/worker/:id` | KPI per worker |
| GET | `/api/kpi/summary` | Ringkasan KPI |
| POST | `/api/kpi` | Record KPI baru |
| PUT | `/api/kpi/:id` | Update KPI |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./15-lesson-learned.md) | [Menu Berikutnya](./17-tools.md)*


---

# 17. Tools & Inventory

**URL**: `/admin/workforce/tools`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/workforce/tools`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola inventory alat dan equipment. Includes tracking peminjaman, maintenance schedule, dan availability.

---

## Daftar Tools

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama alat |
| **Kategori** | Kategori (Elektrik, Plumbing, dll) |
| **Kode** | Kode inventory |
| **Stok** | Jumlah unit |
| **Tersedia** | Jumlah tersedia |
| **Dipinjam** | Jumlah dipinjam |
| **Status** | ACTIVE / MAINTENANCE / RETIRED |
| **Aksi** | View, Edit, Pinjam, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Kategori** | Filter berdasarkan kategori |
| **Status** | Filter berdasarkan status |
| **Availability** | Tersedia / Dipinjam / All |

---

## Kategori Tools

| Kategori | Contoh |
|----------|--------|
| **Elektrik** | Bor, gerinda, mesin las |
| **Plumbing** | Kunci pipa, tang, waterpass |
| **Survey** | Theodolit, GPS, meteran |
| **Transport** | Dolly, forklift, gerobak |
| **Safety** | Helm, sarung tangan, harness |
| **Lainnya** | Alat lainnya |

---

## Form Tambah/Edit Tool

**URL**: `/admin/workforce/tools/new` atau `/admin/workforce/tools/[id]/edit`

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama alat |
| **Kategori** | Ya | Pilih kategori |
| **Kode** | Ya | Kode unik inventory |
| **Deskripsi** | Tidak | Deskripsi alat |
| **Merek/Model** | Tidak | Merek dan model |
| **Serial Number** | Tidak | Nomor seri |
| **Lokasi Penyimpanan** | Tidak | Gudang / Lokasi |
| **Stok Total** | Ya | Jumlah unit total |
| **Minimum Stok** | Ya | Minimum sebelum restock |
| **Status** | Ya | ACTIVE / MAINTENANCE / RETIRED |

### Maintenance Info

| Field | Keterangan |
|-------|------------|
| **Last Maintenance** | Tanggal maintenance terakhir |
| **Next Maintenance** | Tanggal maintenance berikutnya |
| **Maintenance Interval** | Interval (hari) |
| **Catatan Maintenance** | Riwayat maintenance |

---

## Peminjaman Tool

**URL**: `/admin/workforce/tools/[id]/loan`

### Form Peminjaman

| Field | Required | Keterangan |
|-------|----------|------------|
| **Worker** | Ya | Worker yang pinjam |
| **Jumlah** | Ya | Jumlah unit dipinjam |
| **Tanggal Pinjam** | Ya | Tanggal pinjam |
| **Tanggal Kembali** | Ya | Tanggal rencana kembali |
| **Keperluan** | Ya | Tujuan peminjaman |
| **Notes** | Tidak | Catatan tambahan |

### Return Tool

Saat alat dikembalikan:
- Update stok tersedia
- Catat kondisi saat return
- Catat kerusakan jika ada

---

## Maintenance Schedule

### Daftar Maintenance

| Tool | Tanggal | Jenis | Status |
|------|---------|-------|--------|
| Bor Listrik #1 | 2026-10-15 | Service | PENDING |
| Theodolit | 2026-10-01 | Kalibrasi | COMPLETED |

### Quick Stats Card

- **Total Tools**: Jumlah seluruh alat
- **In Maintenance**: Alat sedang maintenance
- **On Loan**: Alat sedang dipinjam
- **Available Rate**: % ketersediaan

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/tools` | Daftar tools |
| GET | `/api/tools/:id` | Detail tool |
| POST | `/api/tools` | Tambah tool |
| PUT | `/api/tools/:id` | Update tool |
| DELETE | `/api/tools/:id` | Hapus tool |
| POST | `/api/tools/:id/loan` | Pinjam tool |
| POST | `/api/tools/:id/return` | Return tool |
| GET | `/api/tools/categories` | Daftar kategori |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./16-kpi.md) | [Menu Berikutnya](./18-ahsp.md)*


---

# 18. AHSP

**URL**: `/admin/ahsp`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/ahsp`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

AHSP (Analisis Harga Satuan Pekerjaan) adalah database analisa harga per item pekerjaan. Setiap AHSP terdiri dari kode, uraian, satuan, dan komponen material + tenaga + alat.

---

## Daftar AHSP

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Kode** | Kode AHSP (font monospace, contoh: `A.4.1.1`) |
| **Uraian** | Deskripsi pekerjaan |
| **Satuan** | Satuan (m2, m3, kg, dll) |
| **Komponen** | Jumlah komponen penyusun |
| **Harga** | Total harga analisa |

### Statistik Header

| Stat | Value |
|------|-------|
| **Total Analisa** | Jumlah AHSP dalam database |
| **Total Komponen** | Total komponen semua AHSP |
| **Rata-rata Harga** | Rata-rata harga AHSP |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan kode atau uraian |
| **Kategori** | Filter berdasarkan kategori (opsional) |

---

## Form Tambah/Edit AHSP

### Header Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Kode** | Ya | Kode analisa (contoh: `A.4.1.1`, `B.2.3.5`) |
| **Uraian Pekerjaan** | Ya | Deskripsi (contoh: `Pemasangan 1 m2 dinding bata merah`) |
| **Satuan** | Ya | Satuan (contoh: `m2`, `m3`, `kg`, `pcs`) |
| **Kategori** | Tidak | Kelompok pekerjaan |
| **Overhead (%)** | Ya | Persentase overhead (0-100, default: 0.00) |

### Komponen

AHSP terdiri dari komponen:

| Komponen | Tipe | Deskripsi |
|----------|------|-----------|
| **Material** | Material | Bahan/material yang digunakan |
| **Labour** | Tenaga | Upah tenaga kerja |
| **Equipment** | Alat | Peralatan yang digunakan |

#### Tabel Komponen

| Kolom | Required | Keterangan |
|-------|----------|------------|
| **Tipe** | Ya | Material / Labour / Equipment |
| **Deskripsi** | Ya | Nama komponen |
| **Satuan** | Ya | Satuan komponen |
| **Koefisien** | Ya | Jumlah per satuan AHSP |
| **Harga Satuan** | Ya | Harga per satuan komponen |
| **Jumlah** | Auto | Koefisien × Harga |

**Total Harga**: Dijumlahkan dari semua komponen × (1 + overhead%)

### Tambah Komponen

Klik **+ Tambah Komponen** untuk menambah baris baru.

---

## Contoh AHSP

```
AHSP: A.4.1.1 - Pemasangan 1 m2 dinding bata merah ukuran (5x11x22) cm
Satuan: m2
Overhead: 0%

Komponen:
┌──────────┬─────────────────────────┬────────┬───────────┬────────────┬──────────┐
│ Tipe     │ Deskripsi               │ Sat    │ Koefisien │ Harga Sat  │ Jumlah   │
├──────────┼─────────────────────────┼────────┼───────────┼────────────┼──────────┤
│ Material │ Bata merah               │ bh     │ 70.0000   │ Rp 300     │ 21,000   │
│ Material │ Semen PC                 │ kg     │ 14.5000   │ Rp 1,500   │ 21,750   │
│ Material │ Pasir Pasang             │ m3     │ 0.0200    │ 250,000    │ 5,000    │
│ Labour   │ Pekerja                  │ OH     │ 0.3000    │ 75,000     │ 22,500   │
│ Labour   │ Tukang Batu              │ OH     │ 0.1000    │ 100,000    │ 10,000   │
│ Equipment│ -                        │ -      │ -         │ -          │ 0        │
└──────────┴─────────────────────────┴────────┴───────────┴────────────┴──────────┘
Sub Total: Rp 80,250
```

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/ahsp` | Daftar AHSP |
| GET | `/api/ahsp/:id` | Detail AHSP |
| POST | `/api/ahsp` | Tambah AHSP baru |
| PUT | `/api/ahsp/:id` | Update AHSP |
| DELETE | `/api/ahsp/:id` | Hapus AHSP |

---

## Tips

1. **Kode SNI** → Gunakan kode sesuai SNI (Sistem Nasional Indonesia) untuk standarisasi
2. **Komponen** → Setiap AHSP bisa memiliki banyak komponen material + labour + equipment
3. **Overhead** → Gunakan jika ada biaya umum yang perlu ditambahkan
4. **Import** → AHSP bisa di-import dari Excel untuk bulk entry

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./17-tools.md) | [Menu Berikutnya](./19-price-items.md)*


---

# 19. Harga Satuan

**URL**: `/admin/price-items`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/price-items`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola database harga satuan item individual. Berbeda dengan AHSP yang analisa lengkap, Price Items adalah harga satuan material, alat, atau jasa tanpa dekomposisi komponen.

---

## Daftar Harga Satuan

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama item |
| **Kategori** | Kategori item |
| **Satuan** | Satuan default |
| **Harga** | Harga satuan (Rp) |
| **Sumber** | Sumber data harga |
| **Update** | Tanggal update terakhir |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari berdasarkan nama |
| **Kategori** | Filter berdasarkan kategori |
| **Sumber** | Filter berdasarkan sumber |

---

## Kategori Price Items

| Kategori | Contoh Items |
|----------|-------------|
| **Material** | Bata, semen, pasir, kayu, besi |
| **Tenaga** | Upah harian, borongan |
| **Alat** | Sewa alat, fuel |
| **Overhead** | Biaya umum |
| **Jasa** | Jasa borongan, konsultansi |

---

## Form Tambah/Edit

### Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama Item** | Ya | Nama/jenis item |
| **Kategori** | Ya | Pilih kategori |
| **Satuan Default** | Ya | Satuan utama |
| **Harga** | Ya | Harga dalam Rp |
| **Sumber** | Tidak | Sumber data (tokopedia, supplier, dll) |
| **Deskripsi** | Tidak | Detail item |
| **Merek** | Tidak | Merek (jika applicable) |
| **Notes** | Tidak | Catatan tambahan |

### Variants (Opsional)

Item bisa memiliki multiple variants (misal: ukuran berbeda):

| Variant | Satuan | Harga |
|---------|--------|-------|
| 20 kg | zak | Rp 75,000 |
| 40 kg | zak | Rp 140,000 |
| 50 kg | zak | Rp 170,000 |

---

## Update Harga

| Metode | Keterangan |
|--------|------------|
| **Manual** | Input satu per satu |
| **Bulk Update** | Upload Excel |
| **API Integration** | Sinkron dari supplier |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/price-items` | Daftar price items |
| GET | `/api/price-items/:id` | Detail price item |
| POST | `/api/price-items` | Tambah price item |
| PUT | `/api/price-items/:id` | Update price item |
| DELETE | `/api/price-items/:id` | Hapus price item |

---

## Hubungan dengan AHSP

Price Items adalah komponen penyusun AHSP. Saat membuat AHSP, bisa pilih Price Items sebagai komponen:

```
AHSP Component → Price Item → Harga otomatis terisi
```

Ini memungkinkan update harga terpusat: jika Price Item diupdate, semua AHSP yang menggunakannya akan otomatis reflect harga baru (jika menggunakan referensi).

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./18-ahsp.md) | [Menu Berikutnya](./20-site-content.md)*


---

# 20. Konten Situs

**URL**: `/admin/site-content`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/site-content`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengatur konten statis situs web (perbedaan dengan Artikel/Halaman: ini untuk halaman yang tidak perlu editor rich text, hanya key-value settings).

---

## Daftar Collection

Halaman menampilkan daftar "collections" (kelompok settings):

| Collection | Keterangan |
|------------|------------|
| **company** | Informasi perusahaan |
| **contact** | Informasi kontak |
| **social** | Link social media |
| **seo** | Default SEO settings |
| **homepage** | Konten homepage |
| **footer** | Konten footer |
| **header** | Konten header |

---

## Edit Collection

**URL**: `/admin/site-content/[collection]`

### Contoh: company

| Field | Keterangan |
|-------|------------|
| **company_name** | Nama perusahaan |
| **tagline** | Tagline |
| **description** | Deskripsi singkat |
| **founded_year** | Tahun berdiri |
| **vision** | Visi perusahaan |
| **mission** | Misi perusahaan |

### Contoh: contact

| Field | Keterangan |
|-------|------------|
| **address** | Alamat lengkap |
| **phone** | Nomor telepon |
| **email** | Email |
| **whatsapp** | WhatsApp |
| **maps_embed** | Google Maps embed code |
| **operating_hours** | Jam operasional |

### Contoh: social

| Field | Keterangan |
|-------|------------|
| **instagram** | URL Instagram |
| **facebook** | URL Facebook |
| **linkedin** | URL LinkedIn |
| **youtube** | URL YouTube |
| **tiktok** | URL TikTok |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/site-content` | Ambil semua content |
| GET | `/api/site-content/:collection` | Ambil satu collection |
| PUT | `/api/site-content/:collection` | Update collection |
| GET | `/api/site-content/:collection/:key` | Ambil satu key |
| PUT | `/api/site-content/:collection/:key` | Update satu key |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./19-price-items.md) | [Menu Berikutnya](./21-contents.md)*


---

# 21. Artikel & Halaman

**URL**: `/admin/contents`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/contents`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola konten dinamis situs web: artikel blog, halaman statis, dan testimonial. Menggunakan RichTextEditor (TipTap) untuk formatted content.

---

## Daftar Konten

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Judul** | Judul artikel/halaman |
| **Tipe** | PAGE / POST |
| **Kategori** | Kategori |
| **Status** | DRAFT / PUBLISHED / ARCHIVED |
| **Views** | Jumlah views |
| **Tanggal** | Tanggal dibuat/dipublish |
| **Author** | Pembuat |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari judul atau konten |
| **Status** | DRAFT, PUBLISHED, ARCHIVED |
| **Type** | PAGE, POST |
| **Kategori** | Filter kategori |

---

## Tipe Konten

| Type | Arti | Penggunaan |
|------|------|------------|
| **PAGE** | Halaman | About, Services, Contact |
| **POST** | Artikel | Blog, News, Updates |

---

## Status Konten

| Status | Arti | Terlihat di Publik |
|--------|------|-------------------|
| **DRAFT** | Simpanan draf | Tidak |
| **PUBLISHED** | Sudah publish | Ya |
| **ARCHIVED** | Diarsipkan | Tidak |

---

## Membuat Konten Baru

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Judul** | Ya | Judul konten |
| **Slug** | Auto | URL slug (auto-generated dari judul) |
| **Tipe** | Ya | PAGE / POST |
| **Kategori** | Ya | Pilih kategori |
| **Status** | Ya | DRAFT / PUBLISHED |
| **Featured Image** | Tidak | Gambar utama |
| **Excerpt** | Tidak | Ringkasan singkat |
| **Konten** | Ya | Isi konten (Rich Text) |

### Rich Text Editor (TipTap)

Fitur editor:

| Fitur | Shortcut | Keterangan |
|-------|----------|------------|
| **Bold** | Ctrl+B | Teks tebal |
| **Italic** | Ctrl+I | Teks miring |
| **Heading** | - | H1, H2, H3 |
| **List** | - | Bullet, Numbered |
| **Link** | Ctrl+K | Tambah hyperlink |
| **Image** | - | Insert gambar |
| **Quote** | - | Block quote |
| **Code** | - | Inline code / code block |

### SEO Fields

| Field | Keterangan |
|-------|------------|
| **Meta Title** | Title untuk SEO |
| **Meta Description** | Description untuk SEO |
| **Focus Keyword** | Keyword utama |
| **Canonical URL** | URL canonical |

---

## Detail & Edit Konten

**URL**: `/admin/contents/[id]` (jika ada detail page)

### Tab/Section

1. **Konten** — Editor utama
2. **SEO** — Settings SEO
3. **Media** — Gambar/video dalam konten
4. **Revisions** — Riwayat edit

### Aksi

| Aksi | Keterangan |
|------|------------|
| **Simpan** | Simpan sebagai DRAFT |
| **Publikasi** | Publish (DRAFT → PUBLISHED) |
| **Arsipkan** | Arsipkan (PUBLISHED → ARCHIVED) |
| **Preview** | Lihat preview sebelum publish |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/contents` | Daftar konten |
| GET | `/api/contents/:id` | Detail konten |
| GET | `/api/contents/slug/:slug` | Cari by slug |
| POST | `/api/contents` | Buat konten baru |
| PUT | `/api/contents/:id` | Update konten |
| DELETE | `/api/contents/:id` | Hapus konten |
| GET | `/api/categories` | Daftar kategori |
| GET | `/api/media` | Daftar media |

---

## Tips

1. **Auto-save** → Editor auto-save setiap 30 detik
2. **Preview** → Gunakan preview sebelum publish
3. **Slug** → Slug auto-generated tapi bisa diedit manual
4. **Featured Image** → Gambar utama untuk thumbnail dan OG image
5. **Excerpt** → Ringkasan untuk listing page dan meta description fallback

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./20-site-content.md) | [Menu Berikutnya](./22-scraper.md)*


---

# 22. Article Scraper

**URL**: `/admin/scraper`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/scraper`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk scrape/mengambil konten artikel dari URL eksternal. Berguna untuk:
- Import konten dari sumber lain
- Backup konten dari website lain
- Research competitor

---

## Fitur Scraper

### Input URL

| Field | Keterangan |
|-------|------------|
| **URL** | URL lengkap halaman yang akan di-scrape |
| **Options** | Pilihan scraping |

### Options

| Option | Keterangan |
|--------|------------|
| **Images** | Download gambar (Y/N) |
| **Links** | Preserve links (Y/N) |
| **Strip CSS** | Hapus inline styles (Y/N) |
| **Translate** | Translate konten (Y/N) |

---

## Preview Scraper

Setelah URL dimasukkan:

### Preview Output

| Field | Keterangan |
|-------|------------|
| **Title** | Judul artikel |
| **Excerpt** | Ringkasan |
| **Content Preview** | Preview 500 karakter pertama |
| **Images** | Daftar gambar yang akan didownload |
| **Word Count** | Jumlah kata |

### Editable Fields

Sebelum confirm import:

| Field | Keterangan |
|-------|------------|
| **Title** | Edit judul (pre-filled) |
| **Slug** | Edit slug (auto-generated) |
| **Content** | Edit konten (WYSIWYG) |
| **Author** | Author attribution |
| **Source URL** | URL sumber asli |

---

## Import Options

| Option | Keterangan |
|--------|------------|
| **Create as Draft** | Import sebagai DRAFT |
| **Create as Published** | Langsung publish |
| **Add Source Attribution** | Tambah atribusi sumber |
| **Download Images** | Download gambar ke server |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| POST | `/api/scraper/scrape` | Scrape URL |
| GET | `/api/scraper/preview` | Preview hasil scrape |

---

## Catatan Penting

1. **Copyright** → Pastikan memiliki izin untuk mengimport konten
2. **Attribution** → Selalu cantumkan sumber asli
3. **Rate Limit** → Tidak semua website bisa di-scrape
4. **Login Wall** → Website dengan login tidak bisa di-scrape

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./21-contents.md) | [Menu Berikutnya](./23-media.md)*


---

# 23. Pustaka Media

**URL**: `/admin/media`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/media`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola file media (gambar, video, dokumen) yang digunakan di seluruh situs. Includes upload, organize, search, dan delete.

---

## Daftar Media

### Tampilan

#### Grid View
Thumbnails besar dengan filename dan ukuran.

#### List View
Tabel dengan detail lengkap.

| Kolom | Keterangan |
|-------|------------|
| **Preview** | Thumbnail gambar |
| **Nama File** | Nama file original |
| **Tipe** | MIME type (image/png, video/mp4, dll) |
| **Ukuran** | Size file |
| **Dimensions** | Width × Height (untuk gambar) |
| **Uploaded** | Tanggal upload |
| **Folder** | Folder penyimpanan |
| **Aksi** | Copy URL, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari filename |
| **Type** | Images, Videos, Documents, All |
| **Folder** | Filter folder |
| **Sort** | Tanggal, Nama, Ukuran |

---

## Upload Media

### Metode Upload

| Metode | Keterangan |
|--------|------------|
| **Drag & Drop** | Seret file ke area upload |
| **Browse** | Klik untuk pilih file |
| **Multi-upload** | Pilih/banyak sekaligus |
| **URL Import** | Import dari URL eksternal |

### Upload Settings

| Setting | Keterangan |
|---------|------------|
| **Folder** | Tentukan folder penyimpanan |
| **Overwrite** | Timpa jika file ada |
| **Resize** | Resize otomatis (untuk gambar) |
| **Compress** | Kompres untuk optimization |

### Batas Upload

| Tipe | Batas |
|------|-------|
| **Maks file size** | 10 MB (default) |
| **Format gambar** | JPG, PNG, GIF, WebP, SVG |
| **Format video** | MP4, WebM |
| **Format dokumen** | PDF, DOC, DOCX |

---

## Folder Organization

| Folder | Keterangan |
|--------|------------|
| **/** (root) | Semua media |
| **/images** | Semua gambar |
| **/videos** | Semua video |
| **/documents** | Semua dokumen |
| **/avatars** | Foto profil |
| **/banners** | Gambar banner |
| **/products** | Gambar produk |
| **/contents** | Gambar artikel |

---

## Copy URL / Path

Setiap media memiliki:
- **URL Publik**: `https://sanatagroup.id/media/xxx.jpg`
- **Path**: `/uploads/2025/09/xxx.jpg`
- **Markdown**: `![alt](url)`
- **HTML**: `<img src="url" />`

Tombol **Copy** untuk salin ke clipboard.

---

## Image Editor (Light)

Fitur edit ringan:

| Fitur | Keterangan |
|-------|------------|
| **Crop** | Potong area |
| **Resize** | Ubah ukuran |
| **Rotate** | Putar 90° |
| **Flip** | Balik horizontal/vertikal |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/media` | Daftar media |
| GET | `/api/media/:id` | Detail media |
| POST | `/api/media` | Upload media baru |
| DELETE | `/api/media/:id` | Hapus media |
| POST | `/api/media/import-url` | Import dari URL |
| GET | `/api/media/folders` | Daftar folder |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./22-scraper.md) | [Menu Berikutnya](./24-seo.md)*


---

# 24. SEO

**URL**: `/admin/seo`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/seo`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola Search Engine Optimization (SEO) seluruh situs. Includes sitemap, robots.txt, meta settings, dan analytics integration.

---

## SEO Settings

### Global Settings

| Setting | Keterangan |
|---------|------------|
| **Site Title** | Judul default situs |
| **Site Description** | Deskripsi default |
| **Default OG Image** | Gambar default untuk social share |
| **Twitter Card Type** | Summary / Summary Large Image |
| **Google Analytics ID** | GA4 tracking ID |
| **Google Search Console** | Verification code |

### Robots.txt

```
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/
Disallow: /client/
```

### Sitemap Settings

| Setting | Keterangan |
|---------|------------|
| **Auto-generate** | Generate sitemap otomatis |
| **Include** | Halaman, Artikel, Kategori, Products |
| **Change Frequency** | daily, weekly, monthly |
| **Priority** | default priority |

---

## Per-Page SEO

Setiap page/content memiliki SEO fields:

| Field | Keterangan |
|-------|------------|
| **Meta Title** | Title tag (50-60 chars ideal) |
| **Meta Description** | Meta description (150-160 chars ideal) |
| **Focus Keyword** | Keyword utama |
| **Canonical URL** | URL canonical |
| **Robots** | index, noindex, follow, nofollow |
| **OG Image** | Gambar untuk social share |

---

## SEO AI Assistant

Fitur AI untuk bantu optimize:

| Fitur | Keterangan |
|-------|------------|
| **Title Generator** | Generate SEO title dari konten |
| **Description Generator** | Generate meta description |
| **Keyword Suggestions** | Saran keyword terkait |
| **Content Score** | Skor SEO konten (0-100) |

---

## Analytics

### Google Analytics Integration

| Metric | Keterangan |
|--------|------------|
| **Pageviews** | Jumlah pageviews |
| **Unique Visitors** | Visitor unik |
| **Bounce Rate** | Persentase bounce |
| **Avg. Time on Page** | Rata-rata waktu |
| **Top Pages** | Halaman paling populer |

### Search Console Integration

| Metric | Keterangan |
|--------|------------|
| **Impressions** | Jumlah muncul di search |
| **Clicks** | Jumlah klik dari search |
| **CTR** | Click-through rate |
| **Position** | Posisi rata-rata |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/seo/settings` | Ambil SEO settings |
| PUT | `/api/seo/settings` | Update SEO settings |
| GET | `/api/seo/sitemap` | Generate sitemap |
| GET | `/api/seo/analytics` | Data analytics |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./23-media.md) | [Menu Berikutnya](./25-products.md)*


---

# 25. Layanan

**URL**: `/admin/products`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/products`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola layanan/jasa yang ditawarkan. Layanan ditampilkan di halaman `/services` situs publik.

---

## Daftar Layanan

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama layanan |
| **Kategori** | Kategori layanan |
| **Harga** | Harga dari |
| **Status** | ACTIVE / INACTIVE |
| **Featured** | Ya/Tidak |
| **Order** | Urutan tampil |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari nama layanan |
| **Kategori** | Filter kategori |
| **Status** | ACTIVE, INACTIVE |

---

## Form Tambah/Edit Layanan

### Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama layanan |
| **Slug** | Auto | URL slug |
| **Kategori** | Ya | Pilih kategori |
| **Deskripsi** | Ya | Deskripsi layanan (Rich Text) |
| **Harga** | Ya | Harga dari (Rp) |
| **Satuan** | Ya | Satuan harga (per proyek, per m2, dll) |
| **Status** | Ya | ACTIVE / INACTIVE |
| **Featured** | Tidak | Tampilkan di homepage (Y/N) |

### Detail Fields

| Field | Keterangan |
|-------|------------|
| **Short Description** | Ringkasan singkat (untuk card) |
| **Benefits** | Daftar manfaat layanan |
| **Included** | Yang termasuk dalam layanan |
| **Process** | Alur proses |

### Media

| Field | Keterangan |
|-------|------------|
| **Featured Image** | Gambar utama layanan |
| **Gallery** | Galeri foto |
| **Brochure** | File PDF brosur |

### SEO

| Field | Keterangan |
|-------|------------|
| **Meta Title** | SEO title |
| **Meta Description** | SEO description |
| **Focus Keyword** | Keyword utama |

---

## Featured Services

Layanan dengan `featured: true` ditampilkan di:
- Homepage carousel/section
- Service listing (prioritas atas)

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/products` | Daftar produk/layanan |
| GET | `/api/products/:id` | Detail produk |
| GET | `/api/products/featured` | Produk featured |
| POST | `/api/products` | Tambah produk |
| PUT | `/api/products/:id` | Update produk |
| DELETE | `/api/products/:id` | Hapus produk |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./24-seo.md) | [Menu Berikutnya](./26-categories.md)*


---

# 26. Kategori

**URL**: `/admin/categories`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/categories`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola kategori yang digunakan di:
- Konten/Artikel (`contents`)
- Layanan (`products`)
- Media

---

## Daftar Kategori

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama kategori |
| **Slug** | URL slug |
| **Tipe** | Jenis kategori (content/product) |
| **Parent** | Kategori parent (jika ada) |
| **Items** | Jumlah item dalam kategori |
| **Status** | ACTIVE / INACTIVE |
| **Aksi** | Edit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Tipe** | Content, Product, All |
| **Status** | Active, Inactive |

---

## Hierarki Kategori

Kategori bisa memiliki parent-child:

```
├── Konstruksi
│   ├── Pembangunan Rumah
│   ├── Renovasi
│   └── Interior
├── Konsultasi
│   ├── Desain
│   └── Pengawasan
└── Lainnya
```

### Field Parent

| Field | Keterangan |
|-------|------------|
| **Parent** | Pilih parent category (atau "None" untuk root) |

---

## Form Tambah/Edit Kategori

### Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama kategori |
| **Slug** | Auto | URL slug (auto-generated) |
| **Tipe** | Ya | content / product |
| **Parent** | Tidak | Parent category |
| **Deskripsi** | Tidak | Deskripsi kategori |
| **Status** | Ya | ACTIVE / INACTIVE |

### Fields Tambahan

| Field | Keterangan |
|-------|------------|
| **Icon** | Icon untuk kategori (opsional) |
| **Image** | Gambar kategori |
| **Color** | Warna untuk differentiate |
| **Order** | Urutan tampil |

### SEO Fields

| Field | Keterangan |
|-------|------------|
| **Meta Title** | SEO title |
| **Meta Description** | SEO description |

---

## Kategori Default

Seed data biasanya membuat kategori default:

**Content Categories:**
- Berita
- Proyek
- Tips & Tricks
- Testimonial

**Product Categories:**
- Pembangunan
- Renovasi
- Konsultasi
- Interior

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/categories` | Daftar kategori |
| GET | `/api/categories/:id` | Detail kategori |
| GET | `/api/categories/tree` | Tree/hierarki kategori |
| POST | `/api/categories` | Tambah kategori |
| PUT | `/api/categories/:id` | Update kategori |
| DELETE | `/api/categories/:id` | Hapus kategori |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./25-products.md) | [Menu Berikutnya](./27-users.md)*


---

# 27. Pengguna

**URL**: `/admin/users`  
**Peran**: ADMIN only  

---

**URL**: `/admin/users`  
**Peran**: ADMIN only  
**Auth**: `requireAdminRole("ADMIN")`

---

## Gambaran Umum

Menu untuk mengelola akun pengguna admin panel. **Hanya accessible oleh ADMIN**. Digunakan untuk:
- Tambah user baru
- Edit data user
- Reset password
- Deactivate/delete user

---

## Daftar Pengguna

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama lengkap |
| **Email** | Alamat email (login) |
| **Role** | ADMIN / EDITOR / USER |
| **Status** | ACTIVE / INACTIVE |
| **Terakhir Login** | Tanggal login terakhir |
| **Aksi** | View, Edit, Reset Password, Delete |

---

## Form Tambah User

**URL**: `/admin/users/new` (jika ada)

### Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama lengkap |
| **Email** | Ya | Email (uniques, untuk login) |
| **Password** | Ya | Password (minimal 8 karakter) |
| **Role** | Ya | ADMIN / EDITOR / USER |
| **Status** | Ya | ACTIVE / INACTIVE |

### Role Permissions

| Role | Dashboard | Content | RAB | Workforce | Users | Roles |
|------|-----------|---------|-----|-----------|-------|-------|
| **ADMIN** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **EDITOR** | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| **USER** | R | ✗ | ✗ | R | ✗ | ✗ |

---

## Edit User

**URL**: `/admin/users/[id]/edit`

### Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama lengkap |
| **Email** | Ya | Email (tidak bisa diubah jika ada) |
| **Role** | Ya | Role user |
| **Status** | Ya | ACTIVE / INACTIVE |

---

## Reset Password

| Metode | Keterangan |
|--------|------------|
| **Manual** | Admin input password baru |
| **Auto-generate** | Sistem generate random password |
| **Send Email** | Kirim password baru via email |

---

## Deactivate vs Delete

| Aksi | Arti | Data |
|------|------|------|
| **Deactivate** | Non-aktifkan user | Data tetap ada |
| **Delete** | Hapus user permanen | Data dihapus (cascade) |

---

## Default Users (Seed Data)

| Email | Password | Role | Nama |
|-------|----------|------|------|
| `admin@sanatagroup.id` | `admin123` | ADMIN | Administrator |
| `editor@sanatagroup.id` | `admin123` | EDITOR | Editor |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/users` | Daftar user |
| GET | `/api/users/:id` | Detail user |
| POST | `/api/users` | Tambah user baru |
| PUT | `/api/users/:id` | Update user |
| PUT | `/api/users/:id/password` | Reset password |
| DELETE | `/api/users/:id` | Hapus user |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./26-categories.md) | [Menu Berikutnya](./28-roles.md)*


---

# 28. Jabatan & Penanda Tangan

**URL**: `/admin/roles`  
**Peran**: ADMIN only  

---

**URL**: `/admin/roles`  
**Peran**: ADMIN only  
**Auth**: `requireAdminRole("ADMIN")`

---

## Gambaran Umum

Menu untuk mengelola daftar jabatan (roles) dan penanda tangan resmi. Penanda tangan digunakan di dokumen seperti:
- RAB (tanda tangan pemberi tugas, direksi)
- Surat Penawaran
- Laporan Harian
- Dokumen proyek lainnya

---

## Tab: Workforce Roles (Jabatan)

### Daftar Jabatan

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama jabatan |
| **Role Key** | Key sistem (misal: `SITE_MANAGER`) |
| **Kategori** | Direksi / Manajemen / Lapangan / Lainnya |
| **Aktif** | Ya/Tidak |
| **Aksi** | Edit, Toggle Active |

### Form Tambah/Edit Jabatan

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama lengkap jabatan |
| **Role Key** | Ya | Key unik (huruf kapital, underscore) |
| **Kategori** | Ya | Kategori jabatan |
| **Deskripsi** | Tidak | Deskripsi jabatan |
| **Aktif** | Ya | Jabatan aktif/tidak |

### Kategori Jabatan

| Kategori | Contoh |
|----------|--------|
| **Direksi** | Direktur Utama, Direktur |
| **Manajemen** | Manajer Proyek, Site Manager |
| **Lapangan** | Kepala Tukang, Tukang Batu, Mandor |
| **Administrasi** | Staf |

---

## Tab: Signatories (Penanda Tangan)

### Daftar Penanda Tangan

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama lengkap |
| **Jabatan** | Jabatan resmi |
| **Role** | Role di dokumen |
| **Tanda Tangan** | Preview gambar |
| **Aksi** | View, Edit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Role** | Filter berdasarkan role (Pemberi Tugas, Direksi, dll) |
| **Active** | Ya/Tidak |

---

## Form Tambah/Edit Penanda Tangan

### Data Pribadi

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama lengkap |
| **NIK** | Tidak | NIK KTP |
| **Email** | Tidak | Email |
| **Telepon** | Tidak | Nomor telepon |

### Data Jabatan

| Field | Required | Keterangan |
|-------|----------|------------|
| **Jabatan** | Ya | Jabatan resmi |
| **Role** | Ya | Role di dokumen |
| **Department** | Tidak | Departemen |

### Role di Dokumen

| Role | Digunakan di |
|------|-------------|
| `PEMBERI_TUGAS` | RAB, Laporan |
| `DIREKTUR` | RAB, Surat Penawaran |
| `MANAGER` | Laporan |
| `SITE_MANAGER` | Laporan Harian |
| `KEPALA_TUKANG` | Laporan Harian |
| `KONSULTAN` | Berita Acara |

### Tanda Tangan

| Field | Keterangan |
|-------|------------|
| **Gambar Tanda Tangan** | Upload gambar PNG/JPG |
| **Preview** | Tampilkan preview |
| **Position X/Y** | Posisi di dokumen (untuk print layout) |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/workforce-roles` | Daftar jabatan |
| POST | `/api/workforce-roles` | Tambah jabatan |
| PUT | `/api/workforce-roles/:id` | Update jabatan |
| DELETE | `/api/workforce-roles/:id` | Hapus jabatan |
| GET | `/api/signatories` | Daftar penanda tangan |
| POST | `/api/signatories` | Tambah penanda tangan |
| PUT | `/api/signatories/:id` | Update penanda tangan |
| DELETE | `/api/signatories/:id` | Hapus penanda tangan |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./27-users.md) | [Menu Berikutnya](./29-security.md)*


---

# 29. Keamanan

**URL**: `/admin/security`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/security`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengatur pengaturan keamanan akun sendiri. Pengguna bisa:
- Ganti password
- Aktifkan/nonaktifkan 2FA
- Lihat active sessions
- Atur preferensi keamanan

---

## Profile & Password

### Form Ubah Password

| Field | Required | Keterangan |
|-------|----------|------------|
| **Password Lama** | Ya | Password saat ini |
| **Password Baru** | Ya | Password baru (min. 8 karakter) |
| **Konfirmasi Password** | Ya | Ulangi password baru |

### Validasi Password

Password baru harus memenuhi:
- Minimal 8 karakter
- Minimal 1 huruf besar
- Minimal 1 huruf kecil
- Minimal 1 angka
- Minimal 1 karakter khusus

---

## Two-Factor Authentication (2FA)

### Enable 2FA

1. Klik **Enable 2FA**
2. Scan QR code dengan authenticator app (Google Authenticator, Authy)
3. Masukkan 6-digit code dari app
4. Simpan backup codes

### Disable 2FA

1. Klik **Disable 2FA**
2. Masukkan 6-digit code dari authenticator

### Backup Codes

- 10 backup codes generated saat enable 2FA
- Each code hanya bisa digunakan sekali
- Simpan di tempat aman

---

## Active Sessions

### Daftar Session

| Field | Keterangan |
|-------|------------|
| **Device** | Browser + OS |
| **IP Address** | Alamat IP |
| **Location** | Lokasi perkiraan |
| **Last Active** | Waktu terakhir aktif |
| **Current** | Ya (jika session ini) |

### Aksi Session

| Aksi | Keterangan |
|------|------------|
| **Revoke** | Logout dari device |
| **Revoke All** | Logout dari semua device |

---

## Login History

### Daftar Riwayat

| Field | Keterangan |
|-------|------------|
| **Tanggal** | Waktu login |
| **Device** | Browser + OS |
| **IP** | Alamat IP |
| **Location** | Lokasi |
| **Status** | Success / Failed |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Date Range** | Filter tanggal |
| **Status** | Success / Failed |
| **User** | Filter user (admin only) |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| PUT | `/api/auth/password` | Ganti password |
| POST | `/api/auth/2fa/enable` | Enable 2FA |
| POST | `/api/auth/2fa/disable` | Disable 2FA |
| POST | `/api/auth/2fa/verify` | Verify 2FA code |
| GET | `/api/auth/sessions` | Daftar active sessions |
| DELETE | `/api/auth/sessions/:id` | Revoke session |
| DELETE | `/api/auth/sessions` | Revoke all sessions |
| GET | `/api/auth/login-history` | Riwayat login |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./28-roles.md) | [Menu Berikutnya](./30-audit-log.md)*


---

# 30. Audit Log

**URL**: `/admin/audit-log`  
**Peran**: ADMIN only  

---

**URL**: `/admin/audit-log`  
**Peran**: ADMIN only  
**Auth**: `requireAdminRole("ADMIN")`

---

## Gambaran Umum

Menu untuk melihat log aktivitas sistem. **Hanya accessible oleh ADMIN**. Audit log mencatat semua aksi yang dilakukan di sistem untuk:
- Compliance dan regulatory
- Investigasi keamanan
- Troubleshooting
- User accountability

---

## Daftar Log

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Waktu** | Tanggal dan waktu aksi |
| **User** | User yang melakukan |
| **Role** | Role user |
| **Aksi** | Jenis aksi |
| **Entity** | Entity yang di-aksi (contoh: RAB #001) |
| **Detail** | Detail aksi |
| **IP** | Alamat IP user |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Date Range** | Filter tanggal |
| **User** | Filter user |
| **Action Type** | CREATE, UPDATE, DELETE, LOGIN, dll |
| **Entity** | Filter entity type |
| **Search** | Pencarian teks |

---

## Action Types

| Action | Arti | Contoh |
|--------|------|-------|
| `CREATE` | Membuat data baru | Buat RAB baru |
| `UPDATE` | Update data | Edit quotation |
| `DELETE` | Hapus data | Hapus user |
| `LOGIN` | Login | User login |
| `LOGOUT` | Logout | User logout |
| `PASSWORD_CHANGE` | Ganti password | User ganti password |
| `EXPORT` | Export data | Export laporan |
| `IMPORT` | Import data | Import RAB dari Excel |
| `APPROVE` | Approval | Approve RAB |
| `REJECT` | Penolakan | Reject submission |
| `PUBLISH` | Publish | Publish konten |

---

## Entity Types

| Entity | Contoh Log |
|--------|------------|
| `User` | Admin mengubah role Editor ke ADMIN |
| `RAB` | Editor membuat RAB baru |
| `Quotation` | Admin delete quotation |
| `Content` | Editor publish artikel |
| `Worker` | Admin tambah worker baru |
| `Assignment` | Site manager buat assignment |

---

## Detail Log

Klik baris untuk melihat detail:

```
{
  "id": "log_123456",
  "timestamp": "2026-09-29T10:30:00Z",
  "user": {
    "id": "user_admin",
    "name": "Administrator",
    "email": "admin@sanatagroup.id",
    "role": "ADMIN"
  },
  "action": "UPDATE",
  "entity_type": "RAB",
  "entity_id": "rab_001",
  "entity_name": "Proyek Gedung A - AWA-2025-001",
  "ip_address": "192.168.1.100",
  "user_agent": "Mozilla/5.0...",
  "changes": {
    "status": {
      "old": "DRAFT",
      "new": "REVIEW"
    }
  },
  "metadata": {
    "browser": "Chrome",
    "os": "Windows 11"
  }
}
```

---

## Retention Policy

| Setting | Default | Keterangan |
|---------|---------|------------|
| **Retention Period** | 90 hari | Log disimpan selama |
| **Archive** | Enabled | Log lama di-archive |
| **Export Before Delete** | Enabled | Export sebelum hapus |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/audit-log` | Daftar audit log |
| GET | `/api/audit-log/:id` | Detail log |
| GET | `/api/audit-log/export` | Export log (CSV/JSON) |
| DELETE | `/api/audit-log` | Hapus old logs (admin only) |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./29-security.md) | [Menu Berikutnya](./31-daily-reports.md)*


---

# 31. Laporan Harian

**URL**: `/admin/daily-reports`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/daily-reports`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola laporan harian proyek. Laporan harian adalah dokumen resmi yang mencatat progress dan kondisi proyek setiap hari. Berbeda dengan `Executions` yang dokumentasi kerja, Daily Reports adalah laporan formal dengan format yang distandardisasi.

---

## Daftar Laporan Harian

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nomor** | Nomor laporan (format: `LPJ/RAB/{NOMOR}/{BULAN}/{TAHUN}`) |
| **Proyek** | Nama proyek RAB |
| **Tanggal** | Tanggal laporan |
| **Periode** | Periode laporan (mingguan/bulanan) |
| **Status** | DRAFT, SUBMITTED, APPROVED |
| **Pemberi Tugas** | Penanda tangan pemberi tugas |
| **Aksi** | View, Edit, Submit, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Proyek** | Filter berdasarkan RAB |
| **Tanggal** | Range tanggal |
| **Status** | Filter status |

---

## Format Laporan Harian

### Header

| Field | Keterangan |
|-------|------------|
| **Nomor** | Nomor surat |
| **Tanggal** | Tanggal laporan |
| **Proyek** | Nama proyek |
| **Lokasi** | Alamat proyek |
| **Periode** | Tanggal mulai - selesai periode |

### Kondisi Weather

| Field | Keterangan |
|-------|------------|
| **Cuaca** | Cerah, Mendung, Hujan |
| **Temperature** | Suhu udara |
| **Kelembapan** | Kelembapan (%) |

### Personil

| Field | Keterangan |
|-------|------------|
| **Direksi** | Jumlah + nama |
| **Staf** | Jumlah + nama |
| **Pekerja** | Jumlah + breakdown |

### Equipment & Material

| Field | Keterangan |
|-------|------------|
| **Alat** | Equipment yang digunakan |
| **Material** | Material yang masuk/dipakai |

### Progress

| Field | Keterangan |
|-------|------------|
| **Rencana** | Target progress hari itu |
| **Realisasi** | Actual progress |
| **Komponen** | Detail per komponen |

### Catatan

| Field | Keterangan |
|-------|------------|
| **Kemajuan** | Deskripsi kemajuan hari ini |
| **Kendala** | Kendala/hambatan |
| **Rencana Besok** | Rencana untuk besok |

### Tanda Tangan

| Tanda Tangan | Role |
|--------------|------|
| **Pemberi Tugas** | Site Manager Pemberi Tugas |
| **Direksi** | Direksi PT Sanata |
| **Pelaksana** | Site Manager/Pelaksana |

---

## Generate Laporan

Fitur untuk generate laporan dari data execution:

1. **Select Period** → Pilih range tanggal
2. **Select Project** → Pilih proyek
3. **Select Executions** → Pilih execution records
4. **Generate** → Generate draft laporan

---

## Print / Export

| Format | Keterangan |
|--------|------------|
| **PDF** | Print-ready PDF |
| **DOCX** | Word document |
| **Print Preview** | Preview print layout |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/daily-reports` | Daftar laporan |
| GET | `/api/daily-reports/:id` | Detail laporan |
| POST | `/api/daily-reports` | Buat laporan baru |
| PUT | `/api/daily-reports/:id` | Update laporan |
| DELETE | `/api/daily-reports/:id` | Hapus laporan |
| GET | `/api/daily-reports/generate` | Generate dari executions |
| GET | `/api/daily-reports/:id/print` | Print PDF |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./30-audit-log.md) | [Menu Berikutnya](./32-marketing.md)*


---

# 32. Marketing Dashboard

**URL**: `/admin/marketing`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/marketing`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Marketing Dashboard adalah hub pusat untuk mengelola aktivitas marketing digital: campaigns, contacts, broadcast, dan analytics.

---

## Statistik Dashboard

### Metrik Utama

| Metric | Value | Keterangan |
|--------|-------|------------|
| **Total Contacts** | `{count}` | Jumlah kontak |
| **Active Campaigns** | `{active}` | Campaign berjalan |
| **Total Broadcast Sent** | `{sent}` | Pesan terkirim |
| **Open Rate** | `{rate}%` | Persentase terbuka |

### Breakdown

| Kategori | Keterangan |
|----------|------------|
| **By Source** | Breakdown kontak berdasarkan sumber |
| **By Status** | Active, Inactive, Unsubscribed |
| **By Campaign** | Performa per campaign |

---

## Navigasi Sub-Modul

| Modul | URL | Keterangan |
|-------|-----|------------|
| **Campaigns** | `/admin/marketing/campaigns` | Kampanye email/marketing |
| **Contacts** | `/admin/marketing/contacts` | Database kontak marketing |
| **Templates** | `/admin/marketing/templates` | Email templates |
| **Offers** | `/admin/marketing/offers` | Penawaran/-diskon |
| **Broadcast Lists** | `/admin/marketing/broadcast` | Daftar broadcast |
| **Analytics** | `/admin/marketing/analytics` | Data analytics |

---

## Quick Actions

| Aksi | Keterangan |
|------|------------|
| **Create Campaign** | Buat campaign baru |
| **Import Contacts** | Import kontak dari CSV |
| **Send Broadcast** | Kirim broadcast |
| **View Analytics** | Buka analytics |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/marketing/stats` | Statistik marketing |
| GET | `/api/marketing/dashboard` | Data dashboard |
| GET | `/api/marketing/contacts` | Statistik kontak |
| GET | `/api/marketing/campaigns` | Statistik campaign |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./31-daily-reports.md) | [Menu Berikutnya](./33-campaigns.md)*


---

# 33. Campaigns

**URL**: `/admin/marketing/campaigns`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/marketing/campaigns`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk membuat dan mengelola kampanye marketing (email, broadcast). Campaigns adalah email marketing terencana yang dikirim ke segment tertentu.

---

## Daftar Campaign

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama campaign |
| **Subject** | Subjek email |
| **Status** | DRAFT, SCHEDULED, SENDING, SENT, FAILED |
| **Channel** | EMAIL, WHATSAPP, TELEGRAM |
| **Sent** | Jumlah terkirim |
| **Opens** | Jumlah terbuka |
| **Clicks** | Jumlah diklik |
| **Tanggal** | Tanggal kirim/buat |
| **Aksi** | View, Edit, Duplicate, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Status** | Filter status |
| **Channel** | EMAIL, WHATSAPP, TELEGRAM |
| **Date Range** | Filter tanggal |

---

## Status Campaign

| Status | Arti | Badge |
|--------|------|-------|
| `DRAFT` | Belum dikirim | Gray |
| `SCHEDULED` | Terjadwal | Blue |
| `SENDING` | Sedang dikirim | Yellow |
| `SENT` | Selesai dikirim | Green |
| `PARTIAL` | Sebagian dikirim | Orange |
| `FAILED` | Gagal | Red |
| `CANCELLED` | Dibatalkan | Gray |

---

## Membuat Campaign Baru

**URL**: `/admin/marketing/campaigns/new`

### Step 1: Setup

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama Campaign** | Ya | Nama internal |
| **Subject** | Ya | Subjek email |
| **Channel** | Ya | EMAIL / WHATSAPP / TELEGRAM |

### Step 2: Audience

| Field | Required | Keterangan |
|-------|----------|------------|
| **Segment** | Ya | Pilih segment target |
| **Exclude** | Tidak | Segment yang dikecualikan |
| **Estimated Recipients** | Auto | Jumlah penerima |

### Segment Options

| Segment | Keterangan |
|---------|------------|
| **All Contacts** | Semua kontak |
| **By Tag** | Berdasarkan tag |
| **By Source** | Berdasarkan sumber |
| **By Status** | Active/Inactive |
| **Custom List** | Daftar manual |

### Step 3: Content

| Field | Required | Keterangan |
|-------|----------|------------|
| **Template** | Tidak | Pilih template |
| **Content** | Ya | Isi pesan (Plain text atau HTML) |

### Step 4: Schedule

| Field | Required | Keterangan |
|-------|----------|------------|
| **Send Now** | - | Kirim sekarang |
| **Schedule** | - | Jadwalkan untuk nanti |
| **Date & Time** | Ya (jika schedule) | Tanggal dan waktu kirim |

---

## Analytics Campaign

### Metrics

| Metric | Keterangan |
|--------|------------|
| **Sent** | Jumlah email terkirim |
| **Delivered** | Jumlah berhasil terkirim |
| **Bounced** | Jumlah bounce |
| **Opened** | Jumlah email dibuka |
| **Clicked** | Jumlah link diklik |
| **Unsubscribed** | Jumlah unsubscribe |

### Chart

| Chart | Keterangan |
|-------|------------|
| **Timeline** | Opens/clicks over time |
| **Geographic** | Lokasi penerima |
| **Device** | Desktop vs Mobile |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/marketing/campaigns` | Daftar campaign |
| GET | `/api/marketing/campaigns/:id` | Detail campaign |
| POST | `/api/marketing/campaigns` | Buat campaign |
| PUT | `/api/marketing/campaigns/:id` | Update campaign |
| DELETE | `/api/marketing/campaigns/:id` | Hapus campaign |
| POST | `/api/marketing/campaigns/:id/send` | Kirim campaign |
| POST | `/api/marketing/campaigns/:id/cancel` | Batalkan campaign |
| GET | `/api/marketing/campaigns/:id/analytics` | Analytics |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./32-marketing.md) | [Menu Berikutnya](./34-contacts.md)*


---

# 34. Contacts

**URL**: `/admin/marketing/contacts`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/marketing/contacts`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola database kontak marketing. Contacts digunakan untuk email campaigns dan broadcast.

---

## Daftar Contacts

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama kontak |
| **Email** | Alamat email |
| **Telepon** | Nomor telepon |
| **Tags** | Tags/labels |
| **Source** | Sumber kontak |
| **Status** | ACTIVE, INACTIVE, UNSUBSCRIBED |
| **Last Contact** | Tanggal kontak terakhir |
| **Aksi** | View, Edit, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari nama atau email |
| **Status** | ACTIVE, INACTIVE, UNSUBSCRIBED |
| **Source** | Filter sumber |
| **Tags** | Filter tags |
| **Date Added** | Filter tanggal daftar |

---

## Import Contacts

### CSV Format

Kolom yang didukung:
```csv
name,email,phone,tags,source,company
John Doe,john@example.com,08123456789,interested,website,PT XYZ
Jane Smith,jane@example.com,087654321,leads,referral,
```

### Import Steps

1. **Upload CSV** → Pilih file CSV
2. **Map Fields** → Mapping kolom CSV ke field sistem
3. **Preview** → Preview data yang akan diimport
4. **Validate** → Cek duplikat dan error
5. **Confirm** → Import data

### Validation

| Check | Keterangan |
|-------|------------|
| **Email Valid** | Format email benar |
| **Duplicate** | Cek email duplikat |
| **Required Fields** | Field wajib terisi |

---

## Export Contacts

| Format | Keterangan |
|--------|------------|
| **CSV** | Comma-separated values |
| **Excel** | .xlsx format |
| **JSON** | JSON array |

---

## Tags & Segmentation

### Tags

| Tag | Keterangan |
|-----|------------|
| `interested` | Tertarik layanan |
| `leads` | Prospek |
| `customer` | Sudah menjadi pelanggan |
| `inactive` | Tidak aktif |
| `hot` | Prospek panas |
| `warm` | Prospek hangat |
| `cold` | Prospek dingin |

### Segments

Segment adalah dynamic group berdasarkan criteria:
- All Active
- Hot Leads
- Inactive 30 Days
- By Source
- By Company

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/marketing/contacts` | Daftar kontak |
| GET | `/api/marketing/contacts/:id` | Detail kontak |
| POST | `/api/marketing/contacts` | Tambah kontak |
| PUT | `/api/marketing/contacts/:id` | Update kontak |
| DELETE | `/api/marketing/contacts/:id` | Hapus kontak |
| POST | `/api/marketing/contacts/import` | Import CSV |
| GET | `/api/marketing/contacts/export` | Export CSV |
| GET | `/api/marketing/contacts/tags` | Daftar tags |
| POST | `/api/marketing/contacts/tags` | Tambah tag |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./33-campaigns.md) | [Menu Berikutnya](./35-broadcast-lists.md)*


---

# 35. Broadcast Lists

**URL**: `/admin/marketing/broadcast`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/marketing/broadcast`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola daftar broadcast dan mengirim pesan massal via berbagai channel (Email, WhatsApp, Telegram).

---

## Daftar Broadcast List

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama daftar |
| **Channel** | EMAIL, WHATSAPP, TELEGRAM |
| **Contacts** | Jumlah kontak |
| **Status** | ACTIVE, INACTIVE |
| **Created** | Tanggal dibuat |
| **Aksi** | View, Edit, Send, Delete |

### Filter

| Filter | Keterangan |
|--------|------------|
| **Channel** | EMAIL, WHATSAPP, TELEGRAM |
| **Status** | ACTIVE, INACTIVE |

---

## Membuat Broadcast List

### Form Fields

| Field | Required | Keterangan |
|-------|----------|------------|
| **Nama** | Ya | Nama daftar broadcast |
| **Channel** | Ya | Channel yang digunakan |
| **Description** | Tidak | Deskripsi daftar |
| **Status** | Ya | ACTIVE / INACTIVE |

### Add Contacts

| Method | Keterangan |
|--------|------------|
| **Select Contacts** | Pilih dari database kontak |
| **Manual Add** | Tambah manual satu per satu |
| **Import CSV** | Import dari file CSV |

### Channel Configuration

**Email:**
- SMTP settings
- Sender name & email

**WhatsApp:**
- OpenWA / Official API
- Phone number
- Template approval

**Telegram:**
- Bot token
- Chat IDs

---

## Send Broadcast

### Step 1: Select List

Pilih broadcast list yang akan dikirim.

### Step 2: Compose Message

| Field | Keterangan |
|-------|------------|
| **Message** | Isi pesan |
| **Variables** | {name}, {email} dll |
| **Preview** | Preview pesan |

### Variable Placeholders

| Variable | Output |
|----------|--------|
| `{name}` | Nama kontak |
| `{email}` | Email |
| `{company}` | Company |
| `{date}` | Tanggal kirim |

### Step 3: Schedule

| Option | Keterangan |
|--------|------------|
| **Send Now** | Kirim sekarang |
| **Schedule** | Jadwalkan |
| **Recurring** | Pengiriman berulang |

### Step 4: Confirm & Send

Preview jumlah penerima, estimated time, dan konfirmasi.

---

## Connection Status

| Status | Arti | Color |
|--------|------|-------|
| **CONNECTED** | Channel aktif | Green |
| **DISCONNECTED** | Channel tidak terhubung | Gray |
| **ERROR** | Ada error | Red |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/marketing/broadcast` | Daftar broadcast list |
| GET | `/api/marketing/broadcast/:id` | Detail list |
| POST | `/api/marketing/broadcast` | Buat list baru |
| PUT | `/api/marketing/broadcast/:id` | Update list |
| DELETE | `/api/marketing/broadcast/:id` | Hapus list |
| POST | `/api/marketing/broadcast/:id/send` | Kirim broadcast |
| GET | `/api/broadcast/connections` | Status koneksi |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./34-contacts.md) | [Menu Berikutnya](./36-broadcast.md)*


---

# 36. Broadcast Center

**URL**: `/admin/broadcasts`  
**Peran**: ADMIN, EDITOR  

---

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


---

# 37. Pesan Masuk

**URL**: `/admin/inquiries`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/inquiries`  
**Peran**: ADMIN, EDITOR  
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Menu untuk mengelola pesan/m enquiries yang masuk dari situs web. Pesan bisa dari:
- Form kontak website
- Landing page forms
- Chat widget
- Email langsung

---

## Daftar Pesan

### Tampilan Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama pengirim |
| **Email** | Email pengirim |
| **Telepon** | Nomor telepon |
| **Layanan** | Layanan yang diminta |
| **Pesan** | Preview pesan |
| **Status** | NEW, CONTACTED, CLOSED |
| **Tanggal** | Tanggal masuk |
| **Aksi** | View, Reply, Delete |

### Filter & Pencarian

| Filter | Keterangan |
|--------|------------|
| **Search** | Cari nama, email, atau pesan |
| **Status** | NEW, CONTACTED, CLOSED |
| **Date Range** | Filter tanggal |
| **Service** | Filter berdasarkan layanan |

---

## Status Pesan

| Status | Arti | Badge | Aksi |
|--------|------|-------|------|
| `NEW` | Pesan baru, belum ditangani | Warning (kuning) | Perlu ditindaklanjuti |
| `CONTACTED` | Sudah dihubungi | Info (blue) | Dalam proses |
| `CLOSED` | Selesai ditutup | Success (hijau) | Tidak perlu aksi |

---

## Detail Pesan

**URL**: `/admin/inquiries/[id]`

### Informasi Pengirim

| Field | Keterangan |
|-------|------------|
| **Nama** | Nama lengkap |
| **Email** | Alamat email |
| **Telepon** | Nomor telepon |
| **Perusahaan** | Nama perusahaan (jika ada) |
| **Sumber** | Dari mana pesan datang |
| **Layanan** | Layanan yang diminta |

### Isi Pesan

| Field | Keterangan |
|-------|------------|
| **Subjek** | Subjek pesan |
| **Pesan** | Isi lengkap pesan |
| **Attachments** | Lampiran (jika ada) |

### Metadata

| Field | Keterangan |
|-------|------------|
| **Tanggal Masuk** | Kapan pesan masuk |
| **IP Address** | Alamat IP pengirim |
| **User Agent** | Browser yang digunakan |

---

## Reply Pesan

### Compose Reply

| Field | Keterangan |
|-------|------------|
| **To** | Email pengirim (auto-filled) |
| **Subject** | Subjek (Re: [original subject]) |
| **Template** | Pilih template balasan |
| **Message** | Isi balasan (Rich Text) |

### Template Balasan

Template yang sudah dibuat untuk balasan cepat:

| Template | Keterangan |
|----------|------------|
| **Terima Kasih** | Balasan terima kasih otomatis |
| **Permintaan Info** | Minta informasi tambahan |
| **Penawaran** | Kirim quotation |
| **Penjadwalan** | Jadwalkan meeting |

---

## Aksi Massal

| Aksi | Keterangan |
|------|------------|
| **Mark as Contacted** | Set status ke CONTACTED |
| **Mark as Closed** | Set status ke CLOSED |
| **Delete Selected** | Hapus pesan yang dipilih |
| **Export** | Export ke CSV |

---

## Notifikasi

### Badge Counter

Menu sidebar menampilkan badge dengan jumlah pesan NEW:

```
Pesan Masuk [3]  ← Badge merah
```

### Dashboard Integration

Dashboard menampilkan ringkasan pesan baru:
- **Card Stats**: "Pesan Baru" dengan trend
- **Panel**: "Perlu Ditindaklanjuti" dengan 5 pesan terbaru

---

## Integrasi CRM

Pesan bisa di-convert menjadi:

| Convert To | Keterangan |
|-----------|------------|
| **Contact** | Masuk ke database kontak marketing |
| **Lead** | Masuk ke pipeline sales |
| **Project** | Buat proyek baru |
| **Task** | Buat task untuk follow-up |

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/inquiries` | Daftar inquiry |
| GET | `/api/inquiries/:id` | Detail inquiry |
| POST | `/api/inquiries` | Buat inquiry baru |
| PUT | `/api/inquiries/:id` | Update inquiry |
| PUT | `/api/inquiries/:id/status` | Update status |
| DELETE | `/api/inquiries/:id` | Hapus inquiry |
| POST | `/api/inquiries/:id/reply` | Kirim balasan |

---

## Workflow Penanganan

```
Pesan Masuk (NEW)
       │
       ▼
┌──────────────┐
│ Hubungi      │ ──── telepon/email ────▶
│ (CONTACTED)  │
└──────────────┘
       │
       ▼
┌──────────────┐
│ Follow-up?  │ ── Ya ──▶ Hubungi lagi
│             │ ── Tidak ──▶
└──────────────┘
       │
       ▼
┌──────────────┐
│ Tutup        │
│ (CLOSED)    │
└──────────────┘
```

---

## Tips

1. **Prioritas** → Cek pesan NEW setiap pagi
2. **Template** → Gunakan template untuk balasan cepat
3. **Badge** → Badge merah di sidebar menunjukkan jumlah pesan baru
4. **Export** → Export pesan lama untuk backup

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./36-broadcast.md) | [Menu Berikutnya](./38-login.md)*


---

# 38. Login Admin

**URL**: `/admin/login`  
**Peran**: Semua (public page)  

---

**URL**: `/admin/login`  
**Peran**: Semua (public page)  
**Auth**: Tidak ada (halaman publik)

---

## Gambaran Umum

Halaman login untuk mengakses admin panel. Halaman ini tidak memerlukan autentikasi sebelumnya.

---

## Form Login

### Fields

| Field | Type | Required | Keterangan |
|-------|------|----------|------------|
| **Email** | Email input | Ya | Alamat email |
| **Password** | Password input | Ya | Password |

### Tombol

| Tombol | Keterangan |
|--------|------------|
| **Login** | Submit form |
| **Forgot Password** | Link reset password (jika ada) |

---

## Proses Login

### Flow

```
User submits form
       │
       ▼
Backend validates credentials
       │
       ├── Invalid ──▶ Show error "Email atau password salah"
       │
       └── Valid ──▶ Generate JWT tokens
                      │
                      ▼
              Set HTTP-only cookies
              - admin_access (access token)
              - admin_refresh (refresh token)
                      │
                      ▼
              Redirect to /admin (dashboard)
```

### JWT Tokens

| Token | Type | Expires | HttpOnly |
|-------|------|---------|----------|
| **admin_access** | Access Token | 15 minutes | Yes |
| **admin_refresh** | Refresh Token | 7 days | Yes |

### Token Refresh

Saat access token expired:
1. Frontend mendeteksi 401 response
2. Frontend memanggil refresh endpoint
3. Backend memvalidasi refresh token
4. Backend generate access token baru
5. Frontend retry request asli

---

## Default Credentials (Development)

> ⚠️ **Jangan gunakan di production!**

| Role | Email | Password |
|------|-------|----------|
| **ADMIN** | `admin@sanatagroup.id` | `admin123` |
| **EDITOR** | `editor@sanatagroup.id` | `admin123` |

---

## Error Messages

| Error | Arti | Solusi |
|-------|------|--------|
| "Email atau password salah" | Kredensial tidak valid | Cek email & password |
| "Akun nonaktif" | User deactivated | Hubungi admin |
| "Terlalu banyak percobaan" | Rate limited | Tunggu beberapa menit |
| "Token invalid" | Session corrupt | Clear cookies, login ulang |

---

## Security Features

| Feature | Keterangan |
|---------|------------|
| **CSRF Protection** | Form dilindungi CSRF token |
| **Rate Limiting** | Max 5 percobaan per 15 menit |
| **HTTP-only Cookies** | Token tidak bisa diaccess JS |
| **Secure Flag** | Cookie hanya HTTPS (production) |
| **SameSite** | Cookie hanya dikirim ke origin yang sama |

---

## Logout

### Cara Logout

1. Klik icon user/profile di sidebar
2. Pilih "Logout" atau "Sign Out"
3. Cookie di-clear
4. Redirect ke `/admin/login`

### Remote Logout (Admin)

Admin bisa logout user lain dari menu Security:
- View active sessions
- Revoke specific session
- Revoke all sessions

---

## Forgot Password

Jika fitur tersedia:

1. Klik "Forgot Password"
2. Masukkan email
3. Sistem kirim email reset link
4. User klik link di email
5. Reset password baru
6. Login dengan password baru

---

## API Endpoints

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/logout` | Logout |
| POST | `/api/auth/refresh` | Refresh token |
| POST | `/api/auth/forgot-password` | Request reset |
| POST | `/api/auth/reset-password` | Reset password |
| GET | `/api/auth/me` | Get current user |

---

## Troubleshooting

| Masalah | Solusi |
|---------|--------|
| Stuck di login page | Clear cookies, coba lagi |
| "Access denied" setelah login | Role tidak punya akses ke halaman |
| 403 setelah beberapa waktu | Token expired, login ulang |
| "Session not found" | Cookies blocked, enable cookies |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./37-inquiries.md)*


---

# 39. Media Sosial

**URL**: `/admin/social-media`  
**Peran**: ADMIN, EDITOR  

---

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


---

# 40. Riset Topik Media Sosial

**URL**: `/admin/social-topics`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/social-topics`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Riset Topik

---

## Gambaran Umum

Panel riset topik lintas sumber untuk mencari ide konten. Hasil pencarian bisa
langsung disimpan sebagai **topik tersimpan** sehingga dapat dipakai kembali
saat menyusun kalender konten atau menulis artikel.

Berbeda dengan menu **Media Sosial** (yang mengelola akun & posting), menu ini
hanya **mencari & menyimpan topik** — tidak butuh login ke akun mana pun.

---

## Sumber Riset

| Sumber | Metode | Butuh Login |
|---|---|:---:|
| Instagram | Halaman hashtag publik | ❌ |
| Threads | Halaman hashtag publik | ❌ |
| Google News | RSS feed `news.google.com/rss/search` | ❌ |
| Facebook | Hanya scraping URL manual | ❌ |
| Web | Scrape satu URL halaman publik | ❌ |

---

## Endpoint Backend

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/social-topics/sources` | Daftar sumber + kemampuannya |
| `POST` | `/api/social-topics/search` | Cari topik pada beberapa sumber sekaligus |
| `POST` | `/api/social-topics/scrape` | Scrape satu URL halaman publik |
| `GET` | `/api/social-topics` | Daftar topik tersimpan (filter `search`, `platform`, `limit`) |
| `DELETE` | `/api/social-topics/:id` | Hapus satu topik tersimpan |

Body `POST /search`:

```json
{
  "keyword": "renovasi rumah",
  "sources": ["INSTAGRAM", "THREADS", "GOOGLE_NEWS"],
  "limit": 20,
  "save": true
}
```

> Endpoint `search` & `scrape` mengembalikan `errors[]` — sumber yang gagal
> dilaporkan sebagai peringatan, bukan dilempar sebagai exception. Satu sumber
> down tidak menggagalkan seluruh pencarian.

---

## Client Frontend

| Berkas | Peran |
|---|---|
| `frontend-next/src/lib/socialTopicApi.ts` | Server-side fetch (`adminApi`, cookie JWT) |
| `frontend-next/src/lib/socialTopicClient.ts` | Client-side fetch (`adminApi.client`, cookie + header) |
| `frontend-next/src/lib/socialTopicResources.ts` | Tipe domain + `buildTopicQuery()` |

**Aturan:** Server Component **wajib** memakai `socialTopicApi`. `socialTopicClient`
membaca `document.cookie` yang tidak ada di server → request terkirim tanpa header
`Authorization` → backend membalas 401 → halaman gagal dimuat.

---

## Komponen

| Komponen | Peran |
|---|---|
| `page.tsx` | Server Component — ambil sumber & topik, terapkan filter dari `searchParams` |
| `components/SocialTopicSearch.tsx` | Client — form pencarian multi-sumber + hasil |
| `components/SocialTopicTable.tsx` | Client — tabel topik tersimpan + hapus |

Filter (`search`, `platform`, `page`) dikirim ke server lewat query string
(`form method="get"`), bukan polling dari browser.

---

## Batasan

| Item | Status | Catatan |
|---|:---:|---|
| Instagram/Threads dari IP server | ⚠️ | Meta memblokir IP datacenter untuk *scraping login*. Pencarian hashtag publik tetap bisa, tapi hasil bisa kosong. |
| Publish langsung ke platform | ❌ | Tidak ada di menu ini — publish lewat menu Media Sosial / Broadcast. |
| Jadwal pencarian otomatis | ❌ | Belum diimplementasikan; pencarian dipicu manual dari panel. |
| SSR pada `POST /scrape` | ⚠️ | Perlu allowlist domain untuk deployment internet-facing (anti-SSRF). |


---

# 41. Notifikasi Admin

**URL**: `/admin/admin-notifications`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/admin-notifications`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Notifikasi Admin

---

## Gambaran Umum

Notifikasi internal untuk staf admin panel. Berbeda dari **Pesan Masuk**
(`/admin/inquiries`, pesan dari calon klien lewat situs), menu ini menampilkan
aktivitas **internal** — pesan WhatsApp masuk lewat gateway OpenWA, progres RAB,
hasil QC, publish media sosial, dan sistem.

Notifikasi dibuat otomatis oleh backend saat terjadi aktivitas; admin tidak
perlu menambahkannya manual.

---

## Jenis Notifikasi

| Jenis | Label | Pemicu |
|---|---|---|
| `INQUIRY` | Inquiry | Pesan baru dari form kontak / WhatsApp |
| `QC` | QC | Temuan atau laporan quality control |
| `PROGRESS` | Progress | Pembaruan progres proyek |
| `CONTENT` | Content | Konten situs diperbarui |
| `BROADCAST` | Broadcast | Pesan WhatsApp masuk via OpenWA |
| `SOCIAL` | Social | Sinkronisasi/publish media sosial |
| `SYSTEM` | System | Peristiwa sistem (mis.igatek webhook) |

---

## Endpoint Backend

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/admin-notifications` | Daftar notifikasi + `meta.unreadCount` (filter `type`, `unreadOnly`, `limit`) |
| `GET` | `/api/admin-notifications/unread-count` | Jumlah belum dibaca (untuk lencana sidebar) |
| `POST` | `/api/admin-notifications/read-all` | Tandai semua dibaca, balas jumlah yang diubah |
| `PATCH` | `/api/admin-notifications/:id/read` | Tandai satu sebagai dibaca |
| `DELETE` | `/api/admin-notifications/:id` | Hapus satu notifikasi |

Router berada di `backend/src/routes/adminNotification.routes.ts`; service di
`backend/src/services/adminNotification.service.ts`.

---

## Lencana Sidebar

`frontend-next/src/app/admin/(dashboard)/layout.tsx` memanggil
`getUnreadAdminNotificationCount()` dan meneruskan hasilnya ke `AdminShell`
lewat prop `badges`. Lencana disembunyikan bila jumlah = 0, dan kegagalan
permintaan tidak menjatuhkan panel (di-`catch` → `0`).

---

## Struktur Frontend

| Berkas | Peran |
|---|---|
| `page.tsx` | **Server Component** — ambil data via `socialTopicApi`, teruskan ke tabel client |
| `AdminNotificationTable.tsx` | Client Component — tandai dibaca, tandai semua, hapus |

**Aturan:** `page.tsx` **tidak boleh** ber-directive `"use client"` sambil
memuat `async function PageContent()`. React tidak mendukung async client
component; pemanggilan API-nya akan berjalan di browser dan gagal.

---

## Interaksi

| Aksi | Perilaku |
|---|---|
| Klik judul pesan | Membuka baris detail berisi isi pesan penuh + tautan menu terkait |
| Ikon centang hijau | Tandai satu notifikasi sebagai dibaca |
| Tombol "Tandai Semua Dibaca" | Tandai seluruh notifikasi sebagai dibaca |
| Ikon tong sampah | Hapus notifikasi (dengan dialog konfirmasi) |
| Dropdown jenis | Filter per jenis — dikirim ke server lewat query string |

Notifikasi yang belum dibaca ditandai dengan titik emas di kiri judul dan baris
latar sedikit lebih terang.


---

# 42. Percakapan Klien

**URL**: `/admin/conversations`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/conversations`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Percakapan Klien

---

## Gambaran Umum

Panel dua kolom untuk membaca dan membalas pesan klien yang masuk lewat portal
klien (`/client/project/[id]?tab=chat`). Satu percakapan per proyek RAB.

Kolom kiri berisi daftar percakapan (nama klien, nomor RAB, cuplikan pesan
terakhir, lencana belum dibaca). Kolom kanan berisi thread pesan lengkap plus
kotak kirim.

---

## Endpoint Backend

Base: `/api/admin/conversations` — router terpisah
(`backend/src/routes/conversation-admin.routes.ts`), **dipasang satu kali**.

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/admin/conversations` | Daftar percakapan (`limit`, `offset`, `status`) |
| `GET` | `/api/admin/conversations/:convId` | Detail satu percakapan + proyek + pesan terakhir |
| `GET` | `/api/admin/conversations/:convId/messages` | Pesan (`limit`, `cursor`) |
| `POST` | `/api/admin/conversations/:convId/messages` | Kirim balasan |
| `PATCH` | `/api/admin/conversations/:convId/read` | Tandai pesan klien sebagai dibaca |

### Mengapa router admin dipisah

Router `conversation.routes.ts` berisi route klien **dan** route admin. Kalau
file yang sama di-mount dua kali (`/client` dan `/admin/conversations`), route
admin ikut terpasang di bawah `/api/client/admin/...` **tanpa middleware** —
siapa pun tanpa token bisa membaca seluruh percakapan klien. Karena itu route
admin dipisah ke file sendiri dan di-mount sekali.

### `convId` = ID conversation, bukan ID RAB

`GET /:convId` mencari conversation berdasarkan `id`. Jangan pakai
`getOrCreateConversation(clientId, rabId)` — fungsi itu memvalidasi
`ClientProjectAccess` (hak akses **klien**), sehingga untuk admin selalu gagal
dan bisa membuat conversation baru untuk RAB yang tidak diminta. Service
khususnya: `getConversationForAdmin(convId)` di
`backend/src/services/conversation.service.ts`.

---

## Perilaku

| Aksi | Perilaku |
|---|---|
| Klik percakapan di kiri | Membuka thread di kanan, URL diperbarui ke `?conv=<id>` |
| Membuka percakapan | Pesan dari klien otomatis ditandai sudah dibaca (`PATCH .../read`) |
| Enter | Kirim pesan |
| Shift+Enter | Baris baru |
| Kirim balasan | Klien menerima notifikasi + event realtime (`message:new`) |

Pesan yang belum dibaca klien diberi penanda "dibaca klien" di bawah balasan.

---

## Client Frontend

| Berkas | Peran |
|---|---|
| `frontend-next/src/lib/conversationAdminApi.ts` | Server-side fetch (`adminApi`, cookie JWT) |
| `frontend-next/src/lib/conversationAdminClient.ts` | Client-side fetch (`adminApi.client`) |
| `frontend-next/src/lib/conversationAdminResources.ts` | Tipe domain |
| `frontend-next/src/app/admin/(dashboard)/conversations/page.tsx` | Server Component |
| `.../conversations/AdminConversationsBoard.tsx` | Client Component (daftar + thread + kirim) |

**Catatan:** `sendAdminMessage()` mengembalikan **satu objek pesan**, bukan
daftar pesan — backend membalas pesan yang baru dibuat.


---

# 43. Wilayah & Sumber Harga

**URL**: `/admin/referensi-harga/wilayah`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/referensi-harga/wilayah`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Halaman ini mengelola dua master data yang dipakai modul **Referensi Harga AHSP**:

| Tab | Isi | Tabel DB |
|-----|-----|----------|
| **Daerah** | Kota/kabupaten beserta provinsi & pulau | `Region` |
| **Sumber Harga** | Asal data harga (manual, import Excel, scraping) | `HargaSource` |

Kedua endpoint backend sudah tersedia sejak awal; halaman ini adalah lapisan UI
yang sebelumnya belum ada — tanpa halaman ini, user tidak bisa menambah daerah
baru dari panel dan hanya bisa rely on seed data.

---

## Tab: Daerah

### Kolom Tabel

| Kolom | Keterangan |
|-------|------------|
| **Kode** | Kode unik 3 huruf (mis. `JKT`). Otomatis uppercase. Maks 10 karakter |
| **Nama Daerah** | Nama kota/kabupaten (mis. `Jakarta`) |
| **Provinsi** | Opsional |
| **Pulau** | Opsional — dipakai untuk pengelompokan/urutan daftar |
| **Status** | Badge `Aktif` / `Nonaktif` |
| **Aksi** | Aktif/nonaktif · Ubah (pencil) · Hapus (trash) |

### Form Tambah / Ubah

| Field | Wajib | Aturan |
|-------|-------|--------|
| Kode | ✅ | Unik. Konflik → pesan "Region dengan kode X sudah ada" |
| Nama | ✅ | Maks 100 karakter |
| Provinsi | — | Maks 100 karakter |
| Pulau | — | Maks 50 karakter |

### Aturan Hapus

Backend menolak penghapusan bila region masih dipakai harga referensi:

```
Tidak dapat menghapus: region ini digunakan oleh N harga referensi
```

Delete region **wajib** lewat dialog konfirmasi (`ConfirmDialog`).

---

## Tab: Sumber Harga

### Kolom Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama sumber data |
| **Jenis** | `Manual` · `Import Excel` · `Scraping` |
| **Base URL** | URL sumber untuk scraping (opsional) |
| **Scraping Terakhir** | Waktu scrape terakhir, `—` bila belum pernah |
| **Status** | Badge `Aktif` / `Nonaktif` |
| **Aksi** | Aktif/nonaktif · Ubah (pencil) · Hapus (trash) |

### Form Tambah / Ubah

| Field | Wajib | Aturan |
|-------|-------|--------|
| Nama | ✅ | Maks 100 karakter |
| Jenis | — | Enum `SourceType`: `MANUAL` / `EXCEL_IMPORT` / `SCRAPED` |
| Base URL | — | Harus URL valid |
| CSS Selectors | — | String bebas, mis. `harga: .price, satuan: .unit` |

---

## API Endpoints

Semua di bawah `requireAuth` + `requireRole("ADMIN", "EDITOR")`.

### Daerah

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| `GET` | `/api/harga-referensi/regions/list` | Daftar daerah aktif (diurutkan pulau → nama) |
| `GET` | `/api/harga-referensi/regions/list?includeInactive=1` | Daftar daerah aktif **dan** nonaktif |
| `POST` | `/api/harga-referensi/regions` | Tambah daerah |
| `PUT` | `/api/harga-referensi/regions/:id` | Ubah daerah (termasuk `isActive`) |
| `DELETE` | `/api/harga-referensi/regions/:id` | Hapus daerah (butuh role ADMIN) |

### Sumber Harga

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| `GET` | `/api/harga-referensi/sources/list` | Daftar sumber aktif |
| `GET` | `/api/harga-referensi/sources/list?includeInactive=1` | Daftar sumber aktif **dan** nonaktif |
| `POST` | `/api/harga-referensi/sources` | Tambah sumber |
| `PUT` | `/api/harga-referensi/sources/:id` | Ubah sumber (termasuk `isActive`) |
| `DELETE` | `/api/harga-referensi/sources/:id` | Hapus sumber (butuh role ADMIN) |

### Aktivasi / Nonaktivasi

Tombol status memakai `PUT` dengan body `{ "isActive": false }`. Halaman
pengelolaan wilayah memanggil daftar **dengan** `includeInactive=1` supaya
daerah/sumber yang dinonaktifkan tetap terlihat dan bisa diaktifkan kembali —
tanpa itu, item nonaktif akan hilang dari UI dan mustahil dipulihkan.

---

## Catatan Teknis

### Dua sumber kebenaran untuk tipe data

`Region`, `HargaSource`, `HargaReferensi`, `HargaStatistics`, dan `HargaComparison`
didefinisikan **sekali** di `frontend-next/src/lib/hargaClient.ts`. `adminResources.ts`
hanya meng-`import type` dari sana — tidak mendefinisikan salinan. Kalau kedua file
mendefinisikan tipe yang sama, build gagal dengan error "not assignable".

### Server vs client API

| Konteks | Fungsi yang dipakai |
|---------|-------------------|
| Server Component (`page.tsx`) | `adminFetch` dari `@/lib/adminApi` (cookie server-side) |
| Client Component (`WilayahPanel.tsx`) | `adminFetch` dari `@/lib/adminApi.client` (cookie + header Authorization) |

`adminApi.client` membaca `document.cookie` — tidak ada di server. Memakainya di
Server Component berarti request tanpa header Authorization → 401.

### Pitfall: `NEXT_PUBLIC_API_TOKEN` mati

Dulu `referensi-harga/compare`, `referensi-harga/online`, dan
`referensi-harga/[id]/edit` mengirim header:

```ts
Authorization: `Bearer ${process.env.NEXT_PUBLIC_API_TOKEN || ""}`
```

Variabel itu **tidak pernah didefinisikan** di env mana pun (`.env`, `.env.local`,
`.env.example`). Akibatnya setiap request terkirim dengan `Bearer ` kosong dan
backend membalas **401 "Missing access token"** — seluruh halaman tersebut tidak
fungsional, bukan cuma satu tombol.

Perbaikan: semua panggilan memakai fungsi dari `@/lib/hargaClient` yang sudah
mengambil token dari cookie `admin_access`.

### Pitfall: `regionId: "default"`

`referensi-harga/online` menyimpan hasil scraping dengan `regionId: "default"` —
literal yang **tidak ada** di tabel `Region`. Foreign key violation → 500.

Perbaikan: halaman scraping kini punya dropdown "Region tujuan penyimpanan" yang
diisi dari `GET /harga-referensi/regions/list`, default ke region pertama.

### Pitfall: `useConfirm(true)` membuat dialog hapus tidak bisa dipakai

`useConfirm(pending)` memakai argumen `pending` untuk menentukan apakah tombol
konfirmasi tampil sebagai "Memproses..." (dan `disabled`). Kalau dipanggil
dengan `true` statis, dialog langsung tampil "Memproses..." dan tombol
konfirmasinya **tidak bisa diklik** — user tidak pernah bisa menyetujui
penghapusan.

Pola yang benar (dipakai seluruh halaman admin lain):

```tsx
const [isPending, startTransition] = useTransition();
const { ask, dialogProps } = useConfirm(isPending);
```

### Pitfall: `PUT` diam-diam membuang `isActive`

Controller menyalin field secara manual dari body hasil `zod.parse`. Field
yang tidak ikut disalin akan hilang — termasuk `isActive`, sehingga tombol
aktif/nonaktif tampak jalan tetapi statusnya tidak pernah berubah.

### Pitfall: validator menolak `null` untuk field opsional

Frontend mengirim `null` untuk field opsional yang dikosongkan (`province`,
`island`, `baseUrl`, `selectors`). Kalau schema hanya mengizinkan
`string | undefined`, request ditolak **422 "Expected string, received null"** —
user tidak bisa menyimpan daerah tanpa provinsi.

Perbaikan: `z.string().max(N).optional().nullable()`.

Catatan: nilai `null` **tidak boleh** di-transform jadi `undefined`
(`.transform(v => v ?? undefined)`), karena saat update nilai `null` akan
hilang dan user tidak bisa mengosongkan field yang sebelumnya terisi.
Service yang menerima `null` harus menyimpannya sebagai `null`.

### Pitfall: streaming Next.js butuh tab browser dalam keadaan visible

Halaman Next.js streamed (`template[id^="B:"]` + `div[id^="S:"]`) hanya
di-reveal lewat `requestAnimationFrame`. Browser yang sedang ter-minimise /
tab tersembunyi **tidak pernah menjalankan rAF**, sehingga halaman tertahan di
skeleton selamanya — bukan bug aplikasi.

Gejalanya: HTML sudah berisi isi halaman (`div` tersembunyi), tapi `main`
kosong dan spinner berputar tanpa henti. Solusi saat menguji: pastikan tab
browser aktif (`document.visibilityState === "visible"`).

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|--------|---------|--------|
| 401 saat memuat halaman | Cookie `admin_access` habis/kedaluwarsa | Logout lalu login ulang |
| "Host ... tidak ada di daftar izin scraping" | `SCRAPE_ALLOWED_HOSTS` diisi tapi host tidak ada di daftar | Tambahkan hostnya ke env, atau kosongkan nilainya |
| Hapus daerah ditolak | Region masih dipakai harga referensi | Hapus/tindahkan harga referensinya dulu |
| "Kode region sudah digunakan" | Kode duplikat | Gunakan kode berbeda |
| Daftar daerah kosong | Seed region belum dijalankan | `cd backend && npx tsx prisma/seed.ts` |

---

*Untuk detail menu Referensi Harga utama, lihat [Harga Satuan](#19-harga-satuan)
dan bagian Referensi Harga di README utama.*


---

# 44. Harga Daerah pada AHSP

**URL**: `/admin/ahsp?regionId=<regionId> · /admin/referensi-harga/new · /admin/referensi-harga/[id]/edit`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/ahsp?regionId=<regionId>` · `/admin/referensi-harga/new` · `/admin/referensi-harga/[id]/edit`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Modul Referensi Harga storing harga material **per daerah**, sementara master
`PriceItem` hanya menyimpan satu harga satuan global. Tanpa tautan
(`HargaReferensi.priceItemId`), harga daerah tidak pernah dipakai — perhitungan
AHSP selalu jatuh ke harga master.

Dokumen ini menjelaskan cara mengaitkan keduanya.

---

## Model Data

| Tabel | Peran | Relasi |
|-------|-------|--------|
| `PriceItem` | Master harga satuan (upah, bahan, alat) | 1 → N `HargaReferensi` |
| `Region` | Master daerah | 1 → N `HargaReferensi` |
| `HargaReferensi` | Harga daerah (satu baris per item/daerah/sumber) | → `Region`, → `PriceItem?` |
| `HargaHistory` | Jejak perubahan harga | → `HargaReferensi?` |

Kolom kunci `HargaReferensi.priceItemId` — **opsional**, tapi tanpa itu baris
harga daerah tidak pernah dipakai AHSP.

---

## Urutan Prioritas Harga

Diimplementasikan di `backend/src/services/hargaAggregator.service.ts`
(`resolveEffectivePrice` / `resolveEffectivePrices`):

| # | Sumber | Kapan dipakai |
|---|--------|---------------|
| 1 | `HargaReferensi` tertaut `priceItemId` + `regionId` | Harga daerah spesifik — **paling akurat** |
| 2 | `HargaReferensi` dengan `itemName` sama + `regionId` | Dicocokkan case-insensitive |
| 3 | `PriceItem.unitPrice` (master) | Fallback |

Tanpa `regionId`, hanya master harga yang dipakai. Harga tanpa daerah tidak
boleh diam-diam dipakai untuk estimasi proyek.

---

## Cara Pakai

### 1. Tambahkan harga daerah bertaut

Buka `/admin/referensi-harga/new`:

| Field | Wajib | Keterangan |
|-------|-------|------------|
| Nama Item | ya | Nama bahan/upah/alat |
| Kode Item | tidak | Dipakai untuk pencocokan otomatis ke `PriceItem` |
| Satuan | ya | Pilih dari daftar atau tulis bebas (kolom "Custom") |
| Harga (IDR) | ya | Angka tanpa pemisah ribuan |
| Region | ya | Daerah tujuan |
| **Taut ke Harga Satuan** | tidak | **Penting** — dropdown master harga satuan |
| Sumber | tidak | `MANUAL` / `EXCEL_IMPORT` / `SCRAPED - <toko>` |
| Catatan | tidak | Keterangan bebas |

Kalau "Taut ke Harga Satuan" dikosongkan, backend tetap mencoba mencocokkan
otomatis lewat `itemCode` lalu `itemName`. Kalau cocok, tautan tetap terbentuk
sehingga tidak perlu diisi manual.

### 2. Hitung AHSP dengan acuan daerah

Buka `/admin/ahsp`, pilih **"Daerah acuan"** di toolbar:

- `Harga master` — semua harga dari `PriceItem.unitPrice` (default)
- `Jakarta (JKT)` — harga bahan memakai data daerah Jakarta bila tersedia

Pada baris detail komponen, harga dari daerah diberi **badge kode daerah**
(mis. `JKT`) plus nama sumber di bawahnya. Harga master tidak diberi badge.

Query param yang dikirim: `GET /api/ahsp?regionId=<regionId>`.

---

## Endpoint

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/ahsp?regionId=<id>` | List AHSP dengan harga daerah |
| GET | `/api/ahsp/:id?regionId=<id>` | Detail AHSP dengan harga daerah |
| GET | `/api/harga-referensi/resolve?priceItemId=&regionId=` | Harga efektif satu price item |
| GET | `/api/harga-referensi/suggest?itemName=&regionId=` | Saran harga pakai |
| GET | `/api/harga-referensi/price-stats?itemName=&regionId=` | Min/max/rata-rata |
| GET | `/api/harga-referensi/report?itemNames=&regionIds=` | Laporan perbandingan |
| GET | `/api/harga-referensi/history?itemName=&regionId=` | Jejak perubahan harga |
| POST | `/api/harga-referensi/bulk` | Bulk create per daerah |

---

## Provenance Harga

`PriceItem` punya `lastUpdated` + `updateSource` (`manual` / `excel` / `scrape`).
Kolom **"Diperbarui"** di `/admin/price-items` menampilkan badge asal perubahan
dan tanggalnya.

`updateSource` hanya disentuh kalau harga **benar-benar berubah** — mengubah
nama atau satuan tidak boleh terlihat seperti update harga.

---

## Pitfall

### Pitfall: bulk create selalu 422 "items.0.regionId: Required"

Schema bulk mewarisi `hargaReferensiSchema` yang mewajibkan `regionId` — padahal
`regionId` sudah ada di level bulk. Perbaikan:

```ts
const bulkItemSchema = hargaReferensiSchema
  .omit({ regionId: true, source: true })
  .extend({
    regionId: z.string().min(1).optional(),
    source: z.string().max(100).optional().nullable(),
  });
```

### Pitfall: bulk create tidak mencatat `HargaHistory`

Tanpa pencatatan riwayat, tren harga kosong setelah import. `bulkCreate`
sekarang memanggil `recordHargaHistory` dengan `changeType` sesuai asal
(`CREATED` / `IMPORTED` / `SCRAPED`), dan hanya saat harga benar-benar berubah.

### Pitfall: `priceItemId: null` tak bisa melepas tautan

Sebelum patch, `undefined` = "jangan diubah" dan `null` dianggap "cari sendiri".
Akibatnya user tidak bisa melepas tautan dari form. Perbaikan: `null` berarti
**lepas**, `undefined` berarti **jangan diubah**.

### Pitfall: satuan kustom membuat dropdown kosong

`<select>` yang tidak punya opsi yang cocok menghasilkan state satuan kosong,
lalu server menolak **422 "Satuan harus diisi"**. Solusi: sertakan satuan yang
sedang aktif ke daftar opsi (`unitOptions`).

### Pitfall: `prisma generate` EPERM di Windows

Server yang sedang jalan memegang `query_engine-windows.dll.node`. Hentikan
backend, hapus `node_modules/.prisma/client/query_engine-windows.dll.node`,
generate ulang, build, restart.

### Pitfall: dua `next build` paralel

Error "Another next build process is already running". Jalankan build frontend
satu per satu.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|--------|---------|--------|
| Harga AHSP tak berubah setelah pilih daerah | `HargaReferensi` belum tertaut `priceItemId` | Isi "Taut ke Harga Satuan" di form referensi harga |
| Badge daerah tak muncul | Harga jatuh ke master (tier 2/3) | Pastikan item punya baris harga di daerah itu |
| Tren harga kosong | `HargaHistory` belum terisi | Import ulang / ubah harga agar `recordHargaHistory` jalan |
| 422 saat simpan bulk | Schema bulk masih mewajibkan `regionId` per item | Pakai schema `bulkItemSchema` di atas |

---

*Untuk detail menu Referensi Harga utama, lihat [Wilayah & Sumber Harga](#43-wilayah--sumber-harga).*


---

# 45. Jadwal Scraping Harga

**URL**: `/admin/referensi-harga/jadwal`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/referensi-harga/jadwal`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Halaman ini membuat scraping harga berjalan **otomatis**. Setiap jadwal
menentukan sumber online, item yang dicari, daerah tujuan, dan ekspresi cron
yang mengatur kapan scraping dijalankan. Hasil scraping disimpan ke tabel
`HargaReferensi` pada daerah tujuan — sama seperti scraping manual, hanya
dipicu oleh penjadwalan.

Tersedia tombol **"Jalankan sekarang"** untuk mengeksekusi jadwal di luar
jadwal cron — berguna untuk menguji konfigurasi sebelum menunggu jadwal
berikutnya.

---

## Model Data

| Tabel | Peran | Relasi |
|-------|-------|--------|
| `ScrapeSchedule` | Konfigurasi jadwal (sumber, item, daerah, cron) | → `Region` |
| `ScrapeRun` | Log satu eksekusi (berhasil/gagal, harga, pesan error) | → `ScrapeSchedule?` |
| `HargaReferensi` | Hasil scraping yang tersimpan | → `Region`, → `PriceItem?` |
| `HargaHistory` | Jejak perubahan harga | → `HargaReferensi?` |

Kolom penting `ScrapeSchedule`:

| Kolom | Keterangan |
|-------|------------|
| `sourceKey` | Kunci sumber, mis. `tokopedia`, `centralbaja` |
| `itemName` / `itemCode` | Item yang dicari; `itemCode` dipakai untuk menautkan ke `PriceItem` |
| `regionId` | Daerah tujuan penyimpanan |
| `url` | URL kustom (opsional). Kosong = cari di katalog sumber |
| `priceSelector` / `unitSelector` | CSS selector (opsional), untuk situs dengan class obfuscated |
| `cronExpression` | Ekspresi cron 5 field |
| `timezone` | Default `Asia/Jakarta` |
| `lastStatus` | `SUCCESS` / `FAILED` — hasil eksekusi terakhir |
| `nextRunAt` | Waktu eksekusi berikutnya (dihitung backend) |

---

## Form Ekspresi Cron

5 field: **menit jam hari-bulan hari-minggu**.

| Preset | Ekspresi | Arti |
|--------|----------|------|
| Setiap hari 06:00 | `0 6 * * *` | Pagi, sebelum jam kerja |
| Setiap hari 12:00 | `0 12 * * *` | Siang hari |
| Setiap hari 18:00 | `0 18 * * *` | Sore hari |
| Setiap 6 jam | `0 */6 * * *` | 4 kali sehari |
| Setiap hari kerja | `0 7 * * 1-5` | Senin–Jumat |
| Setiap minggu | `0 6 * * 1` | Awal minggu |
| Setiap bulan | `0 6 1 * *` | Tanggal 1 |

---

## Endpoint

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/harga-referensi/schedules` | List jadwal (`?includeInactive=1`) |
| GET | `/api/harga-referensi/schedules/status` | Status runtime scheduler |
| GET | `/api/harga-referensi/schedules/runs` | Log eksekusi (`?scheduleId=&limit=`) |
| GET | `/api/harga-referensi/schedules/:id` | Detail + 20 log terakhir |
| POST | `/api/harga-referensi/schedules` | Buat jadwal |
| PUT | `/api/harga-referensi/schedules/:id` | Ubah jadwal |
| POST | `/api/harga-referensi/schedules/:id/run` | Jalankan sekarang |
| DELETE | `/api/harga-referensi/schedules/:id` | Hapus jadwal (ADMIN) |

---

## Siklus Hidup Scheduler

Task cron **tidak disimpan di memori saja** — status jadwal ada di database.
Saat backend start, `reloadAllScheduleTasks()` membaca ulang seluruh jadwal
aktif dari `ScrapeSchedule` dan mendaftarkan task cron-nya. Jadi jadwal
tetap berjalan setelah restart server.

When jadwal diubah, task cron-nya dilepas dan didaftarkan ulang — kalau
tidak, perubahan ekspresi cron/item/daerah tidak akan berlaku dan task lama
tetap berjalan dengan konfigurasi lama.

---

## Endpoint yang Terdaftar SEBELUM `/:id`

`router.get("/:id", controller.detail)` ada di `hargaReferensi.routes.ts`.
Semua route `/schedules*` **wajib didaftarkan sebelum baris itu** — kalau
tidak, Express menganggap `"schedules"` sebagai `id` dan membalas **404**
padahal handler-nya ada.

---

## Pitfall

### Pitfall: route `/schedules` membalas 404 padahal handler ada

Gejalanya persis seperti route `/trend` yang dulu bermasalah. Penyebabnya
sama: Express mencocokkan path dari atas ke bawah, dan `/:id` lebih dulu
menangkap `"schedules"`.

Perbaikan: daftarkan `router.get("/schedules", ...)` SEBELUM
`router.get("/:id", ...)`.

### Pitfall: `nextRunAt` tidak dihitung ulang saat update

Kalau hanya nama jadwal yang diubah, `nextRunAt` tidak boleh dihitung ulang
— hasil perhitungan cron bisa bergeser. Hitung ulang hanya kalau
`cronExpression` atau `timezone` berubah.

### Pitfall: zona waktu hilang saat update parsial

Kalau validator memakai `.transform(v => v ?? "Asia/Jakarta")`, transformasi
berjalan juga saat field tidak dikirim — sehingga update parsial diam-diam
menimpa zona waktu yang tersimpan. Default diterapkan di **service**, bukan
di validator.

### Pitfall: satuan hasil scraping berisi noise halaman

Tebakan satuan lama memakai selector `[class*="per"]` yang bisa menangkap
paragraf panjang. Hasilnya satuan seperti
`"a897fe39b1053632books£51.77£51.77£0.00in stock (22 available)0"`
tersimpan ke database dan merusak data harga.

Perbaikan dua lapis:

1. `detectUnitFromContext` hanya menerima **satu kata satuan yang dikenal**
   (dicek terhadap `KNOWN_UNITS`), dan hanya menebak dari potongan teks
   pendek di sekitar angka harga.
2. `normalizeScrapedUnit` di scheduler menjadi jaring pengaman terakhir —
   satuan lebih dari 20 karakter dipaksa jadi `"unit"`.

### Pitfall: selector bawaan gagal di marketplace besar

Tokopedia, Shopee, dan Blibli merender halaman di sisi klien dengan class
hasil obfuscation (`css-1kcfkyw`) yang berubah sewaktu-waktu, dan/atau
memblokir `robots.txt`. Selector bawaan **tidak bisa** menangkap harga
di sana.

Solusi: isi kolom **"Selector Harga"** pada jadwal dengan CSS selector yang
benar untuk situs tersebut. Mode "URL Kustom" + selector eksplisit adalah
kombinasi yang andal.

### Pitfall: `prisma generate` EPERM di Windows

Server yang sedang jalan memegang `query_engine-windows.dll.node`. Hentikan
backend, hapus `node_modules/.prisma/client/query_engine-windows.dll.node`,
generate ulang, build, restart.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|--------|---------|--------|
| Jadwal tidak jalan | Task cron belum terdaftar | Cek `GET /schedules/status` → `registeredTasks` |
| Semua jadwal mati setelah restart | Scheduler belum start | Backend akan mendaftarkan ulang otomatis saat boot |
| Harga tidak ditemukan | Selector tidak cocok / robots.txt | Isi "Selector Harga", atau ganti sumber |
| Row status "Gagal" | scraping error | Buka detail jadwal → lihat `lastMessage` |
| Harga ter-update tiap eksekusi | Harga berubah | `HargaHistory` mencatat `SCRAPED` hanya saat harga berubah |
| Jadwal aktif tapi `registeredTasks` = 0 | Ekspresi cron tidak valid | Perbaiki ekspresi cron (5 field) |

---

*Untuk detail menu Referensi Harga utama, lihat [Harga Daerah pada AHSP](#44-harga-daerah-pada-ahsp)
dan [Wilayah & Sumber Harga](#43-wilayah--sumber-harga).*


---

# 46. Master Harga Satuan per Daerah

**URL**: `-`  
**Peran**: -  

---

Dokumen ini menjelaskan perubahan master **Harga Satuan Dasar** (`PriceItem`) supaya
daerah acuannya terhubung ke master **Wilayah** (`Region`), bukan lagi berupa teks bebas.

---

## Latar Belakang

Sebelum perubahan ini, `PriceItem.region` bertipe `String?` — teks bebas yang diisi manual.
Kenyataannya:

- Semua 18 baris seed berisi nilai `"Jabodetabek"`.
- `"Jabodetabek"` **tidak ada** di master `Region` (yang berisi kode kota seperti `JKT`, `BDG`, `DPS`).
- Akibatnya daerah acuan master harga satuan tidak bisa divalidasi, tidak bisa difilter,
  dan tidak bisa dipakai sebagai provenance harga di perhitungan AHSP.

Sementara itu, `HargaReferensi` (harga daerah) sudah punya FK ke `Region`. Jadi ada dua
sistem penandaan daerah yang tidak sinkron.

---

## Perubahan

### Database

| Objek | Perubahan |
|---|---|
| `PriceItem.regionId` | Kolom baru, FK ke `Region(id)`, `ON DELETE SET NULL` |
| `PriceItem.region` | Dipertahankan sebagai **salinan kode daerah** (mis. `"JKT"`) |
| `PriceItem.regionRef` | Relasi Prisma ke `Region` |
| `Region.priceItems` | Relasi balik |
| Index | `PriceItem_regionId_idx` |

Migrasi: `backend/prisma/migrations/20261114020000_link_price_item_region/migration.sql`

Backfill dilakukan di SQL migrasi:

```sql
UPDATE "PriceItem" p
SET "regionId" = r."id"
FROM "Region" r
WHERE p."region" IS NOT NULL
  AND ( UPPER(p."region") = UPPER(r."code")
     OR UPPER(p."region") = UPPER(r."name")
     OR (UPPER(p."region") = 'JABODETABEK' AND r."code" = 'JKT') );
```

Nilai `"Jabodetabek"` dipetakan ke `JKT` (Jakarta) karena seed harga satuan memang
beracuan Jabodetabek. Semua 18 baris kini tertaut ke `JKT`, dan kolom teks `region`
disinkronkan menjadi `"JKT"`.

### Backend

| File | Perubahan |
|---|---|
| `validators/priceItem.validator.ts` | Tambah `regionId`; `region` (teks) tetap diterima sebagai warisan; `regionId` + `region` bersamaan → **422** |
| `services/priceItem.service.ts` | `resolveRegionId()` — memetakan id/kode/nama ke master `Region`; nilai tak dikenal → **400** dengan pesan jelas. Filter `?regionId=` ditambahkan |
| `services/priceItem.service.ts` | Update: `regionId: null` = **lepas** daerah; `undefined` = jangan diubah; string = pasang daerah baru |
| `services/hargaAggregator.service.ts` | `ResolvedPrice` tambah `masterRegionId/Code/Name` + `masterRegionMismatch` |
| `services/ahsp.service.ts` | Baris komponen AHSP meneruskan `masterRegionMismatch` + `masterRegionCode` |
| `services/hargaReferensi.service.ts` | `deleteRegion` menolak hapus bila daerah dipakai sebagai acuan harga satuan |

**Perbedaan `null` vs `undefined` pada update** — dipakai untuk membedakan "lepas daerah"
dari "jangan ubah daerah":

| Nilai dikirim | Arti |
|---|---|
| `regionId: null` | Lepas — harga master jadi berlaku umum |
| `regionId` tidak dikirim | Jangan diubah |
| `regionId: "<id>"` | Pasang daerah baru |

### Frontend

| File | Perubahan |
|---|---|
| `lib/estimation.ts` | Tipe `PriceItem` += `regionId`, `regionRef`; `AhspComponentLine` += `masterRegionMismatch`, `masterRegionCode` |
| `lib/adminResources.ts` | `getPriceItems({ regionId })` mengirim filter ke API |
| `app/admin/(dashboard)/price-items/page.tsx` | Ambil master daerah, teruskan `regionId` filter |
| `app/admin/(dashboard)/price-items/PriceItemsTable.tsx` | Kolom **Daerah** (badge kode) + filter dropdown daerah + form dropdown "Daerah acuan" (ganti input teks "Wilayah") |
| `app/admin/(dashboard)/ahsp/AhspTable.tsx` | Badge peringatan `Master <kode>` saat harga master berasal dari daerah lain |

---

## Perilaku Baru

### Master Harga Satuan

- Kolom **Daerah** menampilkan badge kode daerah acuan, atau teks "Umum" bila tidak terikat.
- Filter **Daerah** di toolbar memisahkan harga master per wilayah.
- Form tambah/ubah memakai dropdown master daerah — tak ada lagi input teks bebas.

### Perhitungan AHSP

Ketika daerah acuan dipilih (mis. Denpasar) tapi master harga satuan terikat daerah lain
(mis. `JKT`), baris komponen menampilkan badge peringatan:

```
150.000
⚠ Master JKT
```

Artinya: harga master tersebut **belum tentu berlaku** di lokasi proyek — user perlu
memverifikasi atau mengimpor harga daerah yang sesuai.

Badge ini **tidak** muncul bila:
- Harga sudah berasal dari `HargaReferensi` daerah acuan (sumber yang benar).
- Daerah acuan = daerah acuan master (mis. JKT → JKT).
- Tidak ada daerah acuan dipilih (harga master murni).

---

## API

### `GET /api/price-items`

Query parameter baru:

| Parameter | Tipe | Keterangan |
|---|---|---|
| `regionId` | string | Filter daerah acuan (id master `Region`) |

Daerah tak dikenal → **400** `Daerah "<id>" tidak ditemukan`.

### `POST /api/price-items` / `PUT /api/price-items/:id`

| Field | Tipe | Keterangan |
|---|---|---|
| `regionId` | string \| null | Id master `Region`. `null` = tidak terikat daerah |
| `region` | string \| null | Warisan (kode/nama). Ditolak bila `regionId` juga dikirim → **422** |

---

## Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Harga master **umum** (tanpa daerah) | ✅ | Master tanpa `regionId` dipakai untuk semua daerah. Tidak ditandai peringatan |
| Region dihapus | ⚠️ | Ditolak bila dipakai harga referensi **atau** harga satuan |
| Seed lama | ✅ | `seed.ts` sekarang lookup region `JKT`, bukan menulis teks `"Jabodetabek"` |
| Harga master per daerah lengkap | ℹ️ | Saat ini semua master masih terikat `JKT`. Pemisahan per kota butuh impor harga master per daerah |


---

# 47. Harga Daerah pada RAB & Takeoff

**URL**: `/admin/rab · /admin/rab/[id] · /admin/rab/[id]/takeoff`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/rab` · `/admin/rab/[id]` · `/admin/rab/[id]/takeoff`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Dokumen 44 menjelaskan bagaimana **AHSP** memakai harga daerah. Dokumen ini
melanjutkannya sampai ke **RAB** dan **rekap kebutuhan bahan (takeoff)** —
dua tempat di mana angka anggaran akhirnya dipakai.

Sebelum perubahan ini, rantai harga daerah terputus di dua titik:

| Celah | Akibat |
|---|---|
| `HargaReferensi` tidak pernah tertaut ke `PriceItem` | Harga daerah ada di DB tapi **tidak pernah dipakai** perhitungan apa pun |
| RAB & takeoff tidak punya konsep "daerah acuan" | RAB di luar daerah acuan master memakai harga master Jakarta |

Keduanya sudah diperbaiki.

---

## Rantai Harga

```
HargaReferensi (per item × daerah × sumber)
        │ priceItemId
        ▼
PriceItem (master harga satuan)
        │ regionId
        ▼
AHSP  →  harga daerah (resolveEffectivePrices)
        │
        ▼
RAB (Rab.regionId)  →  harga satuan item AHSP
        │
        ▼
Takeoff (rekap kebutuhan bahan)  →  harga daerah per bahan
```

---

## Perubahan Database

Migrasi: `backend/prisma/migrations/20261115090000_add_rab_region/migration.sql`

### 1) `Rab.regionId`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `Rab.regionId` | `TEXT` (FK → `Region.id`, `ON DELETE SET NULL`) | Daerah acuan harga proyek. `NULL` = pakai harga master |

Indeks `Rab_regionId_idx`.

### 2) Backfill tautan harga referensi → master harga satuan

Resolver harga (`resolveEffectivePrices`) memprioritaskan baris `HargaReferensi`
yang punya `priceItemId`. Tanpa tautan, fitur "harga daerah" secara teknis
ada tapi tidak pernah aktif.

Pemetaan dilakukan lewat tabel eksplisit — **bukan** pencocokan fuzzy — supaya
tidak ada item yang tertaut ke master yang keliru:

| Kode item referensi | Master harga satuan |
|---|---|
| `SEM001` | `M.01` Semen Portland |
| `PAS001` | `M.03` Pasir beton |
| `BESI010` | `M.07` Besi beton polos |
| `KAY001` | `M.08` Kayu bekisting |
| `BATU001` | `M.05` Batu belah 15/20 cm |

Nama dan kode item ikut diseragamkan ke master supaya baris yang sama tidak
terduplikasi saat import berikutnya (kunci unik: `itemName` + `regionId` + `source`).

### 3) Koreksi satuan harga semen

Data contoh harga semen tersimpan 10× terlalu besar (`15.000/kg`) sementara
master memakai `1.600/kg`. Sekali baris ini tertaut ke master, angka itu akan
menggantikan harga master pada AHSP daerah JKT dan membuat estimasi meleset jauh.
Nilai dikoreksi menjadi `1.500/kg`.

Hasil backfill: **12 dari 12** baris `HargaReferensi` tertaut.

---

## Perubahan Backend

| File | Perubahan |
|---|---|
| `services/ahsp.service.ts` | `getAhspUnitPricesByRegion(ahspIds, regionId)` — harga satuan AHSP untuk banyak AHSP sekaligus, memakai harga daerah bila ada |
| `services/rab.service.ts` | `resolveItemPrices()` — item bersumber AHSP memakai harga AHSP (daerah bila ada, master kalau tidak); `regionId` disimpan di create/update; totalisasi memakai harga final |
| `services/takeoff.service.ts` | Harga bahan pada rekap memakai `resolveEffectivePrices` dengan `Rab.regionId` |
| `validators/rab.validator.ts` | `regionId` opsional (`string \| null`) |

### Item bersumber AHSP memakai harga AHSP, bukan angka manual

Perubahan penting: untuk item RAB yang punya `ahspId`, **harga yang diketik user
diabaikan** dan diganti harga AHSP yang dihitung server.

Alasannya: kalau angka manual yang dipakai, RAB bisa menyimpan harga yang sama
sekali tidak related dengan AHSP yang dipilih, dan totalnya jadi tidak bisa
dipertanggungjawabkan. Item manual (tanpa AHSP) tetap memakai harga yang diketik.

### `null` vs `undefined` pada `regionId`

| Nilai dikirim | Arti |
|---|---|
| `regionId: null` | Lepas — RAB memakai harga master |
| `regionId` tidak dikirim | Jangan diubah |
| `regionId: "<id>"` | Pasang daerah acuan baru |

Daerah yang tidak dikenal → **400** `Daerah "<id>" tidak ditemukan`.

---

## Perubahan Frontend

| File | Perubahan |
|---|---|
| `app/admin/(dashboard)/rab/RabEditor.tsx` | Dropdown **"Daerah Acuan Harga"** di blok identitas RAB; daftar AHSP di-refetch saat daerah berubah |
| `app/admin/(dashboard)/rab/actions.ts` | `regionId` dikirim ke API |
| `app/admin/(dashboard)/rab/new/page.tsx`, `[id]/page.tsx` | Master daerah diteruskan ke editor |
| `lib/estimation.ts` | Tipe `Rab` += `regionId`, `region` |
| `lib/adminResources.ts` | `getAllAhsp(regionId?)` — pilihan AHSP bisa dihitung dengan harga daerah (server-side) |
| `lib/ahspClient.ts` | `getAhspOptionsForRegion(regionId?)` — versi Client Component untuk refetch daftar AHSP dari browser |

Opsi dropdown:

- `Harga master (tanpa daerah)` — perilaku lama, harga `PriceItem.unitPrice`
- `Jakarta (JKT)`, `Surabaya (SBY)`, ... — harga bahan dari `HargaReferensi`

### Dropdown AHSP ikut mengikuti daerah acuan

Ketika daerah acuan diubah, daftar AHSP di-refetch dari browser
(`lib/ahspClient.ts`) supaya **harga yang ditampilkan di dropdown sama dengan
yang akan disimpan di RAB**.

Tanpa ini, dropdown menampilkan harga master (mis. `Rp 1.301.850`) sementara
RAB disimpan memakai harga daerah (mis. `Rp 1.128.490`) — user melihat angka
yang berbeda dari yang tersimpan, dan tidak ada cara tahu mana yang benar.

Perilaku ini sudah terverifikasi di browser:

```
AHSP A.3.2.1.1 · Pasangan pondasi batu belah
  Harga master : Rp 1.301.850
  Jakarta (JKT): Rp 1.128.490   ← tampil di dropdown
  Tersimpan di DB: 1128490
```

---

## API

### `POST /api/rab` · `PUT /api/rab/:id`

| Field | Tipe | Keterangan |
|---|---|---|
| `regionId` | string \| null | Daerah acuan harga proyek |

### `GET /api/rab/:id`

Respons RAB kini menyertakan:

```json
{
  "regionId": "cmuw8176c000013q1i3g52qt2",
  "region": { "id": "cmuw8176c000013q1i3g52qt2", "code": "JKT", "name": "Jakarta" }
}
```

### `GET /api/rab/:id/takeoff`

Baris rekap memakai harga daerah bila RAB punya daerah acuan.

---

## Verifikasi

Dua skrip tersedia:

```bash
# Level service (tanpa HTTP) — cek rantai HargaReferensi → RAB → takeoff
cd backend && npx tsx scripts/verify-harga-daerah.ts

# Level HTTP — login admin lalu cek endpoint yang dipakai halaman admin
cd backend && npx tsx scripts/verify-harga-daerah-api.ts
```

Hasil aktual (versi DB saat dokumen ini ditulis):

```
PASS | Tautan HargaReferensi -> PriceItem | 12/12 baris tertaut
PASS | Harga daerah JKT menggantikan master | master=1600 JKT=1500
PASS | AHSP memakai harga daerah | master=105263.84 JKT=104693.6 SBY=104978.72
PASS | RAB menyimpan daerah acuan | regionId=... code=JKT
PASS | Harga item RAB mengikuti harga daerah | item=104693.6
PASS | Takeoff memakai harga daerah | takeoff=1500 referensi=1500
PASS | RAB tanpa daerah memakai harga master | item=105263.84 master=105263.84
8/8 pemeriksaan lulus.
```

Contoh angka nyata (AHSP `A.3.2.1.1`):

| Acuan | Harga satuan |
|---|---|
| Master (tanpa daerah) | Rp 1.301.850 |
| Jakarta (JKT) | Rp 1.128.490 |
| Surabaya (SBY) | Rp 1.294.370 |

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| Harga item RAB tidak berubah setelah pilih daerah | AHSP tidak punya komponen yang tertaut ke `HargaReferensi` | Cek `GET /harga-referensi` — baris harus punya `priceItemId` |
| Takeoff masih memakai harga master | `Rab.regionId` kosong | Set daerah acuan di editor RAB lalu simpan ulang |
| "Daerah ... tidak ditemukan" (400) | Id daerah tidak ada di master `Region` | Jalankan seed wilayah, atau pakai id dari `GET /harga-referensi/regions/list` |
| Harga daerah terasa jauh lebih tinggi/jauh lebih rendah dari master | Data daerah berbeda satuan atau konteks | Cek `unit` pada baris harga referensi — satuan harus sama dengan master |
| Dropdown AHSP masih menampilkan harga master | Halaman belum di-refresh setelah build baru | Hard refresh (Ctrl+Shift+R) — bundle Next.js di-cache browser |
| Dropdown AHSP masih harga master padahal daerah dipilih | Daftar AHSP gagal di-refetch | Buka DevTools → Network → cari `/ahsp?...regionId=`; kalau 401, login ulang |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./46-master-harga-satuan-daerah.md)*


---

# 48. Daerah Acuan Harga di Seluruh Alur RAB

**URL**: `/admin/rab · /admin/rab/new · /admin/rab/import · /admin/print/rab/[id] · /admin/print/quotation/[id]`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/rab` · `/admin/rab/new` · `/admin/rab/import` · `/admin/print/rab/[id]` · `/admin/print/quotation/[id]`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Dokumen 47 menambah **daerah acuan** pada RAB dan takeoff. Lafalnya belum
utuh: daerah acuan hanya bisa diisi lewat editor RAB, dan tidak terlihat di
daftar, dokumen cetak, maupun penawaran.

Dokumen ini menutup alur tersebut — daerah acuan bisa dipilih, difilter,
ditampilkan, diimpor, dan dicetak, dari hulu sampai hilir.

| Celah | Akibat |
|---|---|
| Daftar RAB tak menampilkan daerah acuan | User tak tahu RAB mana yang memakai harga daerah mana |
| Filter daerah acuan tak ada | Tak bisa memisahkan RAB per kota saat review |
| Import Excel RAB selalu harga master | RAB hasil import diam-diam salah acuan |
| Snapshot penawaran tak menyimpan daerah | Penerima penawaran tak tahu harga daerah mana yang dipakai |
| Dokumen RAB & penawaran tak menyebut daerah | Angka harga tanpa asal acuan — tak bisa diaudit |

---

## 1. Daftar RAB — Kolom & Filter Daerah

**URL**: `/admin/rab`

| Perubahan | Detail |
|---|---|
| Kolom **"Daerah Acuan"** | Badge kode daerah (`JKT`), atau teks "Harga master" bila RAB tanpa daerah |
| Baris filter daerah | Tombol per daerah + "Harga master" + "Semua" |

### Filter "Harga master" vs "Semua"

Keduanya berbeda dan sengaja dipisah:

| Filter | Query | Arti |
|---|---|---|
| Semua | (tanpa `regionId`) | Semua RAB, dengan atau tanpa daerah |
| Harga master | `?regionId=` | Hanya RAB tanpa daerah acuan |
| Jakarta (JKT) | `?regionId=<id>` | Hanya RAB beracuan JKT |

String kosong `regionId=` **berbeda** dari parameter yang tak dikirim sama
sekali. Karena itu di sisi server, `regionId` kosong dibaca eksplisit
sebagai `regionId: null` (filter `IS NULL`), bukan "filter tak dipakai".

### Daerah tak dikenal ditolak

`GET /api/rab?regionId=<id-tak-dikenal>` → **400** `Daerah "<id>" tidak ditemukan`.

Dahulu filter tak dikenal mengembalikan 200 dengan 0 hasil — user tak bisa
tahu dia salah ketik atau memang tidak ada datanya. Sekarang konsisten dengan
modul harga satuan.

---

## 2. Import Excel RAB — Daerah Acuan

**URL**: `/admin/rab/import`

Dropdown **"Daerah Acuan Harga"** tersedia di tahap form (setelah file
dipilih). Sama seperti editor RAB:

- `Harga master (tanpa daerah)` — perilaku lama
- Daftar daerah aktif dari master `Region`

Daerah yang tak dikenal → **400** `Daerah "<id>" tidak ditemukan`.

### Perbaikan sekalian: nama klien

Import sebelumnya mengirim `clientName`, sedangkan backend membaca `client` —
sehingga **nama klien selalu hilang** tanpa报错. Sekarang backend menerima
keduanya, jadi data tidak hilang-request.

---

## 3. Snapshot Penawaran Menyimpan Daerah

**Endpoint**: `POST /api/quotations`

`QuotationSnapshot` kini punya field `region`:

```json
{
  "snapshot": {
    "rabNumber": "RAB/2026/001",
    "location": null,
    "region": { "id": "cmuw8176c000013q1i3g52qt2", "code": "JKT", "name": "Jakarta" },
    "taxPct": "11",
    ...
  }
}
```

RAB tanpa daerah → `"region": null`.

Angka harga di snapshot memang sudah beku sejak awal, tapi **asal acuannya**
juga perlu disimpan: tanpa itu, dokumen penawaran menampilkan angka tanpa
menyebutkan harga daerah mana yang dipakai — tak bisa diaudit penerima
penawaran.

---

## 4. Dokumen Cetak

### Dokumen RAB — `/admin/print/rab/[id]`

Baris identitas tambahan:

```
Daerah Acuan Harga : Jakarta (JKT)     Diskon : 0%
```

### Dokumen Penawaran — `/admin/print/quotation/[id]`

Catatan di bawah tabel rincian:

```
Harga bahan dihitung berdasarkan harga daerah Jakarta (JKT).
```

Hanya tampil bila snapshot punya `region`. Penawaran lama (dibuat sebelum
fitur ini) tetap aman — field yang tak ada dibaca aman dari JSON dan
di-default `null`.

---

## Perubahan File

### Backend

| File | Perubahan |
|---|---|
| `services/rab.service.ts` | `listRabs` menerima `regionId` (filter + include `region`); daerah tak dikenal ditolak |
| `validators/rab.validator.ts` | `rabListQuerySchema` — validasi query daftar RAB |
| `controllers/rab.controller.ts` | `list` memvalidasi query sebelum meneruskan ke service |
| `services/quotation.service.ts` | `QuotationSnapshot.region`; include `region` saat membuat penawaran |
| `controllers/rabImport.controller.ts` | `confirmImport` menerima `regionId` (divalidasi) + alias `clientName` |

### Frontend

| File | Perubahan |
|---|---|
| `lib/estimation.ts` | `RabListRow.region`, `QuotationSnapshot.region` |
| `lib/adminResources.ts` | `getRabList({ regionId })` |
| `app/admin/(dashboard)/rab/page.tsx` | Ambil master daerah, teruskan ke daftar |
| `app/admin/(dashboard)/rab/RabList.tsx` | Kolom Daerah Acuan + baris filter daerah |
| `components/admin/rab/ImportRabForm.tsx` | Dropdown daerah acuan + kirim `regionId` |
| `app/admin/print/rab/[id]/page.tsx` | Baris "Daerah Acuan Harga" |
| `app/admin/print/quotation/[id]/page.tsx` | Catatan daerah acuan dari snapshot |

---

## API

### `GET /api/rab`

| Parameter | Tipe | Keterangan |
|---|---|---|
| `regionId` | string | Id master `Region`. String kosong = hanya RAB tanpa daerah acuan. Tak dikenal → 400 |

### `POST /api/rab/import-confirm`

| Field | Tipe | Keterangan |
|---|---|---|
| `regionId` | string \| null | Daerah acuan harga proyek |
| `client` / `clientName` | string | Alias — keduanya diterima |

---

## Verifikasi

Gerbang yang dijalankan:

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | sukses (BUILD_ID `9S9B9ufjpeyZ-3MhC7Z8P`) |

Uji API (token admin nyata):

```
LOGIN: 200
RAB LIST: 200 total=8          field region ada: True
RAB regionId ngawur: 400        (harus 400)
RAB tanpa daerah: 200 total=8
RAB JKT: 200 total=0
CREATE RAB: 201                 regionId=... | region={'code': 'JKT'}
PUT lepas daerah: 200           -> regionId = None
PUT pasang daerah: 200          -> region = {'code': 'JKT'}
IMPORT dgn daerah: 201          regionId=... | clientName: Klien Import
IMPORT region ngawur: 400       (harus 400)
```

Uji snapshot penawaran:

```
CREATE quotation: 201
  snapshot.region: {'code': 'JKT', 'name': 'Jakarta'}
DETAIL snapshot.region: {'code': 'JKT', 'name': 'Jakarta'}
quotation tanpa daerah -> snapshot.region: None
```

Uji browser (UI nyata):

| Uji | Hasil |
|---|---|
| Daftar RAB | Filter 18 daerah + "Harga master"; kolom Daerah Acuan tampil |
| Filter "Harga master" | `?regionId=` → 8 baris |
| Filter "Jakarta (JKT)" | `?regionId=<id>` → empty state |
| Form RAB baru | Dropdown 19 opsi; simpan → `regionId` tersimpan di DB |
| Daftar RAB setelah simpan | Badge `JKT` tampil |
| Dokumen RAB | "Daerah Acuan Harga : Jakarta (JKT)" |
| Dokumen penawaran | "Harga bahan dihitung berdasarkan harga daerah Jakarta (JKT)." |
| Form import | Dropdown daerah tampil di tahap form |

Kebersihan data uji: semua RAB & penawaran uji dihapus — RAB kembali ke **8**
baris seed, semuanya tanpa daerah acuan.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| Filter daerah tak tersedia | Halaman belum di-refresh setelah build | Hard refresh (Ctrl+Shift+R) — bundle Next.js di-cache browser |
| Filter "Harga master" sama hasilnya dengan "Semua" | URL tak punya `regionId=` | Buka DevTools → Network → cek query string `/rab?...` |
| "Daerah ... tidak ditemukan" (400) saat filter | Id daerah tak ada di master `Region` | Pakai id dari `GET /harga-referensi/regions/list` |
| Kolom Daerah Acuan kosong | RAB lama dibuat sebelum fitur ini | Edit RAB → pilih daerah → simpan |
| Dokumen penawaran tak menyebut daerah | Penawaran dibuat sebelum fitur ini | Buat penawaran baru dari RAB yang sudah punya daerah acuan |
| Dropdown daerah kosong di form import | Gagal memuat master daerah | Login ulang; pastikan `GET /harga-referensi/regions/list` → 200 |

---

*Kembali ke [Daftar Isi](../README.md) | [Menu Sebelumnya](./47-harga-daerah-rab-takeoff.md)*


---

# 49. Percakapan WhatsApp (Marketing Chat)

**URL**: `/admin/marketing/chat`  
**Peran**: ADMIN, EDITOR  

---

**URL**: `/admin/marketing/chat`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole("ADMIN","EDITOR")` di router backend
**Menu**: Marketing → Percakapan WhatsApp

---

## Gambaran Umum

Panel percakapan WhatsApp dua arah. Kolom kiri berisi daftar percakapan
(nama kontak, nomor, cuplikan pesan terakhir, lencana belum dibaca). Kolom
kanan berisi thread pesan lengkap plus kotak kirim.

Panel ini **realtime**: pesan masuk dari gateway OpenWA langsung muncul
tanpa perlu refresh, begitu juga pesan yang terkirim admin.

---

## Daftar Percakapan

| Kolom | Keterangan |
|-------|------------|
| **Kontak** | Nama yang tampil di WhatsApp (`pushName`) |
| **Nomor** | Nomor telepon bila LID berhasil dipetakan ke nomor |
| **Cuplikan** | 140 karakter terakhir dari pesan |
| **Waktu** | Waktu pesan terakhir masuk/keluar |
| **Belum dibaca** | Jumlah pesan masuk yang belum dibaca admin |

Percakapan yang belum pernah terjadi **tidak** otomatis dibuat. Thread baru
muncul saat ada pesan masuk dari nomor atau LID yang dikenal.

---

## Identitas LID (Privacy ID)

WhatsApp modern tidak mengirim nomor telepon sebagai identitas pengirim.
Identitasnya berupa **LID** (privacy id), contoh `230528410251287@lid`.

Artinya:

- Digit LID **bukan** nomor telepon — tidak boleh diperlakukan sebagai nomor.
- Nomor asli hanya diperoleh lewat gateway:
  `GET /api/sessions/:sessionId/contacts/:contactId/phone`.
- Bila pemetaan belum tersedia, percakapan tetap muncul dengan alamat chat
  LID — admin tetap bisa membalas.
- Nomor yang berhasil dipetakan kemudian **diisi otomatis** ke kontak dan
  thread, jadi identitasnya tidak lagi kosong.

---

## Status Perangkat

Kolom status di panel mengikuti kondisi akun WhatsApp yang tertaut:

| Status | Arti |
|--------|------|
| **Tersambung** | Engine berjalan, pesan bisa dikirim |
| **Menyambung** | Sedang dinyalakan |
| **Siap-taut QR** | Menunggu QR di-pindai dari ponsel |
| **Terputus** | Perangkat tidak terhubung |
| **Perlu perhatian** | Gagal boot atau error lain |

Status ini berasal dari gateway dan disegarkan otomatis lewat webhook
`session.status` — admin tidak perlu menekan tombol polling.

---

## Endpoint API

| Method | Endpoint | Fungsi |
|--------|----------|--------|
| GET | `/api/admin/marketing/chat/summary` | Lencana belum dibaca di sidebar |
| GET | `/api/admin/marketing/chat/threads?page&limit&search` | Daftar percakapan |
| POST | `/api/admin/marketing/chat/threads/read-all` | Tandai semua dibaca |
| GET | `/api/admin/marketing/chat/threads/:id/messages?limit&markAsRead` | Isi thread |
| POST | `/api/admin/marketing/chat/threads/:id/messages` | Kirim balasan |

Semua endpoint memakai `requireRole("ADMIN", "EDITOR")`.

---

## Realtime (Socket.IO)

| Event | Arah | Fungsi |
|-------|------|--------|
| `marketing-chat:join` | klien → server | Bergabung ke room percakapan |
| `marketing-chat:leave` | klien → server | Keluar dari room |
| `marketing-chat:message` | server → room | Pesan baru masuk/keluar |
| `marketing-chat:read-all` | server → room | Semua percakapan ditandai dibaca |

Room `marketing-chat` **hanya boleh dimasuki ADMIN dan EDITOR**. Token portal
klien yang mencoba bergabung akan ditolak — percakapan prospek marketing
bukan data yang boleh dilihat klien.

---

## Troubleshooting

| Gejala | Penyebab & Solusi |
|--------|------------------|
| Panel kosong padahal ada pesan masuk | Pesan masuk dengan identitas LID yang pemetaannya gagal — cek log `wa-identity`; percakapan tetap muncul tanpa nomor |
| Nomor kontak kosong | Pemetaan LID belum berhasil; akan terisi otomatis saat gateway berhasil memetakan |
| Two thread untuk satu orang | Hubungi admin — skrip `backend/scripts/reconcile-marketing-chat-identity.ts` menggabungkan thread kembar |
| Balasan tidak sampai | Periksa status perangkat di panel Broadcast; akun harus "Tersambung" |
| Realtime mati | Indikator koneksi di panel; logout/login bila cookie access token kedaluwarsa |

---

## Tips Penggunaan

1. Buka tab Broadcast → Perangkat lebih dulu untuk memastikan akun tersambung.
2. Percakapan dengan nomor tidak dikenal otomatis dibuat sebagai kontak baru
   bertag `whatsapp-inbound` — agar mudah dikelompokkan dan ditindaklanjuti.
3. Gunakan pencarian pada kolom kiri untuk menemukan percakapan lama.
4. Semua pesan inbound tersimpan di database — riwayat tidak hilang saat
   perangkat dilepas tautan.

