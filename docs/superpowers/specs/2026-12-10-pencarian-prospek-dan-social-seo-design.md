# Pencarian Prospek Konstruksi & Social SEO — Dokumen Desain

**Tanggal:** 2026-12-10
**Status:** menunggu persetujuan
**Produk:** Sanata Construction System (Next.js 16 + Express 4 + Prisma 5 + PostgreSQL 18)
**Riset pendukung:** `research/social-lead-gen-2026.md` (27 sumber), `research/social-seo-2026.md` (50 sumber)

---

## 1. Intent dan Latar Belakang

Admin Sanata perlu dua hal:

1. **Menemukan orang yang sedang membangun/merenovasi** di media sosial, lalu menghitung skor intensi, mengekstrak kontak, dan menyimpannya sebagai prospek CRM.
2. **Memperbesar jangkauan** lewat pencarian di dalam platform (social search) — agar konten Sanata ditemukan orang yang *mengetik kueri*, bukan hanya yang scroll feed.

### 1.1 Kondisi nyata saat ini (diverifikasi lewat eksekusi, bukan asumsi)

Satu facts penting yang **menggugurkan asumsi awal** dan menggeser seluruh prioritas:

> **Panel admin "Pantau Proyek" SUDAH ADA** — sebagai tab `proyek` di `/admin/growth-engine`
> (`frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`, 330 baris,
> 7 test lulus). Spec `docs/superpowers/specs/2026-12-01-pantau-proyek-konstruksi-design.md` dan
> plan `docs/superpowers/plans/2026-12-01-pantau-proyek-konstruksi.md` (11 task, 102 step) sudah
> dieksekusi.

Bukti eksekusi:

```
backend/tests/projectMonitor  →  12 file, 170 test PASSED
frontend ProjectWatchPanel    →  1 file,   7 test PASSED
DB: projectSignal = 3 (nyata, dari probe sebelumnya)
DB: projectWatch  = 0
```

Jadi mesin **bukan** masalah. Yang bermasalah adalah **3 hal spesifik**, masing-masing terbukti:

### 1.2 Gap A — "Buat pantauan" mustahil dari UI (BLOCKER)

`ProjectWatchPanel.tsx:175` menampilkan:

```
<EmptyState
  title="Belum ada pantauan"
  description="Buat pantauan lebih dulu, lalu jalankan untuk menemukan orang yang sedang membangun."
/>
```

Tapi **tidak ada form create di mana pun**. Bukti:

```
grep -rn "createWatch" frontend-next/src
→ frontend-next/src/lib/projectMonitorClient.ts:25   (fungsi ADA, tidak pernah dipanggil)
```

`createWatch` sudah ditulis lengkap di `projectMonitorClient.ts` dan sudah ada di backend
(`POST /api/project-monitor/watches`), tapi tak ada UI yang memanggilnya. Akibatnya:

- `projectWatch = 0` di DB — **tidak ada satu pun pantauan yang pernah dibuat**
- Alur "Buat pantauan → Jalankan" **mati di langkah pertama**
- Admin yang baru masuk ke tab `proyek` melihat layar kosong dengan instruksi yang tak bisa diikuti

Ini bukan fitur yang belum dibuat — ini **fitur yang ada tapi tidak bisa dijalankan**. Skor: blocker, affects setiap solusi yang lain.

### 1.3 Gap B — Discovery timeout (terukur >540 detik)

Diukur langsung pada 2026-12-10:

```
cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"
→ timeout di 540 detik, tidak pernah selesai

discoverThreads({tags: ["bangunrumah","bangun","rumah"], limit: 8, maxComments: 5})
→ >400 detik
```

**Bukti penyebabnya ada di kode, bukan di jaringan.** Isolasi dilakukan berlapis:

| Lapis | Uji | Hasil |
|---|---|---|
| Jaringan | `curl` 6 host (threads.net, instagram.com, bing, t.me, bangunrumah.com, griyaonline) | semua **200**, 1–6 detik |
| Chromium | `example.com` via `headless: "shell"` dan `headless: new` | **OK** 3,1s / 1,5s |
| Chromium + Meta | `threads.net/tag/bangunrumah` | **OK 9,7s**, teks terbaca |
| Modul | `discoverThreads` | **>400s** |

Jadi jaringan sehat, browser sehat, Meta **tidak** memblokir. Penyebabnya arsitektur:

`backend/src/services/projectMonitor/discovery/threads.ts:398` — `readThreadsPageText()`:

```
launch()          → browser BARU
newPage()
goto(url)
wait 5.000ms      → render
scroll 4× 1.200ms → 4.800ms
close()           → browser dibuang
```

Dan `backend/src/services/socialPublicFallback.service.ts:326` — `fetchPublicPostDetail()` juga
`launch()` browser sendiri per post.

Dengan `awaitHostGate` ≥ 20 detik per request Meta (`discovery/hostThrottle.ts`), perhitungan nyata:

```
3 tag × 2 URL × 8 post = 48 post
  × (launch + 5s + 4,8s scroll + 20s gate) ≈ 48 × 30s ≈ 1.440 detik
```

**Satu run = ~24 menit.** tak ada yang akan menunggu itu di panel admin.

> **⚠️ DIKOREKSI 2026-12-10 setelah builder-check — target "< 2 menit" TIDAK MUNGKIN.**
> Builder-check menghitung ulang dengan parameter sebenarnya (`scheduler.ts:27` `DEFAULT_LIMIT = 10`,
> 3 tag × 2 URL = 60 post; tiap post butuh **2** pemuatan halaman: `fetchPublicPostDetail`
> untuk caption + `pageTextReader` untuk komentar — `threads.ts:516` & `:545`):
>
> ```
> 60 pemuatan × (20s gerbang + ~10s render) ≈ 30 menit
> ```
>
> Gate 20 detik **tidak boleh dilanggar** (`hostThrottle.ts:24` `DEFAULT_MIN_INTERVAL_MS = 20_000`),
> dan `resolveOwner` memetakan `threads.net` **dan** `instagram.com` ke pemilik `"meta"` yang sama
> (`hostThrottle.ts:51-64`). Jadi **request paralel ke Meta juga tak membantu** — keduanya berbagi
> satu slot waktu.
>
> **Konsekuensi desain:** target bukan "< 2 menit per run penuh", tapi:
> 1. **Satu post selesai < 30 detik** — admin tak menunggu lebih lama per item.
> 2. **Run dipotong oleh deadline**, menyimpan hasil parsial (lihat A.4).
> 3. **Default run dipangkas** dari 10 → 3–4 post per sumber, admin bisa menaikkan manual.
>
> Syarat ini **tidak bisa dinegosiasikan** — kalau gate dilanggar, Meta memblokir IP kita
> (bukti praktisi: "fb basically nuked most scraping methods in august").
> Lihat `docs/superpowers/reviews/2026-12-10-builder-check-pencarian-prospek.md` §1.

### 1.4 Gap C — Klasifikasi peran & intensi salah untuk target utama

> **⚠️ DIKOREKSI 2026-12-10 setelah builder-check.**
> Versi pertama dokumen ini salah mendiagnosis: `"renovasi"` **tidak ada** di daftar `KONTRAKTOR`
> (yang ada `"jasa renovasi"`), dan urutan `analyzeSignal` **sudah** `KONTRAKTOR → MATERIAL → PEMILIK_PROYEK`
> (`signals.ts:446-452`). Resep "balik prioritas + hapus 'renovasi'" adalah **no-op**.
> Di bawah ini adalah cacat **sebenarnya**, terverifikasi probe.

Probe nyata (via `backend/scripts/` berkas `.ts`, karena `tsx -e` tak output di environment ini):

```
{"t":"Rumah saya di Bekasi, minat renovasi dapur",              "role":"PEMILIK_PROYEK","score":25,"label":"GENERAL_DISCUSSION","phrases":["renovasi"]}
{"t":"Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?","role":"KOMENTATOR", "score":40,"label":"ASKING_INFO",         "phrases":["renovasi","berapa biayanya"]}
{"t":"Butuh mandor untuk bangun rumah 2 lantai",              "role":"KONTRAKTOR",   "score":40,"label":"ASKING_INFO",         "phrases":["bangun rumah","lantai"]}
{"t":"Jual semen dan bata ready stok gudang material",         "role":"MATERIAL",    "score": 0,"label":"GENERAL_DISCUSSION", "phrases":[]}
```

**Cacat 1 — frasa `KONTRAKTOR` terlalu luas.** `"mandor"` dan `"borongan"` ada di daftar
`KONTRAKTOR` (`signals.ts:329`) dan diperiksa **lebih dulu** dari `PEMILIK_PROYEK`. Akibatnya
"**Butuh mandor untuk bangun rumah 2 lantai**" → `KONTRAKTOR`. Padahal orang itu **pemilik
proyek yang sedang mencari mandor** — justru target utama Sanata. Frasa `"mandor"` terlalu
ambigu: bisa berarti "saya mandor" (penyedia jasa) atau "saya cari mandor" (pemilik).

**Cacat 2 — frasa `PEMILIK_PROYEK` terlalu sempit.** Daftar (`signals.ts:321-324`) hanya
`"rumah saya"`, `"tanah saya"`, `"bangun rumah saya"`, `"renovasi rumah saya"`, `"rumah orang tua"`,
`"rumah nenek"`, `"rumah ibu"`. Kalimat "**Punya rumah** di Bekasi, minat renovasi dapur" → `KOMENTATOR`
karena "punya rumah" tak masuk daftar. Padahal ini jelas pemilik.

**Cacat 3 — ambang skor untuk renovasi.** `"minat renovasi dapur"` cocok frasa `RENCANA_KONKRET`
(bobot 25) → skor 25 < ambang 30 → `GENERAL_DISCUSSION` → **`isProjectSignal` = false**, signal
tak pernah tersimpan. Keluhan "intensitas rendah" adalah masalah **skor/ambang**, bukan peran.

**Konsekuensi bisnis:** pemilik rumah — target utama Sanata — mendapat role salah ATAU (lebih buruk)
signal-nya tak pernah terkumpul sama sekali karena ambang skor.

Fix yang benar (bukan yang tertulis di versi pertama):

1. **Konteks, bukan frasa tunggal.** `"mandor"`/`"borongan"` sebagai penanda kontraktor hanya
   sah bila disertai kata yang menunjukkan **menawarkan jasa** ("saya mandor", "mandor
   berpengalaman", "borongan mulai", "kami borongan"). Frasa pasif ("butuh mandor", "cari
   borongan") adalah sinyal **permintaan** = pemilik.
2. **Tambah frasa pemilik.** `"punya rumah"`, `"rumah ku"`, `"rumah ane"`, `"rumah kami"`.
3. **Naikkan bobot evidence renovasi.** Frasa `RENCANA_KONKRET` ("renovasi", "bangun rumah")
   mendapat bobot yang membuat "minat renovasi + pertanyaan biaya" melewati ambang `ASKING_INFO`.

Korpus uji **harus disertakan dalam plan ini** — 16 kalimat beserta peran & intensi yang
diharapkan, sebagai deliverable Task-nya sendiri (bukan sekadar dirujuk).

### 1.5 Gap D — Tidak ada Social SEO sama sekali

Yang ada sekarang:

| Aset | Cakupan | Kekurangan |
|---|---|---|
| `seo.service.ts` | Analisis on-page **website** (judul, meta, panjang) | Bukan media sosial |
| `seo-ai.service.ts` | Generate caption AI generik per platform | Tanpa gate keyword, tanpa gate "AI slop", tanpa label AI |
| `SocialSeoBroadcastAdapter.ts` | **Adapter** publish ke Threads/FB/IG | Bukan optimizer — tak ada yang menentukan caption itu baik |

Riset (50 sumber terverifikasi) menunjukkan dua hal yang hilang total:

**1. Keyword > hashtag, dan arahnya berlawanan antar-platform** (Metricool 2026, metode identik):

| Platform | Efek ≥1 hashtag |
|---|---|
| TikTok (2.314.756 post) | **+5% views**, +9% interaksi |
| Instagram (24.364.803 post) | **−31,7% views**, −33,9% interaksi |

Instagram/Threads sudah bergeser ke keyword natural (caption, alt text, bio, name field).
Tag pun dibatasi 5 (IG/TikTok) dan 3 (YouTube).

**2. Konten AI tanpa label kehilangan eligibility.** Sejak **2 Desember 2026**, konten AI
realistis tanpa label menjadi *"ineligible to appear in recommendations"* (Meta Transparency).
Caption generik: **−25% likes, −34% comments** (271.550 post).

Yang dinilai praktisi bukan "AI", tapi *slop* — caption generik tanpa detail spesifik.

---

## 2. Tujuan, Non-Tujuan, Anti-Tujuan

### Tujuan

1. Alur "Buat pantauan → Jalankan → Lihat signal → Promosi ke CRM" **berjalan utuh dari UI**.
2. Satu run discovery selesai **di bawah 2 menit** (tolak ukur saat ini: >9 menit).
3. Klasifikasi peran **benar** untuk pemilik rumah, kontraktor, dan material — terukur lewat korpus uji.
4. Checker Social SEO **per platform**, menguji field yang benar-benar diindeks mesin.
5. Gate "AI slop" + flag "wajib label AI" sebelum konten dianggap siap tayang.
6. Pengukuran `share of views from search` per konten — celah yang dikonfirmasi tak ditutup tool mana pun.

### Non-Tujuan

- Tidak membangun scraper Facebook Grup. Groups API dihapus (Graph API v19, 22 Apr 2024) dan
  `facebook.com/robots.txt` melarang pengambilan otomatis. Jalur legal = **notifikasi email grup
  + manusia**, bukan kode.
- Tidak mengotomasi DM, friend-request, atau broadcast ke nomor yang tidak opt-in
  (melanggar WhatsApp Business Policy — hanya boleh menghubungi yang memberi nomor + opt-in).
- Tidak menyiarkan caption identik ke banyak grup (memicu deteksi spam Meta).
- Tidak membangun modul Social SEO yang berduplikasi dengan `seo.service.ts`.

### Anti-Tujuan

- Tidak menambah dependency scraper pihak ketiga (Apify/ScrapeAnywhere) — butuh API key berbayar,
  data yang sama bisa didapat gratis lewat API internal.
- Tidak menambah proxy residensial berbayar tanpa persetujuan.
- Tidak membuat konten AI yang lalu terbit otomatis tanpa review manusia.

---

## 3. Batasan yang Mengikat (Compliance)

| Sumber | Aturan | Konsekuensi untuk desain |
|---|---|---|
| `facebook.com/robots.txt` | `Disallow: /` | FB Grup tak bisa di-scrape. Sumber FB Grup **dilarang** di `discovery/blocked.ts` — tetap begitu. |
| `instagram.com/robots.txt` | `Disallow: /` + "Collection of data through automated means is prohibited" | Discovery IG hanya dari **handle yang diketahui** + bio/komentar. Tak boleh ada fitur "cari hashtag IG". |
| `tiktok.com/robots.txt` | `Disallow: /search?` | TikTok **tidak** jadi sumber lead otomatis. |
| Meta Community Standards (Spam) | melarang posting/engage sangat sering "manually or automatically" | Tak boleh ada auto-publish massal. Caption AI = draft, wajib review. |
| WhatsApp Business Policy | hanya boleh menghubungi yang **memberi nomor + opt-in** | `MarketingContact.consentMarketing` + `consentDate` wajib diisi sebelum broadcast. |
| Meta, 2 Des 2026 | konten AI realistis tanpa label → *ineligible for recommendations* | Wajib ada field "wajib label AI" di alur konten. |

Semua batas ini **sudah dihormati** oleh kode yang ada (`discovery/blocked.ts` mendaftarkan TikTok,
Pinterest, Reddit, Facebook, dan IG-hashtag sebagai `TIDAK_DIIZINKAN` / `TIDAK_TERSEDIA` dengan
alasan eksplisit). Dokumen ini **tidak** melonggarkan satu pun.

---

## 4. Pendekatan yang Dipertimbangkan

### Opsi 1 — "Bangun mesin Social SEO dari nol"

Buat pipeline keyword research → caption generator → publish → analytics.

**Ditolak.** `seo.service.ts` dan `seo-ai.service.ts` sudah menganalisis on-page dan
menghasilkan caption. Sistem paralel = dua sumber kebenaran untuk hal yang sama, dan
kontradiksi dengan anti-tujuan "YAGNI". Yang hilang bukan generational caption — yang hilang
adalah **gate**: cek keyword per platform, deteksi slop, dan pengukuran.

### Opsi 2 — "Fokus hanya ke social SEO, abaikan lead discovery"

**Ditolak.** Lead discovery adalah **mesin yang sudah bekerja** (170 test hijau, 3 signal nyata
di DB, ekstraksi WA terbukti `628…`). Menulis ulang atau mengabaikannya membuang aset yang
sudah jadi. Sebaliknya, lead discovery punya **satu blocker** (form create tak ada) dan
**satu masalah performa** yang keduanya bisa diperbaiki dengan perubahan terlokalisasi.

### Opsi 3 — "Perbaiki what's broken, lalu tambah gate Social SEO" ✅ DIPILIH

Urutannya mengikuti nilai:

1. **Otomatiskan lead discovery** (yang sudah ada) → buka blokirnya, buat cepat.
2. **Perbaiki klasifikasi peran** →lead terbaik dapat label & prioritas yang benar.
3. **Tambah Social SEO sebagai gate**, bukan sebagai sistem terpisah → perluas `seo.service.ts`
   yang sudah ada, tambahkan yang hilang.

Alasan urutannya: (1) dan (2) mengembalikan nilai dari kode yang **sudah terbukti bekerja**;
(3) menambah fitur baru yang belum terbukti belum terbukti belum terbukti drunk-nya.

---

## 5. Desain — Bagian A: Lead Discovery

### A.1 Form "Buat Pantauan" (menutup Gap A)

**Lokasi:** `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`
— komponen baru `WatchForm.tsx` di folder yang sama.

`projectMonitorClient.ts` sudah punya `createWatch(input: ProjectWatchInput)` dan
`buildWatchPayload(input)` sudah ada di `projectMonitorResources.ts`. **Tak ada perubahan API
backend atau database dibutuhkan.**

Field form (dipetakan ke `ProjectWatchInput`):

| Field UI | Tipe | Aturan | Sumber keyword |
|---|---|---|---|
| Nama pantauan | string | 3–120 karakter | wajib diisi |
| Kata kunci | string | 2–120 karakter | wajib diisi — inti pencarian |
| Handle Instagram | string[] | ≤50, tanpa "@", trim | opsional — dipisah koma |
| Cron | string | valid cron | opsional, default harian |

`buildWatchPayload` sudah menormalisasi handle (buang "@", trim, filter kosong) — form
**wajib** memakainya, bukan mengulang normalisasi.

Tag turunan (`bangunrumah`, `bangun`, `rumah`) dihitung backend oleh `deriveTags()` — form
tak perlu menanyakannya, tapi **menampilkan hasilnya sebagai pratinjau** supaya admin tahu
apa yang akan dicari. Ini penting: admin harus bisa melihat konsekuensi kata kuncinya
sebelum menunggu run yang lama.

### A.2 Perbaikan performa discovery (menutup Gap B)

**Lokasi:** `backend/src/services/socialPublicFallback.service.ts` +
`backend/src/services/projectMonitor/discovery/threads.ts` + `.../instagram.ts`

Masalahnya: satu browser per post. Perbaikannya: **satu browser per batch, banyak tab.**

Pendekatan yang dipilih — **reader berbasis `page` yang dipakai ulang**, bukanPIO interceptor
(because PIO menambah coupling dan tidak perlu untuk kasus ini):

```
discoverThreads():
  launch browser SEKALI
  → untuk tiap post: newPage() → goto → scroll → evaluate → close()   (tab, bukan browser)
  → close browser di akhir
```

`readThreadsPageText` dan `readInstagramPageText` berubah dari "launch + close" jadi
"buka tab di browser yang sudah hidup".

Konsekuensi yang harus ditangani:
- `awaitHostGate` **tetap** berlaku (≥20 detik). Gate ini yang mencegah Meta memblokir kita.
- Time-out per post harus **dibatasi eksplisit** (default 30 detik) supaya satu post rusak
  tak menggagalkan seluruh run.
- Browser **wajib** ditutup di `finally` — kalau tidak, proses Chromium menumpuk.
- **Gabungkan dua pemuatan jadi satu.** Builder-check menemukan tiap post dimuat **2×**
  (`fetchPublicPostDetail` untuk caption di `threads.ts:516`, lalu `pageTextReader` untuk
  komentar di `threads.ts:545`). Satu pemuatan bisa ambil keduanya: `page.goto` → meta tag
  (caption, og:description) **dan** `body.innerText` (komentar) dalam satu evaluate.
  Ini memotong jumlah request Meta **50%** — lever terbesar yang tersedia tanpa melanggar gate.

> **Target yang bisa dicapai (revisi).** Dengan penggabungan 2× → 1×:
> `30 post × (20s gate + ~12s render) ≈ 16 menit`. Masih jauh dari "< 2 menit".
> Yang bisa dijanjikan: **satu post selesai < 30 detik**, run dipotong deadline dengan
> hasil parsial, dan default `limit` dipangkas 10 → 4.
> **Jangan janjikan "< 2 menit per run"** — hitungannya salah.

### A.3 Perbaikan klasifikasi peran (menutup Gap C — versi terkoreksi)

**Lokasi:** `backend/src/services/projectMonitor/signals.ts`

Presripsi versi pertama dokumen ini ("balik prioritas + hapus 'renovasi'") adalah **no-op** —
lihat catatan koreksi di §1.4. Yang diperbaiki adalah tiga cacat nyata:

**1. Frasa `KONTRAKTOR` terlalu luas → pakai konteks.**
`"mandor"` dan `"borongan"` (`signals.ts:329`) bisa berarti "saya menawarkan jasa" ATAU
"saya mencari". Penanda kontraktor **hanya sah** bila disertai kata penawaran
("saya mandor", "mandor berpengalaman", "borongan mulai", "kami borongan").
Bentuk pasif ("butuh mandor", "cari borongan") = sinyal **permintaan** = pemilik.

**2. Frasa `PEMILIK_PROYEK` terlalu sempit → tambah.**
Daftar saat ini (`signals.ts:321-324`) tak memuat "punya rumah", "rumah ku", "rumah ane".
Tambahkan: `"punya rumah"`, `"rumah ku"`, `"rumah ane"`, `"rumah kami"`, `"tanah saya"`.

**3. Ambang skor untuk renovasi → naikkan bobot evidence `RENCANA_KONKRET`.**
"minat renovasi dapur" = 25 < ambang 30 → `GENERAL_DISCUSSION` → `isProjectSignal` false.
Harus diperbaiki agar **renovasi + pertanyaan biaya** mencapai `ASKING_INFO`.

Korpus uji **adalah deliverable task ini** — 16 kalimat beserta peran, intensi, dan
`isProjectSignal` yang diharapkan, ditulis eksplisit di plan (bukan dirujuk).

### A.4 Backend: batas waktu run

`POST /api/project-monitor/watches/:id/run` saat ini bisa menggantung. Ditambah **deadline
overall** (default **180 detik**, env `PROJECT_MONITOR_RUN_DEADLINE_MS`).

Semantik "berhenti" — mengikuti pola `socialResearch/research.service.ts` (`DEFAULT_DEADLINE_MS`
di sana = 45 detik; sumber yang belum selesai saat deadline tiba berstatus ERROR, bukan
menggagalkan seluruh pencarian):

- Sumber yang **sudah selesai** → item-nya dipersist.
- Sumber yang **belum selesai** saat deadline → outcome-nya `ERROR` dengan pesan deadline.
- Item dari sumber yang belum selesai **tidak** dipersist (menghindari signal setengah jadi).
- Status run: `PARTIAL` bila ada sumber OK **dan** ada sumber ERROR/deadline — sudah ada
  di `scheduler.ts:105-107`, tak perlu status baru.

`projectWatchRunSchema` (`backend/src/validators/projectMonitor.validator.ts`) gained
field `deadlineMs` opsional (default 180_000, max 900_000). Scheduler cron memakai
deadline yang sama — bukan hanya pemanggilan manual.

---

## 6. Desain — Bagian B: Social SEO

### B.1 Posisi: gate, bukan sistem terpisah

Social SEO masuk ke `/admin/seo` (halaman yang sudah ada) sebagai tab baru **"Media Sosial"**,
bukan modul terpisah. `seo.service.ts` yang ada (analisis on-page) tetap jadi acuan dan
diperluas — bukan digantikan.

### B.2 Checker per platform

Satu modul backend murni: `backend/src/services/socialSeo.service.ts`
(tanpa I/O, tanpa Prisma → mudah diuji, mengikuti pola `seo.service.ts`).

Fungsi utama:

```ts
analyzeSocialSeo(input: SocialSeoInput): SocialSeoAnalysis
```

Field yang diperiksa per platform — **hanya field yang benar-benar diindeks mesin**
(dari riset, 50 sumber):

| Platform | Field wajib | Batas |
|---|---|---|
| Instagram | caption, alt text, name field, bio | hashtag ≤ 5 |
| TikTok | caption, subtitle/transkrip, on-screen text | hashtag ≤ 5 |
| Threads | isi post, bio | hashtag ≤ 3 |
| Facebook | caption, alt text, nama halaman, lokasi | — |
| YouTube | title, description | hashtag ≤ 3; keyword di 5 kata pertama title; deskripsi 140–160 char |
| LinkedIn | headline, About, skills | Page tagline 156 char pertama |

Aturan keras:
- **Satu target = satu primary phrase.** Caption lebih dari satu frasa utama → warning.
- Voiceover saja **tidak cukup** → wajib subtitle (Semrush: "voice-over alone often isn't enough").
- Hashtag di komentar **tidak** dihitung (tak lagi efektif untuk IG SEO).

### B.3 Gate "AI slop"

Lima pemeriksaan dari konsensus praktisi (Planoly, Hootsuite, Semrush):

1. **Baca keras-keras** — caption yang kaku saat dibaca aloud.
2. **Cover handle lalu tebak akunnya** — kalau caption bisa milik 5 bisnis lain, itu generik.
3. **Buang opening generik** — "Here's what nobody tells you about…", "Everyone knows…".
4. **Harus ada ≥1 detail spesifik** — nama, angka, momen nyata yang tak bisa diulang.
5. **Bandingkan dengan 3 post terbaik terakhir** — kalau lebih baik dari semuanya, mencurigakan.

Implementasi: heuristik deterministik (bukan LLM) untuk 1, 3, 4 — supaya bisa diuji dan
cepat. Butuh satu signature contoh post terbaik (dari `SocialPost` yang sudah ada).

### B.4 Flag "wajib label AI"

Field baru di alur konten: `requiresAiLabel: boolean`. Kalau aset visual/voice dibuat atau
diedit AI secara realistis → wajib di-label. Alasan: sejak 2 Des 2026 konten AI realistis
tanpa label *ineligible for recommendations*.

Default `true` untuk caption hasil AI. Ditampilkan sebagai checkbox di UI, bukan
dipaksakan diam-diam — karena label sendiri bukan penalti (IG resmi: "Instagram does not
penalize content on the basis of an AI label"); penalti datang dari **tidak melabeli**.

### B.5 Pengukuran: share of views from search

Kolom baru di `SocialPost`:

| Field | Tipe | Arti |
|---|---|---|
| `searchViews` | Int? | views dari sumber Search |
| `totalViews` | Int? | total views |
| `searchQueries` | Json? | kueri yang membawa traffic |
| `searchShare` | Float? | `searchViews / totalViews × 100` (dihitung, disimpan) |

`searchShare` harus dibandingkan **antar konten**, bukan absolut — ini yang menentukan topik
mana yang benar-benar dicari orang. Untuk platform yang tak punya GSC property (Threads,
Facebook, LinkedIn, Pinterest) → catatan keterbatasan eksplisit di UI, bukan angka nol
yang menyesatkan.

---

## 7. Struktur File

### Yang dibuat

```
backend/src/services/socialSeo.service.ts                    [BARU]  Analyzer Social SEO murni
backend/src/services/socialSeoSlop.service.ts                 [BARU]  Heuristik deteksi AI slop
backend/tests/socialSeo.service.test.ts                       [BARU]
backend/tests/socialSeoSlop.service.test.ts                    [BARU]
backend/tests/projectMonitor/signals.role.test.ts              [BARU]  Regresi korpus peran

frontend-next/src/app/admin/(dashboard)/growth-engine/components/
  ├── WatchForm.tsx                                            [BARU]  Form buat pantauan
  └── WatchForm.test.tsx                                       [BARU]

frontend-next/src/app/admin/(dashboard)/seo/
  ├── components/SocialSeoPanel.tsx                            [BARU]  Checker Social SEO
  └── components/SocialSeoPanel.test.tsx                       [BARU]
```

### Yang diubah

```
backend/src/services/projectMonitor/signals.ts                 [MOD]  Urutan prioritas peran
backend/src/services/socialPublicFallback.service.ts           [MOD]  Browser dipakai ulang
backend/src/services/projectMonitor/discovery/threads.ts      [MOD]  Batch tab, bukan per-post browser
backend/src/services/projectMonitor/discovery/instagram.ts     [MOD]  Batch tab, bukan per-post browser
backend/src/services/projectMonitor/service.ts                 [MOD]  Deadline run
backend/prisma/schema.prisma                                   [MOD]  Field SocialPost baru
frontend-next/src/app/admin/(dashboard)/growth-engine/components/
  ProjectWatchPanel.tsx                                       [MOD]  Sempatkan WatchForm
frontend-next/src/app/admin/(dashboard)/seo/page.tsx            [MOD]  Tab "Media Sosial"
frontend-next/src/components/admin/navRegistry.ts              [MOD]  Tak perlu — Growth Engine & SEO sudah ada
```

### Yang TIDAK diubah (sengaja)

- `backend/src/services/projectMonitor/discovery/blocked.ts` — daftar sumber terlarang tetap.
- `backend/src/services/seo.service.ts` — analisis on-page tetap jadi acuan, diperluas bukan diganti.
- Struktur `ProjectSignal` / `ScrapedLeadProfile` — sudah cukup untuk kebutuhan.
- Database: **tak ada migrasi baru** untuk Bagian A. Migrasi hanya untuk field `SocialPost` (B.5).

---

## 8. Kontrak API

Semua di bawah `/api/project-monitor` (JWT + ADMIN/EDITOR) — **tidak ada endpoint baru**.

| Method | Path | Perubahan |
|---|---|---|
| `POST` | `/watches` | Tidak berubah — sudah ada. Cuma UI yang belum memanggilnya. |
| `POST` | `/watches/:id/run` | Body gained `deadlineMs` (opsional, default 120_000). |

Social SEO — di bawah `/api/ai/seo` (JWT + ADMIN/EDITOR), mengikuti pola `seo-ai.routes.ts`:

| Method | Path | Fungsi |
|---|---|---|
| `POST` | `/api/ai/seo/social/analyze` | `analyzeSocialSeo(input)` → `{ score, checks[], slop: { level, findings[] }, needsAiLabel }` |
| `GET` | `/api/ai/seo/social/platforms` | Metadata field yang diindeks per platform |

> **Catatan mount:** TIDAK ada router `/api/seo`. Yang ada cuma `/api/ai/seo`
> (`backend/src/routes/index.ts:49` → `router.use("/ai/seo", seoAiRoutes)`).
> Endpoint baru harus dipasang di `seo-ai.routes.ts`, BUKAN membuat router baru —
> supaya tak ada dua sumber kebenaran untuk "analisis SEO".

---

## 9. Pengujian

| Lapis | Apa yang diuji | Perkiraan |
|---|---|---|
| Unit backend | `socialSeo.service` — aturan per platform, batas hashtag, panjang title/description | 25–35 test |
| Unit backend | `socialSeoSlop.service` — 5 heuristik, positive & negative | 15–20 test |
| Regresi | `signals.role` — korpus 16 kalimat, peran & intensi diharapkan | 16 test |
| Regresi | Deadline run — run melebihi deadline menyimpan hasil parsial | 3–5 test |
| FE | `WatchForm` — validasi, pemanggilan `createWatch`, pratinjau tag | 8–10 test |
| FE | `SocialSeoPanel` — render check per platform, badge slop | 8–10 test |
| **Integrasi** | **Run nyata `discoverThreads` — target < 2 menit** | 1 test manual |
| **Manual** | **Panel Growth Engine → tab "proyek": buat pantauan → jalankan →lihat signal → promotes** | 1 |
| **Manual** | **Panel SEO → tab "Media Sosial": tempel caption → lihat check** | 1 |

Perintah verifikasi:

```bash
cd backend && npx tsc -p tsconfig.json --noEmit && npx vitest run
cd frontend-next && npx tsc --noEmit && npm run lint && npm run build
```

---

## 10. Keterbatasan yang Diketahui

- **FB Grup = kanal prospek #1, tapi tak bisa diotomasi.** Groups API dihapus (Graph API v19,
  22 Apr 2024) dan `robots.txt` melarang scraping. Jalur legal: notifikasi email resmi grup +
  manusia. Ini **proses bisnis**, bukan kode — lihat §11.
- **Instagram tak punya pencarian hashtag publik.** Discovery hanya dari handle yang diketahui.
- **TikTok/Pinterest/Reddit/FB Grup** tak masuk daftar sumber aktif.
- **"Share of views from search"** hanya bisa diisi manual dari analytics native platform —
  belum ada API publik lintas platform yang mengambilnya otomatis (riset: tak ada tool pun
  yang melakukannya).
- **AI slop detector adalah heuristik**, bukan klasifikasi sempurna. Ia menangkap pola generik
  yang terdokumentasi, bukan "menilai fragrance" caption.
- **Belum ada studi independen 2025–2026** yang mengukur CPL per kanal lead konstruksi
  khusus di Indonesia. Semua benchmark global/US, sebagian besar dari vendor.

---

## 11. Di Luar Cakupan Kode — Proses Bisnis

Riset menemukan pola yang tak bisa diotomasi tapi berdampak paling besar:

| Temuan | Implikasi |
|---|---|
| Yang menghasilkan lead = **membalas permintaan yang sudah ada**, bukan menyiarkan promo | Postingan promo di grup = PGR, tak ada yang membalas |
| Grup kecil+aktif mengalahkan grup 60k anggota | 10–20 grup target, bukan 80 |
| Copy identik lintas grup = trigger deteksi spam Meta | 5–6 versi pesan + pacing + tracking per grup |
| Balas di thread = balas publik (jawaban teknis + 1 tawaran + 1 pertanyaan area), angka dipindah ke privat | then privat untuk angka & detail proyek |
| `wa.me/<nomor>?text=<kalimat prefilled>` | Customer write-first → reply bebas 24 jam tanpa template |
| **Catat opt-in + tanggal + sumber di CRM** | `MarketingContact.consentMarketing` + `consentDate` |

Saran: eksperimen 4-minggu — 20 grup target, keyword watch manual, ukur inquiry/grup/minggu,
waktu respons → survei → RAB → deal. Ini validasi hipotesis, bukan coding.

---

## 12. Yang perlu Decide oleh Pemilik Produk

1. **Apakah Facebook Grup masuk scope sebagai alur manual** (import hasil bacaan grup ke panel),
   atau sepenuhnya di luar sistem? Ini menentukan apakah perlu endpoint import baru.
2. **Deadline run** — 180 detik cukup belum? Kalau admin mau memantau lebih dari 10 kota, mungkin perlu
   lebih lama atau dipecah per kota.
3. **Apakah Social SEO measuring akan diisi manual** (copy-paste dari analytics platform), atau
   di-phase-2 kan dengan import?
