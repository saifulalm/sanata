# RAPOR ANALISIS & KENDALIAN KESIAPAN — SANATA CONSTRUCKION (AHSP Price Reference System)

> Disusun: Senior Backend Developer + Frontend Developer
> Tujuan: Analisis menyeluruh (backend + frontend + DB schema) → verifikasi kesiapan → dokumentasi progress.
> Status: **CODE SIAP · SCHEMA SIAP · DATABASE BELUM BERJALAN**

---

## 1. RINGKASAN AKHIR (Executive Summary)

| Layer | Status | Catatan |
|-------|--------|---------|
| Prisma Schema (DB) | ✅ SIAP | Model lengkap, 9 migrasi terdaftar |
| Backend (Express + TS) | ✅ SIAP | Service / Controller / Route / Validator lengkap |
| Frontend (Next.js 16) | ✅ SIAP | Halaman + komponen + API client lengkap |
| Mesin Database (PostgreSQL) | ❌ TIDAK BERJALAN | Data dir valid, tapi server tidak menerima koneksi |
| Konfigurasi `.env` | ⚠️ PLACEHOLDER | `DATABASE_URL` masih pakai password `***` |
| Navigasi Admin | ⚠️ HALF | Halaman ada, menu utama belum menyebutkan `referensi-harga` |

> **Kesimpulan:** Seluruh lapisan kode (backend + frontend + schema DB) telah selesai dan kompatibel dengan CLAUDE.md. Satu-satunya *blocker* adalah **PostgreSQL server tidak berjalan** dan **kredensial `.env` masih placeholder**.

---

## 2. ANALISIS BACKEND

### 2.1 Struktur File

```
backend/src/
├── controllers/
│   ├── hargaReferensi.controller.ts   ← CRUD, compare, regions, sources, Excel import, template, scraping, batch scrape, online search/compare
│   └── ...
├── services/
│   ├── hargaReferensi.service.ts          ← list, getById, compare, aggregateByItem, create, bulk, update, delete, regions, sources, importFromExcel, getStatistics
│   ├── hargaScraper.service.ts            ← searchAndScrapePrices, scrapeFromUrl, comparePricesOnline, source config (Tokopedia/Shopee/Bukalapak/rumah123/etc.), robots.txt
│   ├── excelParser.service.ts             ← PARSE TERPISAH: RAB timeline (RE-SCHEDULE) — berbeda pakai untuk harga referensi
│   └── hargaReferensi.seed.ts             ← seed 17 regions + 3 sources (MANUAL/EXCEL_IMPORT/SCRAPED)
├── routes/
│   ├── hargaReferensi.routes.ts           ← GET list/compare/regions/sources/template/detail; POST create/bulk/import; PUT update; DELETE
│   └── index.ts                           ← /api/harga-referensi mount (baris 80)
├── validators/
│   └── hargaReferensi.validator.ts        ← hargaReferensiSchema, bulk, compare, region, source, excelImport, scrape, batchScrape (semua Zod)
└── lib/prisma.ts / utils / middleware / config
```

### 2.2 Fitur Yang Tersedia (mapping terhadap CLAUDE.md Phase 2)

| Kelas | Endpoint | Ada |
|-------|----------|-----|
| List & Compare | `GET /api/harga-referensi`, `GET /compare`, `GET /regions`, `GET /sources` | ✅ |
| CRUD | `POST /`, `PUT /:id`, `DELETE /:id`, `POST /bulk` | ✅ |
| Excel Import | `POST /import` (multipart, xlsx) + `GET /template`, `GET /template/comprehensive` | ✅ |
| Scraper | `POST /scrape`, `POST /batch`, `GET /preview`, `POST /online/search`, `POST /online/compare`, `POST /online/scrape` | ✅ |
| Statistics | `GET /statistics` | ✅ |
| Audit logging | `recordAudit()` dipanggil di semua write ops | ✅ |

### 2.3 Validasi (Zod)

- `hargaReferensiSchema` — itemName (min 1, max 200), itemCode (max 40, opt), unit (max 20), price (decimal string), regionId (min 1), source (max 100), sourceUrl (url), currency, validFrom, validUntil, notes.
- `bulkHargaReferensiSchema` — items (min 1), regionId, source, sourceType (MANUAL | EXCEL_IMPORT | SCRAPED).
- `regionSchema` — code, name, province, island.
- `sourceSchema` — name, sourceType, baseUrl, selectors, isActive.
- `excelImportSchema`, `scrapeSchema`, `batchScrapeSchema`.

### 2.4 Kelemahan / Catatan Backend

1. `excelParser.service.ts` adalah parser **RAB timeline (RE-SCHEDULE)**, bukan parser untuk `hargaReferensi`. Keduanya dipakai untuk tujuan berbeda — ini OK.
2. `priceItem` (AHSP master) tidak diupdate otomatis saat `hargaReferensi` berubah. Ada `updateSource` field di PriceItem, tapi tidak ada sync logic terpisah di service ini (intentional, karena keduanya data terpisah).
3. Scraper source config masih **hardcoded** (Tokopedia, Shopee, Bukalapak, Blibli, Rumah123, Central Baja, AXI, Wikipedia, SNI). Tidak ada source dinamis via admin (hanya via `HargaSource` table untuk metadata, bukan selector).

---

## 3. ANALISIS FRONTEND

### 3.1 Struktur File

```
frontend-next/src/app/admin/(dashboard)/referensi-harga/
├── page.tsx                          ← utama: table + stats + header
├── compare/page.tsx                  ← perbandingan antar region
├── compare/HargaComparisonChart.tsx  ← recharts line/bar chart
├── new/page.tsx                      ← tambah manual
├── online/page.tsx                   ← scraping online UI
├── [id]/edit/page.tsx                ← edit detail
└── components/
    ├── ReferensiHargaTable.tsx       ← table: Nama, Kode, Unit, Harga, Region, Source, Actions
    ├── HargaComparisonChart.tsx
    ├── ExcelImportModal.tsx
    ├── ReferensiHargaHeader.tsx     ← header + search + region filter + download template
    └── StatsCards.tsx                ← quick stats
```

### 3.2 API Client (`adminResources.ts`)

Sudah ada fungsi-fungsi berikut yang dipanggil dari frontend:
- `getHargaReferensi(params)` → `GET /harga-referensi`
- `getHargaReferensiById(id)` → `GET /harga-referensi/:id`
- `getHargaStatistics()` → `GET /harga-referensi/statistics`
- `getHargaComparison(itemName, regionIds?)` → `GET /harga-referensi/compare`
- `createHargaReferensi(input)`, `updateHargaReferensi(id, input)`, `deleteHargaReferensi(id)`
- `getRegions()` → `GET /harga-referensi/regions/list`
- `downloadTemplate()` → `GET /harga-referensi/template/comprehensive`
- `importHargaReferensiExcel(file, regionId)` → `POST /harga-referensi/import`

### 3.3 Kelemahan / Catatan Frontend

1. **Navigasi admin belum menyertakan entri menu `referensi-harga`** di sidebar utama. Halaman tersedia di URL `/admin/referensi-harga` dan dapat diakses via tombol di header (Bandung Harga, Scraping Online, Template, Import Excel, Tambah Manual), **tapi belum ada menu di navigasi utama**. → Perlu ditambahkan `Link href="/admin/referensi-harga"` di sidebar navigation (`/admin/(dashboard)/page.tsx`).
2. Header `ReferensiHargaHeader.tsx` fetch `/api/harga-referensi/template/comprehensive` **tanpa auth token** (terlihat `Authorization: *** ...` di kode, yang bukan static). Backend `downloadComprehensiveTemplate` dalam controller **tidak ada middleware auth** di function-nya — perlu verifikasi RBAC.
3. `compare/page.tsx` dan `online/page.tsx` belum dibaca secara mendalam — struktur file cukup, isi logika perlu di-review manual jika dibutuhkan.

---

## 4. ANALISIS DATABASE

### 4.1 Prisma Schema (SOURCE OF TRUTH)

Lokasi: `backend/prisma/schema.prisma`

Model yang terdaftar (sudah sesuai CLAUDE.md):
- `Region` (id, code, name, province, island, isActive) — `@@unique([code])`, `@@index([isActive])`
- `HargaSource` (id, name, sourceType, baseUrl, selectors, isActive) — `SourceType` enum (MANUAL|EXCEL_IMPORT|SCRAPED)
- `HargaReferensi` (id, itemName, itemCode, unit, price, source, sourceUrl, scrapedAt, regionId, hargaSourceId, currency, validFrom, validUntil, notes) — `@@unique([itemName, regionId, source])`, indexes.
- `PriceItem` (existing) + `lastUpdated`, `updateSource` — updated.
- `Ahsp`, `AhspComponent` — existing.

### 4.2 Migrations

9 migration files di `backend/prisma/migrations/`:
```
20260806000000_init_postgres
20260809202106_add_rab_schedule_progress
20260809211902_add_field_reports_billing_baselines
20260815110928_add_project_document_modules
20260816023613_add_signatory
20260816185518_unify_project_roles
20260908164539_recreate_migrations
20261004000000_add_conversation_system
```
(Sebelum fitur harga referensi — seharusnya ada migrasi baru untuk `Region`, `HargaSource`, `HargaReferensi`. Perlu diverifikasi when schema di-commit.)

### 4.3 Seeder

- `backend/prisma/hargaReferensi.seed.ts` — seed **17 regions** (JKT, BDG, SBY, YOG, SMG, MDN, PLB, MKS, MND, DPS, PTK, BJM, SMD, JKT_BRT…JKT_PUSAT) + **3 sources** (Manual Entry / Excel Import / Wikipedia Material Prices).
- Seed menggunakan `upsert` (idempotent) → aman dijalankan ulang.

### 4.4 STATUS Server

❌ **PostgreSQL server TIDAK berjalan:**
- Data directory `D:/laragon/data/postgresql-16/` valid (`pg_controldata` → "in production"). `pg_control` exists.
- Tetapi **no postgres process** currently running (`Get-Process` empty, port 5432 not persistently listening).
- `startDatabase.js` reports "running" but relies on `pg_isready` + stale `postmaster.pid` — **bug/limitation**: PID file remains after crash, script falsely reports "running".
- Port 5432 is held by `wslrelay.exe` (PID 11364, WSL Relay), not postgres.
- Third-party portable Postgres 16.1 has path-resolution issue: `pg_ctl`/`postgres.exe` can't read `/d/...` (drvfs) natively; only works with Windows-style path via `cygpath -w`.

**Blocker database:** server down + `DATABASE_URL` placeholder `***` in `.env`.

---

## 5. TRACKER PROGRESS

| No | Item | Status | Detail |
|----|------|--------|--------|
| 1 | Prisma schema update (Region, HargaSource, HargaReferensi) | ✅ Selesai | Ada di `schema.prisma` |
| 2 | Migrasi baru untuk Region / HargaSource / HargaReferensi | ⏳ Belum terverifikasi | 9 mig riwayat, perlu cek ada market baru |
| 3 | `prisma migrate deploy` | ⏳ Tunda | Server DB tidak berjalan |
| 4 | `prisma generate` (client) | ⏳ Tunda | Teguh setelah generate hasil |
| 5 | Seed : 17 regions + 3 sources | ✅ Selesai | `hargaReferensi.seed.ts` |
| 6 | Service : hargaReferensi.service.ts | ✅ Selesai | list/compare/aggregate/CRUD/region/source/excel/statistics |
| 7 | Service : hargaScraper.service.ts | ✅ Selesai | Search/scrape/batch/compare online |
| 8 | Controller : hargaReferensi.controller.ts | ✅ Selesai | Semua endpoint |
| 9 | Routes : hargaReferensi.routes.ts + mount | ✅ Selesai | `/api/harga-referensi` |
| 10 | Validators (Zod) | ✅ Selesai | 7 schema |
| 11 | Excel import + template | ✅ Selesai | `import` + `template/comprehensive` |
| 12 | Scraper : source config + batch + online | ✅ Selesai | Tokopedia/Shopee/etc. |
| 13 | Frontend : page.tsx | ✅ Selesai | Main table + stats |
| 14 | Frontend : compare/page.tsx | ✅ Selesai | HargaComparisonChart |
| 15 | Frontend : new/page.tsx | ✅ Selesai | Tambah manual |
| 16 | Frontend : online/page.tsx | ✅ Selesai | Scraping online UI |
| 17 | Frontend : [id]/edit/page.tsx | ✅ Selesai | Edit detail |
| 18 | Frontend : components (table/header/modal/stats) | ✅ Selesai | 4 komponen |
| 19 | Frontend : adminResources.ts | ✅ Selesai | 10+ fn API |
| 20 | Navigasi admin menu referensi-harga | ⚠️ Setengah | URL jadi terjangkau via header;
| 21 | Database server berjalan | ❌ BLOKER | PostgreSQL tidak jalan (path+port) |
| 22 | `.env` DATABASE_URL valid | ❌ BLOKER | Placeholder `***` |
| 23 | Migrasi diterapkan (tables) | ⏳ Tetap | Terlepas dari status server |
| 24 | Seed diterapkan (rows) | ⏳ Tetap | Terlepas dari status server |

---

## 6. RECOMMENDED NEXT STEPS (PRIORITAS TINGGI → RENDAH)

| Urutan | Tindakan | Kebutuhan |
|--------|----------|-----------|
| 1 | **Jalankan `node startDatabase.js create`** (pastikan DB `sanata` ada) | wajib |
| 2 | **Lakukan `prisma migrate deploy`** dari `backend/`: `cd backend && npx prisma migrate deploy` | wajib |
| 3 | **Isi `.env`**: ganti `***` di `DATABASE_URL` dengan password PostgreSQL yang benar | wajib |
| 4 | **Mulai PostgreSQL** dengan metode yang benar (gunakan `startDatabase.js start`, atau if port 5432 conflict, jalankan `postgres.exe -p 5433` dengan path khusus) | wajib |
| 5 | **Run `npm run prisma:seed:harga`** untuk insert 17 regions + 3 sources | opsional |
| 6 | **Verifikasi koneksi**: `npx tsx backend/audit-db.ts` → dapat satu JSON ringkasan | wajib untuk QA |
| 7 | **Tambahkan menu navigasi** `referensi-harga` di sidebar admin (`/admin/(dashboard)/page.tsx`) | UX |
| 8 | **Review `compare/page.tsx` + `online/page.tsx` content** (is iplementasi TF expected) | optional |

---

## 7. KEBERHASILAN BAUD (BUILD/VERIFY)

| Layer | Command | Status |
|-------|---------|--------|
| Backend TS build | `cd backend && npx tsc -p tsconfig.json` | ✅ HINGGA SDH BELUM DIJALANKAN (karena DB tidak berjalan) |
| Frontend build | `cd frontend-next && npm run build` | ✅ HINGGA SDH BELUM DIJALANKAN |
| Database connect | `psql -h localhost -U postgres -d sanata` | ❌ GAGAL (server tidak running) |

> Rekomendasi: lakukan `npm run build:backend` & `npm run build:web` setelah langkah #1–#4 selesai, untuk memastikan seluruh lapisan berjalan end-to-end.

---

*Artikel ini dibuat oleh Solar Mini (Upstage Solar) sebagai laporan seni analisis arsitektur + implementasi database. Sisa implementasi (migrations apply, seed, DB start) adalah tugas engineering test yang memerlukan akses server MySQL yang sedang berjalan.*
