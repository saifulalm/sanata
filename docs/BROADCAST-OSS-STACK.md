# Riset Layer Broadcast Messaging — Pustaka Open Source (Sanata Construction)

Tanggal riset: 13 November 2026. Semua angka (stars, versi, lisensi) diambil dari
GitHub API / npm registry / halaman repo resmi pada tanggal tersebut. Proyek yang
tidak bisa diverifikasi ditandai **perlu verifikasi**.

Konteks stack yang dipakai: Next.js 16 + Express + TypeScript + Prisma/PostgreSQL,
backend sudah punya `ioredis`, `socket.io`, `node-cron`, `nodemailer`,
`instagram-private-api`, `threads-api`, dan integrasi gateway **OpenWA** (REST +
webhook, multi-session) di `backend/src/services/broadcast.service.ts`.

> Catatan penting untuk Instagram/Threads: `threads-api` (junhoyeo) **sudah
> di-arsipkan** atas permintaan Meta (repo berlabel "Public archive"), last commit
> 2023-09-08. `instagram-private-api` (dilame) commit terakhir 2024-08-09. Keduanya
>MIT secara lisensi tapi **tidak layak dipertahankan** untuk produksi — lihat
> bagian "Rekomendasi hierarki".

---

## 1. WhatsApp

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **WAHA** (devlikeapro/waha) | Apache-2.0 | 7.815 | TypeScript | Gateway HTTP REST pengganti/alternatif OpenWA; multi-engine (WEBJS, NOWEB, GOWS, WPP) | Docker 1-perintah, Swagger bawaan, endpoint session/QR akin OpenWA sehingga adapter `sendOpenwaMessage` tinggal ganti base URL. API key + webhook | https://github.com/devlikeapro/waha |
| **Evolution API** (evolution-foundation/evolution-api) | Apache-2.0 **+ syarat tambahan** (brand preservation + usage notification) | 10.101 | TypeScript | Gateway multi-channel (WA Baileys/Cloud API + integrasi Chatwoot/Typebot/Dify, event bus RabbitMQ/Kafka/SQS) | **Lisensi bukan Apache-2.0 murni** — ada klausul tambahan; periksa LICENSE sebelum dipakai. Butuh Redis + DB | https://github.com/evolution-foundation/evolution-api |
| **MultiWA** (ribato22/MultiWA) | MIT | 38 | TypeScript | Gateway WA + admin dashboard + broadcast + visual flow builder | Stack persis Postgres 16 + Prisma + Redis + BullMQ + NestJS/Fastify + Next.js 14 → paling mirip stack Sanata. ecosistema masih sangat muda (38 stars), jadi proyek baru, jangan andalkan sepenuhnya | https://github.com/ribato22/MultiWA |
| **wacrm** (ArnasDon/wacrm) | MIT | 2.690 | TypeScript | Template CRM WhatsApp (shared inbox, broadcast, pipeline, no-code automation) | Berbasis **Meta Cloud API resmi**, bukan WA Web — butuh WABA + template disetujui Meta. Next.js 16 + Supabase (bukan Prisma) | https://github.com/ArnasDon/wacrm |
| **whatsapp-web.js** (wwebjs/whatsapp-web.js) | Apache-2.0 | 22.900 | JavaScript | Pustaka klien WA Web (embedded, tanpa service terpisah) | Dibiarkan menyatu dengan backend Express, tapi butuh Chromium/Puppeteer + session state. npm `whatsapp-web.js@1.34.8` | https://github.com/wwebjs/whatsapp-web.js |
| **Baileys** (WhiskeySockets/Baileys) | MIT | 11.620 | JavaScript/TS | Socket-level WA Web, multi-device | Paling ringan (tanpa browser). npm `@whiskeysockets/baileys@7.0.0-rc14` — masih release candidate | https://github.com/WhiskeySockets/Baileys |
| **wa-multi-session** (mimamch/wa-multi-session) | MIT (npm metadataISC) | 254 | TypeScript | Multi-session WA di atas Baileys + Redis adapter | Ringan, tanpa browser, adapter Redis/SQLite. npm `wa-multi-session@4.3.1`. Bagus kalau tetap OpenWA-style session | https://github.com/mimamch/wa-multi-session |
| **open-wa / wa-automate** | **Hippocratic + Do Not Harm v1.1** (bukan OSI) | 3.677 | TypeScript | Easy API/embedded runtime WA | **Bukan lisensi permisif** — jangan dipakai untuk kode produk, anti vendor lock-in. npm `@open-wa/wa-automate@5.10.0` | https://github.com/open-wa/wa-automate-nodejs |

Catatan: OpenWA yang sekarang dipakai tetap valid sebagai pilihan; WAHA adalah
pengganti dengan lisensi paling bersih (Apache-2.0 murni) dan API paling mirip.

---

## 2. Email

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **listmonk** (knadh/listmonk) | AGPL-3.0 | 24.279 | Go (Vue) | Email blast + mailing list manager, single binary, **PostgreSQL** sebagai data store | AGPL: perhatikan obligation redistribusi bila dimodifikasi — jalankan sebagai layanan terpisah, jangan menyalin kodenya ke backend Sanata. Excellent fit karena Postgres + SMTP + REST API. Alternatif: kirim via SMTP backend Sanata | https://github.com/knadh/listmonk |
| **Keila** (pentacent/keila) | AGPL-3.0 | 2.265 | Elixir | Newsletter tool:WYSIWYG editor, template, sign-up form | Butuh service terpisah (bukan lib npm). Cocok kalau butuh broadcast Campaign standalone | https://github.com/pentacent/keila |
| **Dittofeed** (dittofeed/dittofeed) | MIT | 3.047 | TypeScript | Customer engagement multi-channel (email, push, SMS, WhatsApp), segment builder, journey, broadcast, MJML template | MIT + self-host + docker compose. Roadmap publik: fitur-fitur enterprise (multi-tenancy/embed) closed-source. | https://github.com/dittofeed/dittofeed |
| **Mailtrain** (Mailtrain-org/mailtrain) | GPL-3.0 | 5.754 | JavaScript | Self-hosted newsletter lama | Commit terakhir 2025-10 — **kurang aktif** dibanding listmonk/Keila. Hanya fallback | https://github.com/Mailtrain-org/mailtrain |
| **Mautic** (mautic/mautic) | GPL-3.0 (mixed) | 10.980 | PHP | Marketing automation penuh (segment, campaign, lead scoring) | Terlalu besar & PHP untuk di-embed ke stack Node. Jalankan terpisah kalau butuh otomasi marketing serius | https://github.com/mautic/mautic |
| **SendPortal** (mettle/sendportal) | MIT | 2.191 | PHP | Email marketing self-hosted | PHP/Laravel, terpisah dari stack | https://github.com/mettle/sendportal |
| **Postal** (postalserver/postal) | MIT | 16.952 | Ruby | Mail delivery server (SMTP masuk/keluar, bounce, webhooks) | Kalau deliverability email jadi masalah, Postal solves bounce/complaint handling. Ruby, wajib ops sendiri | https://github.com/postalserver/postal |
| **MJML** (mjmlio/mjml) | MIT | 18.294 | JavaScript | Template engine email responsif (compiler HTML) | npm `mjml@5.4.1`. Email blast tanpa HTML responsif akan bounce/terpotong di Gmail | https://github.com/mjmlio/mjml |
| **React Email** (resend/react-email) | MIT | 19.935 | TypeScript/React | Komponen email React + preview (live preview di browser) | npm `react-email@6.11.12`, `@react-email/components@1.0.12`, `@react-email/render@2.3.1`. Cocok karena frontend Sanata Next.js/React | https://github.com/resend/react-email |
| **Mailpit** (axllent/mailpit) | MIT | 10.924 | Go | SMTP testing + API (menangkap email tanpa benar-benar kirim) | Wajib untuk QA broadcast: arahkan ke Mailpit di staging/dev, cek template & header. npm/Docker | https://github.com/axllent/mailpit |

---

## 3. Telegram

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Telegram Bot API (server lokal)** (tdlib/telegram-bot-api) | BSL-1.0 | 4.519 | C++ | Server Bot API self-hosted | BSL-1.0 = permissive-ish tapi bukan OSI murni (bukan MIT/Apache). Butuh `--api-id`/`--api-hash` sendiri. Batas unduh file tanpa limit & webhook lokal | https://github.com/tdlib/telegram-bot-api |
| **grammY** (grammyjs/grammY) | MIT | 3.781 | TypeScript | Framework bot Telegram (bukan hanya kirim pesan) | npm `grammy@1.46.0`. Kalau butuh hanya broadcast, `sendMessage` HTTP saja cukup; grammY untuk webhook + bot interaktif | https://github.com/grammyjs/grammY |
| **Telegraf** (telegraf/telegraf) | MIT | 9.206 | TypeScript | Alternatif framework bot Telegram | npm `telegraf@4.16.3`, commit terakhir 2026-09-24 — **kurang aktif** dibanding grammY | https://github.com/telegraf/telegraf |
| **node-telegram-bot-api** (yagop/node-telegram-bot-api) | MIT | 9.215 | TypeScript | Klien Bot API paling ringan, tanpa framework | npm `node-telegram-bot-api@2.4.0`. API-nya mirip grammY; paling mudah disadap ke service broadcast yang ada | https://github.com/yagop/node-telegram-bot-api |

---

## 4. Instagram

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Instagram Graph API (resmi)** — bukan pustaka | — | — | — | Kanal publish resmi: `POST /<IG_ID>/media` → `media_publish` | Ini jalur yang benar untuk produksi: butuh app review + permission `instagram_basic` + `instagram_content_publish`, akun profesional, dan **media harus di-host di URL publik**. Rate limit: **100 API-published posts / 24 jam** (carousel = 1 post) | https://developers.facebook.com/documentation/instagram-platform/content-publishing |
| **instagram-private-api** (dilame/instagram-private-api) | MIT | 6.492 | TypeScript | SDK API privat IG (dipakai Sanata sekarang, `^1.46.1`) | Commit terakhir **2024-08-09** → praktis tidak dirawat. Dipakai hanya sebagai fallback/legacy | https://github.com/dilame/instagram-private-api |
| **Postiz** (gitroomhq/postiz-app) | AGPL-3.0 | 41.492 | TypeScript | Social publishing adapter: kalender konten + analytics per platform, API publik + SDK NodeJS + n8n node | AGPL. Didukung: Instagram (FB Business & Standalone), Facebook Page, Threads, Telegram, Discord, Listmonk, +20 kanal lain. Butuh OAuth Meta sendiri per kanal | https://github.com/gitroomhq/postiz-app |
| **Mixpost** (inovector/mixpost) | MIT | 3.930 | PHP/Vue | Social media scheduling (alternatif Postiz) | MIT & ringkas; mendukung Facebook, Instagram, Threads via Meta API resmi. Repo core MIT, sebagian fitur di versi Pro/Enterprise (closed) | https://github.com/inovector/mixpost |
| **Chatwoot** (chatwoot/chatwoot) | MIT (folder `enterprise/` berbeda lisensi) | 39.754 | Ruby | Shared inbox omnichannel (WA, IG, FB, Telegram, email) + Campaigns | Ruby + Rails + PG, berat. Tapi sinkronisasi balasan & inbox satu tempat sangat bernilai untuk admin panel | https://github.com/chatwoot/chatwoot |

---

## 5. Threads

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Threads API (resmi, Graph API)** | — | — | — | Kanal publish resmi: `POST /{threads-user-id}/threads` (container) → `threads_publish` | Butuh permission `threads_basic` + `threads_content_publish` + app review. **Tunda ~30 detik** sebelum publish container. Batas **250 post/24 jam per profil**; text post maks **500 karakter** (emoji dihitung per byte UTF-8). Parameter `is_made_with_ai=true` untuk label AI | https://developers.facebook.com/documentation/threads/posts |
| **threads-api** (junhoyeo/threads-api) | MIT | 1.619 | TypeScript | Klien reverse-engineered (dipakai Sanata, `^1.6.3`) | **Repo di-ARSIPKAN**; Meta meminta penghentian 8 Sep 2023 atas nama threads-api/threads-py/react-threads. Hanya untuk riset/legacy — jangan jadikan fondasi produksi | https://github.com/junhoyeo/threads-api |
| **Postiz / Mixpost** | AGPL-3.0 / MIT | 41.492 / 3.930 | TypeScript / PHP | Adapter publishing Threads resmi | Postiz butuh `THREADS_APP_ID` + `THREADS_APP_SECRET` + OAuth redirect ke domain instance | https://docs.postiz.com/self-host/providers/threads |

---

## 6. Facebook

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Meta Graph API (resmi)** — Page / Messenger / IG Messaging | — | — | — | Broadcast & reply resmi | Messaging policy: **standard messaging window 24 jam** (sampai 7 hari untuk pesan pertama dari ads); di luar itu hanya boleh pakai message tag / One-Time Notification / Sponsored Message. Bot wajib balas < 30 detik. Bot harus memberi disclosures otomatis | https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy |
| **Postiz** (gitroomhq/postiz-app) | AGPL-3.0 | 41.492 | TypeScript | Adapter Facebook Page publishing + analytics | API publik + OAuth + webhook event post | https://github.com/gitroomhq/postiz-app |
| **Mixpost** (inovector/mixpost) | MIT | 3.930 | PHP/Vue | Adapter Facebook | MIT, self-host | https://github.com/inovector/mixpost |
| **Chatwoot** (chatwoot/chatwoot) | MIT (core) | 39.754 | Ruby | Inbox Facebook + IG Messaging + WA | Polynomial untuk shared inbox & agent | https://github.com/chatwoot/chatwoot |

---

## 7. Lapisan pendukung

### 7.1 Antrean pekerjaan (job queue)

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **pg-boss** (timgit/pg-boss) | MIT | 4.135 | TypeScript | **Rekomendasi utama**: queue di PostgreSQL, tanpa infra baru | npm `pg-boss@12.38.2`. Ada adapter Prisma, cron/RRULE scheduling, priority+dead letter queue, retry exponential backoff, multi-master, dashboard `@pg-boss/dashboard`. Sanata sudah Postgres → nol infra tambahan | https://github.com/timgit/pg-boss |
| **BullMQ** (taskforcesh/bullmq) | MIT | 9.593 | TypeScript | Queue kelas industri (Redis) | npm `bullmq@6.7.6`. Backend sudah punya `ioredis` → Redis hampir pasti sudah ada. Rate limiter per job (`limiter`) penting untuk WA/Telegram | https://github.com/taskforcesh/bullmq |
| **graphile-worker** (graphile/worker) | MIT | 2.441 | TypeScript | Queue PG yang sangat ringan, bisa dipicu trigger PG | npm `graphile-worker@0.18.0`. Bagus untuk "kirim pesan saat invoice dibuat" via trigger | https://github.com/graphile/worker |
| **bull-board** (felixmosh/bull-board) | MIT | 3.514 | TypeScript | Dashboard UI antrean | npm `@bull-board/api@9.13.1` + `@bull-board/express@9.13.1`. Mount di `/admin/queues` (panel admin Sanata) — contoh Express resmi ada di README. Mendukung BullMQ v6 & backend PostgreSQL | https://github.com/felixmosh/bull-board |

### 7.2 Notifikasi internal (untuk admin/staff)

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **ntfy** (binwiederhier/ntfy) | Apache-2.0 (server; CLI/npm client GPL-3.0) | 35.489 | Go | Push notifikasi ke HP admin saat kampanye gagal / antrean menumpuk | Satu `curl -d "..." https://ntfy.sanata.local/topic` — paling murah integrasi. npm `ntfy@1.15.12` ber-lisensi GPL-3.0 (hati-hati bila dipackaged dalam produk) | https://github.com/binwiederhier/ntfy |
| **Gotify** (gotify/server) | MIT | 16.204 | Go | Self-hosted push server + Web UI + REST API + app Android | Integrasi bersih lewat `POST /message?token=`. Cocok kalau mau notifikasi rich + tombol | https://github.com/gotify/server |
| **Novu** (novuhq/novu) | MIT | 40.331 | TypeScript | Notification infrastructure multi-channel + workflow engine + digest | MIT & Node/TS → paling seamless. Tapi ini **layanan penuh** (Node+Redis+Mongo), berat untuk sekadar notif admin | https://github.com/novuhq/novu |
| **Notifo** (notifo-io/notifo) | MIT | 882 | C# | Multi-channel notification service | .NET — stack beda, tidak direkomendasikan di sini | https://github.com/notifo-io/notifo |

### 7.3 Scheduler (multi-instance)

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **node-cron** (node-cron/node-cron) | ISC | 3.284 | TypeScript | Cron in-process dengan **overlap prevention & koordinasi multi-instance** | Sudah terpasang di Sanata (`node-cron@^4.6.0`) dan zero-dependency. Tinggal pakai fitur `noOverlap` + koordinator multi-instance | https://github.com/node-cron/node-cron |
| **Croner** (Hexagon/croner) | MIT | 2.616 | TypeScript | Alternatif cron tanpa dependency, timezone-aware, overrun protection | npm `croner@11.0.0`. Lebih lengkap soal timezone (Asia/Jakarta) & pause/resume | https://github.com/Hexagon/croner |
| **pg-boss scheduler** | MIT | 4.135 | TypeScript | Cron/RRULE di dalam DB | Persistensi schedule + multi-instance aman secara default | https://github.com/timgit/pg-boss |

### 7.4 Analitik kampanye

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Umami** (umami-software/umami) | MIT | 40.107 | TypeScript | Product/web analytics privacy-first, self-host | MIT & TypeScript → paling ringan. Tapi untuk **analitik kampanye broadcast** (open/delivered per channel) lebih baik hitung sendiri di Postgres | https://github.com/umami-software/umami |
| **PostHog** (PostHog/posthog) | MIT untuk sebagian besar; folder `ee/` berlisensi terpisah | 40.739 | TypeScript/Python | Analytics + feature flags + session replay + experiments | Self-host "hobby deploy" dinyatakan hanya ~100k event/bulan, tanpa dukungan resmi. Jangan dipakai untuk metrik kampanye | https://github.com/PostHog/posthog |
| **Apache Superset** (apache/superset) | Apache-2.0 | 75.505 | Python | BI/dashboard SQL di atas Postgres | Bagus untuk laporan kampanye berbasis SQL (open/delivered/bounce per kanal). Operasional berat (Python + Redis + Celery) | https://github.com/apache/superset |
| **Metabase** (metabase/metabase) | AGPL / commercial | 50.307 | Clojure | BI ringan, embed dashboard di panel admin | Lisensi campuran AGPL/commercial → perlu perhatian. Clojure, bukan Node | https://github.com/metabase/metabase |

### 7.5 AI content ( copywriting assistance)

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **Ollama** (ollama/ollama) | MIT | 186.836 | Go | Inference lokal (Llama, Qwen, Gemma, gpt-oss, dll) | npm `ollama` + REST `/api/chat`. Cocok untuk draft copy lokal, data tidak keluar jaringan — penting untuk data klien konstruksi Indonesia) | https://github.com/ollama/ollama |
| **llama.cpp** (ggml-org/llama.cpp) | MIT | 134.690 | C++ | Runtime LLM self-hosted (dasar Ollama) | MIT, CPU-friendly. Layer lebih rendah — pakai Ollama kecuali butuh kontrol penuh | https://github.com/ggml-org/llama.cpp |
| **LiteLLM** (BerriAI/litellm) | MIT untuk core; folder `litellm/enterprise/` berlisensi terpisah | 63.200 | Python (Rust core) | AI gateway: 1 endpoint OpenAI-compatible untuk semua provider | Self-host bisa dipakai sebagai proxy ke Ollama + vendor lain, dengan tracking biaya. Python → jalankan sebagai service terpisah | https://github.com/BerriAI/litellm |

### 7.6 Segmentasi / import kontak (CSV)

| Proyek | Lisensi | Stars | Bahasa | Peran dalam stack | Catatan integrator | Verifikasi |
|---|---|---|---|---|---|---|
| **node-csv** (adaltas/node-csv) | MIT | 4.289 | TypeScript | Parser/streamer CSV (csv-parse, csv-stringify) | npm `csv-parse@7.0.3`, `csv-stringify@6.9.0`. Stream-friendly → upload CSV 50k penerima tidak load semua ke RAM | https://github.com/adaltas/node-csv |
| **PapaParse** (mholt/PapaParse) | MIT | 13.590 | JavaScript | Parser CSV tambahan untuk sisi browser (preview sebelum upload) | npm `papaparse@5.7.1`, zero dependency, benar-benar RFC 4180. Bagus untuk preview di panel admin | https://github.com/mholt/PapaParse |
| **MJML** (mjmlio/mjml) | MIT | 18.294 | JavaScript | Template engine email responsif | npm `mjml@5.4.1` | https://github.com/mjmlio/mjml |
| **xlsx** (sudah dipakai Sanata `^0.18.5`) | MIT | — | JavaScript | Import Excel penerima | Sudah ada; tidak perlu tambahan | https://www.npmjs.com/package/xlsx |

---

## Rekomendasi hierarki (urutan lapisan yang paling masuk akal untuk launch pertama)

**Langkah 0 — Fondasi (wajib sebelum kanal apa pun): antrean kerja.**
Pakai **pg-boss** (`pg-boss@12.38.2`, MIT) sebagai antrean broadcast utama karena
Sanata sudah PostgreSQL + Prisma: nol infra baru, adapter Prisma tersedia, cron/RRULE
bawaan, dead-letter queue + retry backoff. Alternatif **BullMQ** kalau memang sudah ada
Redis (`ioredis` sudah terpasang) — dan kalau pilih BullMQ, pasang **bull-board**
(`@bull-board/api` + `@bull-board/express`) di `/admin/queues` untuk monitoring. Semua
pengiriman WA/Telegram/IG/FB **wajib lewat antrean**, bukan `await` di HTTP request.

**Langkah 1 — WhatsApp.** Ganti OpenWA dengan **WAHA** (Apache-2.0 murni, API session/QR
yang sedekat mungkin dengan OpenWA ⇒ adapter `sendOpenwaMessage` berubah tipis). MultiWA
(MIT, stack Postgres+Prisma+BullMQ+Next.js) adalah kandidat kedua kalau butuh dashboard
broadcast & flow builder bawaan.

**Langkah 2 — Email.** Tetap pakai `nodemailer` yang sudah ada, tambahkan **MJML**
untuk template responsif dan **Mailpit** untuk QA staging. Bila volume blast besar dan
ingin dasbor kampanye terpisah, adopsi **listmonk** (AGPL, Postgres) atau **Dittofeed**
(MIT) sebagai service sampingan — **jangan** menarik Mautic/Keila ke dalam proses Node.

**Langkah 3 — Telegram.** Paling murah: panggil `https://api.telegram.org/bot<token>/sendMessage`
langsung dari worker; adopsi **grammY** hanya kalau butuh webhook/percakapan dua arah.

**Langkah 4 — Instagram + Threads + Facebook.** Pindah dari reverse-engineered ke API
resmi Meta (Graph API): `instagram_content_publish`, `threads_content_publish`, Page token.
`threads-api` **diarsipkan atas permintaan Meta** dan `instagram-private-api` sudah
terbengkalai 2 tahun — jangan investment baru di sana. Untuk scheduling kalender
sosial + analytics per platform, **Postiz** (AGPL, API publik + SDK NodeJS) adalah
paling lengkap; **Mixpost** (MIT) alternatif yang lebih ringan.

**Langkah 5 — Notifikasi internal admin.** **ntfy** (Apache-2.0, 1 curl) untuk alert
kegagalan kampanye & kedalaman antrean. Gotify (MIT) kalau butuh web UI + tombol.

**Langkah 6 — Scheduler.** Pertahankan `node-cron` (ISC, sudah ada, punya overlap prevention
+ koordinasi multi-instance). Kalau butuh timezone Asia/Jakarta yang lebih rapi, Croner
(MIT), zero-dependency; atau jadwalkan lewat pg-boss cron agar persisten di DB.

**Langkah 7 — AI content.** **Ollama** (MIT) lokal untuk draft caption WhatsApp/Instagram
dari data proyek konstruksi — tidak ada data klien yang keluar ke pihak ketiga. Sambungkan
lewat **LiteLLM** kalau ingin satu endpoint untuk beberapa model/provider.

**Langkah 8 — Analitik.** Hitung metrik kampanye sendiri di Postgres (tabel
`broadcast_delivery` per penerima per kanal) dan expose lewat API admin panel —
selaras dengan stack yang ada. Tambah **Umami** (MIT) hanya untuk analitik traffic landing
page; **Superset** (Apache-2.0) kalau tim butuh BI-SQL, dengan konsekuensi operasional tetap berat.

---

## 3 jebakan integrasi spesifik

### Jebakan 1 — Duplicate sending (pesan terkirim dua kali)
Ancaman nyata di 3 tempat: (a) BullMQ/pg-boss job retry → job yang sama dikirim ulang
karena worker crash setelah gateway sudah meneruskan pesan; (b) webhook status
(terbuka/dibaca/delivered) dari gateway diproses dua kali dan memicu pengiriman ulang;
(c) campaign di-*resume* oleh user/admin yang menyewa job yang sama.

Mitigasi wajib:
- **Idempotency key** per (campaignId + recipientId + channel) yang disimpan **sebelum**
  calling gateway, di DB dengan unique constraint — di-check di dalam transaksi yang sama
  dengan pembuatan job (Prisma: `createMany({ skipDuplicates: true })`).
- Gateway WA (WAHA/Evolution) mengirim webhook status; **dedupe** berdasarkan
  `messageId` gateway, dan saat menerima status **jangan pernah** memanggil fungsi send.
- BullMQ: set `jobId` deterministik (`${campaignId}:${recipientId}:${channel}`) — BullMQ
  menolak job dengan `jobId` yang sama, jadi retry tidak menggandakan. pg-boss punya
  `singletonKey` untuk hal yang sama.
- Retry hanya untuk error yang **aman** diulang (5xx/network timeout sebelum response),
  **jangan** retry error 4xx "invalid recipient".
- Relay tambahan: kalau memakai WAHA + OpenWA **bersamaan** untuk session yang sama,
  dua gateway bisa mengirim pesan yang sama → pilih **satu** gateway per session.

### Jebakan 2 — Rate limit per kanal (tiap kanal punya batas berbeda)
- **Telegram**: default **30 pesan/detik** untuk broadcast (bisnis berbayar sampai 1000/detik
  lewat Paid Broadcasts di BotFather). 429 = “Too Many Requests”. Selain itu: **1 pesan/detik
  per chat**, dan **20 pesan/menit** di grup. Lihat https://core.telegram.org/bots/faq
- **Instagram**: **100 API-published posts per 24 jam** per akun (carousel dihitung 1);
  endpoint `GET /<IG_ID>/content_publishing_limit` untuk mengecek sisa kuota.
- **Threads**: **250 post per 24 jam** per profil; text post maks **500 karakter** (emoji
  dihitung per byte UTF-8); container media harus dipublish **~30 detik** setelah dibuat.
- **Facebook Messenger/IG Messaging**: **standard messaging window 24 jam** (hingga 7 hari
  untuk pesan pertama dari ad). Di luar window itu hanya boleh message tag /
  One-Time Notification / Sponsored Message. Bot wajib merespons < 30 detik.
- **WhatsApp (WA Web/OpenWA)**: tanpa kontrak resmi — bukan berasal dari WA Cloud API;
 pembatasan ban nomor tetap berlaku. Karena itu WA harus paling konservatif:
  kirim per-session dengan jeda acak + limit harian per session.
- **Umum**: implementasikan limiter **per (channel, session, account)** di level worker,
  bukan global. BullMQ punya `limiter: { max, duration }` per worker; pg-boss punya
  `rateLimit`/`queueRateLimit` + `singleton`. Rate limit harus **berbasis token bucket**
  dan persist, bukan `sleep` in-process.

### Jebakan 3 — Webhook signature & verifikasi payload
- **Meta (Graph API / Instagram / Threads / WhatsApp Cloud API)**: setiap notifikasi webhook
  membawa header **`X-Hub-Signature-256: sha256=<signature>`**. Verifikasi dengan
  HMAC-SHA256 atas **raw body** memakai **App Secret**, lalu bandingkan dengan
  `timingSafeEqual`. **Wajib pakai raw body**, bukan `req.body` hasil JSON parse.
  Proses verifikasi `GET` (challenge + verify token) harus membalas `hub.challenge`.
  Meta juga retry event yang gagal → endpoint wajib **idempotent** (kembali ke jebakan 1).
  Untuk WhatsApp Cloud API ada tambahan mTLS: sertifikat Meta CA
  (`meta-outbound-api-ca-2025-12.pem`) dan CN harus `client.webhooks.fbclientcerts.com`.
  Sumber: https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- **Telegram**: webhook URL rahasia (path unik) + opsional `secret_token` pada
  `setWebhook` yang harus dibandingkan header `X-Telegram-Bot-Api-Secret-Token`.
- **WAHA / Evolution / OpenWA**: masing-masing memakai API key / token berbeda
  (Evolution: `apikey`; WAHA: `X-Api-Key`). Wajib forwarded **hanya** ke origin internal
  (jangan sampai browser publik), dan header signature harus diverifikasi sebelum
  mempercayai `messageId`.
- **Umum**: (1) validasi signature **sebelum** parsing JSON; (2) selalu respond 200/2xx
  cepat lalu proses asinkron lewat antrean — jangan memproses inline karena Meta
  akan retry; (3) simpan `eventId`/`messageId` dengan unique constraint untuk dedupe;
  (4) rotasi secret harus mendukung dua secret aktif (verifikasi terhadap keduanya).

---

## Daftar URL yang benar-benar dibuka untuk verifikasi

- https://github.com/devlikeapro/waha
- https://github.com/evolution-foundation/evolution-api (dari https://github.com/EvolutionAPI/evolution-api)
- https://github.com/ribato22/MultiWA
- https://github.com/ArnasDon/wacrm
- https://github.com/wwebjs/whatsapp-web.js
- https://github.com/WhiskeySockets/Baileys
- https://github.com/mimamch/wa-multi-session
- https://github.com/open-wa/wa-automate-nodejs
- https://github.com/knadh/listmonk
- https://github.com/pentacent/keila
- https://github.com/dittofeed/dittofeed
- https://github.com/Mailtrain-org/mailtrain
- https://github.com/mautic/mautic
- https://github.com/mettle/sendportal
- https://github.com/postalserver/postal
- https://github.com/mjmlio/mjml
- https://github.com/resend/react-email
- https://github.com/axllent/mailpit
- https://github.com/tdlib/telegram-bot-api
- https://github.com/grammyjs/grammY
- https://github.com/telegraf/telegraf
- https://github.com/yagop/node-telegram-bot-api
- https://github.com/dilame/instagram-private-api
- https://github.com/gitroomhq/postiz-app
- https://github.com/inovector/mixpost
- https://github.com/chatwoot/chatwoot
- https://github.com/junhoyeo/threads-api
- https://github.com/timgit/pg-boss
- https://github.com/taskforcesh/bullmq
- https://github.com/graphile/worker
- https://github.com/felixmosh/bull-board
- https://github.com/binwiederhier/ntfy
- https://github.com/gotify/server
- https://github.com/novuhq/novu
- https://github.com/notifo-io/notifo
- https://github.com/node-cron/node-cron
- https://github.com/Hexagon/croner
- https://github.com/umami-software/umami
- https://github.com/PostHog/posthog
- https://github.com/apache/superset
- https://github.com/metabase/metabase
- https://github.com/ollama/ollama
- https://github.com/ggml-org/llama.cpp
- https://github.com/BerriAI/litellm
- https://github.com/adaltas/node-csv
- https://github.com/mholt/PapaParse
- https://developers.facebook.com/documentation/instagram-platform/content-publishing
- https://developers.facebook.com/documentation/threads/posts
- https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- https://core.telegram.org/bots/api
- https://core.telegram.org/bots/faq
- https://docs.postiz.com/self-host/providers/threads
- https://docs.postiz.com/self-host/providers/instagram
- https://docs.mixpost.app/services/
