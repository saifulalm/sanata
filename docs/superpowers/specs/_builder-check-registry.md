# Builder Check — Dokumen "Registry Akun Terpadu, Bridging Riset→Prospek, Panel Admin Mobile"

**Reviewed:** 2026-11-26 · **Kode yang dibaca:** `backend/prisma/schema.prisma`, `backend/src/services/socialRadar/{LeadProfileEnricher,radar.service,account.service}.ts`, `backend/src/services/socialResearch/*`, `backend/src/services/marketing.service.ts`, `backend/src/services/marketingChat.service.ts`, `backend/src/controllers/socialResearch.controller.ts`, `backend/src/routes/*`, `frontend-next/src/components/admin/{ResponsiveTable,ui,navRegistry}.tsx|ts`, 50 file tabel admin (diukur), plus probe DB (`SocialAccount`=1, `SocialAutomationAccount`=0, `BroadcastChannelConnection`=6, `MarketingContact`=5, `ScrapedLeadProfile`=0).

Semua temuan di bawah diverifikasi terhadap kode nyata, bukan asumsi. Lima butir dari pemeriksaan awal dicatat ulang di #1, #2, #5, #6, #8 — sisanya temuan baru.

---

## 1. Apakah `ChannelAccount.status` disimpan atau dihitung, dan kapan dihitung ulang?

**Kenapa penting.** Skema di §5.1 menyimpan `status ChannelAccountStatus` sebagai kolom, sementara tabel kapabilitas menyatakan "capability diturunkan, bukan disimpan — agar tak pernah basi". Status gabungan yang tersimpan pasti basi: `SocialAccount.sessionStatus` berubah lewat `social.service.ts` (login/logout), `SocialAutomationAccount.status` berubah lewat `markRateLimited`/`markHealthy` (`account.service.ts:290-321`), `BroadcastChannelConnection.status` berubah lewat sinkronisasi sesi OpenWA (`broadcast.service.ts:496`). Kalau tidak ada hook, "DEGRADED = publish sehat tapi cookie expired" — justru celah yang menjadi tujuan dokumen — tak akan pernah terlihat.

**Rekomendasi.** Simpan `status` (dibutuhkan untuk query/filter) tetapi hitung ulang **di dalam request baca** (`GET /accounts`/`/accounts/:id`) dari status child saat itu juga, plus hook tulis pada `social.service` login/logout, `account.service` markHealthy/markRateLimited, dan sinkron koneksi broadcast. Alternatif yang lebih murah: jangan simpan sama sekali dan hitung di service read.

---

## 2. Prisma mewajibkan back-relation di `SocialAccount`, `SocialAutomationAccount`, dan `BroadcastChannelConnection` — apakah Non-Tujuan "tidak mengubah model lama secara struktural" dilanggar?

**Kenapa penting.** `ChannelAccount` mendeklarasikan `socialAccount SocialAccount? @relation(...)` dan `broadcastConnections BroadcastChannelConnection[]`. Prisma mensyaratkan kedua sisi relasi; `SocialAccount` saat ini **tidak punya** field `channelAccount`, `SocialAutomationAccount` tidak punya `channelAccount`, dan `BroadcastChannelConnection` tidak punya `channelAccount` (hanya `socialAccount`). Tanpa menambahkan field sisi lawannya, `prisma validate`/`migrate` gagal — migrasi tak bisa dibuat sama sekali. Menambahkan field back-relation **adalah** perubahan struktural pada model lama, jadi bertabrakan langsung dengan Non-Tujuan §2 ("Tidak mengubah model SocialAccount… secara struktural; hanya menambah FK ke registry").

**Rekomendasi.** Izinkan penambahan **satu field back-relation nullable** per model lama (`channelAccount ChannelAccount?` / `channelAccountId`), dan revisi kalimat Non-Tujuan menjadi "hanya menambah FK + satu field back-relation nullable; data dan kolom lama tak berubah". Kolom legacy tak tersentuh, jadi janji "reversible" tetap berlaku.

---

## 3. Pemetaan `ResearchItem.source` → `ScrapedLeadProfile.platform` di §5.3 memakai nilai yang tidak ada di kode.

**Kenapa penting.** Tabel pemetaan dokumen menulis `MASTODON→MASTODON`, `BING_NEWS→BING_NEWS`, `RSS→RSS`, `TELEGRAM→TELEGRAM`, `YOUTUBE→YOUTUBE`. Tapi `ResearchItem.source` (types.ts:47) adalah **label tampilan**, bukan enum kind. Nilai nyata di fetcher: `"Bing News"` (bingNews.ts:112), `"#bangunrumah"` (mastodon.ts:104), `"@channel"` (telegram.ts:93), `"@handle"` (youtube.ts:143), dan `feed.title ?? url` (rssFeed.ts:64 — bisa URL feed!). Kalau dipakai apa adanya, `platform` berisi label yang berbeda-beda per sumber → dedup `(platform, username)` pecah dan dedup lintas sumber tak pernah terjadi.

**Rekomendasi.** Jangan pakai `ResearchItem.source` sebagai platform. Pakai `kind` fetcherse sebagai platform (`MASTODON_TAG`, `TELEGRAM_CHANNEL`, `YOUTUBE_CHANNEL`, `RSS_FEED`, `BING_NEWS`) — tapi `kind` tidak ada di `ResearchItem`, hanya di `ResearchSourceOutcome`. Tambahkan `sourceKind` ke `ResearchItem` (backfill 5 fetcher) atau normalisasi `source` dengan peta eksplisit label→kind, dan **buang** sumber yang `source`-nya berupa URL feed.

---

## 4. Untuk sumber Telegram/YouTube, `author` adalah **nama channel/sumber**, bukan orang — apakah ini tetap dipromosikan jadi prospek?

**Kenapa penting.** `telegram.ts:89` dan `youtube.ts:141` mengisi `author: "@${channel}"` / `"@${handle}"` — yang sama untuk **setiap** item dari channel tersebut. `ScrapedLeadProfile` punya `@@unique([platform, username])`, jadi seluruh item dari satu channel akan bertabrakan pada satu baris lead: item ke-2 menimpa `contextSnippet`/`notes` milik item ke-1 (upsert di `radar.service.ts:495-529`). Selain itu, secara semantik channel YouTube bukan prospek — ini persis pengcampuran "akun" vs "prospek" yang Anti-Tujuan §2 larang. Kapasitas sumber yang benar-benar merepresentasikan orang hanya Mastodon (`status.account.acct`) dan RSS (`entry.creator`).

**Rekomendasi.** Batasi promotion ke sumber yang `author`-nya identitas per orang: Mastodon dan RSS (bila `creator` ada). Untuk Telegram/YouTube, tandai item sebagai "kanal sumber" dan **lewati** promotion (dengan laporan, sesuai Review Focus #4), atau jangan pernah dijadikan `MarketingContact`.

---

## 5. Ekstraksi kontak dari cuplikan artikel bisa mengambil nomor newsroom/publisher → membuat `MarketingContact` palsu.

**Kenapa penting.** `enrichLeadProfile` (LeadProfileEnricher.ts:262-268) memindai `bioText`, **`contextSnippet`**, dan `externalUrl`. Untuk sumber riset, `contextSnippet` = judul + deskripsi artikel — deskripsi Bing News/RSS adalah cuplikan HTML yang sering memuat nomor redaksi/.Customer service ("Hubungi 0812-xxxx-xxxx", "WA 6281…"), bukan nomor penulis. `PHONE_PATTERN` akan menangkap itu, lalu handoff membuat kontak CRM dengan nomor newsroom dan `leadScore` dari `scoreLeadIntent` pada teks artikel. Satu nomor newsroom = satu kontak palsu, dan bisa berulang di banyak artikel (upsert membuat satu baris yang mewakili newsroom).

**Rekomendasi.** Jangan pernah menjalankan ekstraksi kontak atas `contextSnippet` sumber riset. Ambil kontak hanya dari `bioText` (null untuk riset) dan, bila harus, dari field `author`/URL profil — bukan dari isi artikel. Bila tetap perlu scraping isi artikel, tandai hasilnya `sourceType = RESEARCH_ARTICLE` dan **jangan** buat `MarketingContact` darinya; simpan kandidat nomor sebagai `notes` pada lead saja untuk ditinjau admin.

---

## 6. `ScrapedLeadProfile.marketingContactId @unique` salah kardinalitas.

**Kenapa penting.** Satu `MarketingContact` dapat mewakili banyak prospek (satu orang muncul di beberapa artikel/sumber, atau satu nomor dipakai di beberapa lead). Dengan `@unique`, lead kedua yang dipetakan ke kontak yang sama **gagal** (P2002) atau memaksa kontak duplikat — handoff tak idempotent, persis tujuan §5.3. Verified: satu-satunya `@unique` FK yang ada di skema saat ini adalah `MarketingContact.inquiryId @unique` (satu inquiry → satu kontak), yang memang 1:1; pola itu tak berlaku di sini.

**Rekomendasi.** Jadikan `marketingContactId` **tidak** `@unique` (FK many-to-one) dan tambahkan `@@index([marketingContactId])`. Idempotensi handoff dijamin oleh logika upsert di service (cari contact by phone/email dulu), bukan oleh constraint DB.

---

## 7. `consentMarketing = false` bertentangan dengan tujuan "bisa dikirim WA dari panel Marketing".

**Kenapa penting.** `resolveCampaignContacts` (marketing.service.ts:532-540) menyaring `status: "ACTIVE"` **dan** `consentMarketing: true`. Kontak hasil riset dengan `consentMarketing=false` (bagian tabel handoff §5.3) **tidak akan pernah** masuk audiens kampanye. Maka tujuan §2.2 "handoff ke MarketingContact agar bisa dikirim WA dari panel Marketing" tak terpenuhi; yang terjadi hanya "muncul di daftar Contacts", bukan bisa-PR.

**Rekomendasi.** Putuskan eksplisit: (a) tetap `false` dan ubah klaim tujuan menjadi "ter-segmentasi di panel Marketing, perlu persetujuan admin sebelum bisa kampanye"; atau (b) `true` dengan `consentSource = "research"` — tapi ini bertentangan dengan norma dan perlu justifikasi hukum/compliance. Rekomendasi: (a) + sediakan aksi "Setujui" di UI registry/lead yang mengubah `consentMarketing` + mengisi `consentDate`.

---

## 8. Upsert handoff menimpa `notes`/`tags`/`leadScore` kontak yang sudah ada → data CRM milik admin hilang.

**Kenapa penting.** Tabel handoff §5.3 menetapkan `notes = "Riset: {keyword} — {url}"` dan `tags = ["riset-konstruksi","lead-{intentLabel}"]`. Bila nomor sudah ada sebagai kontak (mis. dari pesan inbound WA — semua 5 kontak di DB sekarang ber-`source: "WhatsApp"`), penulisan ulang `notes` menghapus catatan manual admin, dan `tags` ditulis penuh (bukan digabung) menghapus tag segmentasi lama. `leadScore` juga ditimpa nilai `intentScore` (0-100 dari kata kunci) — ini menurunkan skor kontak yang sebelumnya sudah dinilai tinggi. `marketing.service.ts` sendiri sudah memakai pola **gabung** tag (`new Set([...existing, ...new])`, baris 954/970) — pola yang konsisten adalah follow-up, bukan overwrite.

**Rekomendasi.** Saat update kontak yang sudah ada: **gabung** tags (`riset-konstruksi` + `lead-*` ditambahkan, tag lama dipertahankan), **tidak** menimpa `notes` (tambahkan baris baru di bawah notes yang ada, atau simpan catatan riset di `ScrapedLeadProfile.notes` saja), dan **jangan** turunkan `leadScore` — pakai `max(existing, intentScore)`. Update `source` hanya bila masih null.

---

## 9. Pencarian kontak existing memakai nomor ternormalisasi `628…` — apakah ini mendeteksi kontak lama yang tersimpan sebagai `812…`?

**Kenapa penting.** `cleanPhone` (marketing.service.ts:50-58) mengubah `"0812…"` → `"628…"`, tetapi `"81234567890"` (11 digit) **tidak** diberi prefiks → tersimpan apa adanya. Dokumen §5.3 sudah benar menyebut perbedaan ini, tapi solusinya ("cari `MarketingContact.phone` yang cocok" dengan bentuk ternormalisasi) hanya berlaku untuk kontak yang **dibuat lewat normalisasi**. Kontak lama di DB bisa tersimpan `"81234567890"`, `"+62 851-6300-9270"` (lihat `name` kontak di DB: `+62 851-6300-9270` dengan `phone: 6285163009270`), atau `"628999888777"` — pencocokan **persis** ke `"628…"` akan gagal dan membuat kontak duplikat untuk orang yang sama. Repo sudah punya algoritma yang benar: `findContactByPhone` (marketingChat.service.ts:73-99) mencocokkan **10 digit terakhir**.

**Rekomendasi.** Pakai pencocokan 10 digit terakhir seperti `findContactByPhone` (atau normalisasi saat lookup: bandingkan bentuk `628…` dan `8…` secara suffix), bukan `findUnique({ phone })` persis. Terapkan juga pada email (lowercase + trim).

---

## 10. `MarketingContact.name` wajib — apa yang dipakai untuk kontak hasil riset?

**Kenapa penting.** `MarketingContact.name String` **not-null**. Pemetaan §5.3 tidak menyebut `name` sama sekali. Sumber riset memberi `author` berupa label publisher ("Antara", "#bangunrumah", "Nama Feed", "@handle") — bukan nama orang. Kalau `name` diisi label itu, panel Marketing menampilkan "Antara" sebagai nama prospek; kalau diisi username, misleading juga. Nama juga unik secara praktis: satu publisher = banyak lead → nama sama untuk banyak kontak.

**Rekomendasi.** Isi `name` dengan `author` yang sudah dibersihkan (tanpa `@`/`#`) **dengan** awalan sumber agar jelas bukan orang, mis. `"Riset: Antara"`, dan simpan detail aslinya di `notes`/`tags`. Bila `author` null → item dilewati (sudah konsisten dengan Review Focus #4).

---

## 11. `PATCH /accounts/:id` hanya mengubah label/displayName/notes — bagaimana registry row dibuat admin bisa dihubungkan ke `SocialAccount`/`SocialAutomationAccount`?

**Kenapa penting.** Registry hanya berguna bila tautan bisa dibentuk **setelah** backfill. Saat ini satu-satunya cara memasang `socialAccountId`/`automationAccountId` adalah skrip backfill (yang hanya berjalan sekali). Akun yang dibuat manual lewat `POST /accounts` (mis. admin punya akun WA OpenWA yang belum terdaftar, atau ingin menggabungkan akun IG yang terduplikasi) tak punya cara mengaitkannya ke baris legacy — dan `SocialAutomationAccount.socialAccountId` (yang sudah ada di skema, dan dipakai `pickUsableAccount`/`resolveAutomaticAccount`) tetap jadi sumber kebenaran lain yang bisa bertentangan dengan registry.

**Rekomendasi.** Tambahkan endpoint/mode PATCH untuk **attach/detach** `socialAccountId` dan `automationAccountId` (dengan validasi: platform harus cocok, target belum tertaut ke registry lain), atau jadikan `POST /accounts` menerima kedua FK tersebut. Pertimbangkan juga sinkron dua arah: saat `SocialAutomationAccount.socialAccountId` diubah di tab Growth Engine, registry ikut diperbarui.

---

## 12. Definisi kapabilitas mengabaikan `SocialAccount.isEnabled` dan `waSessionKey` — apakah itu disengaja?

**Kenapa penting.** `canPublish` (§5.1) = "tertaut ke `SocialAccount` berstatus `CONNECTED`". Tapi `SocialAccount` punya `isEnabled Boolean` terpisah dari `sessionStatus`, dan di DB **semua** baris (termasuk satu-satunya `SocialAccount` yang ada) punya `isEnabled=false` dengan `sessionStatus=ERROR`. Satu-satunya akun WA OpenWA yang aktif (`wa-master-sanata`, `isEnabled=true`, `status=CONNECTED`) adalah `BroadcastChannelConnection`, dan `SocialAutomationAccount` yang kosong total — padahal `SocialAutomationAccount.waSessionKey` adalah penunjuk sesi WA Growth Engine yang terpisah dari `accountKey` koneksi OpenWA. Dengan definisi dokumen, akun WA yang benar-benar bisa kirim tidak akan punya `canSendWhatsapp = true`.

**Rekomendasi.** Definisikan kapabilitas dari kombinasi: `canPublish = sessionStatus==CONNECTED && isEnabled`; `canSendWhatsapp = platform==WHATSAPP && (ada BroadcastChannelConnection WHATSAPP isEnabled + status CONNECTED ATAU ada SocialAutomationAccount WA_SESSION dengan waSessionKey)`; `canScrape = SocialAutomationAccount status ACTIVE/RATE_LIMITED && credentials ada`. Tegaskan juga apakah `status` registry memakai "kapasitas terpasang" atau "kapasitas siap pakai".

---

## 13. Di halaman mana registry `/api/accounts` ditampilkan? Tidak ada route/halaman UI yang dispesifikasikan.

**Kenapa penting.** §5.4 mendefinisikan 6 endpoint registry, tapi tidak ada satu pun halaman Next.js, tidak ada entri `navRegistry.ts`, tidak ada file `*Api.ts`/`*Client.ts`/`*Resources.ts` yang disebut. Tanpa UI, registry hanya(JSON API) yang tak terlihat admin — padahal tujuan §1 adalah "satu account unified" **yang dilihat** admin, dan `DEGRADED` harus terlihat. Akibatnya BATCH/UI plan untuk sisi ini kosong.

**Rekomendasi.** Tentukan: halaman baru (mis. `/admin/accounts`) atau tab baru di Growth Engine (`growth-engine/components/AccountManager.tsx` sudah ada dan cocok), dengan `navRegistry.ts` baru, plus pasangan `lib/accountRegistryApi.ts` (server-only) / `accountRegistryClient.ts` / `accountRegistryResources.ts` sesuai konvensi repo. Konfirmasi: apakah halaman ini masuk salah satu dari 6 batch mobile?

---

## 14. Sembilan file tabel adalah **Server Component** — `ResponsiveTable` tak bisa dipakai tanpa ekstraksi komponen client.

**Kenapa penting.** `ResponsiveColumn.render: (row: T) => ReactNode` adalah **fungsi**. Fungsi tak bisa di-serialize melewati batas server→client Next.js App Router. `ResponsiveTable` sendiri `"use client"`, jadi 9 file server (`audit-log/page.tsx`, `marketing/{page,analytics/page,campaigns/page,campaigns/[id]/page,contacts/page}.tsx`, `rab/[id]/takeoff/page.tsx`, `seo/page.tsx`, `submissions/page.tsx`) tidak bisa mengimpornya dengan `render` sebagai prop — harus dipecah: halaman server fetch data → teruskan array data (serializable) ke anak client yang mendefinisikan kolom. Batched plan M2/M6 tidak menyebut pemecahan ini, dan jumlah file M2/M4 pun tidak cocok hasil ukur.

**Rekomendasi.** Di batch yang memuat file server, buat komponen client terpisah (`XxxTable.tsx` dengan `"use client"`) yang menerima `rows` biasa; server page hanya fetch + render. Koreksi hitungan batch: terukur **rab=10 file** (bukan 8) dan **marketing=5** (bukan 6); total 50 tetap (growth-engine 4, referensi-harga 7, workforce 8, social-topics 3, sisanya 13).

---

## 15. Promotion ulang menimpa `contextSnippet`/`notes` lead yang sudah ada, dan `notes` lead vs `notes` kontak saling tumpang tindih.

**Kenapa penting.** `persistLead` (radar.service.ts:495-529) pada `update` menimpa `contextSnippet` dan `notes` dengan hasil enrichment terbaru. Kalau bridging riset memakai `persistLead` yang sama, promote kedua kali dengan artikel berbeda pada `(platform, username)` yang sama akan **menimpa** cuplikan yang jadi bahan sapaan personalisasi — dan, gabungan dengan #4, satu channel YouTube bisa menghasilkan satu lead berisi cuplikan artikel terakhir saja. Selain itu dokumen menetapkan `notes` pada kontak ("Riset: {keyword} — {url}") sementara `enrichLeadProfile` juga mengisi `notes` pada lead ("Kata kunci: … — Skor intensi: …"); belum jelas mana yang jadi tempat audit "asal prospek ini".

**Rekomendasi.** Saat promote dari riset, **jangan** pakai `persistLead` apa adanya: gunakan upsert yang hanya mengisi `marketingContactId` + `intentLabel` + `leadScore` bila kosong, dan simpan jejak asal (keyword + URL) di field terpisah/menggabungkan baris notes tanpa menghapus baris lama. Tegaskan juga apakah `leadScore` lead perlu diisi dari `intentScore` (saat ini `ScrapedLeadProfile` tidak punya kolom skor — hanya enum `intentLabel`).

---

## Ringkasan keputusan yang perlu diambil (urutan penting)

1. Status registry: disimpan + dihitung ulang di request baca, atau murni diturunkan (#1).
2. Izinkan back-relation nullable di 3 model lama + revisi Non-Tujuan (§2) (#2).
3. Sumber platform untuk lead: enum kind fetcherse, bukan label `source` (#3).
4. Item tanpa identitas orang (Telegram/YouTube channel) dilewati saat promotion (#4).
5. Ekstraksi kontak tidak boleh atas isi artikel (#5).
6. `marketingContactId` tanpa `@unique` (#6).
7. Reconcili klaim "bisa dikirim WA" vs `consentMarketing=false` (#7).
8. Gabung tag/notes, jangan timpa; `leadScore` = max (#8).
9. Lookup kontak by suffix 10 digit (#9).
10. `name` kontak hasil riset (#10).
11. Endpoint attach/detach legacy (#11).
12. Definisi kapabilities + `isEnabled` + `waSessionKey` (#12).
13. Halaman UI registry (#13).
14. Pecah 9 file server jadi client component + koreksi hitungan batch (#14).
15. Upsert lead non-destruktif + kolom skor lead (#15).
