# 44. Harga Daerah pada AHSP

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
