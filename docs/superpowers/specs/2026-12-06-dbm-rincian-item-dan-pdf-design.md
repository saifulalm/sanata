# DBM Rincian Item & Dokumen PDF "Deklarasi Cash Advance" — Desain

**Tanggal:** 2026-12-06
**Sumber:** PDF `001/DBM/SNT-RSP-PP_signed.pdf` (Deklarasi Cash Advance, Project Risera Padel Club, 03 Desember 2026)
**Status:** menunggu persetujuan — belum ada kode produksi yang ditulis

---

## 1. Tujuan

Dokumen DBM (uang muka) yang sekarang di sistem hanya menyimpan persentase dan
nominal. Dokumen yang dipakai lapangan jauh lebih rinci: ada daftar item ration
(apa saja yang dibiayai dari uang muka itu), ada rekonsiliasi sisa kas di site,
dan ada tiga tanda tangan.

Tujuan desain ini: **membuat DBM di sistem bisa autant itu dengan dokumen
lapangan, dan bisa dicetak sebagai PDF dengan bentuk yang sama.**

## 2. Apa yang sudah ada (terverifikasi di kode)

| Komponen | Lokasi | Status |
|---|---|---|
| Model `CashAdvance` + enum status | `backend/prisma/schema.prisma:1984` | ada |
| Service DBM (alur, batas kontrak, pencairan) | `backend/src/services/cashAdvance.service.ts` | ada |
| Helper perhitungan murni | `backend/src/services/cashAdvance/calc.ts` | ada |
| Validator Zod | `backend/src/validators/cashAdvance.validator.ts` | ada |
| Controller + rute | `backend/src/controllers/cashAdvance.controller.ts`, `backend/src/routes/cashAdvance.routes.ts` | ada |
| UI admin (board + form) | `frontend-next/src/app/admin/(dashboard)/cash-advances/` | ada |
| Penomoran dokumen | `backend/src/services/documentNumber.service.ts` (seri `DBM` → `DBM/001/XII/2026`) | ada |
| Master penanda tangan | model `Signatory` | ada |
| Pustaka PDF | `pdfkit` di `backend/package.json` | sudah terpasang, dipakai `clientPortal.controller.ts` |

Tidak ada model rincian item DBM. Tidak ada generator PDF di sisi admin.

## 3. Struktur dokumen acuan (dibaca dari geometri grid PDF)

Halaman 1 berukuran A4 landscape (1190,5 × 841,9 pt).

### 3.1 Header

| Elemen | Nilai pada contoh | Sumber |
|---|---|---|
| RM Number | `001/DBM/SNT-RSP-PP` | field baru |
| RM Date | 03 Desember 2026 | field baru |
| Invoice Due Date | 03 -10 Desember 2026 | field baru |
| Page | `1 of 2` | dihitung |
| Judul | `DEKLARASI CASH ADVANCE` | tetap |
| Nama proyek | `Project Risera Padel Club` | `Rab.title` |
| Note | `Project Bodyfit Cikajang Tahap III (Kerja Tambah/Retensi)` | field catatan DBM |

### 3.2 Tabel budget (2 baris: SITE, OFFICE)

Kolom: `DELIVERY` | nomor SBM | `NILAI` | `TAMBAHAN CA` | `TOTAL MATERIAL` | `APPROVED` | `KETERANGAN`.

Pada contoh: SITE = `001/SBM/SNT-SNT-RSP-PP`, NILAI `Rp 754.000`, TOTAL MATERIAL
`Rp 754.000`, APPROVED `Rp 754.000`; OFFICE = nominal kosong.

### 3.3 Tabel item ration — inti dokumen

Batas kolom (pt, dari garis grid vektor PDF):
`28,6 | 52,3 | 172,3 | 308,2 | 404,1 | 458,2 | 495,0 | 565,5 | 659,5 | 765,5 | 850,5 | 929,1 | 985,9 | 1101,4 | 1168,2`

| # | Kolom | Lebar | Isi baris 1 | Ket |
|---|---|---|---|---|
| 1 | `NO` | 23,6 | `1` | nomor urut |
| 2 | `u` | 120,0 | `Jumat, 20 November 2026` | tanggal pemakaian (header singkatan "u") |
| 3 | `DESKRIPSI` | 135,9 | `Lem Prima D` | nama item |
| 4 | `POST` | 95,9 | — | kode pos biaya |
| 5 | `CATEGORY` | 54,1 | `PROJECT` | `PROJECT` / `INTERNAL` / `UP` / `EXTERNAL` |
| 6 | `QTY` | 36,8 | `2` | jumlah |
| 7 | `SATUAN` | 70,5 | `Gln` | satuan |
| 8 | `NILAI` | 94,1 | `Rp 184.500` | harga satuan |
| 9 | `AKOMODASI` | 105,9 | — | kosong pada contoh |
| 10 | `OTHER` | 85,0 | — | kosong pada contoh |
| 11 | `TOTAL` | 78,6 | `Rp 369.000` | **= QTY × NILAI** (2 × 184.500 ✓) |
| 12 | `Status` | 56,8 | `By Site` | **alokasi site/office** |
| 13 | `Evidence` | 115,5 | `001.1/DBM/SNT-RSP-PP` | nomor nota lampiran |
| 14 | `KETERANGAN` | 66,8 | — | bebas |

**Verifikasi aritmetika:** 369.000 + 42.000 + 11.000 + 19.000 + 28.500 + 200.000 + 44.000
= **713.500** = persis nilai `Digunakan sesuai DBM` dan `TOTAL` di dokumen.
`Budget SBM 754.000 − 713.500 = 40.500` = `Remaining` = `UANG di SITE` = `SALDO LAPANGAN`.

### 3.4 Blok RECAP (3 kolom × 3 baris)

Kolom: `By Office` | `By Site` | (kolom ketiga = ringkasan `UANG di SITE` / `SISA UANG di OFFICE`).
Baris: `Budget SBM (transfer by HO)` / `Budget SBM (transfer by HO + sisa kas)` /
`Digunakan sesuai DBM` / `Remaining`.

### 3.5 Blok tanda tangan

Tiga pihak, rata-rata bawah tabel, dengan kota + tanggal di atas nama:

| Kolom | Judul | Nama pada contoh |
|---|---|---|
| kiri | `PEMOHON & PENERIMA DANA DI LAPANGAN` | Maulana Hasbi Hambali |
| tengah | `DISETUJUI` | Hadi Fathu Masykury |
| kanan | `DISETUJUI` | Rangga Arya Madini |

Kota/tanggal: `Tangerang`, `Kamis, 03 Desember 2026`.

### 3.6 Lampiran

`LAMPIRAN NOTA` — daftar nomor nota (`001.1/DBM/...` s.d. `001.7/DBM/...`),
terisi otomatis dari kolom `Evidence` item. Halaman 2 PDF; halaman 3 kosong.

---

## 4. Keputusan desain

### 4.1 D1 — Penomoran ganda, sistem tak diubah

Nomor internal DBM (`DBM/001/XII/2026`) **tetap** dipakai sistem seperti
sekarang — ia yang tertanam di `DocumentCounter`, sudah jadi acuan uji, dan
mengikat pemotongan termin.

Nomor PDF (`001/DBM/SNT-RSP-PP`) adalah field baru `documentNumber` pada
`CashAdvance`, diisi manual oleh pemohon. PDF menampilkan keduanya.

*Ruling (user):* "Nomor PDF = format baru, sistem tetap pegang DBM/001/XII/2026
sebagai nomor internal (kedua nomor ditampilkan di PDF)". *Biaya kalau salah:*
satu kolom tambahan + validator; penomoran otomatis yang ada tak tersentuh.

Format `001/DBM/SNT-RSP-PP` = `<urutan>/<jenis>/<kode proyek>`. `Rab` **tidak**
punya kolom kode proyek — `number`-nya `RAB-2026-007`, yang tak cocok dengan
`SNT-RSP-PP`. Maka `documentNumber` diisi bebas (tanpatemplate), divalidasi
pola `^\d{3}/DBM/[A-Z0-9-]+$`, dan unik.

### 4.2 D2 — Satu dokumen, bukan modul baru

Rincian item **melekat pada** `CashAdvance` yang ada (relasi 1-banyak), bukan
dokumen terpisah.

Alasan: PDF itu sendiri bertuliskan "DEKLARASI CASH ADVANCE" dengan nomor
`001/DBM/...` — ia adalah DBM, bukan dokumen lain. Dan user sudah memilih
sistem tetap memegang DBM yang ada.

Konsekuensi yang disengaja:
- `amount` (nominal DBM) **tetap** dihitung dari persentase × nilai kontrak
  seperti sekarang. Rincian item adalah ** breakdowns** — boleh tak sama
  dengan `amount` (dokumen acuan: budget 754.000 vs DBM persen kontrak yang
  lain). Aturan kesesuaian_amount-vs-total-item TIDAK dipaksakan di Fase 1;
  hanya ditampilkan sebagai ringkasan.
- Pemotongan termin **tidak** berubah.

### 4.3 D3 — Model data baru

#### `CashAdvanceItem` (tabel `cash_advance_items`)

| Field | Tipe | Kolom PDF | Keterangan |
|---|---|---|---|
| `id` | `String @id @default(cuid())` | — | |
| `cashAdvanceId` | `String` | — | FK → `CashAdvance`, `onDelete: Cascade` |
| `order` | `Int @default(0)` | NO | nomor urut baris |
| `itemDate` | `DateTime?` | `u` | tanggal pemakaian |
| `description` | `String` | DESKRIPSI | nama item, wajib |
| `post` | `String?` | POST | kode pos biaya |
| `category` | `String?` | CATEGORY | `PROJECT`/`INTERNAL`/`UP`/`EXTERNAL` |
| `quantity` | `Decimal @db.Decimal(15,3)` | QTY | |
| `unit` | `String` | SATUAN | |
| `unitPrice` | `Decimal @db.Decimal(18,2)` | NILAI | harga satuan |
| `total` | `Decimal @db.Decimal(18,2)` | TOTAL | **dihitung server** = qty × harga |
| `allocation` | `String?` | Status | `SITE`/`OFFICE` → "By Site"/"By Office" |
| `otherAmount` | `Decimal? @db.Decimal(18,2)` | OTHER | |
| `accommodation` | `String?` | AKOMODASI | bebas |
| `itemStatus` | `String?` | — | kolom Status *semantik*; lihat D4 |
| `evidence` | `String?` | Evidence | nomor nota |
| `note` | `String?` | KETERANGAN | bebas |

Index: `@@index([cashAdvanceId])`.

#### Field baru pada `CashAdvance`

| Field | Tipe | Isi |
|---|---|---|
| `documentNumber` | `String? @unique` | nomor PDF `001/DBM/SNT-RSP-PP` |
| `rmDate` | `DateTime?` | RM Date |
| `invoiceDueDate` | `DateTime?` | Invoice Due Date |
| `signerName` | `String?` | kolom kiri (pemohon & penerima dana) |
| `signerTitle` | `String?` | jabatan kolom kiri |
| `approverName` | `String?` | kolom tengah |
| `approverTitle` | `String?` | jabatan kolom tengah |
| `directorName` | `String?` | kolom kanan |
| `directorTitle` | `String?` | jabatan kolom kanan |
| `signPlace` | `String?` | kota pada blok tanda tangan |
| `signatureDate` | `DateTime?` | tanggal pada blok tanda tangan |

#### Model `CashAdvanceBudgetLine` (tabel `cash_advance_budget_lines`) — Fase 2

| Field | Tipe | Kolom PDF |
|---|---|---|
| `cashAdvanceId` | `String` | — |
| `order` | `Int` | — |
| `delivery` | `String` | DELIVERY (`SITE`/`OFFICE`) |
| `sbmNumber` | `String?` | nomor SBM (`001/SBM/...`) |
| `materialAmount` | `Decimal @db.Decimal(18,2)` | NILAI |
| `additionalCa` | `Decimal @db.Decimal(18,2)` | TAMBAHAN CA |
| `totalMaterial` | `Decimal @db.Decimal(18,2)` | TOTAL MATERIAL |
| `approvedAmount` | `Decimal @db.Decimal(18,2)` | APPROVED |
| `note` | `String?` | KETERANGAN |

### 4.4 D4 — Pemetaan kolom yang ambigu

Pada PDF acuan, teks `By Site` jatuh di bawah header `Status`, bukan di bawah
`AKOMODASI`. Inijejak spreadsheet asal: kolomnya bergeser.

Keputusan: **PDF yang dihasilkan meniru dokumen acuan persis** — nilai
alokasi (By Site / By Office) dicetak pada kolom `Status`, kolom `AKOMODASI`
menampilkan kolom `accommodation` yang terpisah.

*Ruling:* "tampilkan persis seperti PDF" — jadi yang dipegang adalah
kesesuaian bentuk dokumen, bukan penamaan kolom yang rapi.
*Biaya kalau salah:* satu baris pencetakan; data di DB tetap terpisah
(`allocation` vs `accommodation`), jadi pemetaan bisa ditukar tanpa migrasi.

### 4.5 D5 — Tanda tangan

Tiga kolom tanda tangan diisi dari master `Signatory` (pilih nama + jabatan),
dengan pratinjau otomatis: kolom tengah memakai nama pemeriksa DBM
(`reviewedBy`), kolom kiri memakai nama pengaju (`requestedBy`) yang bisa
diubah, kolom kanan diisi manual.

*Ruling:* pakai master `Signatory` yang sudah ada — konsisten dengan
`ProjectLetter` dan `Quotation` yang memakainya. Menambah master baru
membuang data yang sudah ada.
*Biaya kalau salah:* field signature tetap berupa teks bebas di DB, jadi
berpindah ke input manual tanpa migrasi.

### 4.6 D6 — Rekonsiliasi dihitung, bukan disimpan

`Budget SBM`, `Digunakan sesuai DBM`, `Remaining`, `UANG di SITE`,
`SISA UANG di OFFICE`, `SALDO LAPANGAN` — semuanya **dihitung** saat render
PDF dari baris budget + item, tak disimpan. Menyimpan hasil turunan berarti
nilainya bisa basi begitu item berubah.

Rumus:
- `digunakan` = Σ `total` item dengan `allocation = SITE` (kolom By Site)
- `digunakanOffice` = Σ `total` item dengan `allocation = OFFICE`
- `sisaSite` = `budgetSite` − `digunakan`
- `sisaOffice` = `budgetOffice` − `digunakanOffice`
- `saldoLapangan` = `sisaSite` (nilai `UANG di SITE` pada contoh: 40.500 ✓)

### 4.7 D7 — PDF

Generator di `backend/src/services/cashAdvancePdf.service.ts` memakai
`pdfkit` (sudah terpasang). Rute:
`GET /api/cash-advances/:id/pdf` → unduh PDF.

Karakteristik:
- A4 **landscape**, margin 28 pt — mengikuti ukuran dokumen acuan.
- `RM Number / RM Date / Invoice Due Date` di kanan atas, `Page x of y` di
  bawah header.
- Tabel item memakai `headerRows: 1` supaya baris header **mengulang** di
  setiap halaman (fitur `PDFTable` pdfkit).
- Tanda tangan: tiga kolom, kota + tanggal di atas nama, garis bawah.
- `LAMPIRAN NOTA` sebagai halaman terakhir berisi daftar nomor `Evidence`
  unik; tanpa file nota (PDF acuan juga hanya menulis nomor).
- Nomor halaman "x of y" harus know jumlah halaman → pakai `bufferPages: true`
  lalu tulis ulang di akhir.

### 4.8 D8 — Alur kerja

Item boleh disunting selama DBM berstatus `DRAFT` atau `REJECTED` (sama
dengan aturan isi DBM sekarang). Setelah `SUBMITTED`, isi terkunci.

## 5. Batasan Fase 1 (scope)

**Termasuk:**
- Model `CashAdvanceItem` + field baru pada `CashAdvance`
- CRUD item (tambah, ubah, hapus, susun ulang) melalui service DBM
- Kolom item & tanda tangan di form admin
- Nomor PDF + RM Date + Invoice Due Date di form admin
- Generator PDF (`pdfkit`) + rute unduh
- Rekonsiliasi (Budget/Digunakan/Remaining/Sisa kas) dihitung & dicetak
- Blok `LAMPIRAN NOTA`

**Tidak termasuk (Fase 2):**
- Tabel budget per kategori (`SBM`, `TAMBAHAN CA`, `TOTAL MATERIAL`,
  `APPROVED`) sebagai entri — model `CashAdvanceBudgetLine` sudah
  dirancang, tapi Fase 1 mengisinya **dari satu DBM** memakai `amount` DBM
  sebagai budget SITE, dan 0 untuk OFFICE. (Kolom budget akan dicetak.)
- Lampiran berkas nota (hanya nomor nota yang dicetak, seperti PDF acuan)
- Tanda tangan digital (cukup cetak nama & garis tanda tangan)
- Import Excel
- Hubungan DBM ini dengan termin

## 6. Yang di luar lingkup

- Mengubah perhitungan `amount` DBM dari persen kontrak menjadi total item
- Mengubah pemotongan DBM di termin
- Mengubah penomoran dokumen internal DBM
- Otomatisasi transfer HO → site (tidak ada integrasi bank di sistem)

## 7. Risiko

| Risiko | Mitigasi |
|---|---|
| `total` item tak sama dengan `amount` DBM →(user bingung | Tampilkan keduanya berdampingan di PDF sebagai "Budget" vs "Digunakan"; tak dipaksakan |
| Tabel item pdfkit meluber saat baris banyak | `headerRows: 1` + paginasi otomatis pdfkit; uji 40+ baris |
| Penomoran PDF bentrok | `@unique` + validasi di service dengan pesan galat yang menyebut nomornya |
| Perubahan signature setelah `SUBMITTED` | terkunci di service, sama seperti isi DBM |
| Vite/Next build tak memuat halaman baru | gate `next build` + `BUILD_ID` berubah |

## 8. Yang perlu diketahui builder

1. **Semua komentar kode dalam Bahasa Indonesia.**
2. **Backend CommonJS** — `import.meta` tak valid; pakai `__dirname`.
3. **Route statis/prefix wajib di atas `/:id`.** Rute `/cash-advances/:id/pdf`
   aman (dua segmen), tapi tetap didaftarkan sebelum `router.get("/:id")`.
4. **`pdfkit` diimpor dinamis** (`await import("pdfkit")`) seperti di
   `clientPortal.controller.ts` — modul ini berat, tak perlu dimuat saat boot.
5. **Angka dikirim sebagai string** dari backend (`Prisma.Decimal.toString()`),
   bukan `number` — presisi rupiah. Ikuti pola `src/lib/cashAdvance.ts`.
6. **Frontend**: komponen client wajib `"use client"`. Server action di
   `actions.ts` yang sudah ada. `useTransition` untuk pending state.
7. **`React 19` + MUI tak relevan di modul ini** — halaman DBM memakai
   komponen `ui.tsx` (`Panel`, `btn`, `inputClass`).
8. **TDD wajib** — test service dengan Prisma di-mock (`vi.hoisted()`),
   test PDF dengan memeriksa teks hasil.

## 9. Perintah verifikasi

```bash
cd backend && npx vitest run tests/cashAdvance.items.test.ts
cd backend && npx vitest run tests/cashAdvance.pdf.test.ts
cd backend && npm run typecheck
cd frontend-next && npx tsc --noEmit
cd frontend-next && npm run lint
cd frontend-next && npx next build   # BUILD_ID harus berubah
```

Verifikasi PDF: generate lewat HTTP nyata, ambil PDF, render ke gambar,
periksa tabel/signaturanya secara visual.
