---
name: sanata-admin-documentation
description: Dokumentasi lengkap Admin Panel Sanata Construction Management System
version: 1.0
last_updated: 2026-09-29
---

# Dokumentasi Admin Panel — Sanata Construction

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

*Untuk detail setiap menu, lihat berkas per-menu di folder ini, atau dokumen
konsolidasi `SANATA_ADMIN_PANEL_DOKUMENTASI.md` / `.html` (dibangun otomatis
oleh `backend/scripts/build-admin-docs.ts`).*
