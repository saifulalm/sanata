# Registry Akun Terpadu, Bridging Riset→Prospek, dan Panel Admin Mobile — Dokumen Desain

**Tanggal:** 2026-11-26
**Status:** menunggu persetujuan
**Produk:** Sanata Construction System (Next.js 16 + Express 4 + Prisma 5.22 + PostgreSQL 18)

---

## 1. Intent dan Latar Belakang

Tiga permintaan dari admin Sanata:

1. **"Mencari post yang sedang viral sesuai kata kunci, lalu memperkaya profil prospeknya."**
2. **"Pastikan setiap account yang relate dari setiap menu kita jadikan satu untuk integrasinya."**
3. **"Pastikan terkait panel admin untuk view mobilenya, carikan referensi terbaik dan terrbagus."**

Hasil audit kode (bukan asumsi) menunjukkanyeluruh tiga hal ini **sudah punya fondasi**, tapi
terpisah-pisah dan belum saling nyambung:

| Kapabilitas | Sudah ada di | Cakupan | Celah |
|---|---|---|---|
| Cari post viral per keyword | `backend/src/services/socialRadar/` | Threads/FB/IG, 2 lapis (HTTP intercept + Puppeteer), skor `trendVelocityScore` | Sumber terbatas ke 3 platform |
| Perkaya profil prospek | `backend/src/services/socialRadar/LeadProfileEnricher.ts` | ekstrak WA `628xx` + email, klasifikasi `HOT_LEAD`/`ASKING_INFO`/`GENERAL_DISCUSSION` | Hanya dari 3 platform di atas |
| Riset keyword tematik + filter relevansi | `backend/src/services/socialResearch/` | 5 sumber (Bing News/Mastodon/YouTube/RSS/Telegram), ekspansi "bangun rumah"→8+ frasa | **Tidak** memperkaya lead |
| Akun media sosial | `SocialAccount` | sesi login publish | Terpisah dari 3 konsep akun lain |
| Akun scraping Growth Engine | `SocialAutomationAccount` | cookie terenkripsi | Kredensial **beda** untuk akun yang sama |
| Koneksi broadcast | `BroadcastChannelConnection` | pool kirim per kanal | Jembatan 1 arah |
| Kontak/prospek CRM | `MarketingContact` | WA/email/tag/leadScore | `ScrapedLeadProfile` **tidak pernah** masuk ke sini |

### 1.1 Temuan inti: satu akun, empat tabel

Satu akun Instagram `@sanata.construction` bisa hidup di tabel berbeda tergantung menu
yang dipakai admin:

```
SocialAccount                    (kredensial: sesi login publish)
  └─ SocialAutomationAccount     (kredensial: cookie scraping)   ← BERBEDA untuk akun yang sama
  └─ BroadcastChannelConnection  (pool kirim per kanal)
```

Konsekuensi nyata yang sudah terjadi di repo:

- Login akun dilakukan dari **dua UI berbeda** (`/admin/devices` dan `/admin/social-media`)
  → skill `fullstack-admin-integration` mencatat celah CRUD yang sama pernah dilaporkan.
- Cookie scraping dan sesi publish **tidak pernah sinkron**. Admin memperbarui cookie
  di tab Akun Growth Engine; sesi publish di tab Media Sosial tetap yang lama.
- `ScrapedLeadProfile` (prospek) **tidak pernah** masuk `MarketingContact` (CRM), sehingga
  prospek tak bisa-PR di panel Marketing, dan tak bisa di-segmentasi bersama kontak inbound.

---

## 2. Tujuan, Non-Tujuan, Anti-Tujuan

### Tujuan

1. **Registry akun tunggal** — satu baris `ChannelAccount` menjadi identitas+tembolok
   capability untuk setiap akun kanal. Tabel-tabel lama tetap menyimpan data spesifik
   (sesi publish, cookie scraping, pool broadcast) dan ditautkan lewat FK.
2. **Bridging riset → prospek** — hasil riset keyword (Bing News/Mastodon/YouTube/RSS/
   Telegram) diperkaya jadi profil prospek pakai `LeadProfileEnricher` yang sudah ada,
   lalu di-handoff ke `MarketingContact` agar bisa dikirim WA dari panel Marketing.
3. **Panel admin mobile** — **semua** halaman bertabel di panel admin (50 file, bukan 3
   halaman print) nyaman dipakai di lebar 375px: tabel berubah menjadi kartu.

### Non-Tujuan

- Tidak memindahkan data lama ke tabel baru (registry bersifat *registry*, bukan *golden
  record* — data spesifik tetap di tempatnya).
- Tidak mengubah model `SocialAccount`, `SocialAutomationAccount`, atau
  `BroadcastChannelConnection` secara struktural; hanya menambah FK ke registry.
- Tidak menulis ulang Social Radar atau modul riset — bridging memakai ulang kode yang ada.
- Tidak memakai aggregator berbayar (Apify/ScraperAPI), tidak memakai proxy residensial.

### Anti-Tujuan

- **Tidak** menyamakan "akun" dengan "prospek". Akun = identitas kanal yang kita kendalikan
  (login/cookie). Prospek = orang yang belum tentu kita kenal. Mencampur keduanya akan
  merusak segmentasi CRM.
- **Tidak** menghapus atau mengganti tabel lama. Registry bersifat additive.
- **Tidak** mengubah 3 halaman `admin/print/*` — tata letaknya untuk kertas A4.

---

## 3. Kendala

| Kendala | Nilai |
|---|---|
| Stack | Node 18+/Express 4/Prisma 5.22/PostgreSQL 18, React 19 + Next.js 16 App Router |
| Bahasa | TypeScript strict; backend **CommonJS** (`import.meta` tidak valid — pakai `__dirname`); ES Modules + async/await; **semua komentar berbahasa Indonesia** |
| Test | Vitest 4.1.12. Backend: `backend/tests/**/*.test.ts` (alias `@` → `backend/src`). Frontend: `frontend-next/src/**/*.test.tsx` (jsdom, alias `@` → `src`) |
| Halaman admin bertabel | 50 file (53 total dikurangi 3 halaman print) |
| Primitive mobile | `frontend-next/src/components/admin/ResponsiveTable.tsx` — sudah ada, sudah dipakai 6 file |
| UI | `charcoal-800/900` + aksen `desert-400`; primitive dari `@/components/admin/ui` |
| Route | route statis/prefix **wajib** didaftarkan di atas route ber-parameter |
| Migrasi | `backend/prisma/migrations/<timestamp>_`; `prisma migrate status` saat ini: "up to date" |

---

## 4. Pendekatan yang Dipertimbangkan

### 4.1 Model akun terpadu

| Pendekatan | Trade-off | Status |
|---|---|---|
| **A. Tambah tabel `ChannelAccount` sebagai registry + kolom FK ke tabel lama** | Satu sumber kebenaran identitas; **nol data berpindah**; reversible (DROP kolom FK); tiap tabel lama tetap pemilik data spesifiknya | **DIPILIH** |
| B. Satukan ke 1 tabel penuh (semua kolom pindah, tabel lama jadi VIEW) | Paling bersih, tapi migrasi berisiko tinggi, menyentuh broadcast + marketing + growth engine menyeluruh, dan telatchema cookie/sesi | Ditolak |
| C. Tanpa tabel baru — service view dari 4 tabel saat baca | Tercepat, nol migrasi; **tapi** tak ada satu sumber kebenaran di DB: status tetap bisa berbeda antar menu, dan tak ada tempat menempel FK baru | Ditolak |
| D. Fokus prospek dulu, akun belakangan | Bernilai cepat; tapi permintaan "satu account" tetap menggantung | Ditolak |

**Alasan pilih A** — sesuai prinsip *entity resolution* (Zeotap, People Data Labs): identidade
tersentral + tabel hilir yang tetap menyimpan data spesifiknya + *survivorship rule* saat
status berbeda. Yang ditambahkan registry ini adalah **lapisan identitas**, bukan replace.

### 4.2 Bridging riset → prospek

| Pendekatan | Trade-off | Status |
|---|---|---|
| **A. Modul `leadBridge` bridging dua arah** | Pakai ulang `enrichLeadProfile` + `persistLead` yang sudah ada; sumber riset jadi jalur kedua-born prospek | **DIPILIH** |
| B. Dua jalur terpisah, panel digabung saja | Murah, tapi celah "riset tak pernah jadi prospek" tetap ada — justru itu yang dikeluhkan | Ditolak |
| C. Tambah sumber viral baru (TikTok/X API) | Butuh API key berbayar;越 luar jangkauan & tidak menjawab permintaan bridging | Ditolak |
| D. Perkuat tren yang ada (preview video, deteksi hook) | Ornamen; tak menjawab "satu account" & tak menjawab riset→prospek | Ditolak |

### 4.3 Panel admin mobile

| Pendekatan | Trade-off | Status |
|---|---|---|
| **A. Semua 50 halaman bertabel → `ResponsiveTable`, bertahap per modul** | Menjawab "semua menu", satu pola konsisten; butuh beberapa batch | **DIPILIH** |
| B. 5 menu relevan saja | Lebih cepat; tapi 45 file lain tetap lebar di HP | Ditolak |
| C. Panel mobile terpisah | Dua permukaan UI = dua tempat harus dijaga; duplikasi | Ditolak |
| D. Pilot Growth Engine saja | Validasi awal bagus; tapi tak menyelesaikan "panel admin mobile" | Ditolak |

**Referensi pola yang dipakai** (riset web, bukan tebakan):

- *Card-based tables* & *priority columns* — Ramotion "Mobile Tables Design"; UX Patterns
  "Data Table Pattern". Kartu per baris, kolom `primary` jadi judul, kolom sekunder jadi
  pasangan label-nilai.
- *Responsive dashboard strategy* — naksha-studio `dashboard-architect.md`: tabel jadi
  card list di bawah 600px; mobile-first grid + `overflow-x` untuk tabel lebar.
- *Entity resolution → golden record* — Zeotap "Golden Records", People Data Labs
  "Entity resolution techniques": identity terpusat, *survivorship rule* per atribut,
  sumber asli tetap dapat diaudit.
- *Dual-layer API pattern* — truto.one: lapisan unified (normalisasi) + lapisan raw
  (provider-specific) digabung di atas credential store bersama.

---

## 5. Keputusan yang Ambil

### 5.1 Model `ChannelAccount`

```prisma
/// Identitas tunggal untuk sebuah akun kanal.
enum ChannelPlatform {
  INSTAGRAM
  THREADS
  FACEBOOK
  WHATSAPP
  TELEGRAM
  EMAIL
}

/// Status gabungan sebuah akun kanal.
enum ChannelAccountStatus {
  /// Semua tautan sehat.
  ACTIVE
  /// Ada tautan yang bermasalah (sesi expired, checkpoint, rate limit).
  DEGRADED
  /// Tidak ada kredensial sama sekali.
  DISCONNECTED
}

model ChannelAccount {
  id           String                @id @default(cuid())
  platform     ChannelPlatform
  /// Handle/identitas tanpa "@". Unik per platform.
  username     String
  displayName  String?
  /// Label internal milik admin.
  label        String?
  /// Status gabungan. **Nilai kolom ini bukan sumber kebenaran** — ia
  /// dihitung ulang di setiap request baca dari status child (lihat §5.1.1).
  /// Disimpan supaya bisa dipakai sebagai filter/indeks.
  status       ChannelAccountStatus  @default(DISCONNECTED)
  /// Sumber kebenarannya: "manual" | "backfill" | "social_account" | "automation_account" | "broadcast_connection".
  origin       String                @default("manual")
  notes        String?               @db.Text

  /// Tautan ke data spesifik per modul.
  socialAccountId      String? @unique
  socialAccount        SocialAccount?          @relation(fields: [socialAccountId], references: [id], onDelete: SetNull)
  automationAccountId  String? @unique
  automationAccount    SocialAutomationAccount? @relation(fields: [automationAccountId], references: [id], onDelete: SetNull)
  /// Koneksi broadcast (bisa banyak: satu akun dipakai di beberapa kanal).
  broadcastConnections BroadcastChannelConnection[]

  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@unique([platform, username])
  @@index([platform, status])
  @@map("channel_accounts")
}
```

**Perubahan pada model lama (wajib oleh Prisma).** Prisma mensyaratkan kedua sisi
relasi, dan **sisi yang memegang foreign key harus konsisten di kedua deklarasi**.
Untuk `SocialAccount` dan `SocialAutomationAccount`, FK-nya berada di
`ChannelAccount` (satu registry row = satu legacy row), jadi model lama hanya
menerima **back-relation** tanpa `fields`:

```prisma
// SocialAccount — back-relation ke ChannelAccount (FK ada di ChannelAccount)
channelAccount ChannelAccount?

// SocialAutomationAccount — back-relation ke ChannelAccount (FK ada di ChannelAccount)
channelAccount ChannelAccount?

// BroadcastChannelConnection — sisi-many, FK ada DI SINI
channelAccountId String?
channelAccount   ChannelAccount? @relation(fields: [channelAccountId], references: [id], onDelete: SetNull)
```

Kolom `BroadcastChannelConnection` memakai **sisi-many** (satu akun bisa di beberapa
koneksi), jadi `channelAccountId` **tidak** `@unique`.

`MarketingContact` juga perlu back-relation untuk FK `ScrapedLeadProfile →
MarketingContact` (lihat §5.3.7): `researchLeads ScrapedLeadProfile[]`.

Koreksi Non-Tujuan §2: tambahan kolom back-relation nullable **diperbolehkan** —
kolom dan data lama tidak berubah, hanya relasi baru yang ditambahkan.

**Kenapa `broadcastConnections` bukan FK tunggal di `ChannelAccount`:** satu akun media
sosial bisa dipakai di beberapa `BroadcastChannelConnection` (mis. IG untuk direct +
IG untuk story). Menaruh FK di sisi `BroadcastChannelConnection` (many-to-one) menjaga
kelenturan itu tanpa menambah tabel junction.

### 5.1.1 Status gabungan: dihitung, bukan dipercaya

Status **tidak boleh** basi. `SocialAccount.sessionStatus` berubah lewat
`social.service.ts` (login/logout), `SocialAutomationAccount.status` berubah lewat
`markRateLimited`/`markHealthy` (`account.service.ts`), `BroadcastChannelConnection.status`
berubah lewat sinkronisasi sesi OpenWA. Kalau status registry tak dihitung ulang,
kondisi "publish sehat tapi cookie scraping expired" — justru celah yang menjadi tujuan
dokumen ini — tak akan pernah terlihat.

**Keputusan:** kolom `status` disimpan (dipakai untuk filter & indeks), tetapi
**nilai yang dikirim ke klien selalu dihitung ulang di service baca** dari status child
saat itu juga:

```
computeChannelAccountStatus(child) -> ChannelAccountStatus
```

Fungsi murni, mudah diuji. Dipanggil di `listAccounts` dan `getAccount`, bukan dibaca
mentah dari kolom.

**Kapabilitas (juga dihitung saat baca — tak pernah disimpan):**

| Capability | True bila |
|---|---|
| `canScrape` | tertaut ke `SocialAutomationAccount` dengan `status ∈ {ACTIVE, RATE_LIMITED}` **dan** punya kredensial (`hasCredentials`) |
| `canPublish` | tertaut ke `SocialAccount` dengan `sessionStatus = CONNECTED` **dan** `isEnabled = true` |
| `canBroadcast` | punya ≥1 `BroadcastChannelConnection` dengan `isEnabled = true` |
| `canSendWhatsapp` | `platform = WHATSAPP` **dan** ( punya `BroadcastChannelConnection` kanal `WHATSAPP` berstatus `CONNECTED` + `isEnabled` **atau** punya `SocialAutomationAccount` `authType = WA_SESSION` dengan `waSessionKey` ) |

Dua detail yang Terverifikasi lewat probe DB:

- `SocialAccount.isEnabled` **terpisah** dari `sessionStatus`. Akun di DB sekarang
  satu-satunya punya `isEnabled=false` + `sessionStatus=ERROR`. Tanpa syarat `isEnabled`,
  registry akan melaporkan akun yang tak bisa dipakai sebagai "siap publish".
- `SocialAutomationAccount.waSessionKey` adalah penunjuk sesi WA **yang berbeda** dari
  `BroadcastChannelConnection.accountKey`. Akun WA Growth Engine tak punya koneksi
  broadcast sama sekali — kalau kapabilitas WA hanya dicek lewat koneksi broadcast,
  akun WA Growth Engine akan salah dilaporkan tak bisa kirim WA.

**Survivorship rule untuk status gabungan:**

```
tak ada tautan sama sekali                       → DISCONNECTED
ada tautan bermasalah, tapi ≥1 tautan sehat      → DEGRADED
semua tautan yang ada sehat                      → ACTIVE
```

`DEGRADED` = kondisi baru yang selama ini tak terlihat: akun publish-nya sehat tapi
cookie scraping-nya expired. Inilah yang tak bisa dilihat admin sekarang.

### 5.2 Backfill (reversible, tanpa memindahkan data)

`backend/scripts/backfill-channel-accounts.ts` (idempotent, jalan ulang aman):

1. Dari `SocialAccount` → satu `ChannelAccount` per baris, `socialAccountId` terisi.
2. Dari `SocialAutomationAccount`:
   - bila `socialAccountId` terisi → pasang `automationAccountId` pada `ChannelAccount` yang
     sudah ada untuk `SocialAccount` itu;
   - bila tidak → cari `ChannelAccount` dengan `(platform, username)` yang sama; kalau ada,
     pasang; kalau tidak, buat baris baru (`origin = "automation_account"`).
3. Dari `BroadcastChannelConnection`:
   - bila `socialAccountId` terisi → cari `ChannelAccount` lewat `socialAccountId`, isi
     `channelAccountId` pada koneksi itu;
   - bila tidak (mis. koneksi WA OpenWA) → buat `ChannelAccount` dengan
     `platform` = `BroadcastChannel` koneksi tersebut dipetakan langsung
     (WA→`WHATSAPP`, EMAIL→`EMAIL`, TELEGRAM→`TELEGRAM`, dst — **bukan** hardcode
     `WHATSAPP`, karena koneksi email/Telegram punya platformnya sendiri),
     `username = accountKey`, `origin = "broadcast_connection"`.

   Catatan: FK `channelAccountId` ada di sisi `BroadcastChannelConnection`
   (bukan kolom di `ChannelAccount`) — sebuah akun bisa dipakai di beberapa
   koneksi (IG direct + IG story), jadi sisinya many-to-one.

Reversibilitas: `DROP TABLE channel_accounts` + `DROP COLUMN` FK = kembali ke kondisi awal.

**Menautkan & melepas (endpoint attach/detach).** Backfill hanya berjalan sekali.
Akun yang dibuat manual lewat `POST /accounts` butuh cara mengaitkannya ke baris legacy
selama runtime — kalau tidak, registry jadi ornament: tautannya hanya bisa dibentuk
sekali lalu beku.

`PATCH /accounts/:id` menerima **opsional** `socialAccountId` dan `automationAccountId`.
Aturan validasi:

| Aturan | Alasan |
|---|---|
| Platform `ChannelAccount` harus cocok dengan platform target | Mencegah akun IG tertaut ke `SocialAccount` Threads. |
| Target **tak boleh** sudah tertaut ke `ChannelAccount` lain | Satu legacy row = satu registry row. |
| `socialAccountId` dan `automationAccountId` tak boleh menunjuk baris yang sama | Keduanya model berbeda. |
| Melepas (null) tak menghapus baris legacy | `onDelete: SetNull` di sisi registry; melepas FK tak menghapus data. |

Tambahan: `SocialAutomationAccount.socialAccountId` (yang **sudah ada** di skema dan
dipakai `pickUsableAccount`/`resolveAutomaticAccount`) adalah sumber kebenaran kedua
yang bisa bertentangan dengan registry. Saat field itu diubah di tab Growth Engine,
registry ikut diperbarui — satu arah, dari legacy ke registry.

### 5.2.1 Halaman UI registry

Registry tanpa UI adalah JSON yang tak dilihat admin — padahal tujuan §1 adalah
"satu account unified" yang **dilihat** admin, dan `DEGRADED` harus terlihat.

**Keputusan: tab baru di Growth Engine**, bukan halaman baru. Alasannya: tab "Akun"
di Growth Engine sudah ada (`AccountManager.tsx`) dan sudah mengelola
`SocialAutomationAccount` — letak yang paling logis untuk registry. Menambah halaman
`/admin/accounts` memunculkan menu admin kelima yang tumpang tindih.

| File | Tanggung jawab |
|---|---|
| `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel.tsx` | **Baru.** Panel registry: daftar akun terpadu + capability + status gabungan. `"use client"`. |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx` | Tab baru `"akun-terpadu"` + fetch registry. |
| `frontend-next/src/lib/accountRegistryResources.ts` | **Baru.** Tipe `ChannelAccount`, `ChannelAccountStatus`, `ChannelPlatform`, `ChannelCapabilities`. Murni tipe. |
| `frontend-next/src/lib/accountRegistryApi.ts` | **Baru.** Server-only (`import "server-only"`). `getChannelAccounts()`, `getChannelAccountSummary()`. |
| `frontend-next/src/lib/accountRegistryClient.ts` | **Baru.** Browser (`adminApi.client`). `createChannelAccount()`, `updateChannelAccount()`, `attachChannelAccount()`, `deleteChannelAccount()`. |

`navRegistry.ts` **tidak** berubah — tab Growth Engine sudah ada di sana.

**Halaman ini masuk batch M1 (growth-engine)** — jadi konversi mobile-nya ikut
sekaligus.
Tabel lama tak pernah disentuh isinya.

### 5.3 Bridging riset → prospek

Modul baru `backend/src/services/socialResearch/leadBridge.service.ts`.

**Alur** (`POST /api/social-topics/research/promote-leads`):

```
ResearchItem[]
  → filter sumber yang boleh dipromosikan (hanya yang author-nya identitas orang)
  → petakan ke RawLeadProfile (platform = KIND sumber, username = author)
  → enrichLeadProfile()  ← pakai ulang, dgn ekstraksi kontak yang DIBATASI
  → upsert lead non-destruktif ke ScrapedLeadProfile
  → handoff ke MarketingContact (cari by suffix-10, gabung tag, jangan timpa)
```

#### 5.3.1 Platform lead bukan dari `ResearchItem.source`

`ResearchItem.source` adalah **label tampilan**, bukan identitas sumber. Nilai nyata
yang ditulis fetcher:

| Fetcher | Nilai `source` yang ditulis |
|---|---|
| `bingNews.ts:112` | `"Bing News"` |
| `mastodon.ts:104` | `` `#${tag}` `` (mis. `"#bangunrumah"`) |
| `telegram.ts:93` | `` `@${channel}` `` |
| `youtube.ts:143` | `` `@${handle}` `` |
| `rssFeed.ts:64` | `feed.title ?? url` — **bisa berupa URL feed!** |

Kalau `source` dipakai apa adanya sebagai `platform`, maka `platform` berisi label
yang berbeda-beda per sumber, dan `@@unique([platform, username])` pecah — dedup tak
pernah terjadi lintas sumber.

**Keputusan:** tambah field **`sourceKind`** ke `ResearchItem` (enum
`ResearchSourceKind`), diisi di kelima fetcher. `platform` lead memakai `sourceKind`
yang sudah dinormalisasi:

| `sourceKind` | Nilai `platform` untuk lead |
|---|---|
| `MASTODON_TAG` | `MASTODON` |
| `RSS_FEED` | `RSS` |
| `TELEGRAM_CHANNEL` | `TELEGRAM` |
| `YOUTUBE_CHANNEL` | `YOUTUBE` |
| `BING_NEWS` | `BING_NEWS` |

`sourceKind` bersifat **additive** — `ResearchItem` tak berubah perilakunya, dan
`research.service.ts` tetap mengirim `source` label ke UI seperti sekarang.

#### 5.3.2 Hanya sumber yang author-nya identitas orang

Ini bukan detail kecil. Untuk Telegram dan YouTube, `author` adalah **nama channel**,
yang sama untuk **setiap** item dari channel itu:

```
telegram.ts:89  → author: "@${channel}"
youtube.ts:141   → author: "@${handle}"
```

Dengan `@@unique([platform, username])`, seluruh item dari satu channel akan bertabrakan
pada **satu** baris lead — item ke-2 menimpa `contextSnippet` milik item ke-1. Dan secara
semantik, channel YouTube **bukan prospek**: ini persis pengcampuran "akun" vs
"prospek" yang Anti-Tujuan §2 larang.

**Keputusan — promotion dibatasi per `sourceKind`:**

| `sourceKind` | author-nya | Promosikan? | Alasan |
|---|---|---|---|
| `MASTODON_TAG` | `status.account.acct` — **akun orang** | ✅ YA | Sumber yang benar-benar merepresentasikan orang. |
| `RSS_FEED` | `entry.creator` — **nama orang** | ✅ YA, **hanya bila `creator` ada** | `creator` = penulis artikel. Bila null → item dilewati. |
| `BING_NEWS` | nama newsroom (bila ada) | ❌ TIDAK | Newsroom bukan prospek; nomor di deskripsinya milik redaksi. |
| `TELEGRAM_CHANNEL` | nama channel | ❌ TIDAK | Channel = sumber, bukan orang. |
| `YOUTUBE_CHANNEL` | nama channel | ❌ TIDAK | Channel = sumber, bukan orang. |

Item yang dilewati **tidak** hilang diam-diam — hasil promotion melaporkan jumlah item
per sumber: `promoted`, `skippedNoAuthor`, `skippedNotPromotable`, `skippedNoContact`.

#### 5.3.3 Ekstraksi kontak DIBATASI — jangan pernah atas isi artikel

`enrichLeadProfile` memindai tiga sumber: `bioText`, **`contextSnippet`**, `externalUrl`.
Untuk sumber riset, `contextSnippet` = judul + deskripsi artikel. Deskripsi Bing News /
RSS adalah cuplikan yang **sering memuat nomor redaksi atau customer service**
("Hubungi 0812-xxxx-xxxx", "WA 6281…"). `PHONE_PATTERN` akan menangkapnya, lalu handoff
membuat kontak CRM dengan nomor newsroom — satu kontak palsu yang bisa muncul di banyak
artikel.

**Keputusan:** untuk jalur riset, ekstraksi kontak **hanya** dari sumber yang jelas
merupakan kontak orang:

| Sumber | `bioText` | `contextSnippet` | `externalUrl` |
|---|---|---|---|
| Social Radar (IG/FB/Threads) | ✅ dipindai | ✅ dipindai | ✅ dipindai (tetap) |
| Riset → Mastodon | ✅ dari profil | ❌ **tidak dipindai** | ✅ (URL profil) |
| Riset → RSS | ❌ | ❌ **tidak dipindai** | ❌ |

Artinya: **untuk sumber riset, `contextSnippet` tak pernah menjadi sumber ekstraksi
kontak.** Skor intensi tetap boleh memakai `contextSnippet` (klasifikasi ≠ kontak).

Cara implementasinya: `enrichLeadProfile` gaining parameter opsional
`contactSources?: ("bio" | "snippet" | "externalUrl")[]` yang **default** ke
perilaku lama (ketiga), lalu `leadBridge` memanggilnya dengan `["bio", "externalUrl"]`
— atau `["externalUrl"]` bila profil tak diambil.

**Pengambilan profil Mastodon (opsional, tapioker).** `mastodon.social/robots.txt`
mengizinkan `User-agent: *` untuk semua path kecuali `/media_proxy/` dan
`/interact/` — jadi `GET /api/v1/accounts/:id` **diizinkan**. Fetcher profil ini
memberi `bioText` asli (yang bisa memuat WA/email_writer) → 提高 kualitas lead
Mastodon. Bila request gagal, lanjut tanpa `bioText` (tidak boleh menggagalkan
promotion).

#### 5.3.4 Upsert lead non-destruktif

`persistLead` yang ada (`radar.service.ts`) menimpa `contextSnippet` dan `notes` pada
update. Untuk promotion dari riset, itu merusak: cuplikan yang jadi bahan sapaan
personalisasi akan tertimpa artikel terakhir.

**Keputusan:** `leadBridge` **tidak memakai** `persistLead`. Ia memakai upsert sendiri
yang bersifat additive:

| Field lead | Saat promote dari riset |
|---|---|
| `platform`, `username` | upsert key |
| `fullName` | diisi **hanya bila kosong** |
| `contextSnippet` | diisi **hanya bila kosong** |
| `bioText` | diisi **hanya bila kosong** |
| `externalUrl` | diisi **hanya bila kosong** |
| `intentLabel` | **diperbarui** (nilai terbaru lebih baik) |
| `notes` | **di-append** — baris baru ditambahkan di bawah baris lama, tak dihapus |
| `extractedWhatsapp` / `extractedEmail` | diisi **hanya bila kosong** (kontak yang sudah ketemu tak ditimpa) |
| `marketingContactId` | diisi **hanya bila kosong** |
| `followupStatus` | **tak diubah** (sudah `WA_SENT` tak boleh balik ke `PENDING`) |

Tambahan: `ScrapedLeadProfile` **tak punya kolom skor** — hanya enum `intentLabel`.
Skor `intentScore` disimpan di `notes` (baris "Skor intensi: N") — persis seperti
`enrichLeadProfile` melakukannya sekarang. Tak perlu kolom baru.

#### 5.3.5 Handoff ke `MarketingContact`

**Pencarian kontak existing — pakai suffix 10 digit, bukan `findUnique` persis.**

Repo punya algoritma yang benar: `findContactByPhone` (`marketingChat.service.ts:73-99`)
mencocokkan **10 digit terakhir**. `cleanPhone` (`marketing.service.ts:50-58`)
mengubah `"0812…"` → `"628…"`, tapi `"81234567890"` (11 digit) **tidak** diberi prefiks
dan tersimpan apa adanya. Pencocokan persis ke `"628…"` akan gagal dan membuat kontak
duplikat untuk orang yang sama.

`leadBridge` memakai pola `findContactByPhone` yang sama: cari kandidat dengan
`phone contains <10 digit terakhir>`, lalu verifikasi dengan `endsWith`. Email
dicocokkan dengan `lowercase` + `trim`.

**Nomor kanonik.** Repo punya dua normalisasi yang berbeda hasilnya:

| Fungsi | File | `"81234567890"` (11 digit) | `"081234567890"` |
|---|---|---|---|
| `normalizeIndonesianPhone` | `socialRadar/LeadProfileEnricher.ts` | `6281234567890` | `6281234567890` |
| `cleanPhone` | `marketing.service.ts` | `81234567890` (tanpa prefiks 62) | `6281234567890` |

**Keputusan:** `leadBridge` memakai `normalizeIndonesianPhone` sebagai kanonik, **bukan**
`cleanPhone`. Perilaku `cleanPhone` pada `createContact`/`updateContact` kontak manual
**tidak diubah** (di luar cakupan) — tapi `leadBridge` tak boleh memakainya, dan
pencarian kontak existing memakai suffix-10 sehingga kedua bentuk tetap ketemu.

**Aturan tulis (non-destruktif).** Kontak hasil riset boleh menimpa kontak yang sudah
ada (mis. kontak dari pesan inbound WA). Menimpa `notes` menghapus catatan manual
admin; menulis `tags` penuh menghapus tag segmentasi lama; menurunkan `leadScore`
merusak penilaian yang sudah dilakukan admin. Pola yang dipakai `marketing.service.ts`
sendiri untuk tag sudah **gabung** (`new Set([...existing, ...new])`) — handoff
mengikuti pola yang sama:

| Field kontak | Saat kontak sudah ada | Saat kontak baru |
|---|---|---|
| `name` | **tak diubah** | `Riset: {author}` (lihat §5.3.6) |
| `email` | diisi bila kosong | nilai hasil ekstraksi |
| `phone` | diisi bila kosong | `normalizeIndonesianPhone(...)` |
| `source` | diisi **hanya bila null** | `"RISET_KONSTRUKSI"` |
| `leadScore` | `max(existing, intentScore)` | `intentScore` |
| `tags` | **gabung** (Set lama + baru) | `["riset-konstruksi", "lead-{intentLabel}"]` |
| `notes` | **append** baris baru | `Riset: {keyword} — {url}` |
| `consentMarketing` | **tak diubah** | `false` |
| `status` | **tak diubah** | `"ACTIVE"` |

**Consent — dan koreksi atas klaim "bisa dikirim WA".** `resolveCampaignContacts`
(`marketing.service.ts:531-540`) menyaring `status: "ACTIVE"` **dan**
`consentMarketing: true`. Kontak hasil riset dengan `consentMarketing = false`
**tidak akan pernah** masuk audiens kampanye.

Artinya klaim §2.2 "bisa dikirim WA dari panel Marketing" **tidak** terpenuhi kalau
consent-nya `false`. Dua pilihan, dan pilihannya harus eksplisit:

> **Pilihan A (dipilih):** `consentMarketing = false`. Kontak riset masuk ke panel
> Marketing, **ter-segmentasi** (tag `lead-HOT_LEAD` dll.), tapi **tak bisa** masuk
> kampanye sampai admin menyetujui. Ditambah aksi **"Setujui"** di UI lead/kontak
> yang mengubah `consentMarketing = true` + mengisi `consentDate`.
>
> Klaim tujuan dikoreksi menjadi: *"ter-segmentasi di panel Marketing, perlu
> persetujuan admin sebelum bisa kampanye"*.

Pilihan B (`consentMarketing = true`) ditolak: menyebut nomor orang yang **tak pernah
menyetujui** 법률 itu lebih berisiko daripada|langsungnya kontak tak masuk kampanye.
Kontak hasil scraping WP diperlakukan sama di repo: `consentMarketing` default `false`
dan hanya di-set `true` oleh admin (`marketing.service.ts:535`).

#### 5.3.6 `name` kontak hasil riset

`MarketingContact.name` adalah `String` **not-null**, dan pemetaan §5.3 tak
menyebutnya. `author` dari sumber riset bisa berupa label publisher ("Antara",
"#bangunrumah", "@handle") — bukan nama orang. Kalau `name` diisi label itu mentah,
panel Marketing menampilkan "Antara" sebagai nama prospek, dan satu publisher = banyak
lead = banyak kontak dengan nama identik.

**Keputusan:**

| Kasus | `name` |
|---|---|
| `author` terisi | `"Riset: {author tanpa @/#}"` — awalan `Riset:` supaya jelas ini bukan orang, dan tak bentrok dengan nama orang sungguhan |
| `author` null | Item **dilewati** (sudah konsisten dengan §5.3.2) |
| Kontak sudah ada | `name` **tak diubah** (§5.3.5) |

Detail aslinya disimpan di `notes` (baris `Riset: {keyword} — {url}`) dan `tags`.

#### 5.3.7 FK di `ScrapedLeadProfile`

```prisma
marketingContactId String?
marketingContact   MarketingContact? @relation(fields: [marketingContactId], references: [id], onDelete: SetNull)
@@index([marketingContactId])
```

**Bukan `@unique`.** Satu `MarketingContact` bisa mewakili banyak prospek — satu orang
muncul di beberapa artikel, atau satu nomor dipakai di beberapa lead. Dengan
`@unique`, lead kedua yang dipetakan ke kontak yang sama **gagal** (P2002) atau
memaksa kontak duplikat — handoff jadi tak idempotent, persis kebalikan tujuan §5.3.

Satu-satunya `@unique` FK yang ada di skema sekarang adalah
`MarketingContact.inquiryId @unique` — itu memang 1:1 (satu inquiry → satu kontak),
pola yang tak berlaku di sini.

Idempotensi handoff dijamin **logika service** (cari kontak by suffix-10 dulu, baru
buat), bukan oleh constraint DB.

Fk ini membuat handoff **terlacak** (bisa di-audit: prospek ini berasal dari kontak
mana) tanpa merusak kelenturan many-to-one.

### 5.4 API baru

Base baru: `/api/accounts/*` (JWT + role ADMIN/EDITOR).

| Method | Path | Fungsi |
|---|---|---|
| GET | `/accounts` | Daftar registry + capability + status gabungan + tautan |
| GET | `/accounts/:id` | Detail satu akun registry |
| POST | `/accounts` | Buat akun registry manual |
| PATCH | `/accounts/:id` | Ubah label/displayName/notes |
| DELETE | `/accounts/:id` | Hapus baris registry (tautan FK jadi NULL, tabel lama utuh) |
| GET | `/accounts/summary` | Ringkasan per platform + jumlah capability |

Bridging (di bawah route modul riset yang sudah ada):

| Method | Path | Fungsi |
|---|---|---|
| POST | `/api/social-topics/research/promote-leads` | Ubah hasil riset jadi prospek + handoff CRM |

Route `/accounts/summary` **wajib** didaftarkan **di atas** `GET /accounts/:id`.

### 5.5 Panel admin mobile — pola dan batching

`ResponsiveTable` yang ada sudah benar: tabel di `md` ke atas, kartu di bawah `md`, kolom
`primary` jadi judul kartu, `mobileLabel` jadi label baris, `mobileFullWidth` untuk baris
aksi. Yang belum ada dan ditambahkan di plan:

| Tambahan | Alasan |
|---|---|
| `mobileHidden?: boolean` | Kolom tak penting (mis. "Terakhir Dipakai") hilang di kartu HP — mengurangi tinggi kartu. |
| `mobileStack?: boolean` | Kolom panjang (URL, catatan) tampil penuh di baris sendiri. |
| `minWidth?: string` | Lebar minimum tabel di desktop — default `"640px"`. |
| `stickyHeader?: boolean` | Header menempel saat tabel panjang di-scroll. |

**Klasifikasi 50 file** (hasil pengukuran programatik: jumlah `<table>` per file +
jumlah `<input>/<select>/<textarea>` **di dalam** blok tabel — bukan asumsi):

| Kelas | Ciri terukur | Perlakuan | Jumlah file |
|---|---|---|---|
| **1 — daftar data** | 0 input inline di dalam tabel | Konversi penuh ke `ResponsiveTable` | **42** |
| **2 — grid editable** | ≥1 input inline di dalam sel tabel | Konversi ke kartu **yang mempertahankan input**; input tetap bisa diedit di HP | **5** |
| **3 — tabel become multi-table** | ≥2 blok `<table>` dalam satu file | Setiap tabel dikonversi terpisah; file dengan 2 tabel jadi 2 unit kerja | **10** (termasuk 2 dari kelas 2) |

Rincian kelas 2 (measured):

| File | `<table>` | input inline |
|---|---|---|
| `rab/RabEditor.tsx` | 1 | 4 |
| `rab/[id]/schedule/ScheduleEditor.tsx` | 1 | 2 |
| `ahsp/AhspTable.tsx` | 3 | 1 |
| `growth-engine/components/RadarTables.tsx` | 2 | 1 |
| `users/UsersBoard.tsx` | 1 | 1 |

File multi-table (10): `ahsp/AhspTable.tsx`, `growth-engine/components/CampaignCenter.tsx`,
`growth-engine/components/RadarTables.tsx`, `rab/[id]/billings/BillingBoard.tsx`,
`rab/[id]/submissions/SubmissionBoard.tsx`, `rab/[id]/takeoff/page.tsx`,
`referensi-harga/compare/HargaComparisonChart.tsx`,
`referensi-harga/components/ExcelImportModal.tsx`,
`referensi-harga/wilayah/WilayahPanel.tsx`, `roles/RolesDashboard.tsx`.

Tabel yang **bukan** daftar admin — dibiarkan sebagai tabel (dipakai `overflow-x-auto`):
`referensi-harga/compare/HargaComparisonChart.tsx` (tabel di dalam chart),
`referensi-harga/trend/HargaTrendPanel.tsx` (tabel timeline),
`workforce/kpi/KpiDashboard.tsx` (tabel ringkasan di bawah chart),
`marketing/analytics/page.tsx` (tabel per-kampanye di bawah grafik).

**Batching (6 batch, satu batch = satu review).** Angka di bawah diukur ulang
terhadap repo (50 file bertabel; `growth-engine`=4, `marketing`=5, `social-topics`=3,
`referensi-harga`=7, `rab`=10, `workforce`=8, sisanya=13):

| Batch | Cakupan | File |
|---|---|---|
| **M1** | `growth-engine/` | 4 |
| **M2** | `marketing/` (5) + `social-topics/` (3) | 8 |
| **M3** | `referensi-harga/` | 7 |
| **M4** | `rab/` | 10 |
| **M5** | `workforce/` | 8 |
| **M6** | sisanya (`ahsp`, `price-items`, `products`, `contents`, `categories`, `seo`, `roles`, `users`, `submissions`, `inquiries`, `quotations`, `audit-log`, `admin-notifications`) | 13 |
| | **Total** | **50** |

**Aturan wajib — Server Component tak bisa mengoper `render` sebagai prop.**
`ResponsiveColumn.render` adalah **fungsi**, dan fungsi tak bisa di-serialize
melewati batas server→client Next.js App Router. Sembilan file berikut adalah
**Server Component** (tanpa `"use client"`), sehingga `ResponsiveTable` tak bisa
dipakai langsung di sana:

`audit-log/page.tsx`, `marketing/page.tsx`, `marketing/analytics/page.tsx`,
`marketing/campaigns/page.tsx`, `marketing/campaigns/[id]/page.tsx`,
`marketing/contacts/page.tsx`, `rab/[id]/takeoff/page.tsx`, `seo/page.tsx`,
`submissions/page.tsx`.

Untuk file-file ini: **pecah** — halaman server tetap fetch data lalu meneruskan
**array data biasa** (serializable) ke anak **client component** baru
(`XxxTable.tsx` dengan `"use client"`) yang mendefinisikan kolom dan merender
`ResponsiveTable`. Contoh: `marketing/contacts/page.tsx` →
`marketing/contacts/ContactTable.tsx` (`"use client"`).

Setiap batch: konversi + `npm run build` frontend harus lulus + verifikasi visual di 375px.

---

## 6. Review Focus

Lima kelas input/kondisi yang paling mungkin menggigit pengguna nyata:

1. **Akun terduplikasi saat backfill.** Satu akun ada di `SocialAccount` **dan**
   `SocialAutomationAccount` dengan username yang sama → harus jadi **satu** baris
   registry, bukan dua. Yang diharapkan: `SELECT COUNT(*)` baris registry = jumlah
   identitas unik, dan tak ada duplikat `(platform, username)`.
2. **Backfill dijalankan dua kali.** Admin klik "sinkronkan" lagi. Yang diharapkan: jumlah
   baris registry tak berubah, tak ada error P2002.
3. **Kredensial parsial menimpa kredensial lama.** Admin perbarui `fb_dtsg` saja di tab
   Growth Engine; cookie lama harus tetap ada. Registry tidak boleh jadi alasan kredensial
   hilang.
4. **Sumber riset tanpa penulis.** Item Bing News/RSS yang `author`-nya null. Yang diharapkan:
   item **dilewati** dengan laporan, bukan disimpan sebagai lead tanpa identitas (akan
   menabrak unique `(platform, username)`).
5. **Nomor WA tak dinormalisasi.** Bio berisi "+62 812-3456-7890" vs "081234567890".
   Yang diharapkan: keduanya jadi satu kontak `MarketingContact` yang sama, bukan dua.
6. **Halaman admin di 375px.** Tabel 9 kolom (mis. `AccountManager`) → harus jadi kartu
   dengan tombol aksi yang bisa diklik, tanpa scroll horizontal halaman.

---

## 7. Yang Tersisa untuk Builder

- Isi detail `capabilities` per platform di lapisan UI (label Bahasa Indonesia).
- Penyesuaian tampilan mengikuti primitive yang ada (`Panel`, `Badge`, `btn`, `inputClass`,
  `selectClass`, `EmptyState`).
- Untuk kelas-2 (grid editable), tentukan susunan kartu yang menjaga input tetap bisa diedit.
- Bila sebuah sumber riset mati saat implementasi → tandai statusnya (`GAGAL_SUNYI` /
  `TIDAK_RELEVAN` / `ERROR`), jangan hapus diam-diam.
- Pemetaan `ResearchItem.source` → `ScrapedLeadProfile.platform` harus dinormalisasi
  (buang `@`/`#`, huruf kecil) supaya dedup konsisten antar sumber.
