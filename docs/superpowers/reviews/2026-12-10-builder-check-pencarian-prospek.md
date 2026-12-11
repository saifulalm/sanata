# Builder Check — Pencarian Prospek & Social SEO

**Dokumen yang diperiksa:** `docs/superpowers/specs/2026-12-10-pencarian-prospek-dan-social-seo-design.md`

**Pemeriksa:** Senior software engineer yang belum pernah melihat proyek ini.

**Tanggal:** 2026-12-10

**Workspace:** `D:\laragon\www\sanata` (npm workspaces: `backend/`, `frontend-next/`)

---

## Tujuan dokumen ini

Daftar pertanyaan yang **masih harus dijawab** sebelum rencana implementasi bisa disusun dengan baik.
Fokus: tempat yang saya **harus menebak**, dan tebakan yang salah akan merusak hasil.

Yang **sengaja dilewati**:

- Hal yang dokumen eksplisit leave to builder (warna badge, bentuk tabel, struktur folder kecil).
- Hal yang bisa saya putuskan sendiri dengan wajar (penamaan fungsi, urutan file dalam satu commit).
- Nitpick tentang kata (ejaan, kapitalisasi, nama variabel).

Semua temuan di bawah diverifikasi terhadap **kode yang benar-benar ada** — bukan hanya dibaca dari dokumen.
Referensi file diberi baris (`path:line`) supaya bisa dicek ulang.

---

## Ringkasan: mana yang paling menentukan

| # | Topik | Kalau salah → |
|---|-------|--------------|
| 1 | Gate 20 detik vs target "< 2 menit" | Tujuan utama dokumen mustahil dicapai; Task A.2 tak bisa diverifikasi |
| 2 | Deadline 120 detik + semantik "partial" | Hasil parsial tak terdefinisi; status run jadi ambigu |
| 3 | Gap C: diagnosis perannya **salah** | Resep dokumen tidak mengubah perilaku apa pun; perbaikan jadi sia-sia |
| 4 | `requiresAiLabel` disimpan di mana | Migrasi DB meleset; adapter publish tak berubah |
| 5 | B.5 belum punya kontrak API/UI | Fitur pengukuran jadi perubahan skema tanpa yang bisa dipakai |
| 6 | Lokasi tab + `SEOAIPanel` mati | Arsitektur FE (Server vs Client) salah; scope membengkak |
| 7 | Bentuk `SocialSeoInput` | Validator zod & 25-35 test jadi tanpa acuan |
| 8 | Heuristik "AI slop" deterministik | Saya mengarang gate yang tak pernah menguji spec |
| 9 | Prefix route `/api/seo` vs `/api/ai/seo` | Route menunjuk ke tempat yang tak ada |
| 10 | Migrasi `SocialPost` + gate bersama | Skema salah; `/admin/social-media` ikut melambat tanpa disadari |

---

## 1. Target "< 2 menit" vs aturan jeda >= 20 detik ke Meta

**Bukti:**

- `backend/src/services/projectMonitor/discovery/hostThrottle.ts:24` — `DEFAULT_MIN_INTERVAL_MS = 20_000`.
- `hostThrottle.ts:51-64` — `resolveOwner()` memetakan `threads.net` **dan** `instagram.com` ke pemilik host yang sama: `"meta"`. Domain berbeda, pemilik sama.
- `hostThrottle.ts:71-89` — `awaitHostGate()` mencatat `lastRequestAt.set(owner, Date.now())` **setelah** jeda selesai. Konsekuensinya: dua request yang berjalan **paralel** bisa sama-sama lolos gerbang sebelum salah satu mencatat waktunya.
- `backend/src/services/projectMonitor/scheduler.ts:27,30` — default run: `DEFAULT_LIMIT = 10` per sumber, `DEFAULT_MAX_COMMENTS = 8`.
- `backend/src/services/projectMonitor/discovery/threads.ts:514-573` — tiap post butuh **dua** pemuatan halaman terpisah: `fetchPublicPostDetail(link.url)` (ambil caption, baris 516) lalu `pageTextReader(link.url)` (ambil komentar, baris 545).
- `backend/src/services/socialPublicFallback.service.ts:323-338` — satu pemuatan = `page.goto` + `setTimeout(3000)`; `fetchPublicPostLinks` (`:486`) menunda 3500 ms.
- `backend/src/services/projectMonitor/discovery/threads.ts:28` — `RENDER_TIMEOUT_MS = 45_000`.

Hitungan dengan limit bawaan: 3 tag x 10 post = 30 post; tiap post 2 halaman -> 60 pemuatan halaman.
Tiap pemuatan ~ 20 s (gerbang) + ~10 s (render) -> **~30 menit**, bukan 2 menit.
Bila jeda dijaga **global** antar semua request Meta: 60 x 20 s -> **~20 menit** minimum mutlak.

**Pertanyaan:**

1. Apakah request ke Meta boleh dijalankan **paralel** (beberapa browser/tab sekaligus), atau jeda 20 detik harus dijaga **global** untuk seluruh request Meta di proses?
2. Berapa jumlah post per run yang masih bisa diterima, dan apakah "deadline 120 detik" menjadi batas keras yang memotong run di tengah jalan?
3. Apakah `fetchPublicPostDetail` / `fetchPublicPostLinks` (dipakai juga `social.service.ts` untuk Social Radar dan scraping manual dari `/admin/social-media`) **wajib** diberi gerbang 20 detik? Saat ini keduanya **tanpa** gerbang — artinya aturan 20 detik **sudah dilanggar** oleh jalur detail-post yang ada hari ini.

**Kenapa menentukan:**

Ini menentukan arsitektur inti Task A.2:

- Bila jeda wajib global -> jumlah request Meta per run harus dipangkas drastis, dan target "< 2 menit" **wajib ditinggalkan** di dokumen.
- Bila paralel diizinkan -> perlu **satu** mekanisme limiter yang mengatur jumlah browser konkuren, dan `hostThrottle` harus berubah dari "catat waktu terakhir" menjadi "semaphore + slot waktu". Itu perubahan pada modul yang **tidak boleh dilanggar**, jadi harus disepakati eksplisit.
- #3 menentukan apakah signature `socialPublicFallback` yang dipakai 4+ pemanggil ikut berubah — dan apakah `/admin/social-media` ikut melambat (efek samping yang tak disebut di dokumen).

---

## 2. Deadline 120 detik: nilai, dan semantik "berhenti"

**Bukti:**

- Dokumen §12.2 menyatakan deadline 120 detik adalah **keputusan pemilik produk** — belum diputuskan.
- Dokumen §A.4 menyebut default 120 detik + env `PROJECT_MONITOR_RUN_DEADLINE_MS`, dan run harus "berhenti dan menyimpan hasil parsial".
- Pola yang sudah ada di repo: `backend/src/services/socialResearch/research.service.ts:60` — `const DEFAULT_DEADLINE_MS = 45_000;`, dipakai di `:286` `const deadlineMs = input.deadlineMs ?? DEFAULT_DEADLINE_MS;`, target dijalankan via `Promise.all` (`:288-303`); sumber yang belum selesai saat deadline tiba berstatus **ERROR** — bukan menggagalkan seluruh pencarian.
- `backend/src/services/projectMonitor/scheduler.ts:103` — `persistDiscoveredItems({ watchId: watch.id, items })` dipanggil **sekali**, setelah `collectSourceOutcomes()` selesai.
- `scheduler.ts:105-107` — status run saat ini hanya `SUCCESS` / `PARTIAL` / `FAILED`; `PARTIAL` hanya muncul bila ada sumber berstatus ERROR **dan** ada sumber OK. Tidak ada konsep "run dipotong deadline".
- `backend/src/controllers/projectMonitor.controller.ts:169-193` — `runWatch` memakai `projectWatchRunSchema` (`backend/src/validators/projectMonitor.validator.ts`) yang **tidak punya** field deadline.

**Pertanyaan:**

1. Apakah deadline 120 detik cukup untuk beban nyata, atau perlu dipecah per kota (pertanyaan §12.2 sendiri)?
2. Saat deadline terlampaui: apakah per-item yang sudah terkumpul langsung dipersist, atau hanya sumber yang sudah selesai utuh?
3. Apakah scheduler cron ikut memakai deadline yang sama, atau deadline hanya berlaku untuk pemanggilan manual dari panel admin?

**Kenapa menentukan:**

"Berhenti dan menyimpan hasil parsial" adalah semantik paling-runtime di Bagian A, dan tiga hal berbeda bisa dimaksudkan:

- **A (potong sumber):** sumber yang belum selesai dibuang; item yang sudah terkumpul tetap dipersist.
- **B (potong item):** item dari sumber yang belum selesai *juga* dipersist, lalu sumber ditandai ERROR.
- **C (abort total):** tak ada yang dipersist.

Dokumen menyebut "hasil parsial" -> A atau B, tapi bedanya nyata: pada B, `persistDiscoveredItems` menerima item dari sumber yang belum tuntas (mungkin belum dinormalisasi) — berisiko signal palsu.

Juga menentukan: apakah `runProjectWatch()` di `scheduler.ts` perlu signature baru (`options.deadlineMs`), apakah `projectWatchRunSchema` perlu field baru, dan apakah `lastStatus` di `ProjectWatch` perlu nilai baru (mis. `"TIMEOUT"`) — karena `PARTIAL` saat ini punya makna lain.

---

## 3. Gap C: diagnosis "peran salah" ternyata **tidak cocok** dengan kode — konfirmasi dengan probe nyata

**Bukti:**

Dokumen §B.3 (Gap C) menyatakan:
- daftar peran `KONTRAKTOR` memuat kata **"renovasi"**;
- urutan pemeriksaan saat ini `PEMILIK_PROYEK -> KONTRAKTOR -> MATERIAL`;
- prescription: "balik prioritas (KONTRAKTOR diperiksa lebih dulu) + hapus 'renovasi' dari KONTRAKTOR";
- contoh gagal: "Rumah saya di Bekasi, minat renovasi dapur".

Hasil verifikasi terhadap kode:

- `backend/src/services/projectMonitor/signals.ts:327-332` — daftar `KONTRAKTOR` = `"jasa bangun"`, `"jasa renovasi"`, `"borongan"`, `"mandor"`, `"kami terima bangun"`, `"menerima bangun"`, `"portofolio"`, `"proyek kami"`, `"saya kontraktor"`.
  **"renovasi" (tunggal) TIDAK ada di sana.** Yang ada `"jasa renovasi"` — frasa berbeda.
- `signals.ts:446-452` — urutan pemeriksaan **sudah** `KONTRAKTOR -> MATERIAL -> PEMILIK_PROYEK`, persis seperti yang diminta dokumen. Tidak ada yang perlu "dibalik".
- `signals.ts:321-326` — `PEMILIK_PROYEK` memuat `"rumah saya"`, `"renovasi rumah saya"`, `"tanah saya"`, `"bangun rumah saya"`, dst.
- `signals.ts:191-205` — `"renovasi"` **sengaja** tidak ada di daftar `MATERIAL`; komentar di kode menjelaskan alasannya.

**Probe nyata (dijalankan di `backend/`, lewat berkas `.ts` karena `tsx -e` tak menghasilkan output di environment ini):**

Perintah:

```
cd backend && npx tsx scripts/tmp-probe-gapc.ts
```

Isi `backend/scripts/tmp-probe-gapc.ts`:

```ts
import { analyzeSignal } from "../src/services/projectMonitor/signals";

const teks = [
  "Rumah saya di Bekasi, minat renovasi dapur",
  "Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?",
];

for (const t of teks) {
  const a = analyzeSignal(t);
  console.log(
    JSON.stringify({
      t,
      role: a.role,
      score: a.intentScore,
      label: a.intentLabel,
      phrases: a.matchedPhrases,
    }),
  );
}
```

**Output mentah probe:**

```
{"t":"Rumah saya di Bekasi, minat renovasi dapur","role":"PEMILIK_PROYEK","score":25,"label":"GENERAL_DISCUSSION","phrases":["renovasi"]}
{"t":"Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?","role":"KOMENTATOR","score":40,"label":"ASKING_INFO","phrases":["renovasi","berapa biayanya"]}
```

**Probe tambahan (kalimat lain, dijalankan lebih awal dengan cara yang sama):**

```
{"t":"Rumah saya di Bekasi, minat renovasi dapur","role":"PEMILIK_PROYEK","score":25,"label":"GENERAL_DISCUSSION","signal":true,"matched":["renovasi"]}
{"t":"Renovasi rumah saya, budget renovasi 350 juta, sudah pondasi","role":"PEMILIK_PROYEK","score":80,"label":"HOT_LEAD","signal":true,"matched":["sudah pondasi","renovasi","budget","juta"]}
{"t":"Progress renovasi kamar sudah jadi, sekarang ganti atap","role":"KOMENTATOR","score":65,"label":"HOT_LEAD","signal":true,"matched":["progress","progres","ganti atap","renovasi","renovasi kamar"]}
{"t":"Saya kontraktor, kami terima bangun borongan","role":"KONTRAKTOR","score":15,"label":"GENERAL_DISCUSSION","signal":false,"matched":["kami terima bangun"]}
{"t":"Butuh mandor untuk bangun rumah 2 lantai","role":"KONTRAKTOR","score":40,"label":"ASKING_INFO","signal":true,"matched":["bangun rumah","lantai"]}
{"t":"Jual semen dan bata ready stok gudang material","role":"MATERIAL","score":0,"label":"GENERAL_DISCUSSION","signal":false,"matched":[]}
```

**Kesimpulan dari probe:**

1. Contoh yang dipakai dokumen ("Rumah saya di Bekasi, minat renovasi dapur") **sudah** diklasifikasi `PEMILIK_PROYEK`. Bagian yang didokumentasikan sebagai "salah" sebenarnya **sudah benar**.
2. Prescription "hapus 'renovasi' dari KONTRAKTOR" adalah **no-op** — kata itu tidak ada di sana.
3. Prescription "balik prioritas" juga **no-op** — urutannya sudah `KONTRAKTOR` lebih dulu.
4. **Cacat sebenarnya** ada di tempat lain:
   - `"Butuh mandor untuk bangun rumah 2 lantai"` -> **`KONTRAKTOR`**, padahal ini pemilik proyek yang **mencari** mandor. Frasa `"mandor"` ada di `KONTRAKTOR` (`signals.ts:329`) dan diperiksa **lebih dulu** -> peran pemilik proyek tak pernah tercapai.
   - `"Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?"` -> **`KOMENTATOR`**, padahal jelas pemilik proyek. Frasa `"rumah saya"` tidak cocok (teksnya "Punya rumah"), dan `"biayanya berapa"` (`signals.ts:108`) menggeser peran ke `KOMENTATOR`.
   - Intensitas: "minat renovasi dapur" = 25 (`GENERAL_DISCUSSION`), di bawah ambang -> **`isProjectSignal` = false**, signal tak pernah tersimpan. Inilah keluhan "intensitas turun ke 25" — masalah **skor/ambang**, bukan masalah peran.

**Pertanyaan:**

1. Apakah saya harus **(i)** menjalankan resep dokumen apa adanya (balik prioritas + hapus "renovasi"), atau **(ii)** memperbaiki cacat sebenarnya: frasa `KONTRAKTOR` yang terlalu luas (`mandor`, `borongan`) vs frasa pemilik yang terlalu sempit (`"rumah saya"` vs "punya rumah"), plus ambang skor untuk frasa rencana renovasi?
2. Di mana **korpus 16 kalimat** beserta nilai peran & intensi yang diharapkan? Dokumen menyebut "korpus uji" sebagai regresi wajib, tapi **tidak menyertakan kalimat maupun nilai yang diharapkan** — itu sendiri sebuah deliverable yang belum ada.

**Kenapa menentukan:**

- Kalau saya mengikuti resep dokumen: **tidak ada perilaku yang berubah** untuk kasus yang diklaim diperbaiki, dan test regresi jadi sia-sia. Plan akan terlihat "selesai" tapi tidak memperbaiki apa pun.
- Kalau saya memperbaiki cacat asli **tanpa korpus**: saya menebak nilai yang diharapkan (mis. "renovasi" = `PEMILIK_PROYEK` dan skor berapa), dan saya bisa mengunci perilaku yang salah lewat 56 test yang sudah ada di `backend/tests/projectMonitor/signals.test.ts`.
- Korpus tanpa nilai yang diharapkan = test yang hanya menguji apa yang sudah diimplementasikan, bukan apa yang seharusnya.

---

## 4. `requiresAiLabel` disimpan di mana, dan siapa yang memakainya

**Bukti:**

- Tidak ada model "draft konten sosial" di repo. Model relevan di `backend/prisma/schema.prisma`: `SocialPost` (`:458`), `OmnichannelCampaign` (`:1029`), `OmnichannelBroadcastLog` (`:1077`).
- `SocialPost` (`:458-489`) = record post yang **sudah tayang/ter-scrape**: ada `@@unique([platform, externalId])`, `accountId` opsional, `caption`, `publishedAt`, `raw Json?`.
- `SocialPost` dipakai untuk dua hal berbeda: (a) `backend/src/services/social.service.ts:1053 persistPosts()` menyimpan hasil scraping **akun pihak lain** juga; (b) `social.service.ts:1745-1766` menyimpan post yang **kita terbitkan sendiri** (`raw: { publishedBy: "sanata-panel" }`).
- Caption yang benar-benar terbit berasal dari `OmnichannelCampaign.messageTemplate` (schema `:1049`) -> `backend/src/services/omnichannelBroadcast/SocialSeoBroadcastAdapter.ts:151` -> `social.service.ts:1683 publishPost()`.
- `backend/src/services/seo-ai.service.ts:322 generateSocialPost()` adalah pembuat caption AI. UI-nya `frontend-next/src/components/admin/seo/SEOAIPanel.tsx` — **tidak diimpor di mana pun** di `frontend-next/src` (panel itu mati).
- `SocialSeoBroadcastAdapter.ts:39-44` — `SocialSeoPublishOptions` sudah punya `postText`, `imageUrl`, `seoUrl`, `anchorKeyword`, `firstCommentLinkMode`, `campaignId`, `dryRun` — **tidak ada** field apa pun soal label AI.

**Pertanyaan:**

1. Field `requiresAiLabel` diletakkan di kolom baru pada **`SocialPost`**, pada **`OmnichannelCampaign`**, atau pada model draft baru?
2. Apakah jalur publish **benar-benar bergantung** padanya — yaitu menempel label "AI info" pada caption, atau memblokir publish bila caption realistis tanpa label?
3. Siapa yang menjalankan checker otomatis: caption hasil AI saja, atau juga caption yang ditempel manual?
4. Apakah label harus menempel **di caption** (teks yang kita tulis sendiri) — mengingat label platform Meta sendiri tak bisa disetel dari sisi kita — atau cukup ditandai sebagai metadata internal?

**Kenapa menentukan:**

- #1 menentukan apakah migrasi DB cukup di `SocialPost` (dokumen §B.5 menyatakan "migrasi hanya untuk field SocialPost") atau justru butuh tabel baru.
- #2 menentukan apakah `SocialSeoBroadcastAdapter.publishSocialSeo()` dan `social.service.ts publishPost()` **harus berubah** — dan itu menyentuh jalur broadcast yang sedang berjalan.
- #4 menentukan ruang lingkup FE: metadata internal saja (checkbox + badge di tabel) jauh lebih murah daripada menyuntik teks ke caption di 4 platform berbeda (IG, Threads, FB, YT, LinkedIn punya mekanisme label berbeda).

---

## 5. B.5 belum punya kontrak API maupun UI — pengukuran diisi lewat apa

**Bukti:**

- Dokumen §8 mendaftarkan **hanya dua** endpoint social: `POST /api/seo/social/analyze` dan `GET /api/seo/social/platforms`. **Tidak ada** endpoint baca/tulis untuk `searchViews` / `totalViews` / `searchQueries` / `searchShare`.
- Dokumen §7 (UI) tidak menyebut **tab/panel pengukuran** apa pun — hanya `SocialSeoPanel` yang isinya "Checker".
- `SocialPost` **sudah punya** `viewCount Int?` (schema `:474`) -> `totalViews` berpotensi dobel.
- `SocialPost` berisi dua sumber berbeda sifatnya: post milik akun terdaftar **dan** post hasil scraping pihak lain (`social.service.ts:1053`), sedangkan konten sindikasi SEO milik Sanata sendiri.
- Dokumen §10 menyatakan pengisian manual, tapi §12.3 justru **menanyakan** hal yang sama — jadi belum diputuskan.
- Repo punya `SiteSetting` (schema `:1172`) yang menyimpan pengaturan global (dipakai `/admin/seo` lewat `SettingsForm`) — belum jelas apakah ini tempat angka pengukuran.

**Pertanyaan:**

1. Halaman mana yang memuat tabel pengukuran: `/admin/seo` (sesuai dokumen §B.5) atau `/admin/social-media` (tempat `SocialPost` lived hari ini) — atau dipisah?
2. Endpoint apa yang menyimpan angka: PATCH per post, POST batch, atau form isian manual satu panel?
3. Apakah "isi manual dari analytics platform" **masuk scope iterasi ini** atau ditunda ke iterasi berikutnya (pertanyaan §12.3)?
4. `totalViews` — diisi terpisah, atau memakai `viewCount` yang sudah ada (dan kalau dipakai, apakah `viewCount` dihapus/rename beserta migrasi datanya)?
5. `searchShare` — dihitung di aplikasi (Float/Decimal) atau disimpan sebagai kolom?

**Kenapa menentukan:**

- Tanpa kontrak API, B.5 hanya jadi **perubahan skema tanpa fitur yang bisa dipakai** — scope backend + frontend berubah nyata (router, controller, halaman, tabel, form input).
- #3 menentukan apakah scope iterasi ini benar-benar memuat UI pengukuran atau hanya kolom kosong yang diisi manual lewat database.
- #4 menentukan apakah perlu migrasi data `SocialPost` (yang punya data existing) atau cukup menambah kolom baru.

---

## 6. Di mana tab "Media Sosial" diletakkan, dan apakah `SEOAIPanel` yang mati ikut dihidupkan

**Bukti:**

- `frontend-next/src/app/admin/(dashboard)/seo/page.tsx` (239 baris) adalah **Server Component** (`export default async function AdminSeoPage()`), **tanpa tab sama sekali** — isinya: 4 `StatCard`, dua kartu status teknis, `SettingsForm`, dan tabel skor konten.
- `frontend-next/src/components/admin/seo/SEOAIPanel.tsx` (552 baris) punya tombol generate caption AI per platform, tapi **tidak diimpor di mana pun** di `frontend-next/src` — panel mati.
- Pola tab yang sudah ada di repo: `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx` — Client Component dengan state tab, sementara `page.tsx` mengambil data via `projectMonitorApi` (server-only) lalu meneruskannya sebagai props.
- Aturan repo yang ditegaskan konteks: `adminApi.client` membaca `document.cookie` -> tak boleh dipakai di Server Component (bug 401 yang terkenal di repo ini). Pasangan yang benar: `frontend-next/src/lib/projectMonitorApi.ts` (server, `import "server-only"`) vs `projectMonitorClient.ts` (browser, `adminFetch` dari `@/lib/adminApi.client`).
- `frontend-next/src/app/admin/(dashboard)/seo/components/` **belum ada** (folder `components` tidak ada di dalam `seo/`), sedangkan `SEOAIPanel` ada di `frontend-next/src/components/admin/seo/`.

**Pertanyaan:**

1. Tab "Media Sosial" = tab di dalam `/admin/seo` (artinya `page.tsx` harus jadi Client Component atau diekstrak ke Client Component terpisah), atau tab baru di `/admin/social-media`?
2. `SEOAIPanel` yang mati harus **dihidupkan sekarang** (jadi sumber caption AI yang flow-nya ke checker Social SEO), atau dibiarkan di luar scope sehingga checker hanya menerima caption yang ditempel manual?
3. Lokasi file komponen baru: `frontend-next/src/app/admin/(dashboard)/seo/components/` (folder baru, belum ada) atau `frontend-next/src/components/admin/seo/` (lokasi `SEOAIPanel` sekarang)?

**Kenapa menentukan:**

- #1 menentukan arsitektur FE Server vs Client — di sinilah aturan "jangan campur" paling sering dilanggar (bug 401).
- #2 menentukan scope. Menghidupkan `SEOAIPanel` berarti menyambungkan `seo-ai.service.ts generateSocialPost()` -> checker -> penyimpanan, dan itu **bukan** "cuma panel".
- #3 murah dijawab sendiri, tapi tetap perlu disebut karena dokumen menyebut `frontend-next/src/app/admin/(dashboard)/seo/components/SocialSeoPanel.tsx` sementara repo memakai lokasi lain untuk komponen SEO.

---

## 7. Checker Social SEO: apakah inputnya satu caption multi-platform, atau form per platform

**Bukti:**

- Dokumen §B.2 menyebut "field yang diperiksa **per platform**": IG butuh caption + alt text + name field + bio; YT butuh title + description + subtitle; LinkedIn butuh headline + About + skills. Itu **bukan** satu form generik.
- Kontrak API §8 hanya menyebut `POST /api/seo/social/analyze` dengan `SocialSeoInput` — **tipe ini tidak didefinisikan** di dokumen maupun di repo.
- Bandingkan: `backend/src/routes/seo-ai.routes.ts:38-42` `generatePostSchema` (platform + title + content + imageUrl + tone) dan `:25-31` `analyzeSEOSchema` (title + content + excerpt + url + keywords) — pola repo adalah **satu payload untuk satu platform**.
- `backend/src/services/seo.service.ts:65 analyzeSeo()` & `:265 analyzeProductSeo()` — analisis on-page yang **deterministik** sudah punya bentuk input/keluaran mapan: `SeoAnalysisInput` -> `SeoAnalysis` berisi `score`, `checks[]` (`CheckStatus` = good/warning/bad), `suggestions[]`. Ini contoh paling dekat untuk "checker" deterministik.

**Pertanyaan:**

1. Bentuk `SocialSeoInput` apa: satu objek **per platform** (dianalisis terpisah, satu panggilan per platform) atau satu payload berisi `platform + fields[]` untuk banyak platform sekaligus?
2. Field mana yang **wajib** untuk menjalankan cek vs yang opsional (hanya diperiksa kalau ada)? Contoh konkret: IG tanpa `altText` — itu `warning` atau `bad`?
3. Skor `score` (0-100) itu agregat dari daftar check, atau per-platform?
4. "Satu target = satu primary phrase" — apakah checker **menerima** frasa target sebagai input eksplisit, atau menebaknya dari isi caption?
5. Apakah checker boleh memakai AI (`seo-ai.service.ts` sudah punya `analyze` berbasis AI), atau wajib deterministik murni seperti `seo.service.ts`?

**Kenapa menentukan:**

- #1 & #2 menentukan validator zod (`backend/src/validators/`) dan tipe keluarannya — dan dokumen menjanjikan 25-35 test pada §9, yang semuanya bergantung pada berapa kombinasi field/platform.
- #3 menentukan apakah `score` bisa dihitung deterministik (bisa diuji tanpa jaringan) atau tidak.
- #5 menentukan apakah modul ini bisa diuji tanpa I/O — dan konteks repo menyebut pola "modul backend yang murni (tanpa I/O) diisolasi agar bisa diuji tanpa network" (`backend/src/services/projectMonitor/signals.ts`, `backend/src/services/seo.service.ts`) sebagai contoh yang harus diikuti.

---

## 8. Heuristik "AI slop": 5 pemeriksaan deterministik — tapi pemeriksaan ke-2 dan ke-5 butuh data yang belum jelas

**Bukti:**

- Dokumen §B.3 menetapkan 5 pemeriksaan "AI slop" deterministik:
  1. "Terlalu template" — pola kalimat pembuka yang sama antar post.
  2. "Cover(handle) lalu tebak akunnya" — handle tak cocok dengan nama akun.
  3. "Frasa filler AI" — "dalam dunia konstruksi yang semakin berkembang".
  4. "Terlalu umum" — tanpa detail spesifik.
  5. "Terlalu mirip post terbaik sendiri" — bandingkan dengan 3 post terbaik terakhir.
- Yang tidak jelas: **"3 post terbaik terakhir"**. `SocialPost` (schema `:458`) berisi post milik akun **terdaftar** dan post hasil scraping **pihak lain** (`social.service.ts:1053`). Post milik Sanata sendiri ada di `OmnichannelCampaign.messageTemplate` (schema `:1049`) dan `OmnichannelBroadcastLog.renderedMessage` (schema `:1102`) — bukan di `SocialPost`.
- Pemeriksaan #1 dan #5 butuh caption yang pernah terbit milik Sanata — sumbernya belum ditentukan.
- Pemeriksaan #2 secara literal butuh penalaran semantik ("tebak akunnya") — deterministiknya tidak dijelaskan.
- Repo sudah punya `backend/src/services/omnichannelBroadcast/SpintaxAndUtmGenerator.ts` (`renderTemplate`, `buildTrackedUrl`) — belum jelas apakah "post terbaik" = post dengan konversi terbaik (memakai UTM yang sudah ada) atau sekadar post terbaru.

**Pertanyaan:**

1. "3 post terbaik terakhir" = 3 post **akun Sanata sendiri** (dari `OmnichannelBroadcastLog` / campaign mana?), atau 3 post apa pun di `SocialPost`?
2. Pemeriksaan #2 ("cover handle lalu tebak akunnya") dan #4 (">=1 detail spesifik") — **bagaimana** deterministiknya tanpa LLM? Contoh konkret: apakah cukup membandingkan token handle dengan token caption, atau ada heuristik lain?
3. "Baca keras-keras" — metrik apa lagi yang dipakai (panjang kalimat maksimum, frekuensi kata pembuka, rasio kata generik)? Perlu angka batasnya.
4. Apakah 5 pemeriksaan ini punya ambang/skor per pemeriksaan (mis. "3 dari 5 = flagged AI"), dan apakah flagging itu **blokir publish** atau hanya **peringatan**?

**Kenapa menentukan:**

- Gate "AI slop" adalah pembeda utama modul ini menurut `research/social-seo-2026.md` (bagian "Kritik praktisi terhadap AI-generated social caption", termasuk bukti label "Made with AI" menurunkan engagement).
- Tanpa sumber "post terbaik" yang jelas, pemeriksaan #5 akan memakai data yang **salah jenis** (post orang lain) -> hasil garbage.
- Tanpa ambang per pemeriksaan, "flagged" jadi tidak dapat diuji — dan test harus punya expected value.

---

## 9. `/api/seo/social/*` — router baru, di bawah prefix apa

**Bukti:**

- `backend/src/routes/index.ts` **tidak punya** router `/seo`. Yang terdaftar: `/auth`, `/ai`, `/ai/seo` (`router.use("/ai/seo", seoAiRoutes)`), `/contents`, `/products`, ..., `/project-monitor`, `/accounts`.
- `backend/src/routes/seo-ai.routes.ts:22` — `router.use(requireAuth, requireRole("ADMIN", "EDITOR"))` di level router.
- `backend/src/services/seo.service.ts` (analisis on-page deterministik) **tidak punya** router sendiri — dipanggil langsung dari `backend/src/controllers/content.controller.ts:5,21,29` dan `backend/src/controllers/product.controller.ts:5,54`.
- Kontrak yang dipakai FE sekarang: `frontend-next/src/lib/adminResources.ts:830,841` -> `adminFetch("/contents/seo/overview")` dan `"/contents/seo/overview-all"`.
- Dokumen §8 menulis path `/api/seo/social/analyze` **tetapi** §8 juga menyebut "mengikuti pola `seo-ai.routes.ts`" — dua hal yang berbeda (prefix `/ai/seo` vs `/seo`).
- `GET /platforms` mengembalikan metadata platform — isinya statis (daftar field per platform); bisa dilayani FE tanpa backend.

**Pertanyaan:**

1. Router baru: `backend/src/routes/seo.routes.ts` di-mount `router.use("/seo", seoRoutes)` -> `/api/seo/social/analyze`, atau callback ditambahkan di `seo-ai.routes.ts` -> `/api/ai/seo/social/analyze`? (Dokumen menulis yang pertama, tapi merujuk pola yang kedua.)
2. Apakah `GET /platforms` memang butuh endpoint backend, atau cukup konstanta di `frontend-next/src/lib/` (pola file murni seperti `projectMonitorResources.ts`)?
3. Endpoint ini untuk "ADMIN, EDITOR" saja, atau ada peran lain? Dan apakah `writeLimiter` (`backend/src/middleware/rateLimiters.ts`) dipakai untuk yang menulis?

**Kenapa menentukan:**

- #1 menentukan nama file, cara mount, dan **path yang dipanggil FE** — salah prefix = 404 seluruh fitur.
- #2 menentukan apakah ada endpoint baca yang sebenarnya cuma konstanta — dan apakah cukup diletakkan di file murni FE (aman dipakai Server & Client Component sekaligus).
- #3 kecil pengaruhnya, tapi menentukan middleware mana yang dipasang.

---

## 10. Migrasi `SocialPost`: apakah aman, dan apakah `SocialPost` tabel yang tepat?

**Bukti:**

- `SocialPost` (schema `:458`) punya `@@unique([platform, externalId])` dan `accountId` opsional — dipakai `social.service.ts` untuk menyimpan hasil scraping **akun orang lain** juga.
- `SocialPlatform` enum (schema `:3331`) hanya `INSTAGRAM | THREADS | FACEBOOK` — padahal checker mendukung TikTok, YouTube, LinkedIn (dokumen §B.2). `SocialInboundPlatform` (`:3342`) punya TELEGRAM tapi juga tak memuat TikTok/YT/LinkedIn.
- `SocialPost` punya `viewCount Int?` (`:474`) -> kolom `totalViews` baru berpotensi dobel.
- Repo punya presesi Decimal untuk nilai uang: `HargaReferensi.price Decimal @db.Decimal(15, 2)` (schema `:1372`) — tapi persentase bukan uang, jadi belum jelas Float vs Decimal.
- Migrasi di repo bernomor timestamp: `backend/prisma/migrations/` (terakhir `20261207200000_add_expense`); `backend/tests/projectMonitor/schema.test.ts` menguji skema.
- `ProjectSignal` (schema `:976`) punya pola dedup deterministik yang dihitung di APLIKASI: `evidenceKey` non-null + `@@unique([evidenceKey])`, dengan komentar di kode ("Postgres menganggap NULL != NULL sehingga unique compound lama tak pernah menegakkan dedup"). Pola serupa mungkin dibutuhkan di sini.

**Pertanyaan:**

1. Apakah `totalViews` = `viewCount` yang sudah ada (kemungkinan dobel)? Kalau ya, apakah `viewCount` dihapus/rename (migrasi data `SocialPost` yang sudah terisi)?
2. `searchShare` — Float atau Decimal, dan dihitung di aplikasi atau disimpan sebagai kolom?
3. Apakah data pengukuran ini **hanya** untuk konten milik Sanata sendiri, atau juga untuk post hasil scraping pihak lain yang ada di `SocialPost`? Kalau hanya milik Sanata, `SocialPost` mungkin tabel yang salah (karena `accountId` untuk akun terdaftar, sementara konten sindikasi SEO milik Sanata sendiri) — perlu model terpisah?
4. Kalau `SocialPost` dipakai juga untuk platform di luar `SocialPlatform` (TikTok/YT/LinkedIn), apakah enum diperluas, atau field pengukuran dibuat platform-agnostik (JSON) di tabel lain?
5. Bagaimana dedup-nya — mengikuti pola `evidenceKey` di `ProjectSignal` (kunci deterministik non-null di aplikasi), atau cukup unique compound?

**Kenapa menentukan:**

- menentukan skema migrasi dan apakah langkah B.5 perlu **tabel/menum baru** — bukan "cuma kolom baru".
- #1 & #3 menentukan apakah ada migrasi data (PostgreSQL 18, `SocialPost` sudah terisi) atau cukup `ADD COLUMN`.
- #4 menentukan apakah `SocialPlatform` enum ikut berubah — yang berarti efek ke `social.service.ts`, `SocialSeoBroadcastAdapter`, dan `OmnichannelChannel` sekaligus.

---

## Catatan (tidak mengubah arah plan)

- **Working tree kotor.** `git status` menunjukkan ~20 file termodifikasi belum di-commit (site-content, halaman publik, `globals.css`) di branch `master`. Perlu dipastikan apakah boleh changeset di branch `master` dengan kondisi ini, atau perlu worktree/branch terpisah (pola `superpowers:using-git-worktrees`).
- **Probe.** Berkas `backend/scripts/tmp-probe-gapc.ts` dibuat khusus untuk probe di atas dan **harus dihapus** setelah dipakai.

---

## Penutup: mana yang paling menentukan

1. **#1 (target 2 menit vs gate 20 detik)** — tanpa ini, tujuan utama dokumen mustahil dicapai dan Task A.2 jadi plan yang tak bisa diverifikasi.
2. **#3 (Gap C salah diagnosis)** — resep yang tertulis tidak mengubah perilaku apa pun; menentukan apakah deliverable benar-benar memperbaiki klasifikasi.
3. **#2 (deadline + partial)** — menentukan semantik paling-runtime di Bagian A.
4. **#4 & #5 (AI label & pengukuran)** — dua fitur B yang belum punya kontrak maupun tempat penyimpanan.
5. #6-#11 adalah pertanyaan bentuk API/arsitektur yang **bisa** saya putuskan sendiri dengan wajar bila owner tidak menjawab — tapi **#9 (prefix route)** dan **#10 (tabel `SocialPost`)** tetap ditandai karena menentukan file & migrasi.

Kalau owner hanya sempat menjawab tiga: **#1, #3, dan #2** — sisanya bisa saya putuskan dan tulis sebagai keputusan eksplisit di plan.



