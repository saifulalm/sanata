# Riset Topik Konstruksi Multi-Sumber — Dokumen Desain

**Tanggal:** 2026-11-26
**Status:** menunggu persetujuan
**Produk:** Sanata Construction System (Next.js 16 + Express + Prisma + PostgreSQL)

---

## 1. Intent dan Latar Belakang

Admin Sanata perlu memantau **topik & postingan orang-orang di media sosial dan web
yang membahas pembangunan rumah / konstruksi**, untuk:

- menemukan tren passar (biaya bangun, RAB, renovasi, material),
- menemukan calon klien yang sedang Palestinians membangun rumah,
- mengisi bahan konten (artikel, caption, kampanye).

Sistem **sudah punya** modul Riset Topik (`/admin/social-topics`) dengan 3 sumber
keyword-searchable (Instagram hashtag, Threads hashtag, Google News RSS) plus
Facebook & Web-URL, dan modul Social Radar (`/admin/growth-engine`) untuk
trending + lead enrichment di Threads/FB/IG.

**Kekurangan yang ditemukan lewat probe nyata (17 sumber diuji, bukan asumsi):**

| Sumber | Status probe | Catatan |
|---|---|---|
| Google News RSS | ⚠️ 200, 100 item — **tapi robots `Disallow: /`** | kode lama memakainya tanpa cek robots |
| Instagram/Threads hashtag | ⚠️ 200 tapi CSR | jalur Puppeteer sudah ada |
| **Bing News RSS** | ✅ 200, 10–11 item | belum dipakai — `bing.com/news` TIDAK ada di Disallow `UA: *` |
| **Mastodon tag timeline** | ✅ 200, 5–10 status | `api/v1/timelines/tag/{tag}` diizinkan robots |
| **YouTube halaman channel** | ✅ 200, 21–30 video | `/results` **DILARANG** robots; `/@handle/videos` diizinkan |
| **RSS feed situs konstruksi ID** | ✅ 200, 5–50 item | `bangunrumah.com/feed`, `griyaonline.com/sitemap.rss`, `99.co/blog/feed` |
| **Telegram `t.me/s/<ch>`** | ⚠️ 200, tapi 0 pesan untuk channel yang salah/noneksisten | butuh daftar channel valid; channel terverifikasi: `sudutsipil` (19 pesan), `komunitask3id` (19), `rumahsimple` (6), `zamilconsultingcenter` (17) |
| Reddit (json & rss) | ❌ 403/429 | `robots.txt` = `Disallow: /` |
| DuckDuckGo lite / Startpage / RSSHub | ❌ SSL fail / Anubis challenge / 403 | tidak layak |
| Piped / Invidious | ❌ 403 / 401 | tidak layak |
| TikTok, X, Pinterest | ❌ butuh API key / login | di luar cakupan |

Tujuan dokumen ini: **rancangan** fitur riset topik konstruksi yang menambah
4 sumber open tersebut, memperkuat Telegram, dan membuat pencarian relevan
khusus konstruksi.

---

## 2. Tujuan, Non-Tujuan, Anti-Tujuan

### Tujuan
1. Satu endpoint riset yang memanggil banyak sumber open sekaligus dan
   **mengembalikan status per sumber** (bukan array kosong diam-diam).
2. Empat sumber baru: Bing News RSS, Mastodon tag, YouTube channel, RSS feed
   situs konstruksi; plus Telegram channel terkonfigurasi.
3. **Ekspansi keyword tematik**: "bangun rumah" otomatis jadi 8+ variasi
   ("biaya bangun rumah", "RAB bangunan", "renovasi rumah", ...).
4. **Filter relevansi konstruksi**: hasil yang tak mengandung istilah
   konstruksi dibuang (anti-noise).
5. Admin bisa mendaftarkan/kelola sumber (channel Telegram, feed RSS, channel
   YouTube, tag Mastodon) lewat panel.
6. Status sumber terlihat di UI: OK / GAGAL_SUNYI / DIBLOKIR_ROBOTS / TIDAK_DITEMUKAN / ERROR.
7. Jadwal scraping otomatis yang sudah ada bisa memakai sumber baru.

### Non-Tujuan
- Tidak scrape media yang butuh login/API berbayar (TikTok, X, LinkedIn, Pinterest).
- Tidak relaxed robots.txt (lihat §5).
- Tidakrewrite modul Social Radar / Growth Engine.
- Tidak scrap harga material (itu modul `referensi-harga`, terpisah).

### Anti-Tujuan
- **Tidak** menambah dependency skraper pihak ketiga berbayar (Apify, ScraperAPI, proxy residensial).
- **Tidak** menyajikan 0 hasil tanpa penjelasan — sumber yang sunyi harus berstatus eksplisit.

---

## 3. Kendala

| Kendala | Nilai |
|---|---|
| Stack | Node 18+/Express/Prisma 5/PostgreSQL 18, React 19 + Next.js 16 |
| Bahasa | TypeScript strict, ES Modules + async/await, komentar Bahasa Indonesia |
| Modul | CommonJS di backend (`import.meta` tidak valid; pakai `__dirname`) |
| Test | Vitest 4.1.12 ter-hoist di root `node_modules` (backend belum punya config test) |
| Deps scraper | `axios`, `cheerio` 1.2.0, `rss-parser` 3.13.0, `puppeteer` 25.8.0, `robots-parser` 3.0.1 |
| SSRF | WAJIB `assertSafeUrl()` dari `backend/src/utils/ssrf.ts` sebelum request |
| Rate limit | jeda antar sumber; sumber yang kena blokir jeda ≥120 detik |
| UI | dark theme (charcoal-800/900 + desert-400), komponen di `@/components/admin/ui` |
| Route | route statis/prefix **wajib** didaftarkan di atas route ber-parameter |

---

## 4. Pendekatan yang Dipertimbangkan

| Pendekatan | Trade-off | Status |
|---|---|---|
| **A. Modul riset tersendiri di bawah `/admin/social-topics/konstruksi`** — service baru `socialResearch/`, model DB `ResearchSource`, enum `SocialTopicSource` diperluas | Modul baru terisolasi, tidak mengganggu flow `searchTopics` lama; tapi menyentuh enum + migrasi | **DIPILIH** |
| B. Perluas `socialTopic.service.ts` langsung dengan 5 fetcher baru di file yang sama (672 baris → ~1200) | Lebih sedikit file, tapi satu file jadi responsibilities ambigu dan sulit dites terpisah | Ditolak |
| C. Pakai aggregator pihak ketiga (RSSHub, Apify) untuk semua sumber | Cepat, tapi butuh instance milik sendiri / API key berbayar, dan availability di luar kendali | Ditolak |

---

## 5. Keputusan yang Ambil (keputusan builder / sesi)

### 5.1 Sumber & mekanisme

Pengecekan robots.txt dilakukan dengan pustaka `robots-parser` (v3.0.1) memakai
UA bot `SanataResearchBot/1.0`. Hasil `robots-parser` terhadap URL target
(diuji langsung, bukan asumsi):

| Sumber | Mekanisme | Perlu browser? | `robots-parser` |
|---|---|---|---|
| `BING_NEWS` | HTTP GET RSS `bing.com/news/search?q=..&format=RSS` | TIDAK | **allowed** |
| `MASTODON` | HTTP GET JSON `mastodon.social/api/v1/timelines/tag/{tag}` | TIDAK | **allowed** |
| `YOUTUBE` | HTTP GET HTML `youtube.com/@{handle}/videos` → parse `ytInitialData` | TIDAK | **allowed** untuk `/@handle/videos`; **ditolak** untuk `/results` → pencarian YouTube **tidak** dipakai |
| `RSS_FEED` | HTTP GET feed XML/JSON → parse item | TIDAK | **allowed** untuk feed yang diuji |
| `TELEGRAM` | HTTP GET HTML `t.me/s/{channel}` → parse `tgme_widget_message_text` | TIDAK | **allowed** (`t.me/robots.txt` = 404 ⇒ tanpa aturan ⇒ allowed) |
| `GOOGLE_NEWS` (kode lama) | `news.google.com/rss/search` | TIDAK | **ditolak** (`Disallow: /`) |

Konsekuensi `GOOGLE_NEWS`: kode lama (`fetchGoogleNewsTopics`) melanggar
robots.txt. Modul riset baru **tidak** memakai Google News; sumber berita
digantikan **Bing News RSS** yang diizinkan. Modul lama `searchTopics` tidak
diubah agar flow yang sudah berjalan tidak terganggu — isu ini dicatat di
§6 untuk keputusan terpisah.

Detail teknis YouTube (hasil probe):
- butuh cookie `CONSENT=YES+cb.20210328-17-p0.en+FX+119; SOCS=CAI` agar
  `ytInitialData` berisi daftar video; tanpa cookie → 0 videoId.
- struktur video ada di `lockupViewModel` (bukan `videoRenderer` lagi):
  `contentId` = videoId, `metadata.lockupMetadataViewModel.title.content` = judul,
  `metadata.lockupMetadataViewModel.metadata.contentMetadataViewModel.metadataRows[0].metadataParts[]`
  berisi jumlah tayangan dan usia (mis. "1 thn lalu").
- 30 video per channel pada probe; jumlah bisa naik >100 untuk channel besar.

Telegram: channel dengan 0 pesan (tidak ada / nama salah) tetap HTTP 200 →
harus dibedakan sebagai `TIDAK_DITEMUKAN`, bukan `OK`. Channel terverifikasi
punya pesan: `sudutsipil` (19), `komunitask3id` (19), `zamilconsultingcenter` (17),
`rumahsimple` (6).

Instagram/Threads **tetap** memakai jalur Puppeteer yang sudah ada (di luar
cakupan perubahan; tetap bisa dipilih lewat `searchTopics` lama).

### 5.2 Sumber terkonfigurasi (ResearchSource)

Model DB baru agar admin bisa menambah channel/feed tanpa deploy:

```prisma
enum ResearchSourceKind { TELEGRAM_CHANNEL  RSS_FEED  YOUTUBE_CHANNEL  MASTODON_TAG }
model ResearchSource {
  id, kind, name, identifier, tags?, isEnabled,
  lastRunAt?, lastStatus?, lastItemCount?, lastMessage?, createdAt, updatedAt
  @@unique([kind, identifier])
}
```

`identifier` = `@username` Telegram / URL feed / `@handle` YouTube / nama tag Mastodon.

Seed default (sudah diverifikasi hidup saat probe):
- Telegram: `sudutsipil`, `komunitask3id`, `rumahsimple`, `zamilconsultingcenter`
- RSS: `https://www.bangunrumah.com/feed/`, `https://griyaonline.com/sitemap.rss`, `https://www.99.co/blog/feed/`
- YouTube: `@didiksubi`, `@sudutsipil`, `@rizkiabadi`, `@NdesoHouse`, `@arsigriya`
- Mastodon: `bangunrumah`, `konstruksi`, `arsitektur`

### 5.3 Ekspansi keyword tematik

Dictionary tema → variasi frasa. Contoh tema `bangun rumah`:
`biaya bangun rumah`, `anggaran bangun rumah`, `biaya pembangunan rumah`,
`RAB bangunan`, `renovasi rumah`, `bangun rumah 2 lantai`,
`biaya renovasi rumah`, `anggaran pembangunan rumah`.

Tiap variasi dicari per sumber, hasil digabung, dedup by URL.

### 5.4 Filter relevansi konstruksi

Topik dibuang bila judul+deskripsi tak mengandung salah satu istilah
konstruksi (bangun, rumah, konstruksi, renovasi, RAB, pagar, plafon, listrik,
plumbing, bata, semen, tukang, borongan,.material bangunan, dsb).

### 5.5 Status per sumber

`OK` (ada item) · `GAGAL_SUNYI` (200 tapi 0 item) · `DIBLOKIR_ROBOTS` ·
`TIDAK_DITEMUKAN` (channel/handle tidak ada) · `ERROR` (lain-lain).
Status disimpan di `ResearchSource.lastStatus` saat probe/jalur manual.

### 5.6 API

Base: `/api/social-topics/research/*` (JWT + role ADMIN/EDITOR).
Semua route `research/*` didaftarkan **di atas** `DELETE /:id` yang sudah ada.

| Method | Path | Fungsi |
|---|---|---|
| GET | `/research/sources` | daftar ResearchSource + status terakhir |
| POST | `/research/sources` | tambah sumber |
| PUT | `/research/sources/:id` | ubah sumber |
| DELETE | `/research/sources/:id` | hapus sumber |
| POST | `/research/sources/:id/probe` | uji 1 sumber, simpan status |
| POST | `/research/search` | riset multi-sumber (keyword + ekspansi) |

### 5.7 UI

Halaman baru: `/admin/social-topics/konstruksi` (sub-tab "Riset Konstruksi"),
berisi: form riset (keyword, checkbox sumber, opsi ekspansi), panel hasil +
status per sumber, panel pengelolaan sumber (CRUD).

---

## 6. Yang Tersisa untuk Builder

- Penentuan isi detail kamus keyword (implementer memakai kamus awal di plan
  dan boleh menambah).
- Penyesuaian tampilan panel mengikuti primitive `Panel`, `Badge`, `btn`,
  `inputClass`, `selectClass` yang sudah ada.
- Bila sebuah sumber mati saat implementasi → tandai `TIDAK_DITEMUKAN`/`ERROR`
  di status, jangan hapus diam-diam.
