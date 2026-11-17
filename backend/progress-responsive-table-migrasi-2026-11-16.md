# Task 6 — Migrasi Tabel Padat ke `ResponsiveTable` (table → kartu di ponsel)

> Status per 16 November 2026. Sesi lanjutan dari `local-196e974920c1339c21acb0afc359905c5f0e159f0350eab7d9aa0678327c40c8`.

## Ringkasan

Task 1–3 (design system, `navRegistry`, `MobileNavDrawer`, primitive `ResponsiveTable`)
sudah selesai di sesi sebelumnya. Task 6 menutup target yang tersisa:
**tabel admin yang masih memaksa scroll horizontal buta di layar 375px**.

Yang dipindahkan bukan cuma 8 tabel yang disebut plan — audit kode nyata
menunjukkan hanya **5 tabel** di area Prospek/Broadcast/Perangkat/Media Sosial
yang benar-benar berbentuk `<table>` padat. Sisanya sudah berbasis kartu
(`SocialAccountsPanel`, `CredentialsPanel`, `WhatsAppPanel`,
`CampaignQueuePanel`, `SenderAccountsPanel`) sehingga tak perlu migrasi.

## ✅ Primitive yang diperkuat

| Kemampuan | Sebelum | Sesudah |
|---|---|---|
| Kolom aksi di kartu | Selalu kolom kanan sempit (tombol tergencet) | `mobileFullWidth` → area aksi selebar kartu, tombol mudah ditekan |
| Label aksesibilitas | Tak ada | `ariaLabel` diteruskan ke `<table>` (dibaca screen reader) |
| Kontrak isi | Tak dijamin | Kolom tanpa `mobileLabel` **wajib** punya label — test Memories |

## ✅ Tabel yang dimigrasikan

| File | Tabel | Kolom | Kolom `primary` (judul kartu) |
|---|---|---|---|
| `social-media/SocialMediaCenter.tsx` | Akun Terdaftar | 8 | Username |
| `social-media/SocialMediaCenter.tsx` | Post Tersimpan | 6 | Penulis |
| `social-media/SocialScrapePanel.tsx` | Post hasil scraping | 6 | Post (externalId) |
| `broadcasts/AudiencePanel.tsx` | Kontak broadcast | 7 | Nama |
| `broadcasts/CampaignDeliveryPanel.tsx` | Penerima kampanye | 5 | Penerima |

Prinsip yang dipegang: **TABEL dan KARTU dibangun dari satu definisi kolom**
(`ResponsiveColumn[]`), bukan dua implementasi terpisah. Kalau dipisah, isinya
pasti berbeda someday dan admin melihat data berbeda di dua layar.

## ✅ Verifikasi (eksekusi nyata)

| Gerbang | Hasil |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx vitest run` | **28/28 PASS** (4 file) |
| `npm run build` | sukses, 98/98 halaman, `BUILD_ID=2PRi482Iz4gje7xPi6wHS` |
| Browser 375px `/admin/broadcasts` → Audiens | tabel **hidden**, 2 kartu `dl`, `scrollWidth=375` (tanpa overflow) |
| Browser desktop 1309px | tabel 7 kolom, lebar 950px, tanpa overflow |
| Browser 375px panel pengiriman | 4 kartu, `scrollWidth=375`, tanpa overflow |
| Browser desktop panel pengiriman | 5 header, 4 baris, tanpa overflow |

### Data uji
Seed 4 `BroadcastDelivery` (SENT/FAILED/SKIPPED/PENDING) dibuat sementara untuk
menguji panel, lalu **dihapus seluruhnya** — `BroadcastDelivery` total = 0 setelah bersih.

## ⚠️ Catatan Operasional

| Topik | Detail |
|---|---|
| **Server masih menyajikan build lama** | `next start` memuat bundle dari waktu build. Setelah `npm run build`, **restart** `next start` — tanpa itu, UI masih kelas lama (`min-w-[820px]`) walau build sudah sukses. Gejalanya: tabel tak berubah padahal kode sudah dimigrasi. |
| **`useMemo` kolom harus SETELAH handler** | Definisi kolom memanggil `handleLogin`/`handleSync`/ds. Kalau `useMemo` diletakkan sebelum handler tersebut → **Temporal Dead Zone** saat render. `tsc` lolos; baru crash saat runtime. Letakkan blok definisi kolom setelah semua handler yang dipanggilnya. |
| **Skrip seed + clean dalam satu file** | Mode `clean` yang membuat baris baru lalu menghapus baris baru itu **tidak** membersihkan baris seed sebelumnya. Buatkan skrip pembersih terpisah dengan `deleteMany` berdasarkan filter. |
| **`next build` tak boleh paralel** | Kalau `.next` dipegang `next start`, `rm -rf .next/cache` dulu. |
| **Path `next start` di npm-workspaces** | Jalankan `../node_modules/next/dist/bin/next start -p 5001` dari `frontend-next/`. |

## 📁 Artefak

| File | Isi |
|---|---|
| `frontend-next/src/components/admin/ResponsiveTable.tsx` | Primitive + `mobileFullWidth` + `ariaLabel` |
| `frontend-next/src/components/admin/ResponsiveTable.test.tsx` | 8 test (termasuk kontrak label kolom) |
| 5 file panel admin (lihat tabel di atas) | Migrasi ke `ResponsiveTable` |

---

**Tanggal:** 16 November 2026
