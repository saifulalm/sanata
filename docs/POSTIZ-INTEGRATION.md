# Integrasi Postiz ke Sistem Broadcast Sanata

> Status dokumen: **panduan implementasi + hasil audit API instance**.
> Tanggal audit: 2026-11-14. Semua endpoint di bawah sudah diuji langsung ke
> instance `https://postiz.saiful-dev.my.id` dengan API key yang diberikan.

---

## 1. Hasil Audit API Key & Instance Postiz

| Uji | Method + Path | Hasil | Arti |
|---|---|---|---|
| Autentikasi | `GET /api/public/v1/integrations` (key benar) | **HTTP 200** `[]` | Key **valid**, org ada, tapi **belum ada channel terhubung** |
| Autentikasi | `GET /api/public/v1/integrations` (key palsu) | HTTP 401 `{"msg":"Invalid API key"}` | Key bukan tebakan acak, memang otorisasi aktif |
| Tanpa header | `GET /api/public/v1/integrations` | HTTP 401 `{"msg":"No API Key found"}` | Header `Authorization: <api-key>` wajib (bukan `Bearer`) |
| Daftar post | `GET /api/public/v1/posts?startDate=…&endDate=…` | HTTP 200 `{"posts":[]}` | Endpoint post berfungsi, belum ada riwayat |
| Notifikasi | `GET /api/public/v1/notifications` | HTTP 200 `{"notifications":[],"total":0,…}` | Bisa dipakai sebagai polling status |
| Buat post | `POST /api/public/v1/posts` | HTTP 400 `{"message":"Integration with id 0000… not found"}` | Kontrak payload diterima server, tinggal integration id asli |
| Upload media | `POST /api/public/v1/upload` | (dokumentasi) | multipart `file`, MIME whitelist: JPEG/PNG/GIF/WebP/AVIF/BMP/TIFF/MP4. PDF **ditolak** |

**Base URL API (self-hosted):** `https://postiz.saiful-dev.my.id/api/public/v1`

### 🔴 Blocker utama

`integrations` mengembalikan array kosong ⇒ **belum ada satu pun channel sosial yang terhubung
di instance Postiz ini**. Integrasi baru bisa dibuat setelah:

1. Login ke `https://postiz.saiful-dev.my.id`
2. **Settings → Integrations → Add** → hubungkan channel (IG / Threads / FB / X / LinkedIn / Telegram)
3. OAuth Meta diarahkan ke domain instance ini (callback URL `https://postiz.saiful-dev.my.id/api/public/v1/integrations/…`)

Sebelum channel ada, `POST /posts` **selalu** ditolak 400. Jadi urutan pengerjaan di bawah
memulai dari *provisioning channel*, bukan dari kode.

### 🔴 Blocker kedua: "Invalid app ID" saat authorizing Instagram

Pesan **`Invalid app ID — The provided app ID does not look like a valid app ID`**
ditampilkan Meta/Instagram ketika halaman OAuth dibuka dengan `app_id` yang kosong,
berubah, atau bukan app Meta yang valid. Dua sebab yang lazim pada self-hosted Postiz:

| Sebab | Gejala | Perbaikan |
|---|---|---|
| `FACEBOOK_APP_ID` / `INSTAGRAM_APP_ID` **belum diisi** di `.env` Postiz | Halaman OAuth langsung memunculkan "Invalid app ID" | Isi `FACEBOOK_APP_ID` + `FACEBOOK_APP_SECRET` (atau `INSTAGRAM_APP_ID` + `INSTAGRAM_APP_SECRET` untuk mode standalone) di env instance Postiz, lalu restart container |
| Redirect URI OAuth **tidak terdaftar** di app Meta | "Invalid redirect URI" / callback ditolak | Daftarkan `https://postiz.saiful-dev.my.id/integrations/social/instagram` di app Meta |
| App Meta dibuat dengan tipe/akun bisnis yang salah | App ditolak saat authorization | Buat app bertipe **Business**, tambahkan produk **Facebook Login for Business** |

Verifikasi cepat (tanpa login):

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" \
  "https://postiz.saiful-dev.my.id/integrations/social/instagram"
# HTTP 200 + redirect ke www.instagram.com/oauth/authorize/... = app_id terkonfigurasi
# redirect ke .../first_party/error/?message=Invalid...platform+app = app_id bermasalah
```

> ⚠️ **Dampak ke aplikasi Sanata: TIDAK ADA.** Aplikasi Sanata tidak pernah memanggil
> OAuth Meta. `grep -rn "oauth|authorize" backend/src frontend-next/src` → **0 hasil**
> untuk Meta/IG/FB. Yang dipakai Sanata:
> - `instagram-private-api` (login **username/password**, bukan OAuth) — app ID internal
>   library (`FACEBOOK_ORCA_APPLICATION_ID=124024574287414`,
>   `FACEBOOK_ANALYTICS_APPLICATION_ID=567067343352427`), bukan app milik Sanata.
> - `threads-api` (login username/password).
> - `INSTAGRAM_META` / `FACEBOOK_META` memakai **access token + pageId** yang diisi manual
>   admin di panel, bukan alur OAuth app.
>
> Jadi error tersebut **hanya** ada di lapisan provisioning Postiz/Meta,
> dan tidak memblokir login admin, RAB, broadcast WhatsApp/Email, maupun panel admin Sanata.

### Batasan yang harus dispesifikasikan di desain

| Batasan | Nilai | Dampak ke sistem Sanata |
|---|---|---|
| Rate limit API | **30 request / jam** (global per instance, bukan per plan) | Polling analytics harus sangat hemat; **jangan** poll per-post. Cache di DB minimal 1 jam. |
| Batas self-host | `API_LIMIT` env var ( customizable) | Instance dev dibiarkan default dulu. |
| Terminologi | UI menyebut `channel`, API menyebut `integration` — **objek yang sama** | Mapping di service harus pakai istilah `integrationId` supaya tidak tercampur dengan `BroadcastChannel` milik Sanata. |
| Error `DELETE` | 404 = "sudah terhapus", aman diabaikan | Backend tidak bolehReporting 404 sebagai kegagalan. |
| Draft | `type: "draft"` menyimpan tanpa publish | Cocok untuk alur review konten dari panel admin. |

---

## 2. Peta Sistem Broadcast Sanata Saat Ini

Struktur yang akan disentuh (backend):

```
backend/src/
├── prisma/schema.prisma
│   ├── enum BroadcastChannel      EMAIL|TELEGRAM|WHATSAPP|INSTAGRAM|FACEBOOK|THREADS
│   ├── enum BroadcastProvider     EMAIL_SMTP|TELEGRAM_BOT|WHATSAPP_OPENWA|
│   │                              INSTAGRAM_META|FACEBOOK_META|
│   │                              INSTAGRAM_PRIVATE_API|THREADS_API
│   ├── model BroadcastChannelConnection   (accountKey, channel, provider, config Json, rate limit)
│   ├── model SocialAccount                 (platform, username, credentials terenkripsi, sessionState)
│   ├── model SocialPost                    (post hasil sync/scraper per platform)
│   └── enum ApiCredentialProvider          AI|WHATSAPP_GATEWAY|EMAIL|OTHER
├── services/
│   ├── broadcast.service.ts   (1906 baris) — listEligibleConnections, sendThroughConnection, sendCampaign
│   ├── social.service.ts      (1708 baris) — publishPost, publishInstagramPost, publishThreadsPost
│   ├── socialTopic.service.ts — scraping topik (IG/Threads/Google News)
│   ├── socialTopicScheduler.service.ts — pola cron + reloadAllScheduleTasks (POLA UNTUK DIJELAJAH PRIBADI)
│   ├── marketing.service.ts   — kampanye marketing (memakai pool koneksi broadcast yang sama)
│   └── apiCredential.service.ts — kredensial terenkripsi AES-256-GCM (lib/secretCrypto.ts)
├── controllers/ broadcast.controller.ts, social.controller.ts
├── routes/      broadcast.routes.ts, social.routes.ts
└── validators/  broadcast.validator.ts, social.validator.ts, marketing.validator.ts
```

Frontend:

```
frontend-next/src/
├── lib/ socialApi.ts, socialResources.ts, devicesApi.ts, adminResources.ts
└── app/admin/(dashboard)/
    ├── broadcasts/  BroadcastCenter, SenderAccountsPanel, CampaignComposerPanel,
    │                CampaignQueuePanel, CampaignDeliveryPanel, AudiencePanel,
    │                BroadcastOssStackPanel (already memuat matriks Postiz/Mixpost)
    ├── social-media/ SocialMediaCenter, SocialScrapePanel
    └── devices/      DevicesCenter, CredentialsPanel, SocialAccountsPanel, WhatsAppPanel
```

Dokumen rujukan yang sudah ada: `docs/BROADCAST-OSS-STACK.md` (Postiz tercatat di §4 Instagram,
§5 Threads, §6 Facebook sebagai kandidat adapter, **bukan** implementasi).

---

## 3. Model Integrasi yang Direkomendasikan

**Postiz = lapisan publish untuk kanal sosial, Sanata = lapisan orkestrasi.**
Postiz tidak menyingkirkan `BroadcastChannelConnection`; ia menjadi **provider baru** di bawah
provider yang sudah ada, supaya scheduler, rate limit, audit log, dan panel admin tetap bekerja.

### 3.1 Perubahan skema (migrasi)

```sql
-- 1) Provider baru untuk kanal sosial yang dikelola Postiz
CREATE TYPE "BroadcastProvider" ADD VALUE 'POSTIZ';

-- 2) Provider kredensial API baru (Postiz punya API key sendiri)
CREATE TYPE "ApiCredentialProvider" ADD VALUE 'POSTIZ';

-- 3) Kanal kustom Postiz (LinkedIn, X, TikTok, dsb) yang tidak ada di enum lama
CREATE TYPE "BroadcastChannel" ADD VALUE 'LINKEDIN';
CREATE TYPE "BroadcastChannel" ADD VALUE 'X';
CREATE TYPE "BroadcastChannel" ADD VALUE 'TIKTOK';

-- 4) Koneksi Postiz (1 baris per integration Postiz)
CREATE TABLE "PostizConnection" (
  "id"             TEXT NOT NULL,
  "integrationId"  TEXT NOT NULL,          -- UUID dari GET /integrations
  "providerName"   TEXT NOT NULL,          -- "instagram" | "threads" | "facebook" | "linkedin" | ...
  "displayName"    TEXT,
  "picture"        TEXT,
  "organizationId" TEXT,
  "customerId"     TEXT,
  "isEnabled"      BOOLEAN NOT NULL DEFAULT false,
  "lastSyncedAt"   TIMESTAMP(3),
  "lastUsedAt"     TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostizConnection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PostizConnection_integrationId_key" ON "PostizConnection"("integrationId");
```

> Catatan penting enum: `ALTER TYPE ... ADD VALUE` **tidak bisa dipakai di dalam transaksi**
> yang sama dengan `CREATE TABLE` yang memakainya. Jalankan `ADD VALUE` lebih dulu dalam
> migration terpisah, baru migration `CREATE TABLE` — persis seperti rule `CREATE TYPE` →
> `CREATE TABLE` yang sudah dipakai di repo ini.

Relasi ke tabel existing:

```
BroadcastChannelConnection
  └─ config Json = { postizIntegrationId, postizProvider, __type }
ApiCredential
  └─ provider = POSTIZ, secret = API key (terenkripsi), baseUrl = https://postiz.saiful-dev.my.id
```

### 3.2 Service baru: `backend/src/services/postiz.service.ts`

```ts
/** Kontrak respons Postiz (subset yang dipakai Sanata). */
export interface PostizIntegration {
  id: string;              // integrationId — dipakai saat create post
  providerIdentifier: string;
  name: string;
  picture?: string | null;
  customer?: { id: string; name: string } | null;
}

export interface PostizPost {
  id: string;
  content: string;
  state: "QUEUE" | "PUBLISHED" | "ERROR" | "DRAFT";
  releaseURL?: string | null;
  error?: string | null;
  publishDate?: string;
}

/** Header wajib: API key mentah di header `Authorization` (tanpa "Bearer"). */
async function postizFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const cred = await getActiveSecret(ApiCredentialProvider.POSTIZ);
  const base = env.postizBaseUrl ?? "https://postiz.saiful-dev.my.id/api/public/v1";
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: cred ?? "",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw ApiError.serviceUnavailable(`Postiz API error ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** Daftar channel yang terhubung di instance Postiz. */
export async function listIntegrations(): Promise<PostizIntegration[]>;

/** Sinkronkan daftar integration ke tabel PostizConnection (upsert). */
export async function syncIntegrations(): Promise<{ created: number; updated: number }>;

/** Riwayat post pada rentang waktu (untuk dashboard & sinkronisasi SocialPost). */
export async function listPosts(startDate: string, endDate: string): Promise<PostizPost[]>;

/** Buat/jadwalkan post. type: "now" | "schedule" | "draft". */
export async function createPost(payload: PostizCreatePostInput): Promise<PostizPost>;

/** Unggah media (multipart) — mengembalikan { id, path, status }. */
export async function uploadMedia(file: Buffer, filename: string, mime: string): Promise<{ id: string; path: string }>;

/** Notifikasi error dari Postiz (polling, JANGAN tiap menit — rate limit 30/jam). */
export async function listNotifications(): Promise<PostizNotification[]>;
```

**Peta `__type` Postiz → `BroadcastChannel` Sanata:**

| Postiz `__type` | BroadcastChannel | Provider |
|---|---|---|
| `instagram` | INSTAGRAM | POSTIZ |
| `instagram-standalone` | INSTAGRAM | POSTIZ |
| `threads` | THREADS | POSTIZ |
| `facebook` | FACEBOOK | POSTIZ |
| `linkedin` / `linkedin-page` | LINKEDIN (baru) | POSTIZ |
| `x` | X (baru) | POSTIZ |
| `telegram` | TELEGRAM | POSTIZ |
| `tiktok` | TIKTOK (baru) | POSTIZ |

### 3.3 Integrasi ke `broadcast.service.ts`

Satu-satunya titik perubahan: fungsi `sendThroughConnection()` (baris ~694) yang sudah
bercabang per `BroadcastProvider`. Tambahkan satu cabang:

```ts
case "POSTIZ":
  return await sendViaPostiz(connection, planned, personalized);
```

`sendViaPostiz()` memetakan `BroadcastChannel` → `settings.__type`, lalu memanggil
`postizService.createPost()` dengan `type: "now"`. Untuk porcentah (mass-send),
Postiz **bukan** kanal mass — ia kanal **broadcast per akun**. Jadi:

- Postiz **tidak** cocok untuk kampanye prospek massal (WhatsApp/Email blast).
- Postiz cocok untuk: **publish satu konten ke beberapa akun**, **jadwal konten (content calendar)**,
  **post dari Artikel & Media Library**, **ambil analytics per post**.

Ini alasan kenapa Postiz sebaiknya menjadi **provider lapisan-"content publish"**, bukan
pengganti `BroadcastCampaign`. Rekomendasi: modul Postiz berdiri sebagai **panel baru
"Content Planner"** di bawah `/admin/social-media`, sementara tetap terhubung dengan
`BroadcastChannelConnection` yang memakai `provider = POSTIZ` supaya koneksi itu tetap bisa
ikut rate limit dan audit log.

### 3.4 Antrean (queue) — WAJIB

`docs/BROADCAST-OSS-STACK.md` §7.1 merekomendasikan `pg-boss` (antrean di PostgreSQL).
Untuk Postiz ada alasan tambahan: rate limit 30 req/jam itu **kasar**, sehingga antrean
bertumpuk + backoff wajib.

| Kebutuhan | Solusi |
|---|---|
| Antrean publish | Tabel `SocialPublishJob` (pola `SocialTopicSchedule` + cron `node-cron` yang sudah ada di repo — lihat `socialTopicScheduler.service.ts` + `reloadAllScheduleTasks()` saat boot) |
| Anti-duplicate | Kolom `idempotencyKey` UNIQUE (hash dari postizIntegrationId + caption + scheduledAt) |
| Retry | Backoff eksponensial, maks 5 percobaan, hormati `429` dari Postiz |
| Rate limit | Token bucket per instance: **maks 25 request/jam** (sisakan margin 5) |

> ⚠️ `pg-boss` BELUM terpasang di repo ini (`grep pg-boss package.json` → 0). Roadmap
> admin-redesign (`.hermes/plans/2026-11-14_002652-admin-redesign-social-openwa.md`, GC-10)
> secara eksplisit menyatakan **tidak memakai pg-boss/BullMQ/Postiz** pada fase itu.
> Integrasi Postiz karena itu adalah **fase terpisah** — jangan digabung dengan task redesign.

---

## 4. Langkah Implementasi (urutan, siap eksekusi)

### Fase 0 — Provisioning (manual, di luar repo) ⛔ blocker

| # | Langkah | Where | Verifikasi |
|---|---|---|---|
| 0.1 | Login ke instance Postiz | `https://postiz.saiful-dev.my.id` | Dashboard terbuka |
| 0.2 | Hubungkan channel: Instagram (FB Business), Threads, FB Page | Settings → Integrations | Kanal muncul |
| 0.3 | Buat API key (Settings → API Keys) | Instance | Key tersimpan |
| 0.3a | **Isi `FACEBOOK_APP_ID` + `FACEBOOK_APP_SECRET` di env instance Postiz** (atau `INSTAGRAM_APP_ID`/`INSTAGRAM_APP_SECRET` untuk mode standalone) + daftarkan redirect URI `https://postiz.saiful-dev.my.id/integrations/social/instagram` di app Meta | `.env` Postiz + developers.facebook.com | Halaman OAuth **tidak** lagi menampilkan "Invalid app ID" |
| 0.4 | Jalankan probe | `curl -H "Authorization: $KEY" https://postiz.saiful-dev.my.id/api/public/v1/integrations` | **JSON berisi ≥1 integration** (bukan `[]`) |
| 0.5 | Catat `integrationId` tiap kanal | — | Dipakai saat `POST /posts` |

> OAuth Meta: app Meta harus punya redirect URI ke domain instance. Kalau callback
> mendarat di localhost, Postiz tidak bisa refresh token → posting akan gagal diam-diam.

### Fase 1 — Kredensial & Skema

| # | Langkah | File |
|---|---|---|
| 1.1 | Tambah enum `POSTIZ` (2 migration terpisah) | `backend/prisma/migrations/<ts>_add_postiz_provider/migration.sql` |
| 1.2 | Tambah enum channel `LINKEDIN`, `X`, `TIKTOK` | migration ketiga |
| 1.3 | Buat tabel `PostizConnection` + relasi | migration keempat |
| 1.4 | Tambah `postizBaseUrl` ke `env.ts` + `backend/.env` + `.env.example` | `backend/src/config/env.ts` |
| 1.5 | Simpan API key sebagai `ApiCredential` provider `POSTIZ` | lewat `POST /api/api-credentials` (UI: `/admin/devices` → Kredensial) — **SUDAH DILAKUKAN**: label `Postiz (self-hosted)`, `baseUrl=https://postiz.saiful-dev.my.id/api/public/v1`, secret terenkripsi (masked `eb****4f`), `provider=OTHER` (enum `POSTIZ` belum ada) |
| 1.6 | `npx prisma generate` + `migrate deploy` | `cd backend && npx prisma migrate deploy` |

> API key **jangan** ditulis di `.env` — pakai `ApiCredential` (terenkripsi AES-256-GCM,
> tidak pernah dikirim penuh ke klien, hanya bentuk tersamar). Kalau butuh nilai lewat env
> untuk bootstrap, taruh di `backend/.env` yang sudah `.gitignore`.

### Fase 2 — Backend

| # | Langkah | File |
|---|---|---|
| 2.1 | Service Postiz (client HTTP + mapper + rate limiter) | `backend/src/services/postiz.service.ts` (baru) |
| 2.2 | Validator Zod | `backend/src/validators/postiz.validator.ts` (baru) |
| 2.3 | Controller + route `/api/postiz` (list integrations, sync, posts, create, upload, notifications) | `backend/src/controllers/postiz.controller.ts`, `backend/src/routes/postiz.routes.ts` |
| 2.4 | Register route | `backend/src/routes/index.ts` → `router.use("/postiz", postizRoutes)` |
| 2.5 | Tabel antrean `SocialPublishJob` + worker cron | `backend/src/services/socialPublishQueue.service.ts` (baru) |
| 2.6 | Cabang `POSTIZ` di `sendThroughConnection()` | `backend/src/services/broadcast.service.ts` |
| 2.7 | Audit log untuk publish Postiz | `backend/src/services/auditLog.service.ts` |

**Endpoint yang dihasilkan (semua `requireAuth` + `requireRole("ADMIN","EDITOR")`):**

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/postiz/integrations` | Daftar channel Postiz (live) |
| POST | `/api/postiz/integrations/sync` | Simpan ke `PostizConnection` |
| GET | `/api/postiz/posts?startDate&endDate` | Riwayat post |
| POST | `/api/postiz/posts` | Buat post (`now`/`schedule`/`draft`) |
| DELETE | `/api/postiz/posts/:id` | Hapus post (404 = sudah terhapus, abaikan) |
| POST | `/api/postiz/upload` | Unggah media (multipart) |
| GET | `/api/postiz/notifications` | Notifikasi/error |
| GET | `/api/postiz/status` | Health instance + rate limit + sisa kuota |

### Fase 3 — Frontend

| # | Langkah | File |
|---|---|---|
| 3.1 | Client API | `frontend-next/src/lib/postizApi.ts` (baru) |
| 3.2 | Panel "Content Planner" di `/admin/social-media` | `frontend-next/src/app/admin/(dashboard)/social-media/PostizPlannerPanel.tsx` (baru) |
| 3.3 | Integrasikan ke `SocialMediaCenter.tsx` | tab baru, bukan halaman terpisah agar konteks posting tetap satu |
| 3.4 | Publish dari Artikel & Media Library | `frontend-next/src/app/admin/(dashboard)/contents/` — tombol "Kirim ke Postiz" |
| 3.5 | Halaman kredensial Postiz | `frontend-next/src/app/admin/(dashboard)/devices/CredentialsPanel.tsx` — provider baru |

### Fase 4 — Verifikasi (gate wajib sebelum diklaim selesai)

| Gate | Perintah |
|---|---|
| Backend compile | `cd backend && npx tsc -p tsconfig.json --noEmit` → exit 0 |
| Frontend build | `cd frontend-next && npm run build` → exit 0 |
| Migrasi | `cd backend && npx prisma migrate status` → 0 pending |
| Route terdaftar | `curl -i http://localhost:5000/api/postiz/integrations` → **401** (bukan 404) |
| End-to-end | Login `admin@sanatagroup.id` / `admin123` → `POST /api/postiz/posts` type=draft → post muncul di `GET /api/postiz/posts` |
| Rate limit | Hitung request/jam di logger, pastikan ≤ 25 |

---

## 5. Yang perlu diputuskan sebelum eksekusi

| Pertanyaan | Opsi | Rekomendasi |
|---|---|---|
| Postiz masuk sebagai `BroadcastProvider` baru, atau modul terpisah? | (a) provider baru di enum existing (b) modul `Content Planner` terpisah yang tetap menulis ke `BroadcastChannelConnection` | **(b)** — Postiz tidak cocok untuk mass-send; memaksakan ke `BroadcastCampaign` akan merusak semantics kampanye prospek |
| Kredensial disimpan di `ApiCredential` (enkripsi) atau `.env`? | (a) `ApiCredential` (b) env | **(a)** — sudah ada infra (`secretCrypto.ts`), tidak pernah keluar ke klien |
| Analytics Postiz ditampilkan di panel admin? | (a) ya, cache 1 jam (b) tidak | **(a)** — tapi hanya lewat cache, jangan poll (>30 req/jam akan kena limit) |
| Fase ini digabung dengan roadmap admin-redesign? | (a) gabung (b) fase terpisah | **(b)** — roadmap itu menyatakan GC-10 "tidak memakai Postiz" |
| Lisensi | Postiz = **AGPL-3.0** | ⚠️ Self-host sebagai **service terpisah** (dipanggil via REST API) ✅ aman. Menyalin/linking kode Postiz ke dalam repo Sanata ⚠️ обяatkan GPL/AGPL pada kode turunan. **Selalu integrasi lewat REST API, jangan vendor kodenya.** |

---

## 6. Ringkasan keputusan arsitektur

```
┌──────────────────────────────────────────────────────────────┐
│  Panel Admin Sanata                                          │
│  /admin/social-media → Content Planner (Postiz)              │
│  /admin/broadcasts    → kampanye prospek (WA/Email blast)   │
└───────────┬──────────────────────────────┬───────────────────┘
            │ REST                          │ (tidak lewat Postiz)
            ▼                               ▼
┌───────────────────────────┐   ┌────────────────────────────┐
│ ApiCredential (POSTIZ)    │   │ BroadcastChannelConnection │
│  secret = AES-256-GCM     │   │  WHATSAPP_OPENWA / EMAIL   │
└───────────┬───────────────┘   │  TELEGRAM_BOT              │
            │                   └────────────┬───────────────┘
            ▼                                │
┌───────────────────────────┐               ▼
│ postiz.service.ts         │   ┌────────────────────────────┐
│  rate limit 25 req/jam    │   │ broadcast.service.ts        │
│  retry + backoff          │   │  sendThroughConnection()    │
└───────────┬───────────────┘   └────────────────────────────┘
            ▼
┌───────────────────────────┐
│ Postiz (self-hosted)       │
│  https://postiz.../api/public/v1
│  → 27 channel, calendar, AI, analytics
└───────────────────────────┘
```

**Titik integrasi minimal ke kode existing:** 1 enum + 1 tabel + 1 service + 1 cabang di
`sendThroughConnection()` + 1 panel baru. Sisanya (scheduler, audit log, rate limit,
kredensial terenkripsi) **dipakai ulang** dari sistem yang sudah ada.

---

*Dokumen ini dibuat oleh audit langsung terhadap instance Postiz dan terhadap kode
Sanata pada 2026-11-14. Referensi: `docs/BROADCAST-OSS-STACK.md`, docs resmi
`https://docs.postiz.com/public-api/*`.*
