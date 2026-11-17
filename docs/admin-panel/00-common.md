# Bagian Umum Dokumentasi Admin Panel

Bagian ini dipakai bersama oleh semua menu: penjelasan otentikasi, struktur
navigasi, konvensi UI, daftar status, dan tips troubleshooting. Berkas ini
disisipkan otomatis oleh `backend/scripts/build-admin-docs.ts` ke dokumen
konsolidasi (`.md`/`.html`) dan ke `README.md`.

---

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
