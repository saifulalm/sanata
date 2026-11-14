# Progress — Integrasi Referensi Harga AHSP (12 November 2026)

Sesi ini melanjutkan `progress-admin-integration-2026-11-12.md`. Fokus: menyelesaikan
lapisan UI yang tertinggal untuk fitur Referensi Harga, menutup bug runtime di
seluruh halaman Referensi Harga, dan memverifikasi semuanya lewat UI sungguhan
di browser.

---

## ✅ Done — Bug Runtime yang Ditemukan & Diperbaiki

| # | Bug | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | `NEXT_PUBLIC_API_TOKEN` tidak pernah didefinisikan | Header `Authorization: Bearer ` kosong → backend balas **401 "Missing access token"** di halaman compare / online / edit | Semua request dipindah ke `@/lib/hargaClient` (baca cookie `admin_access`) | Halaman termuat, data tampil |
| 2 | `regionId: "default"` saat menyimpan hasil scraping | Literal tidak ada di tabel `Region` → FK violation → **500** | Dropdown "Region tujuan penyimpanan" diisi dari `/regions/list`, default region pertama | Simpan hasil scrape berhasil |
| 3 | `/online/sources` tidak mengembalikan `key` | Frontend tidak bisa memetakan label sumber → kunci konfigurasi scraping | Controller memakai `getAllSourceEntries()`, `key` ikut dikembalikan | 7 sumber lengkap dengan key |
| 4 | `compare` melakukan N+1 request | 50 request beruntun per halaman, lambat & mudah kena rate limit | Satu request list (pageSize 1000), agregasi per item di sisi klien | 1 request, chart terisi |
| 5 | `updateRegion` / `updateSource` membuang `isActive` | Controller menyalin field manual dari body; `isActive` tak ikut → status tak pernah berubah | Field `isActive` diteruskan eksplisit | Toggle aktif/nonaktif bekerja |
| 6 | `listRegions` / `listSources` hanya mengembalikan item aktif | Item nonaktif hilang permanen dari UI, mustahil diaktifkan lagi | Parameter `includeInactive=1` (service + controller + client) | Item nonaktif tetap terlihat |
| 7 | `useConfirm(true)` di `WilayahPanel` | Dialog hapus tampil "Memproses..." dan tombol konfirmasi `disabled` → penghapusan mustahil | `useConfirm(isPending)` mengikuti status transisi | Dialog hapus bisa dikonfirmasi |
| 8 | `comparePrice` tidak ada di `hargaClient` | Import error, halaman compare tidak bisa dibangun | Diganti `compareHarga` (nama fungsi sebenarnya) | `tsc` exit 0, build sukses |
| 9 | `regionSchema` menolak `null` untuk `province`/`island` | Frontend mengirim `null` untuk field kosong → **422 "Expected string, received null"** → tambah daerah tanpa provinsi gagal | Schema jadi `.optional().nullable()` (tanpa transform ke `undefined`), service menyimpan `null`/string kosong sebagai `null` | Create + update via UI berhasil |

---

## ✅ Done — Fitur Baru (UI)

| Fitur | Route | File utama |
|---|---|---|
| **Wilayah & Sumber Harga** | `/admin/referensi-harga/wilayah` | `wilayah/page.tsx` + `wilayah/WilayahPanel.tsx` |
| **Scraping Online** (region tujuan) | `/admin/referensi-harga/online` | `online/page.tsx` |
| **Bandingkan Harga** (N+1 fix) | `/admin/referensi-harga/compare` | `compare/HargaComparisonChart.tsx` |

### Wilayah & Sumber Harga (baru)

Backend sudah punya endpoint lengkap (CRUD region & sumber) sejak awal, tetapi
tidak ada UI sama sekali — user hanya bisa rely on seed data.

- Dua tab: **Daerah** (`Region`) dan **Sumber Harga** (`HargaSource`).
- CRUD lengkap: Tambah · Ubah · Hapus (lewat `ConfirmDialog`).
- Kolom **Status** dengan tombol aktif/nonaktif.
- Halaman meminta daftar **dengan** `includeInactive=1` supaya item nonaktif
  tetap terlihat dan bisa diaktifkan kembali.
- 609 baris, label UI berbahasa Indonesia.

---

## ✅ Done — Dokumentasi

- `docs/admin-panel/43-wilayah-sumber-harga.md` — panduan lengkap + 3 pitfall baru.
- Baris tabel di `docs/admin-panel/README.md` (#43).

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses (prisma generate + tsc + tsc-alias) |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | EXIT=0, 6 route referensi-harga terdaftar |
| Uji API (admin token) | CRUD region 201/200/200 · CRUD source 201/200 · `includeInactive` benar (item nonaktif masuk daftar includeInactive, tidak masuk default) · region tak dikenal → **422** (bukan 500) |
| Uji SSRF guard | `localhost:5000` → 400 · `169.254.169.254` → 400 · `file://` → 400 |
| Uji proteksi route | `/admin/referensi-harga/wilayah` tanpa cookie → **307** ke login |
| Uji browser (UI nyata) | Tabel daerah 18 baris (DPS/BDG/JKT…) · tab Sumber Harga 5 baris · toggle nonaktif **AKTIF→NONAKTIF** lalu dikembalikan · **tambah region via form → 19 baris** · **ubah nama → tersimpan** · **hapus via dialog → 18 baris** · **tambah sumber (jenis Scraping) → 6 baris** · **hapus sumber via dialog → 5 baris** · compare: 1 request (bukan 50) + 19 region di filter · online: 7 sumber + dropdown region tujuan terisi · edit: data ter-load + region terpilih |
| Kebersihan data uji | Data uji `UI8396` dihapus, total region kembali ke 18 |

---

## ⚠️ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Streaming Next.js vs tab tersembunyi | ℹ️ | Halaman streamed hanya di-reveal lewat `requestAnimationFrame`. Browser yang ter-minimise **tidak menjalankan rAF** → halaman tertahan di skeleton. Bukan bug aplikasi; pastikan tab aktif saat menguji. |
| SSR endpoint `/social-topics/scrape` | ⚠️ | Perlu allowlist domain untuk deployment internet-facing (anti-SSRF). |
| Jadwal scraping topik | ✅ | Terimplementasikan (13 Nov 2026). Lihat `progress-jadwal-topik-sosial-2026-11-13.md`. |

---

## 🔧 Pitfall yang Ditemukan Saat Verifikasi

- **`prisma generate` EPERM** → dev server memegang `query_engine-windows.dll.node`.
  Hentikan backend, hapus `.tmp*`, generate ulang, build, restart.
- **Turbopack "next/font/google queries have exactly one entry"** → `.next/cache`
  korup karena `next start` masih memegang `.next` saat build. Solusi: hentikan
  `next start`, `rm -rf .next/cache`, build ulang.
- **Backend jalan dari build lama** → `tsc` lolos tapi endpoint masih balas 500.
  Selalu restart backend setelah patch service/controller.
- **`node dist/index.js` butuh TTY** → jalankan dengan `pty=true`, kalau tidak
  proses langsung keluar dengan "stdin is not a tty".
- **`useConfirm(true)`** → tombol konfirmasi dialog selalu `disabled`.
  Selalu `useConfirm(isPending)`.
- **Field tidak ikut tersalin di controller** → `PUT` terlihat sukses tapi
  field diam-diam hilang. Setiap field baru harus disalin eksplisit.
- **Schema zod menolak `null` untuk field opsional** → 422 "Expected string,
  received null". Frontend mengirim `null` untuk field kosong, jadi schema harus
  `.optional().nullable()` — TAPI jangan `.transform(v => v ?? undefined)`, karena
  saat update nilai `null` jadi hilang dan field tak bisa dikosongkan.

---

*Terakhir diperbarui: 12 November 2026*
