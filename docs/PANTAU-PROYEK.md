# Modul Pantau Proyek Konstruksi

> Panel admin untuk menemukan **orang yang sedang membangun rumah** di media sosial,
> mengklasifikasi intensi & perannya, mengekstrak kontak yang tervalidasi, lalu
> menyimpannya sebagai prospek CRM yang siap ditindaklanjuti.

Spesifikasi desain: `docs/superpowers/specs/2026-12-01-pantau-proyek-konstruksi-design.md`
Rencana implementasi: `docs/superpowers/plans/2026-12-01-pantau-proyek-konstruksi.md`

---

## Daftar Isi

1. [Ringkasan](#ringkasan)
2. [Bedanya dari Social Radar](#bedanya-dari-social-radar)
3. [Arsitektur](#arsitektur)
4. [Sumber yang Dipakai & Statusnya](#sumber-yang-dipakai--statusnya)
5. [Aturan Deteksi "Sedang Membangun"](#aturan-deteksi-sedang-membangun)
6. [Aturan Kontak](#aturan-kontak)
7. [Jadwal Otomatis](#jadwal-otomatis)
8. [Retensi Data](#retensi-data)
9. [Struktur File](#struktur-file)
10. [API Reference](#api-reference)
11. [Panel Admin](#panel-admin)
12. [Pengujian](#pengujian)
13. [Keterbatasan yang Diketahui](#keterbatasan-yang-diketahui)

---

## Ringkasan

Modul ini menjawab satu pertanyaan bisnis: **"Siapa yang sedang punya proyek rumah
di sekitar kita, dan bagaimana cara menghubungi mereka?"**

Alurnya:

```
Kata kunci + akun Instagram dipantau
        ↓
Discovery per sumber (Threads / Instagram / sumber open)
        ↓
Gerbang isProjectSignal — hanya teks yang benar-benar "sedang membangun"
        ↓
Disimpan sebagai ProjectSignal (bukti) + promote ke ScrapedLeadProfile (prospek)
```

Panel admin: **Growth Engine → tab "Pantau Proyek"** (`/admin/growth-engine`).

---

## Bedanya dari Social Radar

Dua modul ini Looks mirip tapi berbeda tujuan. Jangan tertukar.

| | Social Radar | Pantau Proyek |
|---|---|---|
| **Objek** | Tren viral (topik/post) | **Orang** (profil + interaksi) |
| **Pertanyaan** | "Apa yang sedang ramai?" | "Siapa yang sedang membangun?" |
| **Kontak** | Dari konten & caption | **Hanya bio + externalUrl** |
| **Output** | `ScrapedSocialTrend` | `ProjectSignal` + `ScrapedLeadProfile` |
| **Sumber** | Instagram/Threads/Facebook (login) | Threads/Instagram publik + 6 sumber open |
| **Panel** | `/admin/social-media` | Growth Engine → tab "Pantau Proyek" |

Social Radar menilai kemiripan dengan pola lead umum. Pantau Proyek menilai
"apakah orang ini benar sedang mengerjakan proyek".

---

## Arsitektur

Tiga lapis yang dipisah tegas.

| Lapis | Berkas | Tanggung jawab |
|---|---|---|
| **Deteksi** | `backend/src/services/projectMonitor/signals.ts` | Murni tanpa I/O — frasa evidence, skor intensi, peran, normalisasi handle, ekstraksi lokasi. Semua aturan bisa diuji tanpa jaringan. |
| **Pengambilan** | `backend/src/services/projectMonitor/discovery/` | Satu berkas per sumber, masing-masing mengembalikan `ProjectSourceOutcome` yang **wajib** punya status. Sumber yang dilarang robots.txt tampil eksplisit. |
| **Persistensi** | `backend/src/services/projectMonitor/service.ts` | Menyimpan signal ke `ProjectSignal` & promote ke `ScrapedLeadProfile`. |

Berkas pendukung:

| Berkas | Isi |
|---|---|
| `types.ts` | Tipe bersama (`ProjectSourceStatus`, `ProjectRole`, `RawDiscoveryItem`, dst). |
| `contact.ts` | Ekstraksi & validasi kontak dari bio/externalUrl. |
| `hostThrottle.ts` | Gerbang jeda ≥20 detik per **pemilik host** (Meta). |
| `scheduler.ts` | Cron harian via `node-cron`, `noOverlap: true`. |
| `retention.service.ts` | Pembersihan signal lama. |
| `sourceStatus.ts` | Menyatukan outcome run terakhir + sumber yang diblokir untuk panel "Status Sumber". |

---

## Sumber yang Dipakai & Statusnya

Sumber yang DITOLAK **tidak disembunyikan** — statusnya tampil eksplisit di panel,
supaya admin tak salah mengira "0 hasil" berarti bug.

### Sumber aktif

| Sumber | Cara ambil | Status |
|---|---|---|
| **Threads** | Halaman tag `/tag/<tag>` + pencarian `/search?q=<tag>`, lalu detail post (caption) & halaman post (komentar). | ✅ Normal |
| **Instagram** | Halaman profil publik (bio + `meta[description]`) & halaman post (komentar). Hanya handle yang diketahui. | ✅ Normal |
| **Bing News** | Pencarian berita. | ✅ Normal |
| **Mastodon (tag)** | Tag RSS/Atom. | ✅ Normal |
| **Telegram (channel)** | Preview channel publik. | ✅ Normal |
| **YouTube (channel)** | Feed channel. | ✅ Normal |
| **RSS Feed** | Feed RSS konstruksi. | ✅ Normal |

### Sumber yang ditolak (robots.txt)

| Sumber | Status | Alasan |
|---|---|---|
| Facebook (pencarian & grup) | **Tidak Diizinkan** | `robots.txt facebook.com` = `User-agent: * → Disallow: /`. Halaman grup publik hanya memberi metadata `og:`, tanpa daftar post & tanpa komentar. Butuh token Graph API resmi (koneksi `FACEBOOK_META`) yang belum ada di repo. |
| Pinterest | **Tidak Diizinkan** | `robots.txt pinterest.com` = `User-agent: * → Disallow: /`. |
| Reddit | **Tidak Diizinkan** | `robots.txt reddit.com` = `User-agent: * → Disallow: /`. Endpoint JSON & RSS membalas 403/429. |
| TikTok (tag) | **Belum Tersedia** | `robots.txt` mengizinkan `/tag`, tapi halamannya dimuat lewat JS tanpa `og:` yang bisa dibaca. Butuh TikTok API partner resmi. |
| Instagram (pencarian hashtag) | **Belum Tersedia** | Butuh Instagram Graph API (Hashtag Search). Halaman `/explore/tags/<tag>` publik mengembalikan 0 post. Discovery IG berjalan lewat handle yang diketahui. |

---

## Aturan Deteksi "Sedang Membangun"

Fungsi `isProjectSignal(text)` adalah **gerbang**. Teks yang tak lolos gerbang
tidak disimpan sama sekali — bukan disimpan lalu diabaikan.

Syaratnya: ada salah satu dari

- frasa **sedang dikerjakan** (`sedang bangun`, `progress`, `sudah pondasi`, `ganti atap`, …),
- frasa **rencana konkret** (`budget renovasi`, `luas tanah`, `butuh rab`, …),
- frasa **minta bantuan** (`biayanya berapa`, `butuh tukang`, `estimasi biaya`, …).

Frasa umum seperti `"bangun rumah"` **tidak** jadi penanda gerbang — kalau iya,
setiap berita konstruksi akan jadi prospek. Frasa umum hanya menaikkan skor.

### Peran

| Peran | Pemicu |
|---|---|
| `PEMILIK_PROYEK` | `rumah saya`, `tanah saya`, `rumah nenek`, … |
| `KONTRAKTOR` | `jasa bangun`, `borongan`, `mandor`, `portofolio`, … |
| `MATERIAL` | `harga semen`, `distributor`, `gudang material`, `ready stok`, … |
| `KOMENTATOR` | Default (tak ada penanda peran lain). |

### Skor & ambang

Ambang:

| Skor | Label | Arti | Jadi prospek? |
|---|---|---|---|
| `≥ 60` | `HOT_LEAD` | Sedang dikerjakan / sangat serius | ✅ Ya |
| `30–59` | `ASKING_INFO` | Ada rencana konkret, minta estimasi | ✅ Ya |
| `< 30` | `GENERAL_DISCUSSION` | Sekadar diskusi | ❌ **Tidak** — hanya `ProjectSignal` |

Skor `GENERAL_DISCUSSION` **tetap disimpan** sebagai `ProjectSignal` supaya admin
bisa melihat aktivitas konstruksi yang tidak panas.

Bobot kategori dihitung **maksimal satu kali per kategori** — berapa pun frasa
dari kategori itu yang cocok, skor kategori tetap satu kali. Frasa yang cocok
tetap dikumpulkan ke `matchedPhrases` (disimpan di kolom `notes`) supaya bisa diaudit.

---

## Aturan Kontak

> **Kontak HANYA diekstrak dari bio profil + `externalUrl`.**

Isi caption, isi artikel, dan isi komentar **tidak pernah** dipindai. Nomor
di sana sering milik redaksi atau nomor tukang — bukan orangnya. Aturan ini
mengikat seluruh modul.

Nomor dinormalisasi ke format kanonik `628xxxxxxxxxx` lewat
`normalizeIndonesianPhone` (bukan `cleanPhone`) — supaya angka rupiah
(`budget 350 juta`) tak pernah tertangkap sebagai nomor telepon.

---

## Jadwal Otomatis

Pola `SocialTopicSchedule` yang sudah ada:

- `node-cron` dengan `noOverlap: true`.
- Task terdaftar ulang saat backend start (`reloadAllProjectWatchTasks`).
- `nextRunAt` dihitung server, disimpan agar UI konsisten.
- Zona waktu IANA (`Asia/Jakarta`).

Default: harian **pukul 06:17** — di luar jam rush. Minute 17 dipilih supaya
tidak menumpuk dengan jadwal lain yang memakai minute 0.

Task juga didaftarkan/lepas **langsung** saat admin membuat, mengubah, atau
menghapus pantauan — tanpa restart backend.

### Rate limit Meta

Jeda **≥ 20 detik** antar permintaan ke host yang sama. Threads & Instagram
sama-sama di belakang Meta, jadi jeda dihitung per **pemilik host**
(`threads.net` & `instagram.com` → satu pemilik "meta"), bukan per domain.

Jeda diterapkan di lapis **discovery** (`hostThrottle.ts`), bukan di scheduler —
supaya pemanggilan manual dari panel juga aman.

Knob operasional: `PROJECT_MONITOR_MIN_HOST_INTERVAL_MS` (milidetik, default
`20000`). Isi `0` untuk mematikan jeda (hanya untuk test).

---

## Retensi Data

`ProjectSignal` menumpuk tiap hari (satu baris per orang per URL bukti).

| Aturan | Kenapa |
|---|---|
| Signal dengan `lastSeenAt` > **60 hari** DAN `leadProfileId` null → **dihapus** | Sudah basi & tak jadi aset. |
| Signal yang **sudah jadi prospek** → **tidak dihapus** | Itu aset CRM. |
| `ScrapedLeadProfile` → **tidak pernah** dihapus otomatis | Sudah jadi aset CRM. |

Pembersihan berjalan setelah tiap siklus pantauan — termasuk pemanggilan manual.

---

## Struktur File

### Backend

```
backend/src/services/projectMonitor/
├── types.ts              Tipe bersama
├── signals.ts            Deteksi murni (tanpa I/O)
├── contact.ts            Ekstraksi & validasi kontak
├── service.ts            Persistensi signal + promosi prospek
├── scheduler.ts          Cron harian
├── retention.service.ts  Pembersihan signal lama
└── discovery/
    ├── index.ts          Orkestrator (collectSourceOutcomes)
    ├── outcome.ts        Helper kontrak status/message
    ├── threads.ts        Discovery Threads
    ├── instagram.ts      Discovery Instagram
    ├── openSources.ts    Jaring pengaman (reuse socialResearch/fetchers)
    ├── blocked.ts        Sumber yang ditolak robots.txt
    └── hostThrottle.ts   Gerbang jeda per pemilik host

backend/src/controllers/projectMonitor.controller.ts
backend/src/routes/projectMonitor.routes.ts
backend/src/validators/projectMonitor.validator.ts
backend/scripts/probe-project-sources.ts
backend/tests/projectMonitor/*.test.ts
```

### Frontend

```
frontend-next/src/lib/projectMonitorResources.ts   Tipe murni + label
frontend-next/src/lib/projectMonitorApi.ts          Server-only client
frontend-next/src/lib/projectMonitorClient.ts       Browser client
frontend-next/src/app/admin/(dashboard)/growth-engine/
├── components/ProjectWatchPanel.tsx      Panel "Pantau Proyek"
└── components/ProjectWatchPanel.test.tsx
```

---

## API Reference

Semua endpoint di bawah `/api/project-monitor`.

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/watches` | Daftar pantauan. |
| `POST` | `/watches` | Buat pantauan (+ daftarkan jadwal cron). |
| `PATCH` | `/watches/:id` | Ubah pantauan (+ daftar ulang jadwal). |
| `DELETE` | `/watches/:id` | Hapus pantauan (+ lepas jadwal). |
| `POST` | `/watches/:id/run` | Jalankan satu siklus pantauan sekarang. |
| `GET` | `/signals` | Daftar signal (filter: `platform`, `role`, `intentLabel`, `limit`, `offset`). |
| `POST` | `/signals/:id/promote` | Jadikan signal prospek (`ScrapedLeadProfile`). |
| `GET` | `/sources/status` | Status tiap sumber — aktif **dan** yang ditolak robots.txt. |

Bentuk respons `POST /watches/:id/run`:

```json
{
  "success": true,
  "data": {
    "signals": 2,
    "leads": 1,
    "persist": {
      "signalCreated": 2, "signalUpdated": 0,
      "leadCreated": 1, "leadUpdated": 0, "skipped": 14
    },
    "outcomes": [ /* ProjectSourceOutcome[] */ ]
  }
}
```

---

## Panel Admin

**Growth Engine → tab "Pantau Proyek"**.

Tiga bagian:

1. **Status Sumber** — kartu per sumber, **aktif maupun yang ditolak**.
   Sumber aktif menampilkan status & jumlah item dari run terakhir
   (mis. `Threads #bangunrumah ✅ 1`). Sumber yang ditolak menampilkan
   alasannya (`robots.txt`), bukan disembunyikan sebagai "0 item".
   Sumber aktif yang belum pernah dijalankan tampil sebagai
   `BELUM_DIJALANKAN` — dibedakan dari "Gagal" supaya admin tak
   mencari masalah yang tak ada.
2. **Pantauan** — daftar konfigurasi + tombol **Jalankan** & hapus.
3. **Orang yang Sedang Membangun** — tabel signal: orang, peran, bukti (kanal +
   kutipan), skor, lokasi, kontak, tombol **Jadikan Prospek**.

Progres siklus pantauan dipancarkan real-time lewat Socket.IO
(event `growth-engine:progress` dengan `phase` `project-watch-started` /
`project-watch-finished`) — panel tak perlu reload manual.

---

## Pengujian

| Perintah | Yang Membuktikan |
|---|---|
| `cd backend && npx vitest run tests/projectMonitor` | Semua aturan deteksi, parsing, persistensi, kontrak status, scheduler, jeda, retensi benar. |
| `cd backend && npx tsc -p tsconfig.json --noEmit` | Tak ada error TypeScript. |
| `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"` | Sumber **sungguhan** masih hidup & menemukan orang nyata. Exit 1 bila sumber aktif gagal. |
| `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx"` | Panel admin benar. |
| `cd frontend-next && npm run lint` | Frontend bersih. |
| `cd frontend-next && npm run build` | Panel admin terbangun. |

> Probe adalah satu-satunya cara mengetahui Meta mengubah markup. Kalau probe
> gagal, fitur **belum** selesai.

---

## Keterbatasan yang Diketahui

- **Tanpa Facebook.** Bukan kelalaian — `robots.txt` Meta melarang, dan jalur
  resmi butuh token yang belum ada. Kalau token Graph API ditambahkan nanti,
  tambahkan `discoverFacebook` di `discovery/` dengan outcome `OK`.
- **Tanpa discovery hashtag IG.** Instagram hanya bisa lewat handle yang
  diketahui. Ini batas nyata IG, bukan kelalaian implementasi.
- **Cakupan Threads terbatas** pada halaman tag & pencarian publik. Thread yang
  tak muncul di sana tak akan ditemukan.
- **Kontak hanya dari bio.** Aturan ini yang membuat daftar prospek tak penuh
  nomor redaksi. Jangan longgarkan tanpa alasan.
- **Satu platform.** Modul ini fokus pada "orang yang sedang membangun", bukan
  monitoring comprehensive. Modul Social Radar & Riset Topik tetap utuh.
