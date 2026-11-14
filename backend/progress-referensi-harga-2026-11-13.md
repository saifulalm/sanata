# Progress — Integrasi Referensi Harga AHSP (13 November 2026)

Sesi ini melanjutkan sesi yang terpotong di tengah (laporan `progress-referensi-harga-2026-11-12.md`).
Fokus: menutup celah antara backend yang sudah mendukung harga per-daerah dengan UI yang
belum memakainya, serta membuat harga daerah benar-benar terpakai di perhitungan AHSP.

---

## ✅ Done — Celah yang Ditutup

| # | Celah | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | `bulkCreate` tidak menautkan `priceItemId`/`hargaSourceId` | Harga hasil bulk import tak pernah dipakai AHSP, walau datanya benar | `resolvePriceItemId` + `resolveHargaSourceId` dipanggil di `bulkCreate` | `priceItemId` terisi pada baris bulk |
| 2 | `bulkCreate` tidak mencatat `HargaHistory` | Tren harga kosong setelah import — riwayat cuma ada untuk create/update manual | `recordHargaHistory` dipanggil (CREATED / IMPORTED / SCRAPED), hanya saat harga benar-benar berubah | `GET /history` menampilkan baris bulk |
| 3 | Bulk validator mewajibkan `regionId` per-item | Request bulk selalu **422 "items.0.regionId: Required"** padahal `regionId` sudah ada di level bulk | `bulkItemSchema` = `hargaReferensiSchema.omit({regionId, source})` + optional per-item | Bulk POST → **201** |
| 4 | Bulk item tak bisa punya daerah/sumber sendiri | Pengecualian per item mustahil | `item.regionId` / `item.source` opsional, fallback ke nilai bulk | — |
| 5 | `priceItemId` tak bisa dilepas dari form edit | User tak bisa diputuskan tautannya | `null`_now means "lepas", `undefined` = "jangan diubah" | `PUT {"priceItemId":null}` → `priceItemId: None` |
| 6 | Form new/edit tak punya field tautan Harga Satuan | Harga daerah tak bisa ditautkan manual | Komponen baru `PriceItemLinkSelect` (dropdown 18 price item aktif) | Dropdown terisi di UI |
| 7 | Halaman AHSP tak punya filter daerah | Backend sudah dukung `?regionId=` tapi UI tak pernah mengirimnya | Dropdown "Daerah acuan" di toolbar AHSP + `getAhspList({regionId})` | AHSP berubah 1.301.850 → 3.306.490 |
| 8 | Harga Satuan tak menampilkan provenance | User tak tahu harga terakhir diubah kapan & dari mana | Kolom "Diperbarui" (badge asal + tanggal) | Tabel harga satuan |
| 9 | Badge sumber harga daerah tak tampil di detail AHSP | User tak bisa bedakan harga master vs harga daerah | Badge kode daerah + nama sumber per baris komponen | Badge `JKT` + `SAMPLE` tampil |
| 10 | Satuan kustom membuat dropdown kosong | `<select>` tanpa opsi cocok → `unit` kosong → **422** | `unitOptions` menyertakan satuan aktif; daftar satuan umum diperluas | Form tersimpan |

---

## ✅ Done — Fitur Baru

| Fitur | Route | File |
|---|---|---|
| **Filter daerah di AHSP** | `/admin/ahsp?regionId=<id>` | `ahsp/page.tsx`, `ahsp/AhspTable.tsx` |
| **Taut Harga Satuan** | `/admin/referensi-harga/new`, `/[id]/edit` | `referensi-harga/components/PriceItemLinkSelect.tsx` |
| **Provenance harga satuan** | `/admin/price-items` | `price-items/PriceItemsTable.tsx` |

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses (prisma generate + tsc + tsc-alias) |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | EXIT=0 |
| Uji API bulk | POST `/harga-referensi/bulk` → **201**, 2 sukses, `priceItemId` ter-taut via `itemCode` |
| Uji API create | POST `/harga-referensi` dengan `priceItemId` eksplisit → **201**, tautan tersimpan |
| Uji API update | `PUT {"price":975}` → history `UPDATED` (prev 950); `PUT {"priceItemId":null}` → tautan lepas |
| Uji AHSP daerah | `GET /ahsp?regionId=JKT` → M.09 275.000 (daerah) vs 250.000 (master); M.02 365.000 vs 350.000 |
| Uji browser — AHSP | Dropdown "Daerah acuan" 19 daerah; pilih JKT → harga A.3.2.1.1 jadi 3.306.490; badge `JKT` + `SAMPLE` tampil |
| Uji browser — form | Dropdown "Taut ke Harga Satuan" terisi 18 opsi; simpan → data tersimpan |
| Uji middleware | `/admin/*` tanpa cookie → **307** ke login |
| Kebersihan data uji | Semua baris uji dihapus; total harga referensi kembali ke 12 (semua SAMPLE) |

---

## ⚠️ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Harga master `PriceItem.lastUpdated` | ℹ️ | Baris seed lama belum punya `lastUpdated` — kolom "Diperbarui" baru terisi setelah harga satuan diubah/disimpan ulang. |
| Master harga satuan per daerah | ⚠️ | Harga Satuan masih pakai kolom teks `region` (bukan FK ke `Region`). Harga daerah yangolded lewat Referensi Harga. |
| Jadwal scraping | ✅ | Terimplementasikan (13 Nov 2026). Lihat `progress-jadwal-topik-sosial-2026-11-13.md`. |

---

## 🔧 Pitfall yang Ditemukan

- **Bulk create 422 "items.0.regionId: Required"** — schema bulk mewarisi schema tunggal
  yang mewajibkan `regionId`. Pemecahan: `omit({regionId, source})` + optional per-item.
- **`prisma generate` EPERM** — dev server memegang `query_engine-windows.dll.node`.
  Hentikan backend, hapus file `.tmp*`, generate ulang, build, restart.
- **Dropdown `<select>` tanpa opsi yang cocok = state kosong** — input satuan kustom
  (`bh`, `btk`, dll.) tidak ada di daftar umum, sehingga `unit` terkirim kosong dan
  server menolak 422. Solusi: sertakan nilai aktif ke daftar opsi.
- **Build frontend paralel** — dua `next build` bersamaan → "Another next build process
  is already running". Jalankan satu per satu.

---

*Terakhir diperbarui: 13 November 2026*
