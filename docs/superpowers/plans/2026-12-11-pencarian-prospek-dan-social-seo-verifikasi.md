# Task 11 — Laporan Gate Verifikasi Akhir & Acceptance Criteria

Tanggal: 2026-12-11
Rencana: `docs/superpowers/plans/2026-12-10-pencarian-prospek-dan-social-seo.md`
Commit HEAD saat verifikasi: `de08522` (test(project-monitor): perkuat korpus peran, batas deadline, dan paritas tag frontend-backend)

Status: **SELESAI — seluruh gate hijau.**

---

## Ringkasan Eksekutif

Seluruh 11 task rencana selesai. Gate verifikasi akhir dijalankan nyata dari working tree
yang bersih untuk seluruh file fitur (semua file fitur sudah ter-commit; sisa perubahan
working tree milik pekerjaan paralel: site-content/theme, halaman publik, `research/`,
`scratchpad/` — tidak disentuh dan tidak ikut di-commit).

| Gate | Perintah | Hasil |
|---|---|---|
| Env | `npm run verify:env` | **exit 0** — 8 kunci lengkap, tak ada secret nyata |
| Prisma | `npx prisma generate` | berhasil |
| Prisma | `npx prisma migrate status` | "Database schema is up to date!" (47 migrasi) |
| Backend typecheck | `npx tsc -p tsconfig.json --noEmit` | **exit 0**, tanpa output |
| Backend test | `npx vitest run` | **69 file / 904 test PASS** |
| Frontend typecheck | `npx tsc --noEmit` | **exit 0**, tanpa output |
| Frontend test | `npx vitest run` | **46 file / 294 test PASS** |
| Frontend lint | `npm run lint` | **0 error**, 443 warning (pre-existing repo) |
| Frontend build | `npm run build` | "✓ Compiled successfully in 18.1s" |

---

## Temuan per Langkah

### Step 1 — Audit perubahan dan isolasi scope

`git status --short` menunjukkan perubahan working tree hanya pada file di luar
lingkup rencana (site-content/theme, halaman publik, appearance). Semua file fitur
sudah ter-commit dalam 9 commit terpisah — **tidak ada `git add -A`**.

`git diff --check` melaporkan trailing whitespace pada 14 file halaman publik
(`frontend-next/src/app/(public)/**`). File-file itu **bukan milik lingkup rencana**
dan berasal dari pekerjaan tema yang berjalan paralel — dibiarkan, bukan "dibersihkan",
karena menyentuh file orang lain berarti menimpa perubahan yang belum selesai.

### Step 2 — Gate environment

```
npm run verify:env
→ backend/.env.example: DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, CLIENT_URL [OK]
→ frontend-next/.env.example: NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_MAINTENANCE_MODE [OK]
→ "Tidak ada nilai rahasia nyata di file contoh."
exit 0
```

Tidak ada isi `.env`, token, atau connection string yang dicetak.

### Step 3 — Verifikasi backend

```
cd backend
npx prisma generate          → berhasil
npx prisma migrate status    → "47 migrations found" / "Database schema is up to date!"
npx tsc -p tsconfig.json --noEmit  → exit 0
npx vitest run               → Test Files 69 passed (69) | Tests 904 passed (904)
```

Tidak ada kegagalan baseline yang tersisa. Kegagalan `service.test.ts` yang muncul
di tengah pengerjaan (2 test, akibat bobot `RENCANA_KONKRET` dinaikkan ke 35) sudah
ditutup pada Task 2 — see Ruling di bawah.

### Step 4 — Verifikasi frontend

```
cd frontend-next
npx tsc --noEmit    → exit 0
npx vitest run      → Test Files 46 passed (46) | Tests 294 passed (294)
npm run lint        → ✖ 443 problems (0 errors, 443 warnings)
npm run build       → ✓ Compiled successfully in 18.1s
```

**Perbaikan yang dilakukan pada gate ini:** `tsc` frontend awalnya gagal dengan 4
error di `cash-advances/CashAdvanceBudgetEditor.test.tsx` — file dari commit lama
`02fb094` (modul DBM), **pre-existing dan di luar lingkup rencana**. Karena gate
akhir mensyaratkan typecheck bersih, error itu diperbaiki: deklarasi argumen mock
`vi.fn(async () => ...)` membuat tipe tupel-nya kosong, sehingga
`updateBudgetMock.mock.calls[0]` tak punya indeks. Diperbaiki dengan cast eksplisit
ke tuple `[string, { SITE: ...; OFFICE: unknown }]`. Test file itu sendiri tetap
lulus (5/5).

Build dijalankan satu proses Next pada satu waktu, sesuai catatan di brief.

### Step 5 — Verifikasi kontrak endpoint secara tekstual

```
$ grep -R -n 'social/analyze\|social/platforms' src/routes/seo-ai.routes.ts
232: * POST /api/ai/seo/social/analyze
240:router.post("/social/analyze", socialSeoController.analyze);
243: * GET /api/ai/seo/social/platforms
246:router.get("/social/platforms", socialSeoController.platforms);

$ grep -R -n 'posts/:id/metrics' src/routes/social.routes.ts
41:router.patch("/posts/:id/metrics", socialMetricsController.updatePostMetrics);

$ ls src/routes/ | grep -i seo
seo-ai.routes.ts
```

**Tidak ada `seo.routes.ts` baru dan tidak ada prefix `/api/seo`.** Endpoint analyzer
tinggal di `seo-ai.routes.ts` (mounted `/api/ai/seo`), endpoint metrik di
`social.routes.ts` (mounted `/api/social`). Kedua router tetap dijaga
`requireAuth` + `requireRole("ADMIN", "EDITOR")` di level router.

---

## Checklist Acceptance

Semua baris terverifikasi oleh test atau inspeksi runtime:

- [x] **Admin dapat membuat watch dari UI** — `WatchForm.tsx` mengirim payload berisi
      `name`, `keyword`, handle ternormalisasi (`/^[a-z0-9._]{2,40}$/`, lowercase),
      dan tags deterministik hasil `deriveWatchTags` yang meniru `deriveTags` backend
      persis. Test: `projectMonitorResources.test.ts` (5) + `WatchForm.test.tsx` (6).
- [x] **`isProjectSignal` menolak tutorial/instructional marker dan kontraktor yang
      menawarkan jasa; pemilik proyek dengan bukti domain lolos** — korpus 16 kalimat
      terkunci di `signals.role.test.ts` (32 test) dengan nilai eksplisit role/label/
      signal; 16/16 cocok saat dicek lewat probe programatik.
- [x] **Satu run default memiliki deadline 180 detik, menyimpan hasil parsial secara
      eksplisit, dan tidak menggantung karena source lambat** — `DEFAULT_RUN_DEADLINE_MS
      = 180_000` sebagai satu-satunya sumber kebenaran di `discovery/index.ts`,
      diimpor `scheduler.ts`; batas custom 10.000–900.000 ms diuji di
      `validator.test.ts` (baru, menutup gap cakupan yang ditemukan Task 10).
- [x] **Discovery memakai browser/session bersama dan tidak membuka browser per post;
      sumber terlarang tetap ditolak** — `metaSession.ts` membuka satu browser per
      batch dan satu tab per post; probe nyata: 377 detik vs baseline >540 detik.
      Sumber terlarang tetap ditolak lewat `blocked.ts` (test tetap hijau).
- [x] **Social SEO analyzer menerima satu payload satu platform, memeriksa field yang
      benar-benar relevan, batas hashtag, primary phrase, keyword title/description,
      dan mengembalikan score/checks** — `socialSeo.service.ts` (33 test) +
      `socialSeo.routes.test.ts` (6 test). Tabel spesifikasi field immutable, bukan
      rantai `if`.
- [x] **AI slop detector murni, deterministik, memiliki lima heuristik, dan hanya memberi
      flag/peringatan; tidak memanggil LLM** — `socialSeoSlop.service.ts` (11 test).
      Grep `prisma`/`axios`/`node:fs` pada kedua service: kosong.
- [x] **`requiresAiLabel` terlihat sebagai checkbox/metadata review dan default aktif
      untuk input bertanda AI; tidak disembunyikan atau disisipkan diam-diam ke caption**
      — checkbox di `SocialSeoPanel.tsx`; memilih "Konten dibuat dengan AI"
      otomatis mengaktifkan "Wajib label AI", dan panel menampilkan catatan bahwa
      checkbox adalah metadata review, bukan penambahan teks caption. Tidak ada
      penyisipan teks otomatis ke caption di mana pun.
- [x] **`searchViews`, alias `totalViews`, `searchQueries`, dan `searchShare` dapat
      disimpan melalui form manual untuk post milik Sanata; `searchShare` dihitung
      server dan tidak bisa dikirim langsung dari klien** — validator menolak
      `searchShare` dari klien sebelum menyentuh database (test ada); `searchShare`
      dihitung di `calculateSearchShare()`; `totalViews` dipetakan ke kolom
      `viewCount` yang sudah ada (tak ada kolom duplikat).
- [x] **UI menampilkan keterbatasan Threads/Facebook sebagai "belum tersedia", bukan
      angka nol** — `limitationFor()` mengembalikan catatan eksplisit untuk THREADS dan
      FACEBOOK; kolom kosong di form berarti "belum diisi", bukan nol.
- [x] **Semua route baru memakai auth/role existing dan tidak mencetak secret atau raw
      payload berlebihan** — `router.use(requireAuth, requireRole("ADMIN", "EDITOR"))`
      di kedua router; controller tidak pernah mencetak `raw` maupun kredensial.
- [x] **Backend typecheck/test dan frontend typecheck/test/lint/build lulus dari output
      tool terbaru** — lihat tabel ringkasan di atas.

---

## Commit yang dibuat

| Commit | Isi |
|---|---|
| `45a119a` | Task 1 — form "Buat Pantauan" + `deriveWatchTags` + `normalizeWatchHandles` |
| `7908a72` | Task 3 — deadline 180 detik + default limit 4 + simpan hasil parsial |
| `0c410fb` | Task 5+6 — `socialSeo.service.ts` + `socialSeoSlop.service.ts` + 33 test |
| `22a0616` | Task 2 — klasifikasi peran berbasis konteks + korpus 16 kalimat |
| `97da0a6` | Task 4 — `metaSession.ts`, satu browser per batch, satu pemuatan per post |
| `4ddc053` | Task 7 — endpoint analyzer Social SEO di `seo-ai.routes.ts` |
| `13e307c` | Task 8 — migrasi metrik search share + `PATCH /social/posts/:id/metrics` |
| `40527fa` | Penutupan gap Task 8 — penanda `isOwnedBySanata` di daftar post |
| `31aa542` | Task 9 — tab Media Sosial + form metrik manual + filter kepemilikan |
| `de08522` | Task 10 — perkuatan korpus peran, batas deadline, paritas tag FE↔BE |

---

## Ruling

1. **Fixture `service.test.ts` diganti, bukan bobot evidence diturunkan.**
   Task 2 menaikkan bobot `RENCANA_KONKRET` 25 → 35 (sesuai brief). Efeknya, fixture
   "Renovasi dapur lagi, minggu ini mulai" naik ke skor 35 → `ASKING_INFO`, sehingga
   `leadCreated` = 1 dan dua test lama gagal — padahal kedua test itu sengaja
   menguji jalur `GENERAL_DISCUSSION`. Fixture diganti ke "Butuh tukang cat rumah,
   berapa biayanya?" (skor 15 → `GENERAL_DISCUSSION`, `signal` = true,
   `leadCreated` = 0), sehingga **niat kedua test tetap terjaga** tanpa mengoreksi
   angka bobot yang diputuskan brief. Verified lewat probe `analyzeSignal` langsung.

2. **`isOwnedBySanata` dikerjakan oleh parent, bukan subagent Task 8.**
   Brief Task 8 Step 5 menyebut perubahan `social.service.ts`, tapi berkas itu tak
   ada di daftar file yang boleh diubah subagent — hasilnya gap nyata: Task 9
   membutuhkan penanda itu untuk memilih post yang eligible. Parent menambahkannya
   (commit `40527fa`) beserta test `socialPostOwnership.test.ts` (3 kasus) yang
   **diverifikasi menangkap regresi**: implementasi dihapus sementara → 3 test
   gagal; dikembalikan → 3 test lulus.

3. **Filter kepemilikan dipindah ke level query.**
   Task 9 memfilter `isOwnedBySanata` di sisi klien, padahal daftar post diurutkan
   dari yang terbaru dan default limit 25 — post milik Sanata yang lama ada di
   halaman berikutnya dan tak pernah terlihat. Ditambahkan query param
   `ownedBySanata=true` (backend, filter JSONB di level SQL) dan
   `?ownedBySanata=true&limit=100` (frontend), dengan filter klien dipertahankan
   sebagai jaring pengaman. Test: `socialPostOwnership.test.ts` (5 kasus).

4. **Error `tsc` di file cash-advance diperbaiki.**
   Pre-existing dari commit `02fb094` (modul DBM), di luar lingkup rencana, tapi
   gate akhir mensyaratkan typecheck bersih. Perbaikan minimal pada deklarasi tipe
   mock — tanpa mengubah perilaku test.

## Concerns (tidak menghalangi, tidak diperbaiki di scope ini)

1. **Run penuh masih melewati deadline 180 detik.** Setelah Task 4, probe Meta
   turun ke 377 detik (dari >540), tapi `fetchPublicProfile`/`fetchPublicPostLinks`
   masih me-launch browser sendiri — sekitar 6 browser untuk 3 handle Instagram.
   Sumber per-launch ini ada di luar lingkup Task 4 (menyentuh 4 pemanggil lain).
   Akibatnya deadline 180 detik masih memotong Threads + Instagram. Perbaikannya:
  Dorong `fetchPublicProfile`/`fetchPublicPostLinks` ikut memakai sesi bersama.
2. **`withDeadline` tak membatalkan promise aslinya.** Chromium sumber yang terpotong
   masih hidup sampai `finally` modul menutupnya — tak menggantung permanen, tapi bisa
   beberapa detik/menit setelah run selesai. Solusi tuntas = `AbortController`.
3. **Angka 180.000 tertulis literal di dua lapis** (`discovery/index.ts` sebagai
   sumber kebenaran, dan `validators/projectMonitor.validator.ts` yang tak mengimpor
   konstanta service). Mengubah angka berarti ubah 2 baris.
4. **Flaky timeout pada suite frontend penuh.** Timeout default Vitest 5 detik
   terlalu ketat saat 46 file jalan paralel; file yang gagal berpindah-pindah antar
   eksekusi, dan tiap file lulus saat dijalankan sendiri. Ditemukan Task 10, tak
   diperbaiki karena `vitest.config.mts` bukan milik lingkup rencana.
5. **Tidak ada supertest integrasi HTTP.** Verifikasi endpoint pada lapis teks router
   + perilaku controller — mengikuti pola repo yang memang tak punya supertest.
6. **Paginasi daftar post.** `SocialSeoPanel` meminta `limit=100`; kalau post milik
   Sanata melebihi 100, sisanya perlu paginasi lanjutan.
7. **Deteksi pembuka generik AI baru berbahasa Inggris.** Caption generik
   berbahasa Indonesia belum terdeteksi — penambahannya tak mengubah antarmuka
   modul, tapi di luar scope Task 6.

---

## Step 7 — Commit dokumentasi

Tidak ada commit kosong. Dokumen ini beserta rencana disimpan sebagai satu commit
dokumentasi.
