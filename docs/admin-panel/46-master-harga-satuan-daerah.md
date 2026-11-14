# 46. Master Harga Satuan per Daerah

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
