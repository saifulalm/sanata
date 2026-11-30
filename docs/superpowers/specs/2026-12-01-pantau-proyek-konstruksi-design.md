# Pemantau Proyek Konstruksi — Dokumen Desain

**Tanggal:** 2026-12-01
**Status:** menunggu persetujuan
**Produk:** Sanata Construction System (Next.js 16 + Express 4 + Prisma 5 + PostgreSQL 18)

---

## 1. Intent dan Latar Belakang

Admin Sanata perlu **melihat orang-orang yang sedang membangun rumah** di media
sosial — lalu ada yang bisa dihubungi, yang sedang butuh jasa/bahan,
dan yang biayanya belum jelas.

Sistem **sudah punya** dua modul yang separuh jalan:

| Modul | Letak | Status nyata |
|---|---|---|
| Social Radar | `backend/src/services/socialRadar/` | Kode lengkap, tapi **0 akun** & **0 tren** di DB — `runRadar` selalu gagal di langkah "pilih akun" |
| Riset Topik | `backend/src/services/socialResearch/` | **6/6 sumber hidup** — tapi hasilnya berita/artikel, bukan orang yang sedang membangun |
| Social Topic | `backend/src/services/socialTopic.service.ts` | `fetchThreadsTopics` **rusak** untuk keyword ber-spasi (lihat §3) |

Kekurangan yang ditemukan lewat **probe nyata** (bukan asumsi) — 21 skrip probe
dijalankan terhadap host sungguhan:

| Kebutuhan | Probe | Hasil |
|---|---|---|
| Cari orang yang sedang membangun | Threads `/tag/<tag>` + `/search?q=` | ✅ 20–25 post nyata, author + caption + tanggal + **komentar** terbaca |
| | IG `/explore/tags/<tag>` | ❌ **0 post** — halaman tag IG tak berguna tanpa login |
| | FB `/search/posts/?q=` | ❌ 0 post — login wall |
| | TikTok `/tag/<tag>` | ❌ 0 post — JS-only, tak ada `og:` |
| | Pinterest / Reddit | ❌ 0 post — `Disallow: /` |
| Alamat / WA prospective | IG profil `/<user>/` | ✅ 163K followers, bio berisi `lynk.id/rizbad` + kontak |
| | Threads profil `/@<user>` | ✅ 59.9K followers + bio |
| Komentar (lead terkaya) | IG post/reel | ✅ `19K likes, 169 comments`, komentar terbaca |
| | Threads post | ✅ komentar terbaca, mis. `082242427700` |
| GrafQL internal Meta | `api/graphql` tanpa cookie | ❌ HTTP 400 — `doc_id` basi |
| Token Graph API resmi | `graph.facebook.com/v21.0/me` tanpa token | ❌ 400 — repo **tidak punya** token |
| `instagram-private-api` |pustaka | ❌ 403 `login_required` (release 2 tahun lalu) |

### Kendala hukum yang menentukan arsitektur

`robots.txt` Meta (probe langsung ke `instagram.com`, `facebook.com`,
`threads.com`) — **ketiganya identik**:

```
User-agent: *
Disallow: /
```

```
# Notice: Collection of data on Instagram through automated means is
# prohibited unless you have express written permission from Instagram
```

Artinya: **pen scraping otomatis lewat halaman publik Meta melanggar
robots.txt**. Ini bukan preferensi teknis — ini batasan yang mengikat.

Tujuan dokumen ini: merancang **jalur compliant** untuk tetap mendapatkan
orang yang sedang membangun, tanpa melanggar robots.txt Meta, dan **tanpa
menyembunyikan** sumber yang memang tidak bisa diakses.

---

## 2. Tujuan, Non-Tujuan, Anti-Tujuan

### Tujuan

1. Satu layar admin "Pantau Proyek" yang menampilkan **orang** (bukan artikel)
   yang sedang membangun: nama, platform, kebutuhan, lokasi, kontak.
2. **Discovery** dari sumber yang terbukti hidup: Threads tag & search,
   IG profil yang diketahui, plus 6 sumber open yang sudah jalan.
3. **Klasifikasi intensi** yang benar-benar membedakan "sedang membangun"
   dari "bicara-bicara" — dengan skor & alasan yang bisa diaudit.
4. **Kontak** diekstrak dari bio/komentar, dengan nomor **sudah tervalidasi**
   (tidak angka rupiah, tidak nomor redaksi).
5. **Status eksplisit per sumber** — sumber yang mati tampil sebagai
   "Tidak Diizinkan (robots.txt)" dengan alasan, bukan "0 hasil" diam-diam.
6. Jadwal otomatis harian yang menambah temuan baru tanpa spam.

### Non-Tujuan

- Tidak melanggar robots.txt Meta dalam keadaan apa pun.
- Tidak memakai proxy residensial, Apify, ScraperAPI, atau API berbayar.
- Tidak menulis ulang modul Social Radar / Riset Topik yang sudah jalan.
- Tidak mengotomatis mengirim pesan ke prospek (itu urusan modul Broadcast,
  dan butuh persetujuan admin per lead).

### Anti-Tujuan

- **Tidak** memakai `navigator.webdriver` yang tersembunyi untuk membobol
  antibot Meta. Kalau sebuah host tak mengizinkan scraping, jawabannya
  "tidak diizinkan" — bukan "robot yang lebih pintar".
- **Tidak** menampilkan angka 0 tanpa penjelasan.
- **Tidak** menyamakan "belum ada yang ditemukan" dengan "tidak ada".

---

## 3. Temuan Teknis yang Menentukan Desain

### 3.1 `fetchThreadsTopics` rusak untuk keyword ber-spasi

`socialTopic.service.ts:243` membangun URL:

```ts
const url = `https://www.threads.net/tag/${encodeURIComponent(tag)}`;
```

Untuk `tag = "bangun rumah"`, hasilnya `.../tag/bangun%20rumah` — **halaman tag
tidak ada**. Probe:

```
keyword "bangun rumah" → THREADS jumlah=1  (fallback judul halaman)
keyword "renovasi"     → THREADS jumlah=8  (benar)
```

Konsekuensi: **fitur yang sudah adaReported "8 hasil" pun bisa 1**. Modul
Riset Topik (6/6 hidup) tidak terpengaruh karena memakai `t.me/s/`,
RSS, dan `api/v1/timelines/tag/` — yang tidak punya masalah ini.

### 3.2 Kata kunci harus jadi tag, bukan frasa

Tag tidak bisa memuat spasi. Jadi `"bangun rumah"` → `"bangunrumah"`.
Per_probe, tag yang hidup: `bangunrumah`, `renovasi`, `rumahminimal`,
`rumahmewah`, `pijamrumah`. Probe mengonfirmasi `/tag/renovasi` dan
`/tag/bangunrumah` keduanya mengembalikan post nyata.

### 3.3 Bio IG hidup di `meta[description]`, bukan `og:description`

`socialPublicFallback.service.ts` membaca `og:description` untuk bio —
padahal `og:description` berisi **statistik** follower:

```
og:description : "163K Followers, 2,012 Following, 1,110 Posts - See Instagram..."
meta[description]: "163K Followers, ... on Instagram: \"@tetanggaonlinekamu | ...\""
```

Teks bio asli ada di `meta[description]` (setelah tanda kutip). Fungsi
sekarang membungkus `meta[description]` sebagai bio → **bio tercampur
statistik**, sehingga ekstraksi nomor bisa salah tangkap.

### 3.4 Komentar publik punya selector yang bisa dipakai, tapi berbeda per platform

| Platform | Cara dapat komentar | Bukti probe |
|---|---|---|
| Threads | `body.innerText` + `a[href^="/@"]` | `arya7671`, `pandugoldenboy`, `farah_sugiarto` |
| IG | `li` **kosong** — teks komentar hanya di `innerText` | `herndump: "Bikin rumah 100 jt bisa ga?😭"` |

Jadi parser komentar harus berbasis **blok teks**, bukan selector `li`.

### 3.5 `ScrapedLeadProfile` sudah punya tempat untuk hasilnya

`platform` + `username` unik global, `sourceType` enum sudah punya
`POST_AUTHOR` & `COMMENTER`, `intentLabel` sudah punya 3 nilai,
`followupStatus` sudah punya 5. Yang **kurang**: cara tahu lead itu
ditemukan lewat **proyek/kata kunci** mana, dan kapan ia terakhir terlihat.

### 3.6 Skor kecepatan tren tak berguna untuklead

`computeTrendVelocity` = `(like + 2×komentar) / umur_jam`. Untuk lead,
yang dibutuhkan bukan "post mana yang viral", tapi **"orang mana yang
sedang membangun"**. Skor yang dibutuhkan berbeda jenis.

---

## 4. Arsitektur

Tiga lapis, dipisah tegas supaya tiap lapis bisa diuji tanpa jaringan:

```
┌─ Lapis 1: PEMINTAUAN (murni, tanpa I/O) ──────────────────┐
│  projectSignals.ts                                        │
│  · deteksi frasa "sedang membangun" → intensi + bukti       │
│  · normalisasi handle                                      │
│  · ekstraksi lokasi                                       │
│  · klasifikasi peran: PEMILIK PROYEK / KONTRAKTOR /         │
│    MATERIAL / KOMENTATOR                                   │
└────────────────────────────────────────────────────────────┘
              │  hasil: ProjectSignal[]
┌─ Lapis 2: PENGAMBILAN (I/O, per sumber, ada statusnya) ───┐
│  projectDiscovery/                                         │
│  · threadsTag.ts   → /tag/<tag> + /search?q=<tag>           │
│  · instagramProfile.ts → /<handle>/ + komentar post        │
│  · openSources.ts  → reuse socialResearch/fetchers (6/6)  │
│  · facebookGroups.ts → status "TIDAK_DIIZINKAN" eksplisit  │
└────────────────────────────────────────────────────────────┘
              │  hasil: SourceOutcome[] (status + item + pesan)
┌─ Lapis 3: PERSISTENSI & PENYAJIAN ────────────────────────┐
│  projectMonitor.service.ts → ScrapedLeadProfile + baru      │
│  projectWatch.ts (tab Growth Engine)                        │
└────────────────────────────────────────────────────────────┘
```

**Aturan iron:** tidak ada sumber yang mengembalikan "0 hasil" tanpa
status. `SourceOutcome` wajib punya `status` dari daftar tetap.

### Kenapa lewat `ScrapedLeadProfile` dan bukan tabel baru?

Tabel baru = skema baru + UI baru + lead baru yang tak terhubung ke
broadcast. `ScrapedLeadProfile` sudah terhubung: `pickWhatsappFollowupTargets`
→ `WhatsAppBroadcastAdapter`, `pickSocialReplyTargets` → auto-reply.
Reuse ini yang membuat fitur langsung bernilai.

---

## 5. Model Data

### 5.1 Tabel baru: `ProjectWatch`

Menyimpan **pola proyek** yang dipantau — ini "kunci" pantauan.

```prisma
model ProjectWatch {
  id          String   @id @default(cuid())
  /// Nama pantauan, mis. "Bangun Rumah Jawa".
  name        String
  /// Kata kunci utama — disimpan apa adanya untuk pencarian.
  keyword     String
  /// Tag turunan yang valid untuk platform (tanpa spasi).
  tags        Json     @default("[]")   // ["bangunrumah","rumahminimal"]
  /// Akun Instagram yang dipantau (handle tanpa @).
  instagramHandles Json @default("[]")  // ["abadirizki","sudutsipil"]
  /// whether the watch is active
  isActive    Boolean  @default(true)
  /// Cron harian, mis. "17 6 * * *".
  cronExpression String @default("17 6 * * *")
  timezone    String   @default("Asia/Jakarta")

  lastRunAt    DateTime?
  lastStatus   String?      // "SUCCESS" | "PARTIAL" | "FAILED"
  lastMessage  String?
  lastSignalCount Int?
  nextRunAt    DateTime?

  createdById  String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  signals ProjectSignal[]

  @@index([isActive, nextRunAt])
  @@map("project_watches")
}
```

### 5.2 Tabel baru: `ProjectSignal`

Satu baris = satu **orang** yang menunjukkan tanda sedang membangun.
Inibeda dari `ScrapedLeadProfile`: yang ini **evidence**, yang itu **prospek**.

```prisma
model ProjectSignal {
  id          String   @id @default(cuid())
  watchId     String?
  watch       ProjectWatch? @relation(fields: [watchId], references: [id], onDelete: SetNull)

  platform    String   // "THREADS" | "INSTAGRAM" | "TELEGRAM" | "YOUTUBE" | ...
  /// Handle orang (tanpa @). Unik per platform.
  username    String
  displayName String?
  profileUrl  String?

  /// Kutipan yang membuat orang ini terdeteksi.
  evidenceText String  @db.Text
  /// Kanal tempat bukti ditemukan: "POST" | "COMMENT" | "BIO" | "ARTICLE"
  evidenceChannel String
  /// URL sumber bukti.
  evidenceUrl String?
  publishedAt DateTime?

  /// Peran yang terdeteksi.
  role        String   // "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR"
  /// Skor 0-100 convincinglyCERTAINly "orang ini sedang membangun".
  intentScore Int      @default(0)
  /// Label intensi — sama nilainya dengan LeadIntentLabel.
  intentLabel String   @default("GENERAL_DISCUSSION")
  /// Lokasi yang disebut (kota/kabupaten) bila ada.
  locationText String?

  /// Nomor WA yang sudah tervalidasi (format 628xxx) — boleh null.
  whatsapp    String?
  email       String?
  /// Alasan klasifikasi — transparansi untuk audit.
  notes       String?  @db.Text

  /// Apakah signal ini sudah jadi prospek di ScrapedLeadProfile.
  leadProfileId String?
  lastSeenAt   DateTime @default(now())
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@unique([platform, username, evidenceUrl])
  @@index([platform, intentScore])
  @@index([watchId])
  @@index([leadProfileId])
  @@map("project_signals")
}
```

`@@unique([platform, username, evidenceUrl])` — satu orang bisa punya banyak
bukti; satu bukti cuma sekali.

### 5.3 Penambahan pada `ScrapedLeadProfile`

Kolom baru, semua opsional (nullable) supaya tabel lama tak perlu diubah
semantics-nya:

```prisma
  /// Label peran yang terdeteksi ditemukan saat scraping.
  roleLabel          String?
  /// Watch asal signal ini (bila ada).
  projectSignalId    String?
  /// Kunci pantauan asal.
  watchId            String?
  /// Lokasi yang disebut orang ini.
  locationText       String?
  /// Terakhir kali orang ini terlihat di scraping.
  lastSignalSeenAt   DateTime?
```

Migration: `20261201100000_add_project_watch` — SQL idempoten
(`DO $$ ... EXCEPTION WHEN duplicate_object`) seperti `20261126120000_add_research_sources`.

---

## 6. Deteksi "Sedang Membangun" — Aturan Inti

Ini inti bisnis. Skor harus **membedakan** "sedang membangun" dari
"mau bangun someday" dan dari "jasa bangun rumah".

### 6.1 Frasa evidence (bukan kata umum)

Kata "rumah" atau "bangun" **terlalu umum** — hampir semua orangyang menyimak
Construction-ish membacanya. Yang membedakan adalah **frasa** dan
**penanda keadaan**.

| Kategori | Contoh frasa | Skor |
|---|---|---|
| **Sedang dikerjakan** | "sedang bangun", "t-progress", "progress renovasi", "sudah jadi", "topping up", "pindah ke", "ganti atap", "bongkar" | +40 |
| **Punya rencana konkret** | "budget bangun", "renovasi kamar", "biaya bangun", "mau bangun 2 rumah", "butuh RAB", "luas tanah 120" | +25 |
| **Menentukan tahap** | "sudah pondasi", "sudah ngecor", "sudah pasang atap", "finishing", "pembongkaran", "sudah cat" | +20 |
| **Menyebutkan angka** | "budget 350 juta", "300jt", "2 lantai", "120 m2" | +15 |
| **Menyebutkan lokasi** | "di Sleman", "Kabupaten Bandung", "Nusa Dua" | +10 |
| **Minta bantuan/estimasi** | "biayanya berapa", "rekomendasi mandor", "butuh tukang", "gimana ya" | +15 |
| **Penanda negatif** | "rencana tahun depan", "mungkin someday", "canva", "properti" | −20 |

### 6.2 Peran (role)

| Peran | Penanda | T who'd be |
|---|---|---|
| `PEMILIK_PROYEK` | "rumah saya", "tanah saya", "bangun rumah saya", "renovasi rumah saya" | prioritas 1 |
| `KONTRAKTOR` | "jasa bangun", "borongan", "mandor", "kami terima bangun", "portofolio" | prioritas 1 |
| `MATERIAL` | "harga semen", "jual bata", "distributor", "gudang material", "ready stock" | prioritas 2 |
| `KOMENTATOR` | hanya berkomentar | prioritas 3 |

Peran menentukan **efektivitas** lead: `KONTRAKTOR` bisa jadi rekanan,
`PEMILIK_PROYEK` jadi calon klien, `MATERIAL` jadi pemasok.

### 6.3 Ambang skor

| Skor | Label | Tindakan |
|---|---|---|
| ≥ 60 | `HOT_LEAD` | LANGSUNG jadi prospek, prioritas follow-up |
| 30–59 | `ASKING_INFO` | Jadi prospek, follow-up normal |
| < 30 | `GENERAL_DISCUSSION` | **Hanya** disimpan sebagai signal, tidak jadi prospek |

Aturan: `GENERAL_DISCUSSION` **tidak** pernah membuat baris
`ScrapedLeadProfile` — supaya daftar prospek tidak penuh noise. Ia tetap
disimpan di `ProjectSignal` supaya admin bisa lihat aktivitas construction
yang tidak panas (mis. untuk memUNCUM trend).

### 6.4 Normalisasi & validasi kontak

- Nomor: `normalizeIndonesianPhone` (dari `LeadProfileEnricher`) — sudah
  menyaring angka rupiah. WA dari bio/komentar.
- Email: pola `EMAIL_PATTERN` yang sudah ada.
- **Bio**, bukan caption, adalah sumber kontak utama. Caption berita/iklan
  memuat nomor yang bukan orangnya.

---

## 7. Sumber & Status

### 7.1 Status yang wajib ada

| Status | Arti | Tindakan admin |
|---|---|---|
| `OK` | dapat item | simpan |
| `GAGAL_SUNYI` | 200 tapi 0 item | coba lagi nanti |
| `TIDAK_DIIZINKAN` | **robots.txt melarang** | jangan retry — tampilkan penjelas |
| `TIDAK_TERSEDIA` | login/izin khusus | butuh token resmi |
| `ERROR` | teknis | cek log |

`TIDAK_DIIZINKAN` **wajib** ada — tanpa itu, admin melihat "0 hasil" dan
mengira ada bug.

### 7.2 Matriks sumber

| Sumber | Cara | Status probe | Item |
|---|---|---|---|
| Threads tag | `/tag/<tag>` | ✅ | 20 |
| Threads search | `/search?q=<tag>` | ✅ | 25 |
| IG profil | `/<handle>/` | ✅ | 1 profil |
| IG post + komentar | `/p/<code>/`, `/reel/<code>/` | ✅ | 1 post + N komentar |
| IG tag | `/explore/tags/<tag>` | ❌ 0 post | — |
| Telegram | `t.me/s/<ch>` | ✅ | 5 |
| YouTube | `/@<handle>/videos` | ✅ | 5 |
| RSS | feed | ✅ | 5 |
| Bing News | RSS | ✅ | 11 |
| Mastodon | tag timeline | ✅ | 5 |
| Facebook search | `/search/posts/?q=` | ❌ login wall | — |
| TikTok | `/tag/<tag>` | ❌ JS-only | — |
| Pinterest / Reddit | — | ❌ `Disallow: /` | — |

### 7.3 Sumber yang DITOLAK (dan alasannya)

- **Facebook** — `facebook.com/robots.txt` = `User-agent: * → Disallow: /`.
  Halaman grup publik hanya memberi metadata (`og:`), **tanpa** daftar post
  dan **tanpa** komentar. Menampilkan "Facebook" sebagai sumber aktif
  menghasilkan 0 yang menyesatkan.
  → Hanya lewat **koneksi `FACEBOOK_META`** (Graph API token) — jalur resmi.
- **TikTok** — robots mengizinkan `/tag` & `/discover`, tapi halamannya
  JS-only tanpa `og:` dan tanpa `SIGI_STATE` yang bisa dibaca. Butuh API
  partner resmi.
- **Instagram hashtag discovery** — `POST /api/v1/web/search/topsearch/`
  butuh login. `instagram-private-api` sudah mati (403). Graph API
  (Hashtag Search) butuh token yang repo ini tidak punya.

---

## 8. Integrasi Modul Social Radar yang Ada

Social Radar **tidak** dibongkar. Yang ditambahkan:

1. **`runRadar` gagal total hari ini** karena 0 akun `SocialAutomationAccount`.
   Itu **bug operasional yang harus dibetulkan**: `pickUsableAccount` →
   `null` → pesan "Tidak ada akun Growth Engine yang siap dipakai".
   Perbaikannya: allowlist akun publik (tanpa cookie) sebagai fallback.
2. Jalur scraping Meta di `NetworkInterceptScraper` (GraphQL `doc_id`) —
   **mati**. `doc_id` basi + cookie tak ada. Modul ini harus:
   -/report status `TIDAK_TERSEDIA` bila tak ada cookie, bukan diam, dan
   - jalur publik (Threads/IG) dipakai sebagai **fallback** — yang
     terbukti hidup.

Jadi tabel `SocialAutomationAccount` **tidak** lagi jadi syarat mutlak.
Akun Meta (bila ada) = sumber **tambahan** (lebih banyak hasil), bukan
**syarat**.

---

## 9. API & Antarmuka

### 9.1 Endpoint baru — `/api/project-monitor/*`

| Method | Path | Fungsi |
|---|---|---|
| GET | `/watches` | Daftar pantauan |
| POST | `/watches` | Buat pantauan |
| PATCH | `/watches/:id` | Ubah pantauan |
| DELETE | `/watches/:id` | Hapus pantauan |
| POST | `/watches/:id/run` | Jalankan pantauan sekarang |
| GET | `/signals` | Daftar signal (filter: platform, role, intent, watch) |
| GET | `/signals/:id` | Detail signal |
| POST | `/signals/:id/promote` | Jadikan signal prospek |
| GET | `/sources/status` | Status tiap sumber (probe terakhir) |

Semua di bawah `requireAuth` + `requireRole("ADMIN", "EDITOR")`, dan
`writeLimiter` untuk mutasi — sama seperti `growthEngine.routes.ts`.

### 9.2 Kontrak tipe

```ts
export type ProjectSourceStatus =
  | "OK" | "GAGAL_SUNYI" | "TIDAK_DIIZINKAN" | "TIDAK_TERSEDIA" | "ERROR";

export interface ProjectSourceOutcome {
  label: string;          // "Threads #bangunrumah"
  platform: string;       // "THREADS"
  status: ProjectSourceStatus;
  itemCount: number;
  message?: string;       // wajib saat status != OK
}

export interface ProjectSignalView {
  id: string;
  platform: string;
  username: string;
  displayName: string | null;
  profileUrl: string | null;
  evidenceText: string;
  evidenceChannel: string;
  evidenceUrl: string | null;
  role: ProjectRole;
  intentScore: number;
  intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  locationText: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  leadProfileId: string | null;
  lastSeenAt: string;
}
```

---

## 10. Panel Admin

### 10.1 Lokasi

Tab baru **"Pantau Proyek"** di `/admin/growth-engine`
(`GrowthEngineCenter.tsx`, `TabKey` menambah `"proyek"`).

Alasan: Growth Engine sudah punya Socket.IO room (`growth-engine`) untuk
progres real-time, sudah punya tabel prospek, dan sudah punya tab. Halaman
baru = navigasi, breadcrumb, dan registrasi menu tambahan.

### 10.2 Isi tab

1. **Toolbar** — pilih pantauan, tombol "Jalankan Sekarang", filter
   platform/role/intent.
2. **Panel status sumber** — kartu per sumber: `Threads #bangunrumah ✅ 20`,
   `Facebook ⚠️ Tidak Diizinkan (robots.txt)`. Status kepatuhan **terlihat**.
3. **Tabel signal** — kolom: orang, peran, bukti, skor, lokasi, kontak,
   tombol "Jadikan Prospek".
4. **Panel prospek** — signal yang sudah jadi `ScrapedLeadProfile`.

### 10.3 Progres real-time

Event Socket.IO baru `project-monitor:progress` di room `growth-engine`.
Dipancarkan per tahap: `started` → `source` → `signal_found` → `finished`.

---

## 11. Jadwal Otomatis

Pola `SocialTopicSchedule` yang sudah ada (`socialTopicScheduler.service.ts`):
- `node-cron` dengan `noOverlap: true`.
- Task terdaftar ulang saat backend start (`reloadAllScheduleTasks`).
- `nextRunAt` dihitung server, disimpan agar UI konsisten.
- Zona waktu IANA (`Asia/Jakarta`).

Default: harian **pukul 06:17** —di luar jam rush. Why 17 menit: supaya
beberapa jadwal lain (yang pakai menit 0) tidak menumpuk.

**Rate limit antar sumber**: jeda **≥ 20 detik** antar permintaan ke host
yang sama. IG & Threads sama-sama di belakang Meta — jeda dihitung per
host, bukan per platform.

---

## 12. Retensi & Kebersihan Data

- `ProjectSignal` bisa menumpuk. Jadwal mingguan menghapus signal yang
  `lastSeenAt` > 60 hari **dan** `leadProfileId` null.
- `ScrapedLeadProfile` tak pernah dihapus otomatis (sudah jadi aset CRM).
- `rawPayload` disimpan pada `ProjectSignal`? **Tidak** — tak ada kolom
  raw di tabel ini. Payload mentah sudah ada di `ScrapedSocialTrend.rawPayload`
  untuk jalur radar. Signal fokus pada **orang**, bukan payload.

---

## 13. Pengujian

### 13.1 Unit (Lapis 1 — murni, tanpa jaringan)

| Berkas | Yang diuji |
|---|---|
| `backend/tests/projectMonitor/signals.test.ts` | deteksi frasa, skor, peran, ambang, normalisasi handle, ekstraksi lokasi |
| `backend/tests/projectMonitor/contact.test.ts` | validasi nomor (angka rupiah ditolak), email, bio-vs-caption |
| `backend/tests/projectMonitor/outcome.test.ts` | status wajib terisi, pesan wajib ada saat status ≠ OK |

### 13.2 Integrasi (Lapis 2 — dengan HTTP mock)

`backend/tests/projectMonitor/discovery.test.ts` — fixture HTML Threads/IG
yang **disalin dari probe nyata** (bukan karangan), lalu parser diuji.

### 13.3 Probe (Lapis 3 — jaringan nyata, opsional)

`backend/scripts/probe-project-sources.ts` — menjalankan tiap sumber
sungguhan & mencetak statusnya. Exit code 1 bila ada sumber *aktif* yang
gagal, supaya bisa dipakai sebagai gerbang.

### 13.4 Frontend

`frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx` —
tabel signal + status sumber.

---

## 14. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Meta mengubah markup halaman | Sumber mati mendadak | Status eksplisit + fixture test + probe terjadwal yang mendeteksi |
| Meta militant robot (meminta login) | Sumber mati mendadak | Sumber alternatif (6 sumber open) tetap jalan |
| Instagram hanya dapat profil yang diketahui | Cakupan sempit | Watch menyimpan `instagramHandles`; admin bisa menambah handle |
| Spam signal dari satu akun | Prospek penuh | Skor minimal + dedup `(platform, username)` + filter role `KOMENTATOR` |
| Komentar jadi sumber spam | WA palsu | Nomor harus lolos `normalizeIndonesianPhone`; caption/artikel **tidak** pernah jadi sumber kontak |
| Rate limit Meta | IP diblokir | Jeda ≥20 detik per host + backoff |
| `ScrapedLeadProfile` jadi penuh | Broadcast Rusak | Hanya `HOT_LEAD` & `ASKING_INFO` yang jadi prospek |

---

## 15. Yang Secara Eksplisit **Tidak** Dibuat

- Tidak ada tabel baru untuk prospek — pakai `ScrapedLeadProfile`.
- Tidak ada API key baru, tidak ada langganan berbayar.
- Tidak ada proxy.
- Tidak ada penyembunyian sumber yang gagal — semuanya berstatus.
- Tidak ada perubahan pada perilalu `runRadar` yang sudah ada selain
  fallback jalur publik.

---

## 16. Pemetaan ke Rencana

| Bagian desain | Rencana |
|---|---|
| §6 deteksi sinyal | Task 1 — Fungsi murni deteksi |
| §5 model data | Task 2 — Skema + migrasi |
| §7.2 sumber | Task 3 — Discovery Threads |
| §7.2 sumber | Task 4 — Discovery Instagram |
| §7.2 sumber | Task 5 — Sumber open + status |
| §5.3 persistensi | Task 6 — Persistensi signal → prospek |
| §9 API | Task 7 — Controller + routes + validator |
| §10 panel | Task 8 — UI panel admin |
| §11 jadwal | Task 9 — Scheduler |
| §13 probe | Task 10 — Probe regresi |
