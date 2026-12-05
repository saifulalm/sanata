# Pemeriksaan Menuty Situs — Desain Perbaikan

**Tanggal:** 2026-12-02
**Status:** Menunggu persetujuan pengguna

## 1. Tujuan

Memastikan seluruh menu situs (publik, panel admin, portal klien) berjalan dengan
benar: setiap tautan menuju halaman yang benar-benar ada, tidak ada tombol mati,
dan setiap menu utama bisa ditemukan admin maupun pengunjung.

## 2. Metode Audit

Audit dilakukan terhadap kode dan runtime sungguhan:

1. Inventaris route: seluruh `page.tsx` di `frontend-next/src/app` (135 route).
2. Analisis tautan statis: 401 `href` diperiksa terhadap daftar route.
3. Graf keterjangkauan: jalur dari `/` dan `/admin` ke seluruh route.
4. Uji HTTP nyata ke `localhost:5001` dengan cookie sesi admin valid untuk
   45 item menu sidebar + 23 sub-halaman + 9 halaman detail berbasis ID.
5. Uji browser (Chromium) untuk dropdown, drawer mobile, pencarian, dan tombol.
6. Baseline lint: `eslint . -f json` → 0 error, 444 warning.

## 3. Hasil Audit (fakta terverifikasi)

### 3.1 Yang sudah benar

| Area | Bukti |
|---|---|
| 45 item menu sidebar admin | Semua HTTP 200, tanpa error boundary |
| 23 sub-halaman admin | Semua HTTP 200 |
| 9 halaman detail berbasis ID (RAB, quotation, QC, worker, assessment, assignment, execution, method statement, QC template, tool) | Semua HTTP 200 dengan ID asli dari DB |
| Drawer navigasi mobile | Terbuka, pencarian "qc" → hanya "Quality Control" + "QC Templates" |
| Dropdown "Lainnya" header publik | Terbuka, memuat 8 tautan |
| Menu mobile publik | Terbuka, memuat Home/About/Contact + submenu Our Services + Lainnya |
| Penanda menu aktif admin | `/admin/marketing/chat` → 2 item aktif (induk + anak), benar |
| Jalur navigasi manual | `/sitemap.xml` (200), `/robots.txt` (200) |
| Guard role admin | 103 dari 104 `page.tsx` punya `requireAdminRole` (sisanya `login`) |
| Menu baru RAB | `rab/new`, `rab/import`, `rab/multi-schedule` semuanya 200 |

### 3.2 Cacat yang ditemukan

| # | Cacat | Lokasi | Dampak |
|---|---|---|---|
| C1 | Tombol "Hapus worker" adalah `<Link href="/admin/workforce/workers/{id}/delete">` — route tersebut tidak ada | `app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.tsx:420` | Klik "Hapus" → 404, worker tak bisa dihapus dari halaman detail |
| C2 | Tombol "Lihat" di Kotak Masuk menuju `/admin/inquiries/{id}` — route tidak ada | `app/admin/(dashboard)/inquiries/InquiryBoard.tsx:175` | Klik "Lihat" → 404 |
| C3 | Link footer "Peta Situs" → `/sitemap`, tapi sitemap adalah metadata route (`app/sitemap.ts` → `/sitemap.xml`) | `components/layout/EnhancedFooter.tsx:36` dan `:196` | 404 pada klik footer (dua tempat) |
| C4 | Tombol pencarian di header publik tidak punya `onClick` — tidak melakukan apa pun | `components/layout/EnhancedHeader.tsx:232-235` | Tombol mati |
| C5 | Tombol toggle tema di header publik hanya mengubah state lokal; tidak ada `darkMode: "class"` yang aktif, tidak ada `data-theme` di `<html>`, dan `globals.css` tak punya blok `.dark` | `components/layout/EnhancedHeader.tsx:239-243`, `app/globals.css` | Klik "Mode Terang" → tampilan tidak berubah sama sekali |
| C6 | 4 komponen layout mati: `SanataHeader`, `SanataFooter`, `Header`, `Footer` — nol import | `components/layout/` | Dua definisi footer & header berlawanan bisa混淆 developer; sumber tautan `/sitemap` yang salah ada di `Footer.tsx` juga |
| C7 | `/admin/workforce/loans` (Peminjaman Alat) dan `/admin/qc/[id]` tidak punya entri di sidebar | `navRegistry.ts` | Halaman ada & berfungsi, tapi hanya bisa dijangkau lewat link di dalam halaman lain |
| C8 | `/client/register` dan `/client/reset-password` tak punya pintu masuk dari UI | `app/client/(auth)/login/page.tsx` | Halaman 200 tapi tak terjangkau user; reset-password sebenarnyaibo dipakai dari email |
| C9 | Halaman publik tidak punya penanda menu aktif | `components/layout/EnhancedHeader.tsx` | User tak tahu halaman mana yang sedang dibuka |

### 3.3 Yang BUKAN cacat (false positive yang sempat muncul)

- `tel:+628****2662` → hanya artefak penyamaran output tool; kode & DB sudah benar
  (`normalizePhone` → `+6285788882662`, DB `contact.phone` = `+62 8578 888 2662`).
- HTTP 429 pada beberapa endpoint → efek rate limiter global (300 req/15 mnt) yang
  dipicu oleh skrip audit sendiri, bukan bug aplikasi.
- Halaman admin yang "Gagal memuat halaman" saat backend sedang restart → hilang
  setelah backend hidup lagi.
- 404 pada `/admin/admin/...` → artefak prefix ganda di skrip audit.

## 4. Keputusan Desain

### 4.1 C1 & C2 — Aksi yang salah arah

**Pilihan A:** Buat halaman detail baru (`/admin/inquiries/[id]`, `/admin/workforce/workers/[id]/delete`).
**Pilihan B:** Ubah tautan agar menuju aksi yang benar.

**Keputusan: B untuk C1, A untuk C2.**

- C1: worker sudah punya `deleteWorker(id)` di `lib/workforceApi.ts` dan pola
  hapus yang benar di `WorkersTable.tsx` (dialog konfirmasi → `deleteWorker` →
  toast). Halaman detail harus memakai pola yang sama, bukan link GET.
  Membuat route `/delete` yang menjalankan DELETE lewat GET juga salah secara
  semantik HTTP dan berisiko CSRF.
- C2: kotak masuk memang butuh tampilan detail (isi pesan lengkap, aksi
  ubah status). Endpoint backend `GET /api/inquiries/:id` belum ada — hanya
  list, `PATCH /:id/status`, dan `DELETE /:id`. Jadi perlu menambah endpoint
  detail di backend + halaman detail di frontend.

### 4.2 C3 — Peta Situs

Buat halaman `/sitemap` (Server Component) yang merender daftar halaman publik
dari sumber yang sama dengan `app/sitemap.ts` (`STATIC_ROUTES` + katalog),
supaya tautan footer sesuai dengan peta XML dan tak ada duplikasi definisi.

### 4.3 C4 & C5 — Tombol mati header publik

- C4: tombol cari diperbaiki agar membuka panel pencarian yang benar-benar
  memfilter halaman publik dan memuat hasilnya sebagai tautan.
- C5: tema publik diseragamkan ke mekanisme yang SUDAH dipakai portal klien
  (`data-theme` di `<html>` + `localStorage`). Perlu ditambahkan blok `.dark`
  di `globals.css` yang menimpa token `--color-*` yang dipakai
  `public-theme`, plus ikon tombol mengikuti state nyata.

### 4.4 C6 — Komponen mati

Hapus 4 komponen yang nol import (`SanataHeader`, `SanataFooter`, `Header`,
`Footer`). Per Attention: `Footer.tsx` di-re-export sebagai `Footer` dari
`EnhancedFooter` — cek import named `{ Footer }` dari
`components/layout/EnhancedFooter` tetap bekerja sebelum menghapus berkas.

### 4.5 C7 & C8 — Menu yang tak terjangkau

- C7: tambahkan entri sidebar "Peminjaman Alat" di grup SANTRA dan
  tautan ke `/admin/qc/[id]` dari halaman QC yang sudah ada (halaman QC list
  sudah punya link ke detail — perlu diverifikasi; kalau belum, tambahkan).
- C8: tambahkan link "Belum punya akun? Daftar" di halaman login klien yang
  menuju `/client/register`. `reset-password` tetap tak punya link UI karena
  halaman itu dibuka dari email — itu perilaku yang benar.

### 4.6 C9 — Penanda aktif halaman publik

Tambahkan `usePathname()` di `EnhancedHeader` dan tandai item aktif dengan
`aria-current="page"` + gaya desert, sama seperti `AdminShell`.

## 5. Batasan (Constraints)

- **Tidak ada perubahan skema DB.** C2 menambah endpoint baca, bukan tabel.
- **Label UI Bahasa Indonesia**, kode Bahasa Inggris (konvensi proyek).
- **Server API dan client API harus berpasangan**: komponen client memakai
  fetch browser; Server Component memakai `adminApi` server-side.
- **Hanya file "use client" yang boleh memakai `useState`/`usePathname`.**
- **Tidak boleh meninggalkan artefak sementara** (log build, probe) di repo.
- **Lint harus tetap exit 0** di `frontend-next` (`npm run lint`).
- **Tidak boleh menjalankan `next build` paralel** — satu per satu.
- Komentar kode dan penjelasan bisnis dalam **Bahasa Indonesia**.

## 6. Yang Tersedia untuk Builder

- `lib/contactLinks.ts` — pola normalisasi tautan kontak (acuan untuk C3/C4).
- `app/client/(app)/layout.tsx:42-77` — implementasi `useTheme` yang sudah
  bekerja di portal klien (acuan untuk C5).
- `app/admin/(dashboard)/workforce/workers/WorkersTable.tsx:116-132` — pola
  hapus worker yang benar (acuan untuk C1).
- `lib/workforceApi.ts:584` — `deleteWorker(id)`.
- `backend/src/routes/inquiry.routes.ts` — pola endpoint inquiry (acuan C2).
- `app/sitemap.ts` — `STATIC_ROUTES` + `getSitemapEntries()` (acuan C3).

## 7. Metode Verifikasi

1. `npm run lint` di `frontend-next` → exit 0.
2. `npx vitest run` untuk file test baru/berubah.
3. `npm run build` (frontend) → `EXIT=0` **dan** `.next/BUILD_ID` berubah.
4. Uji HTTP nyata: 45 menu sidebar + sub-halaman + halaman detail → 200.
5. Uji browser: tombol hapus worker (dialog → toast), panel inquiry detail,
   `/sitemap` (200), pencarian header publik, toggle tema (tampilan berubah),
   penanda menu aktif di halaman publik.
6. Cek `git status --short` — tak ada artefak tersisa.
