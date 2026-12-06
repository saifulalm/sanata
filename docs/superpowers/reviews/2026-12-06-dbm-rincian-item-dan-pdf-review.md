# Review Kode — DBM Rincian Item & PDF (commit b59e657..358a0af)

Tanggal: 2026-12-06
Reviewer: sesi Hermes (subagent reviewer gagal karena kehabisan output token — review dilakukan manual terarah)

## Ringkasan

Enam commit (Task 1–6 dari plan `docs/superpowers/plans/2026-12-06-dbm-rincian-item-dan-pdf.md`).
Semua test hijau (backend 72 test DBM, frontend 39 test DBM), `tsc --noEmit` bersih, lint bersih,
build Next.js sukses, dan verifikasi end-to-end lewat HTTP nyata + browser.

Tiga bug nyata ditemukan dan diperbaiki saat verifikasi (bukan saat menulis kode):

| # | Bug | Dampak | Perbaikan |
|---|-----|--------|-----------|
| 1 | Route handler PDF diletakkan di `/api/...` | Selalu 404 — rewrite `/api/:path*` (Next config + nginx) mengarahkan path itu ke backend | Dipindah ke `/admin/cash-advances/[id]/pdf` |
| 2 | Baris item yang baru disimpan tak tampil | Data ada di DB tapi hilang dari layar | Editor menyimpan state lokal; server action mengembalikan baris tersimpan |
| 3 | `router.refresh()` tak menyuntikkan DBM terbaru ke state client | Form menampilkan data lama | `useEffect` pensinkronan berbasis tanda daftar id |

## Verifikasi yang dijalankan

| Verifikasi | Cara | Hasil |
|---|---|---|
| Total item dihitung server | POST item 2 × 184.500 | server balas `total: "369000"` — total tak pernah dari klien |
| Item terkunci setelah dikirim | `assertEditable` di service (bukan hanya UI) | DRAFT/REJECTED saja |
| Nomor PDF unik | `findFirst` bentrok + `@unique` kolom | 409 dengan pesan menyebut nomornya |
| PDF valid | `curl` → `%PDF-1.3`, 3.739 byte | 200 `application/pdf` |
| Isi PDF benar | ekstraksi teks pymupdf | judul, header RM, 4 item, budget, RECAP, 3 blok tanda tangan, lampiran nota |
| Rekonsiliasi | teks PDF | Dipakai site 2.234.000, office 1.212.500, budget site 1.250.000.000, remaining 1.247.766.000 |
| Route handler PDF | `fetch` dari halaman admin | 200 `application/pdf`, `%PDF-1.3` |
| Panel admin | browser (CDP) | kolom Nomor PDF, tombol Unduh PDF, editor item, metadata terisi |
| Simpan item | browser | baris langsung tampil, ringkasan ikut menyetor (3.990.500) |
| Traversal path | `id=..%2F..%2Fauth%2Frefresh` | 404 JSON dari backend — tak ada SSRF/path traversal |
| Item pecahan | quantity 2,5 | total 1.212.500 (2,5 × 485.000) — benar, pembulatan di akhir |

## Temuan — sudah diperbaiki

### 1. Route handler PDF tak terjangkau (Critical)
`frontend-next/src/app/admin/cash-advances/[id]/pdf/route.ts`

`next.config.ts` me-rewrite **seluruh** `/api/:path*` ke backend, dan nginx produksi punya
`location /api/` yang sama. Route handler di bawah `/api/` tak pernah dijalankan — request
diteruskan ke Express yang membalas `404 Route not found`.

Perbaikan: path dipindah ke `/admin/cash-advances/[id]/pdf`.

### 2. Baris item baru hilang dari layar (Important)
`frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceItemEditor.tsx`

`router.refresh()` tak pernah menyuntikkan objek DBM terbaru ke state client; props `items`
tetap berisi data lama sampai halaman dinavigasi ulang. Baris yang disimpan ada di DB tapi
tak tampil — pemakai mengira simpanannya gagal dan menyimpan dua kali.

Perbaikan: state lokal `barisTersimpan`; server action kini mengembalikan baris tersimpan
(termasuk `total` hitungan server) supaya tabel langsung menyetor.

### 3. `router.refresh()` tak menyegarkan state (Important)
`frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceItemEditor.tsx`

Penyinkronan `useEffect` berbasis daftar id — menyelaraskan tiap render akan menimpa baris
yang baru ditambahkan lewat peramban, karena props-nya masih lama.

## Temuan — tersisa (ditinggalkan, bukan diperbaiki di commit ini)

### Minor 1 — Nomor baris tak dirapikan setelah hapus
`backend/src/services/cashAdvanceItem.service.ts:194`

`order` dihitung dari `_max.order + 1`. Setelah baris nomor 2 dihapus, baris berikutnya
mempunyai `order` 3 lalu 4 — nomor baris di PDF melompat (1, 3, 4). Angka `order` tetap
monoton naik sehingga urutan tampilan benar; hanya penomoran yang bolong.

Dampak: dokumen cetak terlihat sedikit melompat. Tidak merusak perhitungan.
Kalau dokumen acuan menuntut nomor urut rapat, `order` perlu dirapikan setelah hapus.

### Minor 2 — Tak ada batas total item terhadap nominal DBM
`backend/src/services/cashAdvanceItem.service.ts`

Total item boleh melampaui nominal DBM (uang muka). PDF lalu menampilkan sisa negatif
(`Remaining` negatif) — perilaku ini memang disengaja di spec ("sisa negatif harus terlihat"),
jadi bukan bug, tapi tak ada peringatan eksplisit saat menyimpan.

Dampak: pemakai baru sadar setelah mencetak PDF.

### Minor 3 — `status` kolom PDF menampilkan alokasi, bukan `itemStatus`
`backend/src/services/cashAdvancePdf.service.ts:209`

Kolom `Status` di PDF berisi "By Site"/"By Office" (hasil turunan `allocation`), sementara
kolom `itemStatus` di database tak pernah dicetak. Ini mengikuti dokumen acuan (spec §3.3),
jadi disengaja — tapi berarti data `itemStatus` yang diisi pemohon hilang di dokumen cetak.

Dampak: kolom `itemStatus` di DB adalah data mati.

### Minor 4 — `itemDate` ditolak bila bukan tanggal kalender nyata
`backend/src/validators/cashAdvanceItem.validator.ts:20`

Tanggal `2026-02-30` ditolak. Ini disengaja (dokumen mengikat; `Date.parse` akan
menggeser 29 Februari ke 1 Maret diam-diam). Dicatat agar tak dianggap bug.

## Declined to judge

- **Performa `SELECT … FOR UPDATE` pada `cash_advances`** untuk setiap penyuntingan item:
  mengunci baris induk memang tepat untuk mencegah balapan nomor baris, tapi aku tak
  mengukur dampaknya di bawah beban bersamaan.
- **Keamanan `id` pada route handler PDF**: id diteruskan apa adanya ke backend; backend
  menjawab 404 untuk id tak dikenal dan `requireRole("ADMIN","EDITOR")` menjaga gerbang.
  Aku tak bisa menilai apakah role EDITOR boleh melihat DBM proyek yang bukan miliknya —
  ini perilaku warisan modul DBM yang ada, bukan perubahan commit ini.
- **`pdfkit` sebagai mesin PDF**: keandalan render unicode font bawaan sudah teruji lewat
  teks PDF hasil ekstraksi (semua karakter tampil benar). Aku tak menilai font embedding.

## Rulings yang perlu diverifikasi

| Ruling | Verifikasi |
|---|---|
| Task 5: halaman PDF A3 landscape (1190,5 × 841,9 pt), bukan A4 | Benar — tabel 14 kolom butuh 1139,5 pt; A4 landscape hanya menyisakan 785,9 pt |
| Task 6: route handler PDF di path di luar `/api/` | Benar — terbukti 404 saat di `/api/` |
| Task 6: state lokal untuk baris item | Benar — terbukti baris hilang dari layar tanpa state lokal |
| Task 6: metadata dipisah ke komponen sendiri | Netral — tidak ada temuan |
| Task 3: format nomor PDF ditegakkan di service | Benar — service dipanggil langsung tanpa validator di beberapa jalur |

## Catatan untuk sesi berikutnya

- Subagent reviewer gagal karena model kehabisan output token. Untuk review kode pada
  diff besar, jalankan **beberapa subagent kecil per area** (backend / frontend / keamanan),
  bukan satu subagent untuk seluruh branch.
- `NEXT_PUBLIC_API_URL` di-inline saat `next build`. Verifikasi yang melibatkan frontend
  **wajib** rebuild dengan env yang benar, atau request akan mendarat ke API lama.
