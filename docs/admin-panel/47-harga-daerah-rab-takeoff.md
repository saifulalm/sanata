# 47. Harga Daerah pada RAB & Takeoff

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
