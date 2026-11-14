# 48. Daerah Acuan Harga di Seluruh Alur RAB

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
