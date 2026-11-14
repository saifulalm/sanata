# Progress — Daerah Acuan Harga di Seluruh Alur RAB (13 November 2026, sesi lanjutan)

Sesi ini melanjutkan `progress-master-harga-daerah-2026-11-13.md`. Fokus: menutup
celah yang tersisa di rantai **daerah acuan harga** — dari hulu (import) sampai
hilir (dokumen cetak), sehinggauser bisa melihat dan┼mengaudit dari mana harga
datang.

---

## ✅ Done — Celah yang Ditutup

| # | Celah | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | Daftar RAB tak menampilkan daerah acuan | User tak tahu RAB mana yang memakai harga daerah mana | Kolom **Daerah Acuan** (badge kode / "Harga master") | Badge `JKT` tampil di UI |
| 2 | Tak ada filter daerah di daftar RAB | Tak bisa memisahkan RAB per kota saat review | Baris filter 18 daerah + "Harga master" + "Semua" | `?regionId=` → 8 baris; `?regionId=JKT` → empty state |
| 3 | Filter "Harga master" tak bisa dibedakan dari "Semua" | Keduanyaidentical → user tak bisa cari RAB tanpa daerah | `regionId=` (string kosong) dikirim eksplisit; server baca sebagai `regionId: null` | `?regionId=` → 8; tanpa param → 8 |
| 4 | Daerah tak dikenal pada filter lolos diam-diam | 200 dengan 0 hasil — user tak bisa tahu salah ketik | Validasi di service → **400** | 400 terkonfirmasi |
| 5 | Import Excel RAB selalu harga master | RAB hasil import diam-diam salah acuan | `regionId` diterima + divalidasi | 201, `regionId` tersimpan |
| 6 | Nama klien hilang saat import | Frontend kirim `clientName`, backend baca `client` | Backend menerima keduanya | `clientName: Klien Import` tersimpan |
| 7 | Snapshot penawaran tak menyimpan daerah | Dokumen penawaran menampilkan angka tanpa asal acuan | `QuotationSnapshot.region` | `snapshot.region: {'code':'JKT'}` |
| 8 | Dokumen RAB tak menyebut daerah acuan | Angka harga tak bisa diaudit | Baris "Daerah Acuan Harga" | `Jakarta (JKT)` tampil |
| 9 | Dokumen penawaran tak menyebut daerah acuan | Penerima tak tahu harga daerah mana | Catatan di bawah tabel rincian | "dihitung berdasarkan harga daerah Jakarta (JKT)." |

---

## ✅ Done — File Diubah

| Layer | File | Perubahan |
|---|---|---|
| Service | `backend/src/services/rab.service.ts` | `listRabs` menerima `regionId` (filter + include `region`); tolak daerah tak dikenal |
| Validator | `backend/src/validators/rab.validator.ts` | `rabListQuerySchema` |
| Controller | `backend/src/controllers/rab.controller.ts` | `list` validasi query |
| Service | `backend/src/services/quotation.service.ts` | `QuotationSnapshot.region` + include `region` |
| Controller | `backend/src/controllers/rabImport.controller.ts` | `confirmImport` terima `regionId` + alias `clientName` |
| Client lib | `frontend-next/src/lib/estimation.ts` | `RabListRow.region`, `QuotationSnapshot.region` |
| Client lib | `frontend-next/src/lib/adminResources.ts` | `getRabList({ regionId })` |
| Halaman | `frontend-next/src/app/admin/(dashboard)/rab/page.tsx` | Ambil master daerah |
| Komponen | `frontend-next/src/app/admin/(dashboard)/rab/RabList.tsx` | Kolom + filter daerah |
| Komponen | `frontend-next/src/components/admin/rab/ImportRabForm.tsx` | Dropdown daerah + kirim `regionId` |
| Dokumen | `frontend-next/src/app/admin/print/rab/[id]/page.tsx` | Baris daerah acuan |
| Dokumen | `frontend-next/src/app/admin/print/quotation/[id]/page.tsx` | Catatan daerah acuan |
| Docs | `docs/admin-panel/48-daerah-acuan-alur-rab.md` | Dokumen baru |
| Docs | `docs/admin-panel/README.md` | Entri menu #48 |

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses (prisma generate + tsc + tsc-alias) |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | sukses, `BUILD_ID = 9S9B9ufjpeyZ-3MhC7Z8P` |
| Uji API — daftar | `region` ada di respons; total 8 |
| Uji API — filter ngawur | **400** |
| Uji API — filter master | `?regionId=` → total 8 |
| Uji API — create | 201, `region = {code: JKT}` |
| Uji API — update lepas | `regionId: null` → `regionId = None` |
| Uji API — update pasang | 200, `region = {code: JKT}` |
| Uji API — import dgn daerah | 201, `regionId` + `clientName` tersimpan |
| Uji API — import region ngawur | **400** |
| Uji API — snapshot penawaran | `snapshot.region = {code: JKT}`; tanpa daerah → `None` |
| Uji browser — daftar | Filter 18 daerah + Harga master; kolom Daerah Acuan |
| Uji browser — filter | Harga master → 8 baris; JKT → empty state |
| Uji browser — form RAB | Dropdown 19 opsi; simpan → `regionId` di DB |
| Uji browser — daftar setelah simpan | Badge `JKT` |
| Uji browser — dokumen RAB | "Daerah Acuan Harga : Jakarta (JKT)" |
| Uji browser — dokumen penawaran | "Harga bahan dihitung berdasarkan harga daerah Jakarta (JKT)." |
| Uji browser — form import | Dropdown daerah tampil di tahap form |
| Kebersihan data uji | Semua RAB & penawaran uji dihapus — RAB kembali ke 8 baris seed |

---

## ⚠️ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| RAB seed lama | ℹ️ | 8 RAB seed belum punya daerah acuan — kolom menampilkan "Harga master". User bisa menyetelnya lewat editor. |
| Harga master per kota | ⚠️ | Semua master `PriceItem` masih terikat JKT. Pemisahan master per kota butuh impor harga master per daerah. |
| Filter daerah di halaman lain | ℹ️ | Hanya daftar RAB yang punya filter daerah. Halaman AHSP & harga satuan sudah punya filter sendiri. |
| Penawaran lama | ℹ️ | Snapshot tak punya `region` — dokumen tetap aman (field dibaca aman, default null). |

---

## 🔧 Pitfall yang Ditemukan

- **Filter "semua" vs "tanpa daerah"** — `regionId` kosong/string kosong punya
  makna berbeda dari parameter tak dikirim. Kalau dihapus seperti parameter
  lain, filter "tanpa daerah acuan" tak mungkin diekspresikan.
- **Fuzzy `patch` bisa menduplikasi blok** — patch pada `quotation.service.ts`
  sempat menggandakan blok `const snapshot`. Setelah patch yang sama, baca ulang
  file dan pastikan tak ada deklarasi kembar.
- **`patch` merusak line-ending (CRLF → LF)** pada satu baris — pada file
  yang dipakai `git diff`, ini memunculkan baris palsu sebagai berubah.
  Periksa `git diff --stat` setelah patch pada file dokumentasi.
- **Backend jalan dari build lama** — `tsc` lolos tak berarti endpoint aktif.
  Restart backend setelah build sebelum menguji endpoint.
- **`node dist/index.js` butuh pty** — tanpa pty keluar dengan "stdin is not a
  tty" / "stdout is not a tty".
- **Angular `setVal` pada input React** — `Object.getOwnPropertyDescriptor(
  prototype, 'value').set.call(el, v)` + dispatch `input` event. Versi
  `HTMLInputElement.prototype` langsung bermasalah ("Illegal invocation").
- **Uji browser: `input[type=file]` tak bisa diisi lewat JS** — pakai CDP
  `DOM.setFileInputFiles` + `DOM.querySelector` dengan selector id.

---

*Terakhir diperbarui: 13 November 2026*
