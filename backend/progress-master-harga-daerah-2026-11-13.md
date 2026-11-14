# Progress — Master Harga Satuan per Daerah (13 November 2026, sesi lanjutan)

Sesi ini melanjutkan `progress-jadwal-scraping-2026-11-13.md`. Fokus: menutup celah
terakhir yang ditandai di laporan sebelumnya — **master harga satuan per daerah masih
memakai kolom teks bebas `PriceItem.region`, bukan FK ke master `Region`**.

---

## ✅ Done — Celah yang Ditutup

| # | Celah | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | `PriceItem.region` teks bebas | 18 baris berisi `"Jabodetabek"` — nilai yang **tidak ada** di master `Region` | Kolom `regionId` (FK ke `Region`, `ON DELETE SET NULL`) + `regionRef` relasi | 18 baris tertaut ke `JKT` |
| 2 | Daerah acuan tak bisa divalidasi | User bisa mengetik wilayah ngawur, tersimpan tanpa error | `resolveRegionId()` memetakan id/kode/nama ke master `Region`; tak dikenal → **400** | `region:"Atlantis"` → 400 "tidak dikenal" |
| 3 | Daerah acuan tak bisa difilter | Tak ada cara melihat harga master per wilayah | `GET /price-items?regionId=` + filter dropdown UI | DPS → 0 hasil, JKT → 18 hasil |
| 4 | Harga master diam-diam dipakai跨 daerah | Proyek di Bali memakai harga master Jabodetabek tanpa peringatan | `masterRegionMismatch` diteruskan ke baris komponen AHSP | Badge "⚠ Master JKT" tampil saat acuan = DPS |
| 5 | Form harga satuan tak punya field daerah yang benar | Input teks "Wilayah" | Dropdown "Daerah acuan" dari master `Region` | Dropdown 18 opsi, preselect benar |
| 6 | Tabel harga satuan tak menampilkan daerah | Provenance harga master tak terlihat | Kolom **Daerah** (badge kode) / "Umum" | Badge `JKT` tampil di 18 baris |
| 7 | Hapus daerah diam-diam melepas acuan harga satuan | FK `SET NULL` → master kehilangan daerah tanpa notice | `deleteRegion` menolak bila dipakai harga satuan | Ditolak dengan pesan jelas |
| 8 | Seed menulis `"Jabodetabek"` | Seed ulang mengembalikan data ke kondisi rusak | `seed.ts` lookup region `JKT` | Konsisten dengan master |
| 9 | `regionId` + `region` bisa dikirim bersamaan | Dua sumber kebenaran bertentangan | Validator `refine` → **422** | 422 terkonfirmasi |
| 10 | Region uji sisa (`RS5029`) pollute daftar | Muncul di semua dropdown daerah | Dihapus via API | Kembali ke 18 region |

---

## ✅ Done — File Baru

| Layer | File |
|---|---|
| Migration | `backend/prisma/migrations/20261114020000_link_price_item_region/migration.sql` |
| Skrip | `backend/scripts/verify-priceitem-region.py` |
| Dokumen | `docs/admin-panel/46-master-harga-satuan-daerah.md` |

---

## ✅ Done — File Diubah

| Layer | File | Perubahan |
|---|---|---|
| Schema | `backend/prisma/schema.prisma` | `PriceItem.regionId` + `regionRef`, `Region.priceItems`, index |
| Validator | `backend/src/validators/priceItem.validator.ts` | `regionId`; `region` warisan; `refine` anti-keduanya; base schema dipisah agar `.partial()` tetap jalan |
| Service | `backend/src/services/priceItem.service.ts` | `resolveRegionId()`, filter `regionId`, create/update dengan beda `null` vs `undefined` |
| Service | `backend/src/services/hargaAggregator.service.ts` | `masterRegion*` + `masterRegionMismatch` di `ResolvedPrice` |
| Service | `backend/src/services/ahsp.service.ts` | Meneruskan mismatch ke baris komponen |
| Service | `backend/src/services/hargaReferensi.service.ts` | `deleteRegion` cek pemakaian `priceItems` |
| Seed | `backend/prisma/seed.ts` | Lookup region `JKT` |
| Client lib | `frontend-next/src/lib/estimation.ts` | Tipe `PriceItem` & `AhspComponentLine` |
| Client lib | `frontend-next/src/lib/adminResources.ts` | `getPriceItems({ regionId })` |
| Halaman | `frontend-next/src/app/admin/(dashboard)/price-items/page.tsx` | Ambil master daerah, teruskan filter |
| Komponen | `frontend-next/src/app/admin/(dashboard)/price-items/PriceItemsTable.tsx` | Kolom Daerah, filter, dropdown form |
| Komponen | `frontend-next/src/app/admin/(dashboard)/ahsp/AhspTable.tsx` | Badge peringatan `Master <kode>` |
| Docs | `docs/admin-panel/README.md` | Entri menu #46 |

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | BUILD=0 |
| `backend: npx prisma migrate deploy` | 1 migration terpasang |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | BUILD_EXIT=0 |
| Uji API — list | `regionRef.code = JKT` di 18 baris |
| Uji API — filter | `regionId=JKT` → total 18; `regionId=DPS` → total 0 |
| Uji API — filter tak dikenal | **400** |
| Uji API — create | `regionId=DPS` → tersimpan, `regionRef=DPS` |
| Uji API — update lepas | `regionId:null` → `region=null`, `regionId=null` |
| Uji API — update parsial | Hanya `name` → daerah tak berubah |
| Uji API — validator | `regionId`+`region` → **422** |
| Uji API — AHSP mismatch | Acuan DPS → `mismatch=True, masterCode=JKT`; acuan JKT → `mismatch=False` |
| Uji browser — tabel | Kolom DAERAH + badge JKT; filter dropdown 18 opsi |
| Uji browser — filter DPS | 0 hasil, empty state benar |
| Uji browser — form | Preselect JKT benar; ubah ke BDG → badge BDG; kembali JKT |
| Uji browser — AHSP | Badge "⚠ Master JKT" tampil saat acuan DPS, hilang saat acuan JKT |
| Uji browser — halaman lain | referensi-harga, wilayah, jadwal, trend, compare, online — semua normal |
| Kebersihan data uji | Harga satuan kembali 18; region kembali 18 (RS5029 dihapus) |

---

## ⚠️ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Harga master per kota lengkap | ℹ️ | Semua master masih terikat `JKT`. Pemisahan per kota butuh impor harga master per daerah |
| Harga master **umum** | ✅ | Master tanpa `regionId` berlaku untuk semua daerah, tanpa peringatan |
| Region nonaktif | ℹ️ | Dropdown filter/form hanya menampilkan daerah aktif; pengelolaan tetap di halaman Wilayah |
| Dokumen konsolidasi | ℹ️ | `SANATA_ADMIN_PANEL_DOKUMENTASI.md` tidak memuat section 43–45 (pola yang sama); file `46-*.md` mengikuti pola tersebut |

---

## 🔧 Temuan Sampingan — Backend `EADDRINUSE` tak terbaca

Restart backend selama sesi ini memunculkan `exit 255` dua kali tanpa jejak error di
`server.log`. Akar masalahnya ketahuan saat menjalankan instance kedua:

```
Error: listen EADDRINUSE: address already in use :::5000
    at Server.setupListenHandle [as _listen2] (node:net:2390:16)
```

`httpServer.listen()` di `backend/src/index.ts` **tidak punya handler `error`**, jadi
EADDRINUSE dilempar sebagai *unhandled 'error' event* — Node membunuh proses dengan
stack dump mentah, tanpa pesan bahwa port-nya bentrok. Akibatnya restart backend
terlihat seperti crash acak padahal hanya konflik port.

**Perbaikan:** handler `error` pada `httpServer` yang membedakan `EADDRINUSE` dari
error lain, dengan pesan Indonesia yang menyebut cara memperbaiki.

**Verifikasi:** jalankan dua instance bersamaan → instance kedua keluar dengan
```
error: Port 5000 sedang dipakai proses lain. Hentikan instance backend yang lama
(mis. "taskkill /PID <pid> /F") lalu jalankan ulang.
```
instead of raw stack trace.

---

## 🔧 Pitfall yang Ditemukan

- **`.partial()` tak bisa dipakai pada hasil `.refine()`** — `refine()` mengubah
  `ZodObject` jadi `ZodEffects`, yang tidak punya `.partial()`. Solusi: pecah jadi
  `priceItemBaseSchema` (ZodObject) lalu `.partial().refine()` untuk update.
- **Backfill SQL harus menangani nilai tak dikenal** — `"Jabodetabek"` tak ada di
  master `Region`, jadi pemetaan eksplisit ke `JKT` wajib ditulis di migrasi.
  Tanpa itu, 18 baris jadi `regionId = NULL` dan harga master kehilangan acuan.
- **FK `ON DELETE SET NULL` diam-diam melepas data** — daerah yang dihapus akan
  melepas `regionId` dari harga satuan tanpa jejak. Service wajib mengecek
  pemakaian sebelum menghapus.
- **`MSYS_NO_PATHCONV=1` untuk `taskkill`** — MSYS mengonversi `/PID` jadi path.
  Tanpa itu: `Invalid argument/option - '//PID'`.
- **Shell quoting dalam loop curl** — variabel yang di-set di subshell tidak
  terbaca. Verifikasi API multibaris lebih baik lewat skrip Python.
- **`httpServer.listen()` tanpa handler `error`** — EADDRINUSE jadi unhandled
  'error' event: proses mati dengan stack dump mentah dan `server.log` tetap
  bersih. Diagnosis exit 255 tanpa log harus selalu cek `netstat` untuk port
  5000 sebelum menyalahkan kode.
- **Browser session bisa bertabrakan antar tab** — `goto_url()`/`new_tab()`
  menyisakan tab lama yang Render RSC-nya tertahan; `js()` lalu membaca DOM
  tab yang salah. Solusi: `Target.getTargets` + `Target.closeTarget` untuk
  menyisakan satu tab, lalu `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`
  supaya `requestAnimationFrame` jalan (pitfall streamed Next.js).

---

*Terakhir diperbarui: 13 November 2026*
