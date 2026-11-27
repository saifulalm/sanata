# Riset Topik Konstruksi Multi-Sumber Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah satu modul riset topik konstruksi di panel admin Sanata yang mencari topik/unggahan orang-orang tentang pembangunan rumah dari 5 sumber media open (Bing News RSS, YouTube channel, Telegram channel, Mastodon tag, RSS feed situs konstruksi), dengan ekspansi keyword tematik, filter relevansi konstruksi, dan status per sumber yang transparan.

**Architecture:** Modul baru terisolasi di `backend/src/services/socialResearch/` — tidak menyentuh `socialTopic.service.ts` (modul lama) maupun Social Radar/Growth Engine. Fetcher per sumber (HTTP murni, tanpa browser) mengembalikan `ResearchItem[]` + status; orkestrator menggabungkan keyword ekspansi, memfilter relevansi konstruksi, dan mengembalikan `ResearchResult` berisi `items` + `sources` (status per sumber). Sumber yang bisa dikonfigurasi admin (channel Telegram, feed RSS, channel YouTube, tag Mastodon) disimpan di tabel baru `ResearchSource`; sumber built-in (Bing News, Mastodon tag) ada di kode. Frontend menambah sub-tab baru di `/admin/social-topics/konstruksi`.

**Tech Stack:** Node 18+/Express 4/Prisma 5.22/PostgreSQL 18, TypeScript strict (backend CommonJS), React 19 + Next.js 16 (App Router), Vitest 4.1.12 (backend), `robots-parser` 3.0.1, `cheerio` 1.2.0, `axios`, `rss-parser` 3.13.0.

**Spec:** `docs/superpowers/specs/2026-11-26-riset-topik-konstruksi-design.md`

---

## Global Constraints

- Bahasa: TypeScript strict; backend CommonJS (`import.meta` **tidak** boleh dipakai di `backend/src` — pakai `__dirname`); ES Modules + `async/await`; **semua komentar dan penjelasan logika berbahasa Indonesia**.
- Sumber WAJIB dipatuhi `robots.txt` memakai `robots-parser` dengan UA bot `SanataResearchBot/1.0`. Path yang dilarang **tidak** boleh diakses; sumber yang terlarang dilaporkan dengan status `DIBLOKIR_ROBOTS`, bukan error.
- Setiap request HTTP keluar WAJIB melewati `assertSafeUrl()` dari `backend/src/utils/ssrf.ts` sebelum request (kecuali URL yang dibangun sendiri di kode, yang tetap harus lewat guard yang sama).
- URL yang berasal dari user (RSS feed, domain YouTube, tag Mastodon) WAJIB divalidasi: skema http/https, host tidak boleh IP privat (helper `isBlockedIp` sudah ada).
- Tidak menambah dependency berbayar; tidak memakai proxy residensial; tidak memakai aggregator pihak ketiga (RSSHub/Apify).
- Sumber yang menghasilkan 0 item **tidak** boleh dilaporkan sebagai sukses; ia harus berstatus `GAGAL_SUNYI` atau `TIDAK_DITEMUKAN`.
- Modul lama (`socialTopic.service.ts`, `socialTopicScheduler.service.ts`, `socialTopic.routes.ts` yang ada) **tidak boleh** diubah perilakunya oleh plan ini, kecuali penambahan route baru di file route yang sama.
- Enum `SocialTopicSource` dan tabel `SocialTopic` **tidak** berubah; modul baru memakai tabel `ResearchSource` sendiri dan hasil riset **tidak** disimpan ke `SocialTopic` (hanya ditampilkan + di-cache di memori).
- Route baru yang berawalan `/research` harus didaftarkan **di atas** route `DELETE /:id` yang sudah ada di `backend/src/routes/socialTopic.routes.ts`.
- UI mengikuti tema gelap yang sudah ada: `charcoal-800/900`, aksen `desert-400`; primitive dari `@/components/admin/ui` (`PageHeader`, `Panel`, `Badge`, `btn`, `inputClass`, `selectClass`, `EmptyState`, `TableWrap`, `Th`, `Td`, `Tr`).
- Server Component **wajib** memakai `@/lib/socialTopicApi` (server-only); Client Component memakai `@/lib/socialTopicClient`. `adminApi.client` membaca `document.cookie` → tidak boleh dipakai di server.
- Semua endpoint baru dilindungi `requireAuth` + `requireRole("ADMIN", "EDITOR")`; endpoint tulis memakai `writeLimiter`.
- Error handling: `ApiError` untuk kesalahan validasi; error per sumber **tidak** boleh menggagalkan seluruh pencarian (dikembalikan sebagai array `errors`).
- Komentar & pesan UI dalam Bahasa Indonesia.

## Review Focus

Lima kelas input/kondisi yang paling mungkin menggigit pengguna nyata, dan yang harus diuji:

1. **Sumber mati / berubah** — channel Telegram dihapus, feed RSS mengembalikan 404, tag Mastodon kosong. Yang diharapkan: status eksplisit (`TIDAK_DITEMUKAN` / `GAGAL_SUNYI` / `ERROR`) di respons, halaman admin tetap tampil, dan **sumber lain tetap mengembalikan hasil**.
2. **robots.txt melarang path** — YouTube `/results` dan Reddit forbidden. Yang diharapkan: request tidak pernah terjadi ke path terlarang, dan sumber ditandai `DIBLOKIR_ROBOTS`.
3. **Kata kunci hasil ekspansi terlalu generik** — "rumah" bisa menghasilkan berita;/produk tak relevan. Yang diharapkan: hasil yang tak mengandung istilah konstruksi dibuang (filter relevansi), dan skor relevansi naik menurut kecocokan frasa.
4. **Duplikasi** — 8 variasi keyword menanyakan hal yang sama ke sumber yang sama, sehingga URL sama muncul berkali-kali. Yang diharapkan: satu URL = satu item di respons.
5. **Timeout / host lambat** — satu sumber menggantung. Yang diharapkan: pencarian selesai dalam batas waktu dan sumber lambat berstatus `ERROR` tanpa menggagalkan sumber lain.

---

## Struktur File

### Backend — baru

| File | Tanggung jawab |
|---|---|
| `backend/src/services/socialResearch/types.ts` | Semua tipe & enum status bersama (tanpa logika). |
| `backend/src/services/socialResearch/robots.ts` | Pengecek robots.txt (`robots-parser`) + cache per host. |
| `backend/src/services/socialResearch/http.ts` | Helper HTTP: UA bot, timeout, `assertSafeUrl`, ambil teks/JSON, error ternormalisasi. |
| `backend/src/services/socialResearch/keywords.ts` | Kamus tema + ekspansi keyword + filter relevansi konstruksi. |
| `backend/src/services/socialResearch/fetchers/bingNews.ts` | Fetch + parse Bing News RSS. |
| `backend/src/services/socialResearch/fetchers/telegram.ts` | Fetch + parse halaman channel Telegram. |
| `backend/src/services/socialResearch/fetchers/youtube.ts` | Fetch + parse halaman channel YouTube (`ytInitialData`). |
| `backend/src/services/socialResearch/fetchers/mastodon.ts` | Fetch + parse timeline tag Mastodon. |
| `backend/src/services/socialResearch/fetchers/rssFeed.ts` | Fetch + parse feed RSS/Atom generik. |
| `backend/src/services/socialResearch/fetchers/index.ts` | Registrasi fetcher per jenis sumber. |
| `backend/src/services/socialResearch/research.service.ts` | Orkestrasi: ekspansi → parallel fetch → dedup → filter → status. |
| `backend/src/services/socialResearch/source.service.ts` | CRUD `ResearchSource` + probe satu sumber + update status. |
| `backend/src/controllers/socialResearch.controller.ts` | Handler HTTP untuk `/api/social-topics/research/*`. |
| `backend/src/validators/socialResearch.validator.ts` | Skema zod untuk endpoint baru. |
| `backend/prisma/migrations/20261126120000_add_research_sources/migration.sql` | Tabel `ResearchSource` + enum `ResearchSourceKind` + enum `ResearchSourceStatus`. |
| `backend/scripts/verify-research-sources.ts` | Skrip probe semua sumber: cetak status + jumlah item, tidak menulis ke DB. |
| `backend/vitest.config.mts` | Harness test backend (Vitest) — belum ada sebelumnya. |

### Backend — dimodifikasi

| File | Perubahan |
|---|---|
| `backend/prisma/schema.prisma` | Tambah `ResearchSource`, `ResearchSourceKind`, `ResearchSourceStatus`. |
| `backend/src/routes/socialTopic.routes.ts` | Tambah blok route `/research/*` **di atas** `DELETE /:id`. |
| `backend/package.json` | Tambah dependency `robots-parser@^3.0.1` + script `test`. |

### Frontend — baru

| File | Tanggung jawab |
|---|---|
| `frontend-next/src/lib/socialResearchResources.ts` | Tipe frontend + builder query (server & client aman). |
| `frontend-next/src/lib/socialResearchClient.ts` | Client Component API client (`adminApi.client`). |
| `frontend-next/src/lib/socialResearchApi.ts` | Server-side API client (`adminApi`, `server-only`). |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/page.tsx` | Halaman Server Component. |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx` | Form riset (keyword, sumber, opsi ekspansi). |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchResults.tsx` | Tabel hasil + panel status per sumber. |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSourceManager.tsx` | CRUD sumber terkonfigurasi + tombol probe. |

### Frontend — dimodifikasi

| File | Perubahan |
|---|---|
| `frontend-next/src/app/admin/(dashboard)/social-topics/page.tsx` | Tambah sub-tab navigasi ke `/admin/social-topics/konstruksi`. |

---

## Peta Tipe Bersama (baca sebelum menulis kode)

```ts
// backend/src/services/socialResearch/types.ts
export type ResearchSourceKind =
  | "TELEGRAM_CHANNEL"
  | "RSS_FEED"
  | "YOUTUBE_CHANNEL"
  | "MASTODON_TAG"
  | "BING_NEWS";

export type ResearchSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "TIDAK_DITEMUKAN"
  | "ERROR";

export interface ResearchItem {
  /** URL kanonik — dipakai sebagai kunci dedup. */
  url: string;
  title: string;
  description: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  /** Skor relevansi 0-100 terhadap keyword + filter konstruksi. */
  relevance: number;
  /** Sumber logis yang menghasilkan item ini. */
  source: string;
}

export interface ResearchFetcherResult {
  items: ResearchItem[];
  status: ResearchSourceStatus;
  message?: string;
}

export interface ResearchSourceOutcome {
  /** Label sumber, mis. "Bing News", "@sudutsipil". */
  label: string;
  kind: ResearchSourceKind;
  status: ResearchSourceStatus;
  itemCount: number;
  message?: string;
}
```

Konvensi nama yang dipakai lintas task (WAJIB konsisten):
- Fetcher: `export async function fetchX(input: FetchInput): Promise<ResearchFetcherResult>`
- `FetchInput`: `{ target: string; keyword: string; limit: number }`
- Kata kunci ekspansi: `expandKeywords(base: string): string[]`
- Filter konstruksi: `isConstructionRelevant(text: string): boolean`
- Skor relevansi: `scoreResearchRelevance(text: string, keywords: string[]): number`
- Probe satu sumber: `probeSource(source: ResearchSourceRecord): Promise<ResearchSourceOutcome>`
- Orkestrasi: `runResearch(input: ResearchInput): Promise<ResearchResult>`

---

### Task 1: Harness Test Backend + Model `ResearchSource` + Migrasi

**Files:**
- Create: `backend/vitest.config.mts`
- Create: `backend/tests/smoke.test.ts`
- Create: `backend/prisma/migrations/20261126120000_add_research_sources/migration.sql`
- Modify: `backend/prisma/schema.prisma` (tambah enum + model)
- Modify: `backend/package.json` (dependency `robots-parser`, script `test`)

**Interfaces:**
- Consumes: tidak ada (task pertama).
- Produces:
  - Prisma client type `ResearchSource` dengan field: `id`, `kind` (`ResearchSourceKind`), `name`, `identifier`, `isEnabled` (`Boolean`, default `true`), `lastRunAt` (`DateTime?`), `lastStatus` (`String?`), `lastItemCount` (`Int?`), `lastMessage` (`String?`), `createdAt`, `updatedAt`; unik pada `(kind, identifier)`.
  - Prisma enum `ResearchSourceKind` = `TELEGRAM_CHANNEL | RSS_FEED | YOUTUBE_CHANNEL | MASTODON_TAG | BING_NEWS`.
  - Prisma enum `ResearchSourceStatus` = `OK | GAGAL_SUNYI | DIBLOKIR_ROBOTS | TIDAK_DITEMUKAN | ERROR`.
  - Perintah test: `npm test --workspace backend` (= `vitest run` di folder backend).
  - Konstanta `ResearchSourceKind` & `ResearchSourceStatus` tersedia dari `@prisma/client`.

**Catatan penting:** Prisma 5.22 tidak bisa membuat enum via `prisma migrate dev` di DB yang sudah ada tanpa interaksi; karena itu migrasi ditulis manual dalam bentuk SQL idempoten (mengikuti gaya `backend/prisma/migrations/20261116090000_add_social_topic_schedules/migration.sql` yang memakai `CREATE TABLE IF NOT EXISTS`).

- [x] **Step 1: Tulis failing test harness**

Buat `backend/vitest.config.mts`:

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Harness test untuk backend Sanata.
 *
 * Vitest 4.1.12 ter-hoist di root `node_modules` (npm workspaces), jadi
 * backend tidak punya `vitest` sendiri di `backend/node_modules`. Perintah
 * dijalankan dari root repo: `npm test --workspace backend`.
 *
 * Alias `@` → `backend/src`, sama seperti `tsconfig.json` (`baseUrl: src`,
 * `paths: {"@/*": ["*"]}`), supaya test mengimpor modul aplikasi dengan
 * jalur yang sama seperti production.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: path.resolve(import.meta.dirname, "src") + "/$1" },
    ],
  },
});
```

Buat `backend/tests/smoke.test.ts`:

```ts
import { describe, expect, it } from "vitest";

/**
 * Smoke test untuk memastikan harness Vitest di backend berfungsi:
 * alias `@` harus bisa mengimpor modul dari `backend/src`.
 */
describe("harness test backend", () => {
  it("bisa mengimpor modul aplikasi lewat alias @", async () => {
    const { scoreRelevance } = await import("@/services/socialTopic.service");
    expect(scoreRelevance("bangun rumah", "bangun")).toBe(20);
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal (belum ada config)**

Run: `cd backend && npx vitest run`
Expected: FAIL — "`No test files found`" atau error config (`vitest.config.mts` belum ada → Vitest memakai default include `**/*.test.ts` tapi alias `@` tidak resolves, sehingga import `@/services/socialTopic.service` gagal dengan "Cannot find package '@/services/socialTopic.service'").

- [x] **Step 3: Tambahkan konfigurasi & pastikan test hijau**

Pastikan `backend/vitest.config.mts` sudah ada (Step 1), lalu:

Run: `cd backend && npx vitest run`
Expected: PASS — "Test Files 1 passed (1) / Tests 1 passed (1)".

Lalu tambahkan script ke `backend/package.json` (buka blok `scripts`, tambahkan):
```json
"test": "vitest run"
```
dan tambahkan dependency (baris `dependencies`):
```json
"robots-parser": "^3.0.1",
```
Jalankan `npm install` dari root repo untuk materialize dependency.

- [x] **Step 4: Tambahkan model Prisma**

Di `backend/prisma/schema.prisma`, tambahkan enum baru **di samping enum lain**:

```prisma
/// Jenis sumber yang bisa dikonfigurasi untuk riset topik konstruksi.
enum ResearchSourceKind {
  /// Channel Telegram publik — diambil dari pratinjau web `t.me/s/<channel>`.
  TELEGRAM_CHANNEL
  /// Feed RSS/Atom situs konstruksi atau media.
  RSS_FEED
  /// Channel YouTube — diambil dari halaman `youtube.com/@<handle>/videos`.
  YOUTUBE_CHANNEL
  /// Tag di Mastodon — diambil dari timeline tag publik.
  MASTODON_TAG
  /// Pencarian berita Bing lewat RSS (sumber bawaan, tanpa konfigurasi).
  BING_NEWS
}

/// Status hasil percobaan sebuah sumber.
enum ResearchSourceStatus {
  /// Sumber merespons dan berisi minimal satu item.
  OK
  /// Sumber merespons normal tapi tidak berisi item (mis. feed kosong).
  GAGAL_SUNYI
  /// `robots.txt` melarang path sumber ini.
  DIBLOKIR_ROBOTS
  /// Sumber tidak ditemukan (channel/handle/tag tidak ada).
  TIDAK_DITEMUKAN
  /// Gagal lain-lain (timeout, HTTP error, format tidak dikenali).
  ERROR
}

/// Sumber terkonfigurasi untuk riset topik konstruksi.
///
/// Berbeda dengan `SocialTopic`, tabel ini menyimpan **sumber** (bukan hasil),
/// sehingga admin bisa menambah channel/feed tanpa perubahan kode.
model ResearchSource {
  id        String             @id @default(cuid())
  kind      ResearchSourceKind
  /// Nama tampilan, mis. "Sudutsipil".
  name      String
  /// Identitas sumber: `@username` (Telegram/YouTube), URL feed, atau nama tag.
  identifier String
  isEnabled Boolean            @default(true)

  lastRunAt     DateTime?
  /// Nilai dari enum `ResearchSourceStatus` (disimpan sebagai String agar
  /// penambahan status tidak butuh migrasi).
  lastStatus    String?
  /// Jumlah item yang ditemukan pada percobaan terakhir.
  lastItemCount Int?
  /// Pesan singkat hasil percobaan terakhir (untuk UI).
  lastMessage   String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([kind, identifier])
  @@index([kind, isEnabled])
}
```

- [x] **Step 5: Tulis migrasi manual**

Buat `backend/prisma/migrations/20261126120000_add_research_sources/migration.sql`:

```sql
-- Migration: sumber terkonfigurasi untuk riset topik konstruksi.
--
-- LATAR BELAKANG
-- Modul Riset Topik yang ada hanya bisa mencari lewat tiga sumber keyword
-- (Instagram, Threads, Google News). Untuk Construction Sanata dibutuhkan
-- sumber yang benar-benar berisi post Constructor dan bangunan:
-- channel Telegram, channel YouTube, tag Mastodon, feed RSS situs
-- konstruksi, dan Bing News RSS.
--
-- Tabel ini menyimpan KONFIGURASI sumber (bukan hasil riset), sehingga
-- admin bisa menambah channel/feed tanpa deploy kode baru.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Enum
-- ------------------------------------------------------------------

DO $$ BEGIN
    CREATE TYPE "ResearchSourceKind" AS ENUM (
        'TELEGRAM_CHANNEL',
        'RSS_FEED',
        'YOUTUBE_CHANNEL',
        'MASTODON_TAG',
        'BING_NEWS'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "ResearchSourceStatus" AS ENUM (
        'OK',
        'GAGAL_SUNYI',
        'DIBLOKIR_ROBOTS',
        'TIDAK_DITEMUKAN',
        'ERROR'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ------------------------------------------------------------------
-- 2) Tabel sumber
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "ResearchSource" (
    "id" TEXT NOT NULL,
    "kind" "ResearchSourceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastItemCount" INTEGER,
    "lastMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ResearchSource_kind_identifier_key"
    ON "ResearchSource"("kind", "identifier");

CREATE INDEX IF NOT EXISTS "ResearchSource_kind_isEnabled_idx"
    ON "ResearchSource"("kind", "isEnabled");
```

- [x] **Step 6: Jalankan migrasi & generate client**

Run: `npm run prisma:migrate --workspace backend` lalu `npm run prisma:generate --workspace backend`
Expected: `prisma migrate deploy` menampilkan "1 migration found ... applied" (atau "No pending migrations" bila sudah dijalankan) dan `prisma generate` selesai tanpa error.

Verifikasi tabel:
Run: `cd backend && npx prisma migrate status`
Expected: "Database schema is up to date!" dan migration `20261126120000_add_research_sources` berstatus **applied**.

- [x] **Step 7: Jalankan test untuk memastikan tetap hijau**

Run: `cd backend && npx vitest run`
Expected: PASS — 1 test file, 1 test passed.

- [x] **Step 8: Commit**

```bash
git add backend/vitest.config.mts backend/tests/smoke.test.ts backend/package.json backend/package-lock.json backend/prisma/schema.prisma backend/prisma/migrations/20261126120000_add_research_sources/migration.sql
git commit -m "feat(research): harness test backend + model ResearchSource"
```

---

### Task 2: Helper HTTP, Pengecek robots.txt, dan Kamus Keyword

**Files:**
- Create: `backend/src/services/socialResearch/types.ts`
- Create: `backend/src/services/socialResearch/http.ts`
- Create: `backend/src/services/socialResearch/robots.ts`
- Create: `backend/src/services/socialResearch/keywords.ts`
- Test: `backend/tests/socialResearch/keywords.test.ts`
- Test: `backend/tests/socialResearch/robots.test.ts`

**Interfaces:**
- Consumes: tipe Prisma `ResearchSourceKind`/`ResearchSourceStatus` dari Task 1 (tapi modul ini **tidak** mengimpor Prisma — ia memakai tipe lokal dari `types.ts` supaya tetap bisa dites tanpa DB).
- Produces:
  - `types.ts` → `ResearchSourceKind`, `ResearchSourceStatus`, `ResearchItem`, `ResearchFetcherResult`, `ResearchSourceOutcome`, `FetchInput`, `ResearchResult`.
  - `http.ts` → `BOT_USER_AGENT`, `HTTP_TIMEOUT_MS`, `fetchText(url: string): Promise<string>`, `fetchJson<T>(url: string): Promise<T>`.
  - `robots.ts` → `isRobotsAllowed(url: string): Promise<boolean>`, `resetRobotsCache(): void`.
  - `keywords.ts` → `expandKeywords(base: string): string[]`, `isConstructionRelevant(text: string): boolean`, `scoreResearchRelevance(text: string, keywords: string[]): number`, `CONSTRUCTION_TERMS: string[]`.

**Catatan implementasi yang sudah diverifikasi saat probe (jadi ambil nilai persis seperti ini):**

- UA bot: `SanataResearchBot/1.0` + URL kontak. Semua sumber yang diuji (Telegram, Mastodon, Bing, RSS, YouTube) tetap merespons 200 dengan UA ini. YouTube butuh cookie `CONSENT=YES+cb.20210328-17-p0.en+FX+119; SOCS=CAI` **ditambahkan terpisah** di fetcher YouTube.
- `robots-parser` diberi `robotsUrl` + teks robots. Bila `robots.txt` gagal diambil (404/timeout/error) → **dianggap mengizinkan** (tidak ada aturan), ini perilaku standar dan yang dipakai modul harga yang sudah ada.
- Kamus keyword harus memuat frasa yang benar-benar dipakai orang Indonesia: `biaya bangun rumah`, `anggaran bangun rumah`, `biaya pembangunan rumah`, `RAB bangunan`, `renovasi rumah`, `bangun rumah 2 lantai`, `biaya renovasi rumah`, `anggaran pembangunan rumah`.

- [x] **Step 1: Tulis failing test untuk filter & ekspansi keyword**

Buat `backend/tests/socialResearch/keywords.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  expandKeywords,
  isConstructionRelevant,
  scoreResearchRelevance,
} from "@/services/socialResearch/keywords";

describe("expandKeywords", () => {
  it("memuat kata kunci asli di awal daftar", () => {
    const result = expandKeywords("bangun rumah");
    expect(result[0]).toBe("bangun rumah");
  });

  it("menghasilkan variasi biaya dan anggaran", () => {
    const result = expandKeywords("bangun rumah");
    expect(result).toContain("biaya bangun rumah");
    expect(result).toContain("anggaran bangun rumah");
  });

  it("menghasilkan variasi RAB, renovasi, dan lantai", () => {
    const result = expandKeywords("bangun rumah");
    expect(result).toContain("RAB bangunan");
    expect(result).toContain("renovasi rumah");
    expect(result).toContain("bangun rumah 2 lantai");
  });

  it("tidak menghasilkan duplikat", () => {
    const result = expandKeywords("bangun rumah");
    expect(new Set(result).size).toBe(result.length);
  });

  it("mengembalikan hanya kata kunci bila tidak ada tema yang cocok", () => {
    const result = expandKeywords("kucing Persia");
    expect(result).toEqual(["kucing Persia"]);
  });
});

describe("isConstructionRelevant", () => {
  it("menerima teks yang menyebut bangun rumah", () => {
    expect(isConstructionRelevant("Tips bangun rumah Budget 3 Juta")).toBe(true);
  });

  it("menerima teks yang hanya menyebut renovasi", () => {
    expect(isConstructionRelevant("Renovasi dapur jadi lebih luas")).toBe(true);
  });

  it("menolak teks yang tidak ada hubungannya dengan konstruksi", () => {
    expect(isConstructionRelevant("Resep nasi goreng ayam")).toBe(false);
  });

  it("menolak teks kosong", () => {
    expect(isConstructionRelevant("")).toBe(false);
  });

  it("tidak menganggap kata yang hanya memuat istilah sebagai substring", () => {
    // Regression: "dapur" mengandung "apu", sehingga pencocokan substring
    // membuat teks">(resep) dapur" lolos sebagai relevan konstruksi.
    expect(isConstructionRelevant("Resep nasi goreng ayam")).toBe(false);
    expect(isConstructionRelevant("Resep dapur")).toBe(false);
  });

  it("menerima varian turunan dari kata dasar", () => {
    expect(isConstructionRelevant("Rencana bangunnya sudah final")).toBe(true);
    expect(isConstructionRelevant("Panduan membangun rumah modern")).toBe(true);
    expect(isConstructionRelevant("Belum dibangun sama sekali")).toBe(true);
  });
});

describe("scoreResearchRelevance", () => {
  it("memberi skor lebih tinggi pada kecocokan frasa lengkap", () => {
    const exact = scoreResearchRelevance("biaya bangun rumah 2026", ["biaya bangun rumah"]);
    const partial = scoreResearchRelevance("rumah convenient", ["biaya bangun rumah"]);
    expect(exact).toBeGreaterThan(partial);
  });

  it("memberi skor 0 bila tidak ada kata kunci yang cocok", () => {
    expect(scoreResearchRelevance("resep nasi goreng", ["biaya bangun rumah"])).toBe(0);
  });

  it("tidak melebihi 100", () => {
    const text = "biaya bangun rumah anggaran bangun rumah RAB bangunan renovasi rumah";
    expect(scoreResearchRelevance(text, ["biaya bangun rumah", "anggaran bangun rumah", "RAB bangunan", "renovasi rumah"])).toBeLessThanOrEqual(100);
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/keywords.test.ts`
Expected: FAIL — "Cannot find package '@/services/socialResearch/keywords'".

- [x] **Step 3: Implementasikan `types.ts`**

Buat `backend/src/services/socialResearch/types.ts`:

```ts
/**
 * Tipe bersama untuk modul riset topik konstruksi.
 *
 * Modul ini sengaja terpisah dari `socialTopic.service.ts` (modul Riset Topik
 * lama) supaya penambahan sumber baru tidak mengubah perilaku flow yang sudah
 * berjalan. Semua tipe di sini murni TypeScript — tanpa dependensi Prisma —
 * supaya bisa diuji tanpa koneksi database.
 */

/** Jenis sumber yang bisa dikonfigurasi untuk riset topik konstruksi. */
export type ResearchSourceKind =
  | "TELEGRAM_CHANNEL"
  | "RSS_FEED"
  | "YOUTUBE_CHANNEL"
  | "MASTODON_TAG"
  | "BING_NEWS";

/** Status hasil percobaan sebuah sumber. */
export type ResearchSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "TIDAK_DITEMUKAN"
  | "ERROR";

/** Satu topik hasil riset (belum disimpan ke database). */
export interface ResearchItem {
  /** URL kanonik — dipakai sebagai kunci dedup. */
  url: string;
  title: string;
  description: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  /** Skor relevansi 0-100 terhadap keyword + filter konstruksi. */
  relevance: number;
  /** Sumber logis yang menghasilkan item ini, mis. "Bing News". */
  source: string;
}

/** Hasil satu percobaan sumber. */
export interface ResearchFetcherResult {
  items: ResearchItem[];
  status: ResearchSourceStatus;
  /** Penjelasan singkat bila status bukan `OK`. */
  message?: string;
}

/** Status per sumber yang dikembalikan ke UI. */
export interface ResearchSourceOutcome {
  /** Label sumber, mis. "Bing News" atau "@sudutsipil". */
  label: string;
  kind: ResearchSourceKind;
  status: ResearchSourceStatus;
  itemCount: number;
  message?: string;
}

/** Masukan untuk satu fetcher. */
export interface FetchInput {
  /** Identitas sumber sesuai jenisnya (`@channel`, URL feed, nama tag). */
  target: string;
  /** Kata kunci yang dipakai untuk mencari. */
  keyword: string;
  /** Batas jumlah item yang dikembalikan. */
  limit: number;
}

/** Masukan orkestrasi riset. */
export interface ResearchInput {
  keyword: string;
  /** Sumber yang dicoba; kosong = semua sumber bawaan. */
  sourceIds?: string[];
  /** Aktifkan ekspansi keyword tematik. */
  expand?: boolean;
  /** Batas item per sumber. */
  limitPerSource?: number;
  /** Batas jumlah item akhir. */
  limit?: number;
}

/** Hasil akhir orkestrasi. */
export interface ResearchResult {
  items: ResearchItem[];
  /** Status tiap sumber yang dicoba — selalu terisi, walau 0 item. */
  sources: ResearchSourceOutcome[];
  /** Keyword turunan yang benar-benar dipakai (setelah ekspansi). */
  keywordsUsed: string[];
  /** Sumber yang gagal — ditampilkan sebagai peringatan, bukan disembunyikan. */
  errors: Array<{ source: string; message: string }>;
}
```

- [x] **Step 4: Implementasikan `keywords.ts`**

Buat `backend/src/services/socialResearch/keywords.ts`:

```ts
/**
 * Kamus keyword tematik + filter relevansi konstruksi.
 *
 * Dua hal yang ditangani modul ini:
 *
 * 1. **Ekspansi keyword** — "bangun rumah" terlalu sempit. Satu frasa saja
 *    membuat hasil sedikit dan mudah miss. Kamus di bawah memetakan tema
 *    umum ke variasi frasa yang dipakai orang Indonesia di media sosial.
 *
 * 2. **Filter relevansi** — hasil dari sumber berita umum sering tak
 *    berhubungan dengan konstruksi. Item yang judul + deskripsinya tak
 *    memuat istilah konstruksi dibuang supaya admin tidak kewalahan oleh
 *    hasil tak relevan.
 */

/**
 * Istilah yang menandai sebuah topik sebagai konstruksi.
 *
 * Semua huruf kecil — pencocokan dilakukan pada teks yang sudah lowercase.
 * Kata dasar dicantumkan berurutan agar varian turunan (mis. "bangunnya",
 * "dibangun") tetap dikenali.
 */
export const CONSTRUCTION_TERMS: string[] = [
  "bangun",
  "bangunnya",
  "bangunannya",
  "dibangun",
  "dibangunnya",
  "membangun",
  "membangunnya",
  "bangunan",
  "rumah",
  "rumahnya",
  "perumah",
  "perumahnya",
  "hunian",
  "konstruksi",
  "konstruksinya",
  "kontraktor",
  "renovasi",
  "renovasinya",
  "merenovasi",
  "renovate",
  "rab",
  "denah",
  "desain",
  "pagar",
  "plafon",
  "keramik",
  "bata",
  "semen",
  "tukang",
  "mandor",
  "borongan",
  "beton",
  "pondasi",
  "dak",
  "genteng",
  "atap",
  "plester",
  "hebel",
  "apu",
  "k3",
  "sni",
  "arp",
  "listrik",
  "plumbing",
  "gipsum",
  "material bangunan",
  "biaya bangun",
  "biaya pembangunan",
  "anggaran bangun",
  "biaya renovasi",
  "keselamatan kerja",
  "rumah tinggal",
];

/**
 * Mengescape karakter khusus regex.
 *
 * Dipakai supaya istilah yang mengandung spasi atau karakter regex
 * (mis. "K3 (2023)") tetap aman disisipkan ke pola.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Memeriksa apakah teks memuat sebuah istilah dengan batas kata.
 *
 * Batas kata (`\b`) wajib dipakai. Pencocokan substring biasa keliru:
 * kata "dapur" mengandung "apu", sehingga teks "(resep) dapur" ikut
 * dianggap relevan konstruksi. Batas kata mencegah false positive itu.
 *
 * Frasa majemuk ("material bangunan") juga cocok sebagai satu kesatuan.
 */
function containsTerm(haystack: string, term: string): boolean {
  return new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(haystack);
}

/**
 * Menentukan apakah sebuah teks relevan dengan dunia konstruksi.
 *
 * Mengembalikan `true` bila teks memuat salah satu istilah konstruksi.
 */
export function isConstructionRelevant(text: string): boolean {
  const haystack = text.toLowerCase();
  if (!haystack.trim()) return false;
  return CONSTRUCTION_TERMS.some((term) => containsTerm(haystack, term));
}

/**
 * Tema → variasi frasa.
 *
 * Kunci adalah tema generik; nilainya daftar variasi. Pencarian memakai
 * SEMUA variasi, lalu hasilnya digabung dan didedup.
 */
const KEYWORD_THEMES: Record<string, string[]> = {
  "bangun rumah": [
    "biaya bangun rumah",
    "anggaran bangun rumah",
    "biaya pembangunan rumah",
    "RAB bangunan",
    "renovasi rumah",
    "bangun rumah 2 lantai",
    "biaya renovasi rumah",
    "anggaran pembangunan rumah",
  ],
  renovasi: [
    "biaya renovasi rumah",
    "renovasi rumah minimalist",
    "biaya renovasi kamar",
    "renovasi dapur",
  ],
  biaya: ["biaya bangun rumah", "biaya pembangunan rumah", "biaya renovasi rumah"],
  material: ["material bangunan", "harga semen", "harga bata", "harga besi"],
  rab: ["RAB bangunan", "contoh RAB rumah", "cara hitung RAB"],
};

/** Kata kunci yang terlalu umum untuk diekspansi. */
const GENERIC_BASES = new Set([
  "bangun",
  "rumah",
  "biaya",
  "renovasi",
  "rab",
  "material",
  "konstruksi",
]);

/**
 * Memperluas kata kunci dasar menjadi daftar variasi.
 *
 * Kata kunci asli selalu jadi elemen pertama. Bila kata kunci dasar cocok
 * dengan sebuah tema, seluruh variasi tema itu ditambahkan. Bila tidak ada
 * tema yang cocok, hasilnya hanya kata kunci asli — tidak mengarang query.
 */
export function expandKeywords(base: string): string[] {
  const trimmed = base.trim();
  if (!trimmed) return [];

  const normalized = trimmed.toLowerCase();
  const results: string[] = [trimmed];

  for (const [theme, variations] of Object.entries(KEYWORD_THEMES)) {
    if (normalized.includes(theme) || theme.includes(normalized)) {
      results.push(...variations);
    }
  }

  // Kata kunci umum ("rumah") juga mendapat tema "bangun rumah" supaya
  // pencarian yang tak generik tetap sampai ke frasa yang relevan.
  if (GENERIC_BASES.has(normalized)) {
    results.push(...KEYWORD_THEMES["bangun rumah"]);
  }

  // Buang duplikat sambil menjaga urutan.
  return Array.from(new Set(results));
}

/**
 * Menghitung skor relevansi 0-100 terhadap daftar keyword.
 *
 * Frasa yang cocok utuh diberi bobot lebih besar daripada kecocokan
 * kata per kata, karena "biaya bangun rumah" jauh lebih informatif
 * daripada kata "biaya" saja.
 */
export function scoreResearchRelevance(text: string, keywords: string[]): number {
  const haystack = text.toLowerCase();
  if (!haystack.trim() || keywords.length === 0) return 0;

  let score = 0;
  for (const keyword of keywords) {
    const needle = keyword.trim().toLowerCase();
    if (!needle) continue;
    if (haystack.includes(needle)) {
      score += 30;
      continue;
    }
    // Fallback: sebagian besar kata kunci muncul → skor kecil.
    const words = needle.split(/\s+/).filter((w) => w.length > 2);
    if (words.length === 0) continue;
    const hits = words.filter((w) => haystack.includes(w)).length;
    score += (hits / words.length) * 10;
  }

  return Math.min(100, Math.round(score));
}
```

- [x] **Step 5: Implementasikan `http.ts`**

Buat `backend/src/services/socialResearch/http.ts`:

```ts
/**
 * Helper HTTP untuk modul riset konstruksi.
 *
 * Semua request keluar melewati `assertSafeUrl()` supaya URL dari user
 * (feed RSS, domain YouTube, tag Mastodon) tidak bisa dipakai untuk
 * menjemput alamat jaringan internal.
 */

import { ApiError } from "@/utils/ApiError";
import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/** User agent bot yang jujur — dipakai juga sebagai identitas di robots.txt. */
export const BOT_USER_AGENT =
  "Mozilla/5.0 (compatible; SanataResearchBot/1.0; +https://sanatagroup.id/bot)";

/** Batas waktu satu request (ms). */
export const HTTP_TIMEOUT_MS = 20_000;

/** Header standar untuk semua request modul ini. */
export function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "User-Agent": BOT_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    ...(extra ?? {}),
  };
}

/**
 * Mengambil URL sebagai teks.
 *
 * Melempar `ApiError` bila URL tidak aman (SSRF) dan error umum bila
 * request gagal — pemanggil mengubahnya jadi status sumber.
 */
export async function fetchText(url: string): Promise<string> {
  await assertSafeUrl(url);

  try {
    const response = await fetch(url, {
      headers: buildHeaders(),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      redirect: "follow",
    });

    if (!response.ok) {
      throw new ApiError(502, `Permintaan gagal dengan status ${response.status}`);
    }

    return await response.text();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.warn(`[social-research] Gagal mengambil ${url}:`, error);
    throw new ApiError(502, "Gagal mengambil halaman sumber");
  }
}

/** Mengambil URL sebagai JSON. */
export async function fetchJson<T>(url: string): Promise<T> {
  const text = await fetchText(url);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(502, "Respons sumber bukan JSON yang valid");
  }
}
```

- [x] **Step 6: Implementasikan `robots.ts`**

Buat `backend/src/services/socialResearch/robots.ts`:

```ts
/**
 * Pengecek robots.txt untuk modul riset konstruksi.
 *
 * Modul ini memakai pustaka `robots-parser` (spesifikasi REP) sehingga
 * wildcard (`*`) dan aturan per-user-agent ditangani benar — parser
 * sederhana berbasis split baris bisa salah baca.
 *
 * Bila `robots.txt` tidak bisa diambil (404, timeout, error jaringan),
 * sumber dianggap mengizinkan — sesuai perilaku umum dan sama dengan
 * modul scraping harga yang sudah ada di proyek ini.
 */

import robotsParser from "robots-parser";
import { logger } from "@/lib/logger";
import { BOT_USER_AGENT, HTTP_TIMEOUT_MS } from "@/services/socialResearch/http";

/** Cache per host, supaya robots.txt tidak diunduh ulang untuk tiap URL. */
const robotsCache = new Map<string, robotsParser.Robot | null>();

/** Mengosongkan cache — dipakai test. */
export function resetRobotsCache(): void {
  robotsCache.clear();
}

/**
 * Memeriksa apakah sebuah URL diizinkan oleh robots.txt host-nya.
 *
 * Mengembalikan `true` bila diizinkan (atau bila robots.txt tak tersedia).
 */
export async function isRobotsAllowed(url: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const origin = parsed.origin;
  let parser = robotsCache.get(origin);

  if (parser === undefined) {
    const robotsUrl = `${origin}/robots.txt`;
    let text = "";
    try {
      const response = await fetch(robotsUrl, {
        headers: { "User-Agent": BOT_USER_AGENT },
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
      text = response.ok ? await response.text() : "";
    } catch (error) {
      logger.warn(`[social-research] Gagal ambil robots.txt ${robotsUrl}:`, error);
      text = "";
    }
    parser = text ? robotsParser(robotsUrl, text) : null;
    robotsCache.set(origin, parser);
  }

  if (!parser) return true;

  return parser.isAllowed(url, BOT_USER_AGENT) === true;
}
```

- [x] **Step 7: Tulis failing test untuk robots checker**

Buat `backend/tests/socialResearch/robots.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { isRobotsAllowed, resetRobotsCache } from "@/services/socialResearch/robots";

/**
 * Test robots checker memakai `fetch` global yang dimock — tidak ada
 * request jaringan sungguhan saat test.
 */
describe("isRobotsAllowed", () => {
  afterEach(() => {
    resetRobotsCache();
    vi.restoreAllMocks();
  });

  it("mengizinkan path yang tidak dilarang", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("User-agent: *\nDisallow: /private\n", { status: 200 }))
    );

    await expect(isRobotsAllowed("https://contoh.id/berita")).resolves.toBe(true);
  });

  it("menolak path yang dilarang", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("User-agent: *\nDisallow: /private\n", { status: 200 }))
    );

    await expect(isRobotsAllowed("https://contoh.id/private/data")).resolves.toBe(false);
  });

  it("mengizinkan semua bila robots.txt tidak tersedia", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 404 }))
    );

    await expect(isRobotsAllowed("https://contoh.id/apa-saja")).resolves.toBe(true);
  });

  it("mengembalikan false untuk URL tidak valid", async () => {
    await expect(isRobotsAllowed("bukan-url")).resolves.toBe(false);
  });
});
```

- [x] **Step 8: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/robots.test.ts`
Expected: FAIL — "Cannot find package '@/services/socialResearch/robots'".

- [x] **Step 9: Jalankan semua test untuk memastikan hijau**

Run: `cd backend && npx vitest run`
Expected: PASS — 3 test files (smoke, keywords, robots), semua test passed.

- [x] **Step 10: Commit**

```bash
git add backend/src/services/socialResearch backend/tests/socialResearch
git commit -m "feat(research): helper HTTP, cek robots.txt, dan kamus keyword"
```

---

### Task 3: Lima Fetcher Sumber (Bing News, Telegram, YouTube, Mastodon, RSS Feed)

**Files:**
- Create: `backend/src/services/socialResearch/fetchers/bingNews.ts`
- Create: `backend/src/services/socialResearch/fetchers/telegram.ts`
- Create: `backend/src/services/socialResearch/fetchers/youtube.ts`
- Create: `backend/src/services/socialResearch/fetchers/mastodon.ts`
- Create: `backend/src/services/socialResearch/fetchers/rssFeed.ts`
- Create: `backend/src/services/socialResearch/fetchers/index.ts`
- Test: `backend/tests/socialResearch/fetchers.test.ts`

**Interfaces:**
- Consumes: `types.ts` (`ResearchItem`, `ResearchFetcherResult`, `FetchInput`), `http.ts` (`fetchText`, `fetchJson`), `robots.ts` (`isRobotsAllowed`), `keywords.ts` (`scoreResearchRelevance`).
- Produces (semua `export`):
  - `bingNews.ts` → `fetchBingNews(input: FetchInput): Promise<ResearchFetcherResult>`
  - `telegram.ts` → `fetchTelegramChannel(input: FetchInput): Promise<ResearchFetcherResult>`
  - `youtube.ts` → `fetchYouTubeChannel(input: FetchInput): Promise<ResearchFetcherResult>`
  - `mastodon.ts` → `fetchMastodonTag(input: FetchInput): Promise<ResearchFetcherResult>`
  - `rssFeed.ts` → `fetchRssFeed(input: FetchInput): Promise<ResearchFetcherResult>`
  - `index.ts` → `FETCHERS: Record<ResearchSourceKind, (input: FetchInput) => Promise<ResearchFetcherResult>>`, `getFetcher(kind: ResearchSourceKind)`

**Pola wajib semua fetcher (bukan pilihan — ini yang membuat kegagalan per sumber bisa dilaporkan eksplisit):**

1. Bangun URL target dari `input.target`.
2. `await isRobotsAllowed(url)` → bila `false`, **kembalikan** `{ items: [], status: "DIBLOKIR_ROBOTS", message: "..." }` **tanpa** melakukan request.
3. Ambil konten (`fetchText` / `fetchJson`).
4. Parse → array item mentah.
5. Bila item kosong → `{ items: [], status: "GAGAL_SUNYI" }` (bukan `OK`).
6. Ubah item mentah → `ResearchItem` (judul, url, deskripsi, author, gambar, tanggal), skor relevansi via `scoreResearchRelevance(title + description, [input.keyword])`.
7. Potong sesuai `input.limit`.
8. Tangkap error → `{ items: [], status: "ERROR", message: pesan ringkas }`. **Jangan lempar keluar** — orkestrator mengumpulkan error per sumber.

**Detail format yang sudah diverifikasi lewat probe (WAJIB pakai nilai persis ini):**

| Sumber | URL | Bentuk data |
|---|---|---|
| Bing News | `https://www.bing.com/news/search?q=<keyword ter-encode>&format=RSS&setlang=id&cc=id` | XML RSS; `<item>` berisi `title`, `link` (redirect `bing.com/news/apiclick.aspx?...&url=<url asli ter-encode>`), `description`, `pubDate`, `News:Source`, `News:Image` |
| Telegram | `https://t.me/s/<channel>` | HTML; pesan di `div.tgme_widget_message_text`; tanggal di `time[datetime]`; tautan pesan `https://t.me/<channel>/<id>` |
| YouTube | `https://www.youtube.com/@<handle>/videos` | HTML; JSON di `var ytInitialData = {...}`; video di `lockupViewModel` (`contentId`, `metadata.lockupMetadataViewModel.title.content`) |
| Mastodon | `https://mastodon.social/api/v1/timelines/tag/<tag>?limit=<n>` | JSON array; `url`, `content` (HTML), `created_at`, `account.acct`, `account.display_name`, `account.avatar` |
| RSS Feed | `<url>` langsung | XML RSS/Atom; `rss-parser` sudah terpasang di backend |

Khususan per sumber:
- **Bing News**: `link` berisi redirect `apiclick.aspx` → URL asli diambil dari parameter `url` (decode). Tanpa ini semua item ber-URL sama-sama mengarah ke `bing.com`.
- **Telegram**: channel tanpa pesan tetap HTTP 200 → status `TIDAK_DITEMUKAN` (bukan `GAGAL_SUNYI`). Halaman yang memuat "Telegram: Contact @" menandakan channel tidak ada/privat.
- **YouTube**: wajib mengirim cookie `CONSENT=YES+cb.20210328-17-p0.en+FX+119; SOCS=CAI` — tanpa itu `ytInitialData` berisi 0 video (terverifikasi). `fetchText` saat ini tidak menerima header tambahan, jadi `youtube.ts` memakai `fetch` langsung dengan header sendiri **tetapi tetap memanggil `assertSafeUrl` lebih dulu**.
- **Mastodon**: `content` berisi HTML → perlu `stripHtml` sebelum dipakai sebagai deskripsi.
- **RSS Feed**: pakai `rss-parser` (terpasang) untuk parsing; `pubDate` bisa `Date` atau string.

- [x] **Step 1: Tulis failing test untuk parser (data offline)**

Buat `backend/tests/socialResearch/fetchers.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBingNewsXml } from "@/services/socialResearch/fetchers/bingNews";
import { parseTelegramHtml } from "@/services/socialResearch/fetchers/telegram";
import { parseYouTubeInitialData } from "@/services/socialResearch/fetchers/youtube";
import { parseMastodonJson } from "@/services/socialResearch/fetchers/mastodon";
import { fetchBingNews } from "@/services/socialResearch/fetchers/bingNews";
import { resetRobotsCache } from "@/services/socialResearch/robots";

/**
 * Test parser memakai fixture inline — tidak ada request jaringan saat test.
 * Fetcher yang melakukan request diuji lewat test integrasi terpisah.
 */

describe("parseBingNewsXml", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Biaya Bangun Rumah Murah 2026</title>
      <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fcontoh.id%2fberita&amp;mkt=en-id</link>
      <description>Ringkasan berita tentang biaya bangun rumah.</description>
      <pubDate>Mon, 23 Nov 2026 09:33:00 GMT</pubDate>
      <News:Source>kompas</News:Source>
    </item>
  </channel></rss>`;

  it("mengambil judul dari item RSS", () => {
    const items = parseBingNewsXml(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Biaya Bangun Rumah Murah 2026");
  });

  it("membuka redirect apiclick menjadi URL asli", () => {
    const items = parseBingNewsXml(xml);
    expect(items[0].url).toBe("https://contoh.id/berita");
  });

  it("memetakan tanggal publikasi", () => {
    const items = parseBingNewsXml(xml);
    expect(items[0].publishedAt).toBeInstanceOf(Date);
  });
});

describe("parseTelegramHtml", () => {
  const html = `<div class="tgme_widget_message_wrap js-widget_message_wrap">
      <div class="tgme_widget_message js-widget_message" data-post="sudutsipil/136">
        <div class="tgme_widget_message_text js-widget_message_text">Tips bangun rumah budget 3 juta</div>
        <time datetime="2026-11-20T08:00:00+00:00">20 Nov 2026</time>
      </div>
    </div>`;

  it("mengambil teks pesan", () => {
    const items = parseTelegramHtml(html, "sudutsipil");
    expect(items).toHaveLength(1);
    expect(items[0].text).toContain("bangun rumah");
  });

  it("membuat URL pesan dari id channel dan id pesan", () => {
    const items = parseTelegramHtml(html, "sudutsipil");
    expect(items[0].url).toBe("https://t.me/sudutsipil/136");
  });
});

describe("parseYouTubeInitialData", () => {
  const data = {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [
          {},
          {
            tabRenderer: {
              content: {
                richGridRenderer: {
                  contents: [
                    {
                      richItemRenderer: {
                        content: {
                          lockupViewModel: {
                            contentId: "abc12345678",
                            metadata: {
                              lockupMetadataViewModel: {
                                title: { content: "RUMAH MINIMAL 30 JUTA" },
                              },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  };

  it("mengambil judul dan id video", () => {
    const items = parseYouTubeInitialData(JSON.stringify(data));
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("RUMAH MINIMAL 30 JUTA");
    expect(items[0].videoId).toBe("abc12345678");
  });

  it("mengembalikan array kosong untuk data tak valid", () => {
    expect(parseYouTubeInitialData("bukan json")).toEqual([]);
  });
});

describe("fetcher dan robots.txt", () => {
  afterEach(() => {
    resetRobotsCache();
    vi.unstubAllGlobals();
  });

  it("menandai sumber DIBLOKIR_ROBOTS tanpa melakukan request", async () => {
    // robots.txt melarang path sumber → fetcher harus berhenti sebelum request.
    const fetchSpy = vi.fn(
      async () =>
        new Response("User-agent: *\nDisallow: /news/search\n", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchBingNews({
      target: "bing",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("DIBLOKIR_ROBOTS");
    expect(result.items).toHaveLength(0);
  });

  it("mengambil berita saat robots.txt mengizinkan", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nDisallow: /private\n", { status: 200 });
      }
      return new Response(
        "<rss><channel><item><title>Biaya Bangun Rumah</title>" +
          "<link>https://contoh.id/berita</link><description>Ringkasan</description>" +
          "</item></channel></rss>",
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchBingNews({
      target: "bing",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("OK");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Biaya Bangun Rumah");
  });
});

describe("parseMastodonJson", () => {
  const payload = [
    {
      url: "https://mastodon.social/@orang/1",
      content: "<p>Butuh jasa konstruksi trustworthy</p>",
      created_at: "2026-11-20T10:00:00.000Z",
      account: { acct: "orang", display_name: "Orang", avatar: "https://cdn.id/a.png" },
    },
  ];

  it("mengambil URL status", () => {
    const items = parseMastodonJson(payload);
    expect(items[0].url).toBe("https://mastodon.social/@orang/1");
  });

  it("membuang HTML dari konten", () => {
    const items = parseMastodonJson(payload);
    expect(items[0].text).not.toContain("<p>");
    expect(items[0].text).toContain("konstruksi");
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/fetchers.test.ts`
Expected: FAIL — "Cannot find package '@/services/socialResearch/fetchers/bingNews'".

- [x] **Step 3: Implementasikan `bingNews.ts`**

Buat `backend/src/services/socialResearch/fetchers/bingNews.ts`:

```ts
/**
 * Fetcher Bing News RSS.
 *
 * Dipakai sebagai sumber berita resmi yang diizinkan robots.txt
 * (`bing.com/news` tidak ada di daftar Disallow untuk `User-agent: *`).
 *
 * Catatan penting: `<link>` di feed Bing bukan URL artikel, melainkan
 * redirect `bing.com/news/apiclick.aspx?...&url=<url asli ter-encode>`.
 * Tanpa itu, semua item akan ber-URL redirect Bing yang sama.
 */

import * as cheerio from "cheerio";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Satu item mentah hasil parse feed Bing. */
interface BingNewsItem {
  title: string;
  url: string;
  description: string;
  publishedAt: Date | null;
  author: string | null;
  imageUrl: string | null;
}

/** Membuka URL asli dari redirect `apiclick.aspx`. */
function unwrapBingRedirect(link: string): string {
  try {
    const url = new URL(link);
    const original = url.searchParams.get("url");
    if (original) return original;
    return link;
  } catch {
    return link;
  }
}

/** Parse XML feed Bing News menjadi item mentah. */
export function parseBingNewsXml(xml: string): BingNewsItem[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const items: BingNewsItem[] = [];

  $("item").each((_index, element) => {
    const node = $(element);
    const title = node.find("title").first().text().trim();
    if (!title) return;

    const link = node.find("link").first().text().trim();
    const description = node.find("description").first().text().trim();
    const pubDateRaw = node.find("pubDate").first().text().trim();
    const source = node.find("News\\:Source").first().text().trim() || null;
    const image = node.find("News\\:Image").first().text().trim() || null;

    const publishedAt = pubDateRaw ? new Date(pubDateRaw) : null;

    items.push({
      title,
      url: unwrapBingRedirect(link),
      description,
      publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
      author: source,
      imageUrl: image,
    });
  });

  return items;
}

/** Membangun URL feed Bing News untuk sebuah kata kunci. */
export function buildBingNewsUrl(keyword: string): string {
  return `https://www.bing.com/news/search?q=${encodeURIComponent(
    keyword
  )}&format=RSS&setlang=id&cc=id`;
}

/** Mengambil berita dari Bing News RSS. */
export async function fetchBingNews(input: FetchInput): Promise<ResearchFetcherResult> {
  const url = buildBingNewsUrl(input.keyword);

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Bing News tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const xml = await fetchText(url);
    const rawItems = parseBingNewsXml(xml);

    if (rawItems.length === 0) {
      return { items: [], status: "GAGAL_SUNYI", message: "Feed Bing News tidak berisi item." };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      title: raw.title,
      description: raw.description || null,
      author: raw.author,
      imageUrl: raw.imageUrl,
      publishedAt: raw.publishedAt,
      relevance: scoreResearchRelevance(`${raw.title} ${raw.description}`, [input.keyword]),
      source: "Bing News",
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil Bing News",
    };
  }
}
```

**Catatan cheerio:** `cheerio.load(xml, { xmlMode: true })` dipakai agar namespace `News:Source` bisa dibaca sebagai tag biasa. Bila `News\\:Source` tidak ketemu pada versi cheerio yang terpasang, gunakan `node.find("News\\:Source, source")`.

- [x] **Step 4: Implementasikan `telegram.ts`**

Buat `backend/src/services/socialResearch/fetchers/telegram.ts`:

```ts
/**
 * Fetcher channel Telegram lewat pratinjau web publik.
 *
 * `t.me/s/<channel>` adalah pratinjau publik — tidak butuh login dan tidak
 * butuh API key Telegram.
 *
 * Dua kondisi yang harus dibedakan:
 * - halaman memuat `tgme_widget_message_text` → channel ada dan punya pesan;
 * - halaman memuat "Telegram: Contact @" → channel tidak ada (atau privat)
 *   → status `TIDAK_DITEMUKAN`, bukan `GAGAL_SUNYI`.
 */

import * as cheerio from "cheerio";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Satu pesan mentah hasil parse halaman Telegram. */
interface TelegramItem {
  text: string;
  url: string;
  publishedAt: Date | null;
}

/** Parse HTML pratinjau channel Telegram. */
export function parseTelegramHtml(html: string, channel: string): TelegramItem[] {
  const $ = cheerio.load(html);
  const items: TelegramItem[] = [];

  $("div.tgme_widget_message").each((_index, element) => {
    const node = $(element);
    const text = node.find("div.tgme_widget_message_text").first().text().trim();
    if (!text) return;

    const postId = node.attr("data-post") ?? "";
    const messageId = postId.split("/")[1] ?? "";
    const datetime = node.find("time").first().attr("datetime");

    items.push({
      text,
      url: messageId ? `https://t.me/${channel}/${messageId}` : `https://t.me/${channel}`,
      publishedAt: datetime ? new Date(datetime) : null,
    });
  });

  return items;
}

/** Mengambil pesan dari channel Telegram publik. */
export async function fetchTelegramChannel(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const channel = input.target.replace(/^@/, "").trim();
  const url = `https://t.me/s/${encodeURIComponent(channel)}`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Telegram tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const html = await fetchText(url);

    if (html.includes("Telegram: Contact @")) {
      return {
        items: [],
        status: "TIDAK_DITEMUKAN",
        message: `Channel @${channel} tidak ditemukan atau privat.`,
      };
    }

    const rawItems = parseTelegramHtml(html, channel);
    if (rawItems.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Channel @${channel} tidak menampilkan pesan.`,
      };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      title: raw.text.slice(0, 200),
      description: raw.text.slice(0, 500),
      author: `@${channel}`,
      imageUrl: null,
      publishedAt: raw.publishedAt && !Number.isNaN(raw.publishedAt.getTime()) ? raw.publishedAt : null,
      relevance: scoreResearchRelevance(raw.text, [input.keyword]),
      source: `@${channel}`,
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil channel Telegram",
    };
  }
}
```

- [x] **Step 5: Implementasikan `youtube.ts`**

Buat `backend/src/services/socialResearch/fetchers/youtube.ts`:

```ts
/**
 * Fetcher channel YouTube lewat halaman channel publik.
 *
 * PENTING — dua hal yang sudah diverifikasi lewat probe:
 *
 * 1. `youtube.com/results` (pencarian) **dilarang** robots.txt. Yang dipakai
 *    hanya `youtube.com/@<handle>/videos`, yang diizinkan.
 * 2. Tanpa cookie `CONSENT=...`, `ytInitialData` tidak memuat daftar video
 *    (hasil parsing = 0). Dengan cookie itu, 30 video terbaca pada probe.
 *
 * Struktur video berada di `lockupViewModel` (bukan `videoRenderer` lagi).
 */

import { assertSafeUrl } from "@/utils/ssrf";
import { buildHeaders, HTTP_TIMEOUT_MS } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Cookieconsent yang dipakai YouTube untuk memuat daftar video. */
const YOUTUBE_CONSENT_COOKIE =
  "CONSENT=YES+cb.20210328-17-p0.en+FX+119; SOCS=CAI";

/** Satu video mentah hasil parse `ytInitialData`. */
interface YouTubeVideo {
  videoId: string;
  title: string;
  publishedHint: string | null;
}

/** Parse objek `ytInitialData` menjadi daftar video. */
export function parseYouTubeInitialData(raw: string): YouTubeVideo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const videos: YouTubeVideo[] = [];
  const seen = new Set<string>();

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;

    const record = node as Record<string, unknown>;

    const lockup = record.lockupViewModel as Record<string, unknown> | undefined;
    if (lockup && typeof lockup === "object") {
      const videoId = typeof lockup.contentId === "string" ? lockup.contentId : null;
      const metadata = lockup.metadata as Record<string, unknown> | undefined;
      const metadataViewModel = metadata?.lockupMetadataViewModel as
        | Record<string, unknown>
        | undefined;
      const titleContainer = metadataViewModel?.title as Record<string, unknown> | undefined;
      const title =
        typeof titleContainer?.content === "string" ? titleContainer.content : null;

      if (videoId && title && !seen.has(videoId)) {
        seen.add(videoId);
        videos.push({ videoId, title, publishedHint: null });
      }
    }

    Object.values(record).forEach(walk);
  };

  walk(parsed);
  return videos;
}

/** Mengambil daftar video terbaru dari channel YouTube. */
export async function fetchYouTubeChannel(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const handle = input.target.replace(/^@/, "").trim();
  const url = `https://www.youtube.com/@${encodeURIComponent(handle)}/videos`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "YouTube tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    await assertSafeUrl(url);

    const response = await fetch(url, {
      headers: buildHeaders({
        Cookie: YOUTUBE_CONSENT_COOKIE,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      redirect: "follow",
    });

    if (!response.ok) {
      return {
        items: [],
        status: "ERROR",
        message: `Halaman channel membalas status ${response.status}.`,
      };
    }

    const html = await response.text();
    const marker = "var ytInitialData = ";
    const start = html.indexOf(marker);

    if (start < 0) {
      return {
        items: [],
        status: "TIDAK_DITEMUKAN",
        message: `Channel @${handle} tidak ditemukan.`,
      };
    }

    const slice = html.slice(start + marker.length);
    const end = slice.indexOf(";</script>");
    const rawJson = end > 0 ? slice.slice(0, end) : slice;

    const videos = parseYouTubeInitialData(rawJson);
    if (videos.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Channel @${handle} tidak menampilkan video.`,
      };
    }

    const items: ResearchItem[] = videos.slice(0, input.limit).map((video) => ({
      url: `https://www.youtube.com/watch?v=${video.videoId}`,
      title: video.title,
      description: null,
      author: `@${handle}`,
      imageUrl: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
      publishedAt: null,
      relevance: scoreResearchRelevance(video.title, [input.keyword]),
      source: `@${handle}`,
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil channel YouTube",
    };
  }
}
```

- [x] **Step 6: Implementasikan `mastodon.ts`**

Buat `backend/src/services/socialResearch/fetchers/mastodon.ts`:

```ts
/**
 * Fetcher tag Mastodon lewat API timeline publik.
 *
 * `mastodon.social/api/v1/timelines/tag/<tag>` adalah endpoint publik yang
 * diizinkan robots.txt dan tidak butuh token.
 */

import { fetchJson } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Bentuk data status Mastodon yang dipakai modul ini. */
interface MastodonStatus {
  url?: string;
  content?: string;
  created_at?: string;
  account?: { acct?: string; display_name?: string; avatar?: string };
}

/** Satu status mentah hasil parse JSON Mastodon. */
interface MastodonItem {
  url: string;
  text: string;
  publishedAt: Date | null;
  author: string | null;
  imageUrl: string | null;
}

/** Mengubah HTML (yang dipakai `content` Mastodon) menjadi teks polos. */
function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse array status Mastodon menjadi item mentah. */
export function parseMastodonJson(payload: MastodonStatus[]): MastodonItem[] {
  if (!Array.isArray(payload)) return [];

  return payload
    .map((status) => {
      const url = typeof status.url === "string" ? status.url : null;
      const text = stripHtml(status.content ?? "");
      if (!url || !text) return null;

      const created = status.created_at ? new Date(status.created_at) : null;

      return {
        url,
        text,
        publishedAt: created && !Number.isNaN(created.getTime()) ? created : null,
        author: status.account?.acct ?? null,
        imageUrl: status.account?.avatar ?? null,
      } satisfies MastodonItem;
    })
    .filter((item): item is MastodonItem => item !== null);
}

/** Mengambil status dari tag Mastodon. */
export async function fetchMastodonTag(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const tag = input.target.replace(/^#/, "").trim();
  const url = `https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(
    tag
  )}?limit=${Math.min(Math.max(input.limit, 1), 40)}`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Mastodon tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const payload = await fetchJson<MastodonStatus[]>(url);
    const rawItems = parseMastodonJson(payload);

    if (rawItems.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Tag #${tag} tidak memiliki status.`,
      };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      title: raw.text.slice(0, 200),
      description: raw.text.slice(0, 500),
      author: raw.author,
      imageUrl: raw.imageUrl,
      publishedAt: raw.publishedAt,
      relevance: scoreResearchRelevance(raw.text, [input.keyword]),
      source: `#${tag}`,
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil tag Mastodon",
    };
  }
}
```

- [x] **Step 7: Implementasikan `rssFeed.ts`**

Buat `backend/src/services/socialResearch/fetchers/rssFeed.ts`:

```ts
/**
 * Fetcher feed RSS/Atom generik.
 *
 * Dipakai untuk situs konstruksi Indonesia yang menyediakan feed —
 * `bangunrumah.com/feed`, `griyaonline.com/sitemap.rss`, `99.co/blog/feed`.
 */

import Parser from "rss-parser";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Instance parser RSS — dibuat sekali karena stateless. */
const parser = new Parser({
  timeout: 20_000,
  headers: { "User-Agent": "SanataResearchBot/1.0" },
});

/** Mengambil item dari sebuah feed RSS/Atom. */
export async function fetchRssFeed(input: FetchInput): Promise<ResearchFetcherResult> {
  const url = input.target.trim();

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Feed ini tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const feed = await parser.parseURL(url);
    const entries = feed.items ?? [];

    if (entries.length === 0) {
      return { items: [], status: "GAGAL_SUNYI", message: "Feed tidak berisi item." };
    }

    const items: ResearchItem[] = entries.slice(0, input.limit).map((entry) => {
      const title = (entry.title ?? "").trim();
      const description = (entry.contentSnippet ?? entry.content ?? "").trim();
      const publishedAt = entry.isoDate ? new Date(entry.isoDate) : null;

      return {
        url: entry.link ?? url,
        title,
        description: description || null,
        author: entry.creator ?? entry.author ?? null,
        imageUrl: (entry.enclosures ?? []).find((e) => e.type?.startsWith("image/"))?.url ?? null,
        publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
        relevance: scoreResearchRelevance(`${title} ${description}`, [input.keyword]),
        source: feed.title ?? url,
      };
    });

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil feed",
    };
  }
}
```

**Catatan:** `rss-parser` sudah ada di `backend/package.json` (versi `^3.13.0`).

- [x] **Step 8: Implementasikan `index.ts`**

Buat `backend/src/services/socialResearch/fetchers/index.ts`:

```ts
/**
 * Registrasi fetcher per jenis sumber.
 *
 * Satu tempat ini yang memetakan `ResearchSourceKind` ke implementasinya,
 * sehingga orkestrator tak perlu tahu detail tiap sumber.
 */

import { fetchBingNews } from "@/services/socialResearch/fetchers/bingNews";
import { fetchMastodonTag } from "@/services/socialResearch/fetchers/mastodon";
import { fetchRssFeed } from "@/services/socialResearch/fetchers/rssFeed";
import { fetchTelegramChannel } from "@/services/socialResearch/fetchers/telegram";
import { fetchYouTubeChannel } from "@/services/socialResearch/fetchers/youtube";
import type { FetchInput, ResearchFetcherResult, ResearchSourceKind } from "@/services/socialResearch/types";

/** Fetcher per jenis sumber. */
export const FETCHERS: Record<
  ResearchSourceKind,
  (input: FetchInput) => Promise<ResearchFetcherResult>
> = {
  BING_NEWS: fetchBingNews,
  TELEGRAM_CHANNEL: fetchTelegramChannel,
  YOUTUBE_CHANNEL: fetchYouTubeChannel,
  MASTODON_TAG: fetchMastodonTag,
  RSS_FEED: fetchRssFeed,
};

/** Mengambil fetcher untuk sebuah jenis sumber. */
export function getFetcher(
  kind: ResearchSourceKind
): (input: FetchInput) => Promise<ResearchFetcherResult> {
  return FETCHERS[kind];
}
```

- [x] **Step 9: Jalankan test untuk memastikan hijau**

Run: `cd backend && npx vitest run tests/socialResearch/fetchers.test.ts`
Expected: PASS — 4 test file blocks (3 describe groups + fetchers) … secara spesifik "Tests 9 passed".

Kalau ada failure, perbaiki **parser** (bukan test) sampai sesuai ekspektasi di atas.

- [x] **Step 10: Commit**

```bash
git add backend/src/services/socialResearch/fetchers backend/tests/socialResearch/fetchers.test.ts
git commit -m "feat(research): fetcher Bing News, Telegram, YouTube, Mastodon, dan RSS"
```

---

### Task 4: Orkestrasi Riset + Service Sumber (CRUD & Probe)

**Files:**
- Create: `backend/src/services/socialResearch/source.service.ts`
- Create: `backend/src/services/socialResearch/research.service.ts`
- Test: `backend/tests/socialResearch/research.service.test.ts`

**Interfaces:**
- Consumes: Task 3 `getFetcher(kind)` + `FetchInput`; Task 2 `expandKeywords`, `isConstructionRelevant`, `scoreResearchRelevance`; Task 1 model Prisma `researchSource`.
- Produces:
  - `source.service.ts`:
    - `listResearchSources(options?: { kind?: ResearchSourceKind }): Promise<ResearchSourceRecord[]>`
    - `createResearchSource(input: { kind; name; identifier }): Promise<ResearchSourceRecord>`
    - `updateResearchSource(id: string, input: { name?; identifier?; isEnabled? }): Promise<ResearchSourceRecord>`
    - `deleteResearchSource(id: string): Promise<void>`
    - `probeResearchSource(id: string): Promise<ResearchSourceOutcome>`
    - tipe `ResearchSourceRecord` = `{ id; kind; name; identifier; isEnabled; lastRunAt: Date | null; lastStatus: string | null; lastItemCount: number | null; lastMessage: string | null; createdAt: Date; updatedAt: Date }`
  - `research.service.ts`:
    - `runResearch(input: ResearchInput): Promise<ResearchResult>`
    - `BUILTIN_SOURCES: ResearchSourceDescriptor[]` — sumber bawaan yang selalu tersedia (Bing News + tag Mastodon default).
    - tipe `ResearchSourceDescriptor` = `{ kind: ResearchSourceKind; name: string; identifier: string; isBuiltin: true }`

**Aturan orkestrasi (inti modul — harus persis):**

1. Tentukan daftar sumber:
   - Jika `input.sourceIds` diberikan → sumber dari DB dengan `id` Those, **hanya** yang `isEnabled`.
   - Jika tidak → gabungan `BUILTIN_SOURCES` + semua sumber DB yang `isEnabled`.
2. `keywordsUsed = input.expand === false ? [keyword] : expandKeywords(keyword)`.
3. Untuk **tiap** sumber, jalankan fetcher untuk **tiap** keyword turunan **secara paralel** (`Promise.allSettled`) — semua keyword pada satu sumber boleh berjalan bersamaan.
4. Gabungkan item per sumber; dedup **per sumber** berdasarkan URL.
5. Buang item yang `isConstructionRelevant(title + description)` bernilai `false` — kecuali item itu mengandung kata kunci asli secara persis (frasa utuh), karena itu hasil yang paling relevan.
6. Skor akhir item = skor dari fetcher **dikalikan** bobot kecocokan keyword: item yang cocok dengan frasa panjang mendapat skor lebih tinggi. Implementasikan dengan `scoreResearchRelevance(text, keywordsUsed)`.
7. Dedup **lintas sumber** berdasarkan URL kanonik (pertahankan item dengan skor tertinggi).
8. Urutkan: skor relevansi DESC, lalu `publishedAt` DESC (null terakhir).
9. Potong ke `input.limit` (bawaan 30).
10. `sources` = status per sumber **selalu** terisi (termasuk sumber yang 0 item). Sumber yang gagal masuk juga ke `errors` dengan pesan ringkas.

**Sumber bawaan (BUILTIN_SOURCES) — sudah diverifikasi hidup saat probe:**

| kind | name | identifier |
|---|---|---|
| `BING_NEWS` | "Bing News" | `bing` |
| `MASTODON_TAG` | "Mastodon #bangunrumah" | `bangunrumah` |

**Catatan tentang `probeResearchSource`:** probe memanggil fetcher dengan `keyword` dari nama sumber bila tak ada keyword — memakai keyword generik `"bangun rumah"` supaya hasilnya tetap relevan, dan **menyimpan** `lastRunAt`, `lastStatus`, `lastItemCount`, `lastMessage` ke baris DB.

- [x] **Step 1: Tulis failing test untuk orkestrasi (mock fetcher)**

Buat `backend/tests/socialResearch/research.service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test orkestrasi memakai fetcher yang di-mock — tidak ada request jaringan.
 *
 * Yang diuji: gabungan multi-sumber, dedup, filter relevansi konstruksi,
 * dan status per sumber yang selalu terisi.
 */
const fetchMock = vi.fn();

vi.mock("@/services/socialResearch/fetchers", () => ({
  getFetcher: () => fetchMock,
}));

vi.mock("@/services/socialResearch/source.service", () => ({
  listResearchSources: vi.fn(async () => []),
}));

import { runResearch } from "@/services/socialResearch/research.service";
import { listResearchSources } from "@/services/socialResearch/source.service";

describe("runResearch", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(listResearchSources).mockResolvedValue([]);
  });

  it("mengembalikan status sumber walau tidak ada item", async () => {
    fetchMock.mockResolvedValue({ items: [], status: "GAGAL_SUNYI", message: "Feed kosong." });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items).toHaveLength(0);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources[0].status).toBe("GAGAL_SUNYI");
  });

  it("menggabungkan item dari beberapa sumber", async () => {
    // Mock berbasis `target`, bukan urutan pemanggilan: orkestrator memanggil
    // fetcher untuk SETIAP keyword turunan, jadi urutan call tak stabil.
    fetchMock.mockImplementation(async (input: { target: string }) => {
      if (input.target === "bing") {
        return {
          items: [
            {
              url: "https://a.test/1",
              title: "Biaya bangun rumah 3 juta",
              description: "Panduan bangun rumah",
              author: null,
              imageUrl: null,
              publishedAt: null,
              relevance: 40,
              source: "Sumber A",
            },
          ],
          status: "OK",
        };
      }
      return {
        items: [
          {
            url: "https://b.test/2",
            title: "Renovasi dapur rumah",
            description: null,
            author: null,
            imageUrl: null,
            publishedAt: null,
            relevance: 30,
            source: "Sumber B",
          },
        ],
        status: "OK",
      };
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items.length).toBeGreaterThanOrEqual(2);
    expect(result.sources).toHaveLength(2);
    expect(result.sources.every((s) => s.status === "OK")).toBe(true);
  });

  it("membuang item yang tidak relevan dengan konstruksi", async () => {
    fetchMock.mockResolvedValue({
      items: [
        {
          url: "https://a.test/1",
          title: "Resep nasi goreng ayam",
          description: "Resep dapur",
          author: null,
          imageUrl: null,
          publishedAt: null,
          relevance: 40,
          source: "Sumber A",
        },
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items).toHaveLength(0);
  });

  it("membuang duplikat URL antar sumber", async () => {
    const item = {
      url: "https://a.test/1",
      title: "Biaya bangun rumah",
      description: null,
      author: null,
      imageUrl: null,
      publishedAt: null,
      relevance: 40,
      source: "Sumber A",
    };
    fetchMock.mockResolvedValue({ items: [item], status: "OK" });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    const matching = result.items.filter((i) => i.url === "https://a.test/1");
    expect(matching).toHaveLength(1);
  });

  it("menyimpan kegagalan sumber ke daftar errors", async () => {
    fetchMock.mockResolvedValue({
      items: [],
      status: "ERROR",
      message: "Timeout.",
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].message).toContain("Timeout");
  });

  it("memakai seluruh keyword turunan bila ekspansi aktif", async () => {
    fetchMock.mockResolvedValue({ items: [], status: "GAGAL_SUNYI" });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.keywordsUsed).toContain("biaya bangun rumah");
    expect(result.keywordsUsed.length).toBeGreaterThan(1);
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/research.service.test.ts`
Expected: FAIL — "Cannot find package '@/services/socialResearch/research.service'".

- [x] **Step 3: Implementasikan `source.service.ts`**

Buat `backend/src/services/socialResearch/source.service.ts`:

```ts
/**
 * Layanan sumber terkonfigurasi untuk riset topik konstruksi.
 *
 * Menyimpan konfigurasi (channel Telegram, feed RSS, channel YouTube, tag
 * Mastodon) dan status percobaan terakhir, sehingga panel admin bisa
 * menampilkan kesehatan tiap sumber tanpa menjalankan riset.
 */

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  FetchInput,
  ResearchSourceKind,
  ResearchSourceOutcome,
} from "@/services/socialResearch/types";

/** Bentuk baris `ResearchSource` yang dikembalikan ke pemanggil. */
export interface ResearchSourceRecord {
  id: string;
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isEnabled: boolean;
  lastRunAt: Date | null;
  lastStatus: string | null;
  lastItemCount: number | null;
  lastMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Keyword generik untuk probe sumber tanpa keyword khusus. */
const PROBE_KEYWORD = "bangun rumah";

/** Daftar semua sumber tersimpan, opsional difilter jenisnya. */
export async function listResearchSources(
  options: { kind?: ResearchSourceKind } = {}
): Promise<ResearchSourceRecord[]> {
  const rows = await prisma.researchSource.findMany({
    where: options.kind ? { kind: options.kind } : undefined,
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });

  return rows as ResearchSourceRecord[];
}

/** Menormalkan identifier: Telegram & YouTube tanpa `@`, Mastodon tanpa `#`. */
function normalizeIdentifier(kind: ResearchSourceKind, identifier: string): string {
  const trimmed = identifier.trim();
  if (kind === "TELEGRAM_CHANNEL" || kind === "YOUTUBE_CHANNEL") {
    return trimmed.replace(/^@/, "");
  }
  if (kind === "MASTODON_TAG") {
    return trimmed.replace(/^#/, "");
  }
  return trimmed;
}

/** Menambah sumber baru. */
export async function createResearchSource(input: {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
}): Promise<ResearchSourceRecord> {
  const identifier = normalizeIdentifier(input.kind, input.identifier);
  if (!identifier) {
    throw ApiError.badRequest("Identifier sumber tidak boleh kosong.");
  }

  const existing = await prisma.researchSource.findUnique({
    where: { kind_identifier: { kind: input.kind, identifier } },
    select: { id: true },
  });
  if (existing) {
    throw ApiError.badRequest("Sumber dengan jenis dan identifier yang sama sudah ada.");
  }

  const created = await prisma.researchSource.create({
    data: { kind: input.kind, name: input.name.trim(), identifier },
  });

  return created as ResearchSourceRecord;
}

/** Memperbarui sumber. */
export async function updateResearchSource(
  id: string,
  input: { name?: string; identifier?: string; isEnabled?: boolean }
): Promise<ResearchSourceRecord> {
  const current = await prisma.researchSource.findUnique({ where: { id } });
  if (!current) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }

  const identifier =
    input.identifier !== undefined
      ? normalizeIdentifier(current.kind, input.identifier)
      : current.identifier;

  const updated = await prisma.researchSource.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.identifier !== undefined ? { identifier } : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
    },
  });

  return updated as ResearchSourceRecord;
}

/** Menghapus sumber. */
export async function deleteResearchSource(id: string): Promise<void> {
  const current = await prisma.researchSource.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!current) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }
  await prisma.researchSource.delete({ where: { id } });
}

/**
 * Menguji satu sumber dan menyimpan status hasilnya.
 *
 * Status disimpan agar panel admin bisa menampilkan sumber yang rusak
 * tanpa harus menjalankan riset ulang.
 */
export async function probeResearchSource(
  id: string
): Promise<ResearchSourceOutcome> {
  const source = await prisma.researchSource.findUnique({ where: { id } });
  if (!source) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }

  const fetcher = getFetcher(source.kind as ResearchSourceKind);
  const input: FetchInput = {
    target: source.identifier,
    keyword: PROBE_KEYWORD,
    limit: 10,
  };

  const result = await fetcher(input);

  await prisma.researchSource.update({
    where: { id },
    data: {
      lastRunAt: new Date(),
      lastStatus: result.status,
      lastItemCount: result.items.length,
      lastMessage: result.message ?? null,
    },
  });

  return {
    label: source.name,
    kind: source.kind as ResearchSourceKind,
    status: result.status,
    itemCount: result.items.length,
    message: result.message,
  };
}
```

- [x] **Step 4: Implementasikan `research.service.ts`**

Buat `backend/src/services/socialResearch/research.service.ts`:

```ts
/**
 * Orkestrasi riset topik konstruksi.
 *
 * Menggabungkan beberapa sumber, mengekstensikan keyword, membuang hasil
 * tak relevan, dan **selalu** mengembalikan status tiap sumber — supaya
 * sumber yang mati terlihat jelas, bukan hilang diam-diam.
 */

import { logger } from "@/lib/logger";
import { getFetcher } from "@/services/socialResearch/fetchers";
import {
  expandKeywords,
  isConstructionRelevant,
  scoreResearchRelevance,
} from "@/services/socialResearch/keywords";
import { listResearchSources } from "@/services/socialResearch/source.service";
import type {
  FetchInput,
  ResearchInput,
  ResearchItem,
  ResearchResult,
  ResearchSourceKind,
  ResearchSourceOutcome,
} from "@/services/socialResearch/types";

/** Sumber bawaan yang selalu tersedia tanpa konfigurasi. */
export interface ResearchSourceDescriptor {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isBuiltin: true;
}

/** Sumber bawaan — sudah diverifikasi hidup saat probe. */
export const BUILTIN_SOURCES: ResearchSourceDescriptor[] = [
  { kind: "BING_NEWS", name: "Bing News", identifier: "bing", isBuiltin: true },
  {
    kind: "MASTODON_TAG",
    name: "Mastodon #bangunrumah",
    identifier: "bangunrumah",
    isBuiltin: true,
  },
];

/** Batas item akhir bila pemanggil tidak menentukan. */
const DEFAULT_FINAL_LIMIT = 30;

/** Batas item per sumber bila pemanggil tidak menentukan. */
const DEFAULT_PER_SOURCE_LIMIT = 15;

/** Satu sumber yang akan dicoba dalam satu putaran riset. */
interface Target {
  label: string;
  kind: ResearchSourceKind;
  identifier: string;
}

/** Menggabungkan sumber bawaan + sumber terkonfigurasi. */
async function resolveTargets(sourceIds?: string[]): Promise<Target[]> {
  const configured = await listResearchSources();

  const enabled = configured.filter((source) => source.isEnabled);
  const selected =
    sourceIds && sourceIds.length > 0
      ? enabled.filter((source) => sourceIds.includes(source.id))
      : enabled;

  const targets: Target[] = [
    ...BUILTIN_SOURCES.map((source) => ({
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
    })),
    ...selected.map((source) => ({
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
    })),
  ];

  return targets;
}

/** Menghapus item duplikat berdasarkan URL, mempertahankan skor tertinggi. */
function dedupeByUrl(items: ResearchItem[]): ResearchItem[] {
  const best = new Map<string, ResearchItem>();

  for (const item of items) {
    const current = best.get(item.url);
    if (!current || item.relevance > current.relevance) {
      best.set(item.url, item);
    }
  }

  return Array.from(best.values());
}

/** Menjalankan riset lintas sumber. */
export async function runResearch(input: ResearchInput): Promise<ResearchResult> {
  const keyword = input.keyword.trim();
  const keywordsUsed = input.expand === false ? [keyword] : expandKeywords(keyword);
  const limitPerSource = input.limitPerSource ?? DEFAULT_PER_SOURCE_LIMIT;
  const finalLimit = input.limit ?? DEFAULT_FINAL_LIMIT;

  const targets = await resolveTargets(input.sourceIds);
  const outcomes: ResearchSourceOutcome[] = [];
  const errors: Array<{ source: string; message: string }> = [];
  const collected: ResearchItem[] = [];

  await Promise.all(
    targets.map(async (target) => {
      const fetcher = getFetcher(target.kind);

      const results = await Promise.allSettled(
        keywordsUsed.map((derivedKeyword) => {
          const fetchInput: FetchInput = {
            target: target.identifier,
            keyword: derivedKeyword,
            limit: limitPerSource,
          };
          return fetcher(fetchInput);
        })
      );

      const items: ResearchItem[] = [];
      let status: ResearchSourceOutcome["status"] = "OK";
      let message: string | undefined;

      for (const result of results) {
        if (result.status === "fulfilled") {
          items.push(...result.value.items);
          if (result.value.status !== "OK" && status === "OK") {
            status = result.value.status;
            message = result.value.message;
          }
        } else {
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason);
          if (status === "OK") {
            status = "ERROR";
            message = reason;
          }
        }
      }

      const unique = dedupeByUrl(items);

      // Skor akhir dihitung ulang terhadap seluruh keyword turunan supaya
      // item yang cocok frasa panjang dianggap lebih relevan.
      const scored = unique.map((item) => ({
        ...item,
        relevance: scoreResearchRelevance(
          `${item.title} ${item.description ?? ""}`,
          keywordsUsed
        ),
      }));

      const relevant = scored.filter((item) => {
        const text = `${item.title} ${item.description ?? ""}`;
        if (isConstructionRelevant(text)) return true;
        // Frasa keyword asli yang muncul persis tetap dipertahankan —
        // itu hasil paling relevan.
        return keywordsUsed.some((k) => text.toLowerCase().includes(k.toLowerCase()));
      });

      if (relevant.length === 0 && status === "OK") {
        status = "GAGAL_SUNYI";
        message = message ?? "Tidak ada hasil yang relevan dengan konstruksi.";
      }

      outcomes.push({
        label: target.label,
        kind: target.kind,
        status,
        itemCount: relevant.length,
        message,
      });

      if (status !== "OK") {
        errors.push({
          source: target.label,
          message: message ?? `Status ${status}`,
        });
      }

      collected.push(...relevant);
    })
  );

  const deduped = dedupeByUrl(collected).sort((a, b) => {
    if (b.relevance !== a.relevance) return b.relevance - a.relevance;
    const aTime = a.publishedAt?.getTime() ?? 0;
    const bTime = b.publishedAt?.getTime() ?? 0;
    return bTime - aTime;
  });

  logger.info(
    `[social-research] "${keyword}": ${deduped.length} item dari ${outcomes.length} sumber`
  );

  return {
    items: deduped.slice(0, finalLimit),
    sources: outcomes.sort((a, b) => b.itemCount - a.itemCount),
    keywordsUsed,
    errors,
  };
}
```

- [x] **Step 5: Jalankan test untuk memastikan hijau**

Run: `cd backend && npx vitest run tests/socialResearch/research.service.test.ts`
Expected: PASS — 6 tests passed.

- [x] **Step 6: Jalankan seluruh test backend**

Run: `cd backend && npx vitest run`
Expected: PASS — semua test file hijau (smoke, keywords, robots, fetchers, research.service).

- [x] **Step 7: Commit**

```bash
git add backend/src/services/socialResearch/source.service.ts backend/src/services/socialResearch/research.service.ts backend/tests/socialResearch/research.service.test.ts
git commit -m "feat(research): orkestrasi riset lintas sumber dan service sumber"
```

---

### Task 5: Validator, Controller, dan Route API Riset

**Files:**
- Create: `backend/src/validators/socialResearch.validator.ts`
- Create: `backend/src/controllers/socialResearch.controller.ts`
- Modify: `backend/src/routes/socialTopic.routes.ts` (tambah blok `/research/*` **di atas** `DELETE /:id`)

**Interfaces:**
- Consumes: Task 4 `runResearch(input: ResearchInput)`, `listResearchSources`, `createResearchSource`, `updateResearchSource`, `deleteResearchSource`, `probeResearchSource`; Task 1 enum Prisma.
- Produces (HTTP):
  - `GET /api/social-topics/research/sources` → `{ success, data: ResearchSourceRecord[] }`
  - `POST /api/social-topics/research/sources` → `{ success, data: ResearchSourceRecord }`
  - `PUT /api/social-topics/research/sources/:id` → `{ success, data: ResearchSourceRecord }`
  - `DELETE /api/social-topics/research/sources/:id` → `{ success }`
  - `POST /api/social-topics/research/sources/:id/probe` → `{ success, data: ResearchSourceOutcome }`
  - `POST /api/social-topics/research/search` → `{ success, data: { items, sources, keywordsUsed, errors } }`

**Catatan urutan route (WAJIB):** Express mencocokkan path berurutan. `GET /:id` / `DELETE /:id` yang sudah ada akan menelan `/research/sources` bila route research didaftarkan **sesudah**nya. Blok `/research` wajib di atas `router.delete("/:id", ...)`.

- [x] **Step 1: Tulis validator**

Buat `backend/src/validators/socialResearch.validator.ts`:

```ts
import { z } from "zod";

/**
 * Validasi endpoint riset topik konstruksi.
 *
 * `kind` dibatasi pada lima jenis sumber yang punya fetcher. `identifier`
 * dibatasi 500 karakter — untuk RSS feed berupa URL, untuk Telegram/YouTube
 * berupa username, untuk Mastodon berupa nama tag.
 */

/** Jenis sumber yang punya fetcher. */
export const researchSourceKindSchema = z.enum([
  "TELEGRAM_CHANNEL",
  "RSS_FEED",
  "YOUTUBE_CHANNEL",
  "MASTODON_TAG",
  "BING_NEWS",
]);

/** Input pencarian riset. */
export const researchSearchSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  /** Id sumber terkonfigurasi yang dipakai; kosong = semua sumber. */
  sourceIds: z.array(z.string()).max(30).optional(),
  /** Aktifkan ekspansi keyword tematik. */
  expand: z.boolean().optional().default(true),
  /** Batas item per sumber. */
  limitPerSource: z.coerce.number().int().min(1).max(50).optional(),
  /** Batas item akhir. */
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Input pembuatan sumber. */
export const researchSourceCreateSchema = z.object({
  kind: researchSourceKindSchema,
  name: z.string().min(2, "Nama sumber minimal 2 karakter.").max(120),
  identifier: z
    .string()
    .min(1, "Identifier sumber wajib diisi.")
    .max(500, "Identifier maksimal 500 karakter."),
});

/** Input pembaruan sumber. */
export const researchSourceUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  identifier: z.string().min(1).max(500).optional(),
  isEnabled: z.boolean().optional(),
});
```

- [x] **Step 2: Tulis controller**

Buat `backend/src/controllers/socialResearch.controller.ts`:

```ts
/**
 * Controller riset topik konstruksi.
 *
 * Terpisah dari `socialTopic.controller.ts` karena modul ini punya sumber
 * dan status sendiri; flow Riset Topik lama tidak boleh berubah.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as researchService from "@/services/socialResearch/research.service";
import * as sourceService from "@/services/socialResearch/source.service";
import {
  researchSearchSchema,
  researchSourceCreateSchema,
  researchSourceUpdateSchema,
} from "@/validators/socialResearch.validator";

/** GET /api/social-topics/research/sources */
export const listSources = asyncHandler(async (_req: Request, res: Response) => {
  const data = await sourceService.listResearchSources();
  res.json({ success: true, data });
});

/** POST /api/social-topics/research/sources */
export const createSource = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSourceCreateSchema.parse(req.body);
  const data = await sourceService.createResearchSource(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ResearchSource",
    entityId: data.id,
    meta: { kind: data.kind, identifier: data.identifier },
  });

  res.status(201).json({ success: true, data });
});

/** PUT /api/social-topics/research/sources/:id */
export const updateSource = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSourceUpdateSchema.parse(req.body);
  const data = await sourceService.updateResearchSource(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ResearchSource",
    entityId: data.id,
    meta: { kind: data.kind, identifier: data.identifier },
  });

  res.json({ success: true, data });
});

/** DELETE /api/social-topics/research/sources/:id */
export const deleteSource = asyncHandler(async (req: Request, res: Response) => {
  await sourceService.deleteResearchSource(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ResearchSource",
    entityId: req.params.id,
  });

  res.json({ success: true });
});

/** POST /api/social-topics/research/sources/:id/probe */
export const probeSource = asyncHandler(async (req: Request, res: Response) => {
  const data = await sourceService.probeResearchSource(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ResearchSource",
    entityId: req.params.id,
    meta: { status: data.status, itemCount: data.itemCount },
  });

  res.json({ success: true, data });
});

/** POST /api/social-topics/research/search */
export const searchResearch = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSearchSchema.parse(req.body);
  const result = await researchService.runResearch({
    keyword: input.keyword,
    sourceIds: input.sourceIds,
    expand: input.expand,
    limitPerSource: input.limitPerSource,
    limit: input.limit,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialTopic",
    entityId: `research:${input.keyword}`,
    meta: {
      keyword: input.keyword,
      found: result.items.length,
      sources: result.sources.length,
    },
  });

  res.json({ success: true, data: result });
});
```

- [x] **Step 3: Daftarkan route**

Di `backend/src/routes/socialTopic.routes.ts`, tambahkan import:

```ts
import * as researchController from "@/controllers/socialResearch.controller";
```

Lalu tambahkan blok route **sebelum** `router.delete("/:id", ...)`:

```ts
/* ---------------------- Riset topik konstruksi ---------------------- */

/**
 * PENTING — blok ini wajib DI ATAS `router.delete("/:id", ...)`.
 *
 * Express mencocokkan path berurutan. Route `/research/sources` akan
 * tertangkap `/:id` bila didaftarkan belakangan dan membalas 404.
 */
router.get("/research/sources", researchController.listSources);
router.post("/research/sources", writeLimiter, researchController.createSource);
router.put("/research/sources/:id", writeLimiter, researchController.updateSource);
router.delete("/research/sources/:id", writeLimiter, researchController.deleteSource);
router.post("/research/sources/:id/probe", writeLimiter, researchController.probeSource);
router.post("/research/search", writeLimiter, researchController.searchResearch);
```

Tambahkan juga import `writeLimiter` di baris import middleware yang sudah ada:

```ts
import { writeLimiter } from "@/middleware/rateLimiters";
```

**Verifikasi posisi:** blok `/research` harus berada setelah blok `/schedules` dan sebelum `/* ------------------------------ Topik (lanjutan) ------------------------------ */` yang memuat `router.delete("/:id", ...)`.

- [x] **Step 4: Jalankan typecheck backend**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: tanpa error TypeScript. Bila ada error soal `recordAudit` atau `ApiError.notFound`, perbaiki signature-nya sesuai definisi yang sebenarnya ada di `backend/src/services/auditLog.service.ts` dan `backend/src/utils/ApiError.ts`.

- [x] **Step 5: Uji endpoint secara manual (backend harus jalan)**

Jalankan backend dari root repo: `npm run dev:backend` (terminal terpisah), lalu:

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).data?.accessToken||JSON.parse(s).accessToken||''))")
```

Lalu:
```bash
curl -s -X POST http://localhost:5000/api/social-topics/research/search \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"keyword":"biaya bangun rumah","limit":5}'
```
Expected: JSON berisi `data.items` (array), `data.sources` (array, ≥2 entri, tiap entri punya `status` & `itemCount`), `data.keywordsUsed` (≥2), `data.errors`.

Bila `data.items` kosong padahal `data.sources` menunjukkan `itemCount > 0`, filter relevansi terlalu ketat — longgarkan `CONSTRUCTION_TERMS` (Task 2) **tanpa** mengaktifkan kembali pencocokan substring.

- [x] **Step 6: Jalankan test backend**

Run: `cd backend && npx vitest run`
Expected: PASS — semua test hijau.

- [x] **Step 7: Commit**

```bash
git add backend/src/validators/socialResearch.validator.ts backend/src/controllers/socialResearch.controller.ts backend/src/routes/socialTopic.routes.ts
git commit -m "feat(research): endpoint API riset topik konstruksi"
```

---

### Task 6: Panel Admin "Riset Konstruksi"

**Files:**
- Create: `frontend-next/src/lib/socialResearchResources.ts`
- Create: `frontend-next/src/lib/socialResearchClient.ts`
- Create: `frontend-next/src/lib/socialResearchApi.ts`
- Create: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/page.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchResults.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSourceManager.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/social-topics/page.tsx` (tambah sub-tab)

**Interfaces:**
- Consumes: endpoint Task 5.
- Produces:
  - `socialResearchResources.ts` → tipe `ResearchSourceKind`, `ResearchSourceStatus`, `ResearchItem`, `ResearchSourceOutcome`, `ResearchResult`, `ResearchSourceRecord`, `ResearchSourceInput`.
  - `socialResearchClient.ts` → `getResearchSources()`, `createResearchSource(input)`, `updateResearchSource(id, input)`, `deleteResearchSource(id)`, `probeResearchSource(id)`, `runResearch(input)`.
  - `socialResearchApi.ts` → fungsi yang sama, versi server (`adminApi`).
  - Halaman `/admin/social-topics/konstruksi`.

**Aturan penting (mengikuti pola yang sudah dipakai modul Riset Topik):**

- Server Component **wajib** memakai `socialResearchApi` (`adminApi`, cookie JWT). Client Component memakai `socialResearchClient` (`adminApi.client`). `adminApi.client` membaca `document.cookie` → tidak boleh dipakai di server.
- Pengambilan data di Server Component dibungkus `.catch(() => [])` supaya satu endpoint bermasalah tidak menjatuhkan halaman.
- Halaman memakai primitive dari `@/components/admin/ui`: `PageHeader`, `Panel`, `Badge`, `btn`, `inputClass`, `selectClass`, `EmptyState`, `TableWrap`, `Th`, `Td`, `Tr`.

- [x] **Step 1: Tulis tipe frontend**

Buat `frontend-next/src/lib/socialResearchResources.ts`:

```ts
/**
 * Tipe bersama untuk modul riset topik konstruksi di panel admin.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 */

/** Jenis sumber riset konstruksi. */
export type ResearchSourceKind =
  | "TELEGRAM_CHANNEL"
  | "RSS_FEED"
  | "YOUTUBE_CHANNEL"
  | "MASTODON_TAG"
  | "BING_NEWS";

/** Status percobaan sebuah sumber. */
export type ResearchSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "TIDAK_DITEMUKAN"
  | "ERROR";

/** Satu topik hasil riset. */
export interface ResearchItem {
  url: string;
  title: string;
  description: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: string | null;
  relevance: number;
  source: string;
}

/** Status per sumber. */
export interface ResearchSourceOutcome {
  label: string;
  kind: ResearchSourceKind;
  status: ResearchSourceStatus;
  itemCount: number;
  message?: string;
}

/** Sumber terkonfigurasi. */
export interface ResearchSourceRecord {
  id: string;
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isEnabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastItemCount: number | null;
  lastMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Input pembuatan sumber. */
export interface ResearchSourceInput {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
}

/** Input pembaruan sumber. */
export interface ResearchSourceUpdateInput {
  name?: string;
  identifier?: string;
  isEnabled?: boolean;
}

/** Hasil pencarian riset. */
export interface ResearchResult {
  items: ResearchItem[];
  sources: ResearchSourceOutcome[];
  keywordsUsed: string[];
  errors: Array<{ source: string; message: string }>;
}

/** Label sumber yang bisa ditampilkan di UI. */
export const RESEARCH_SOURCE_LABELS: Record<ResearchSourceKind, string> = {
  TELEGRAM_CHANNEL: "Channel Telegram",
  RSS_FEED: "Feed RSS",
  YOUTUBE_CHANNEL: "Channel YouTube",
  MASTODON_TAG: "Tag Mastodon",
  BING_NEWS: "Bing News",
};

/** Label status sumber. */
export const RESEARCH_STATUS_LABELS: Record<ResearchSourceStatus, string> = {
  OK: "Aman",
  GAGAL_SUNYI: "Kosong",
  DIBLOKIR_ROBOTS: "Dilarang robots.txt",
  TIDAK_DITEMUKAN: "Tidak ditemukan",
  ERROR: "Gagal",
};
```

- [x] **Step 2: Tulis client API (Client Component)**

Buat `frontend-next/src/lib/socialResearchClient.ts`:

```ts
/**
 * Client-side API client untuk riset topik konstruksi.
 *
 * Dipakai komponen client (form riset, pengelola sumber) yang butuh
 * interaksi langsung. Autentikasi memakai cookie access token admin yang
 * dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import type {
  ResearchResult,
  ResearchSourceInput,
  ResearchSourceOutcome,
  ResearchSourceRecord,
  ResearchSourceUpdateInput,
} from "@/lib/socialResearchResources";

/** Daftar sumber terkonfigurasi. */
export async function getResearchSources(): Promise<ResearchSourceRecord[]> {
  const res = await adminFetch<{ data: ResearchSourceRecord[] }>(
    "/social-topics/research/sources"
  );
  return res.data;
}

/** Menambah sumber baru. */
export async function createResearchSource(
  input: ResearchSourceInput
): Promise<ResearchSourceRecord> {
  const res = await adminFetch<{ data: ResearchSourceRecord }>(
    "/social-topics/research/sources",
    { method: "POST", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Memperbarui sumber. */
export async function updateResearchSource(
  id: string,
  input: ResearchSourceUpdateInput
): Promise<ResearchSourceRecord> {
  const res = await adminFetch<{ data: ResearchSourceRecord }>(
    `/social-topics/research/sources/${id}`,
    { method: "PUT", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Menghapus sumber. */
export async function deleteResearchSource(id: string): Promise<void> {
  await adminFetch(`/social-topics/research/sources/${id}`, { method: "DELETE" });
}

/** Menguji satu sumber. */
export async function probeResearchSource(
  id: string
): Promise<ResearchSourceOutcome> {
  const res = await adminFetch<{ data: ResearchSourceOutcome }>(
    `/social-topics/research/sources/${id}/probe`,
    { method: "POST" }
  );
  return res.data;
}

/** Menjalankan riset lintas sumber. */
export async function runResearch(input: {
  keyword: string;
  sourceIds?: string[];
  expand?: boolean;
  limitPerSource?: number;
  limit?: number;
}): Promise<ResearchResult> {
  const res = await adminFetch<{ data: ResearchResult }>(
    "/social-topics/research/search",
    {
      method: "POST",
      body: JSON.stringify({
        keyword: input.keyword,
        sourceIds: input.sourceIds,
        expand: input.expand ?? true,
        limitPerSource: input.limitPerSource,
        limit: input.limit,
      }),
    }
  );
  return res.data;
}
```

- [x] **Step 3: Tulis server API (Server Component)**

Buat `frontend-next/src/lib/socialResearchApi.ts`:

```ts
/**
 * Server-side API client untuk riset topik konstruksi.
 *
 * Pasangan server-side dari `socialResearchClient.ts`:
 *
 * | Konteks            | Berkas                   | Lapisan auth           |
 * |--------------------|--------------------------|------------------------|
 * | Server Component   | `socialResearchApi.ts`   | `adminApi` (cookie JWT)|
 * | Client Component   | `socialResearchClient.ts`| `adminApi.client`      |
 *
 * Pemisahan ini WAJIB: `adminApi.client` membaca `document.cookie`, dan
 * `document` tidak ada di server. Bila Server Component memakai client
 * browser, request terkirim tanpa header Authorization → backend membalas
 * 401 → halaman gagal dimuat.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type {
  ResearchResult,
  ResearchSourceRecord,
} from "@/lib/socialResearchResources";

/** Daftar sumber terkonfigurasi. */
export async function getResearchSources(): Promise<ResearchSourceRecord[]> {
  const res = await adminFetch<{ data: ResearchSourceRecord[] }>(
    "/social-topics/research/sources"
  );
  return res.data;
}

/** Menjalankan riset lintas sumber. */
export async function runResearch(input: {
  keyword: string;
  sourceIds?: string[];
  expand?: boolean;
  limitPerSource?: number;
  limit?: number;
}): Promise<ResearchResult> {
  const res = await adminFetch<{ data: ResearchResult }>(
    "/social-topics/research/search",
    {
      method: "POST",
      body: JSON.stringify({
        keyword: input.keyword,
        sourceIds: input.sourceIds,
        expand: input.expand ?? true,
        limitPerSource: input.limitPerSource,
        limit: input.limit,
      }),
    }
  );
  return res.data;
}
```

- [x] **Step 4: Tulis komponen hasil riset**

Buat `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchResults.tsx`:

```tsx
"use client";

import { ExternalLink, AlertTriangle } from "lucide-react";
import { Badge, EmptyState, TableWrap, Th, Td, Tr } from "@/components/admin/ui";
import {
  RESEARCH_STATUS_LABELS,
  type ResearchResult,
  type ResearchSourceStatus,
} from "@/lib/socialResearchResources";

/** Warna badge per status sumber. */
const STATUS_TONES: Record<ResearchSourceStatus, "success" | "warning" | "danger" | "info"> = {
  OK: "success",
  GAGAL_SUNYI: "warning",
  DIBLOKIR_ROBOTS: "danger",
  TIDAK_DITEMUKAN: "danger",
  ERROR: "danger",
};

/** Props komponen. */
interface ResearchResultsProps {
  result: ResearchResult | null;
}

/**
 * Menampilkan status tiap sumber dan daftar topik hasil riset.
 *
 * Status sumber ditampilkan lebih dulu — supaya admin langsung tahu
 * sumber mana yang bermasalah, bukan hanya melihat daftar hasil.
 */
export function ResearchResults({ result }: ResearchResultsProps) {
  if (!result) {
    return (
      <EmptyState
        title="Belum ada hasil riset"
        description="Masukkan kata kunci lalu tekan 'Cari Topik'."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Status per sumber */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
          Status Sumber ({result.sources.length})
        </p>
        <div className="flex flex-wrap gap-2">
          {result.sources.map((source) => (
            <Badge key={`${source.label}-${source.kind}`} tone={STATUS_TONES[source.status]}>
              {source.label}: {RESEARCH_STATUS_LABELS[source.status]} ({source.itemCount})
            </Badge>
          ))}
        </div>

        {result.errors.length > 0 && (
          <ul className="mt-3 space-y-1">
            {result.errors.map((error) => (
              <li
                key={error.source}
                className="flex items-start gap-2 text-xs text-amber-300"
              >
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>
                  {error.source}: {error.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Keyword turunan */}
      {result.keywordsUsed.length > 1 && (
        <p className="text-xs text-charcoal-400">
          Kata kunci turunan: {result.keywordsUsed.join(" · ")}
        </p>
      )}

      {/* Tabel hasil */}
      {result.items.length === 0 ? (
        <EmptyState
          title="Tidak ada topik relevan"
          description="Coba kata kunci lain, atau longgarkan filter relevansi konstruksi."
        />
      ) : (
        <TableWrap>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th>Judul</Th>
                <Th>Sumber</Th>
                <Th>Skor</Th>
                <Th>Tanggal</Th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((item) => (
                <Tr key={item.url}>
                  <Td>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 font-medium text-charcoal-100 hover:text-desert-300"
                    >
                      <span>{item.title}</span>
                      <ExternalLink size={13} className="mt-0.5 shrink-0 opacity-60" />
                    </a>
                    {item.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-charcoal-400">
                        {item.description}
                      </p>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-charcoal-400">
                    {item.source}
                  </Td>
                  <Td className="whitespace-nowrap">
                    <Badge tone={item.relevance >= 60 ? "success" : "info"}>
                      {item.relevance}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-charcoal-400">
                    {item.publishedAt
                      ? new Date(item.publishedAt).toLocaleDateString("id-ID")
                      : "-"}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
```

**Catatan:** `Badge` menerima prop `tone` dengan nilai `"neutral" | "success" | "warning" | "danger" | "info"` — pastikan penulisan `tone={...}` sesuai tipe itu. `EmptyState` menerima `title` & `description` — bila prop-nya berbeda, sesuaikan dengan definisi di `frontend-next/src/components/admin/ui.tsx`.

- [x] **Step 5: Tulis form riset**

Buat `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { Search, Loader2 } from "lucide-react";
import { Badge, btn, inputClass, selectClass } from "@/components/admin/ui";
import { runResearch } from "@/lib/socialResearchClient";
import type {
  ResearchResult,
  ResearchSourceRecord,
} from "@/lib/socialResearchResources";
import { ResearchResults } from "./ResearchResults";

/** Props komponen. */
interface ResearchSearchFormProps {
  sources: ResearchSourceRecord[];
}

/**
 * Form riset topik konstruksi.
 *
 * Hasil riset ditampilkan di bawah form — satu layar, tanpa pindah halaman,
 * supaya admin bisa langsung ganti kata kunci.
 */
export function ResearchSearchForm({ sources }: ResearchSearchFormProps) {
  const [keyword, setKeyword] = useState("biaya bangun rumah");
  const [expand, setExpand] = useState(true);
  const [limit, setLimit] = useState("20");
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();

  const toggleSource = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (keyword.trim().length < 2) {
      setError("Kata kunci minimal 2 karakter.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const data = await runResearch({
        keyword: keyword.trim(),
        expand,
        limit: Number(limit) || 20,
        sourceIds: selected.length > 0 ? selected : undefined,
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menjalankan riset topik."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSearch} className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
              Kata Kunci
            </span>
            <input
              className={inputClass}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="mis. biaya bangun rumah 2 lantai"
              maxLength={120}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
              Jumlah
            </span>
            <select
              className={selectClass}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="40">40</option>
              <option value="60">60</option>
            </select>
          </label>

          <button type="submit" className={btn("primary")} disabled={loading}>
            {loading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Search size={14} />
            )}
            Cari Topik
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-charcoal-300">
            <input
              type="checkbox"
              checked={expand}
              onChange={(e) => setExpand(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
            />
            Ekspansi keyword tematik
          </label>

          {sources.map((source) => (
            <label
              key={source.id}
              className="flex items-center gap-2 text-xs text-charcoal-300"
            >
              <input
                type="checkbox"
                checked={selected.includes(source.id)}
                onChange={() => toggleSource(source.id)}
                className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
              />
              {source.name}
            </label>
          ))}
        </div>

        {selected.length === 0 && sources.length > 0 && (
          <p className="text-xs text-charcoal-500">
            Tanpa centang sumber, semua sumber aktif (termasuk Bing News &amp; Mastodon bawaan)
            akan dipakai.
          </p>
        )}
      </form>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      <ResearchResults result={result} />
    </div>
  );
}
```

**Catatan:** `btn("primary")` — pastikan varian `"primary"` ada di `frontend-next/src/components/admin/ui.tsx`. Bila nama variannya berbeda (mis. `"primary"` vs `"accent"`), sesuaikan. `startTransition` dideklarasikan tapi tak dipakai — **hapus** baris `const [, startTransition] = useTransition();` beserta import `useTransition` bila tidak dipakai.

- [x] **Step 6: Tulis pengelola sumber**

Buat `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSourceManager.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2, Loader2, Radar } from "lucide-react";
import { Badge, btn, inputClass, selectClass } from "@/components/admin/ui";
import {
  createResearchSource,
  deleteResearchSource,
  getResearchSources,
  probeResearchSource,
} from "@/lib/socialResearchClient";
import {
  RESEARCH_SOURCE_LABELS,
  type ResearchSourceKind,
  type ResearchSourceRecord,
} from "@/lib/socialResearchResources";

/** Jenis sumber yang bisa ditambah admin. */
const ADDABLE_KINDS: ResearchSourceKind[] = [
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
  "MASTODON_TAG",
];

/** Petunjuk pengisian identifier per jenis sumber. */
const IDENTIFIER_HINTS: Record<ResearchSourceKind, string> = {
  TELEGRAM_CHANNEL: "mis. sudutsipil",
  YOUTUBE_CHANNEL: "mis. didiksubi",
  RSS_FEED: "https://www.bangunrumah.com/feed/",
  MASTODON_TAG: "mis. bangunrumah",
  BING_NEWS: "sumber bawaan — tak perlu ditambah",
};

/** Props komponen. */
interface ResearchSourceManagerProps {
  initialSources: ResearchSourceRecord[];
}

/**
 * Kelola sumber terkonfigurasi: tambah, hapus, dan uji satu sumber.
 *
 * Tombol "Uji" memanggil endpoint probe yang menjalankan fetcher sungguhan
 * lalu menyimpan statusnya — admin jadi tahu sumber mana yang benar-benar
 * hidup tanpa harus menjalankan riset penuh.
 */
export function ResearchSourceManager({ initialSources }: ResearchSourceManagerProps) {
  const [sources, setSources] = useState(initialSources);
  const [kind, setKind] = useState<ResearchSourceKind>("TELEGRAM_CHANNEL");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const refresh = async () => {
    try {
      setSources(await getResearchSources());
    } catch {
      // Biarkan daftar lama tampil bila refresh gagal.
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await createResearchSource({ kind, name: name.trim(), identifier: identifier.trim() });
      setName("");
      setIdentifier("");
      startTransition(() => void refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah sumber.");
    }
  };

  const handleProbe = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await probeResearchSource(id);
      startTransition(() => void refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menguji sumber.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await deleteResearchSource(id);
      startTransition(() => void refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus sumber.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Jenis
          </span>
          <select
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as ResearchSourceKind)}
          >
            {ADDABLE_KINDS.map((option) => (
              <option key={option} value={option}>
                {RESEARCH_SOURCE_LABELS[option]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex-1 space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Nama
          </span>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. Sudutsipil"
            maxLength={120}
            required
          />
        </label>

        <label className="flex-[2] space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Identifier
          </span>
          <input
            className={inputClass}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={IDENTIFIER_HINTS[kind]}
            maxLength={500}
            required
          />
        </label>

        <button type="submit" className={btn("secondary")}>
          <Plus size={14} />
          Tambah
        </button>
      </form>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      {sources.length === 0 ? (
        <p className="text-xs text-charcoal-500">
          Belum ada sumber terkonfigurasi. Bing News &amp; Mastodon selalu aktif.
        </p>
      ) : (
        <ul className="space-y-2">
          {sources.map((source) => (
            <li
              key={source.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-charcoal-800/60 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-charcoal-100">
                  {source.name}
                </p>
                <p className="truncate text-xs text-charcoal-400">{source.identifier}</p>
              </div>

              <div className="flex items-center gap-2">
                {source.lastStatus && (
                  <Badge tone={source.lastStatus === "OK" ? "success" : "warning"}>
                    {source.lastStatus} ({source.lastItemCount ?? 0})
                  </Badge>
                )}
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => handleProbe(source.id)}
                  disabled={busyId === source.id}
                >
                  {busyId === source.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Radar size={13} />
                  )}
                  Uji
                </button>
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => handleDelete(source.id)}
                  disabled={busyId === source.id}
                >
                  <Trash2 size={13} />
                  Hapus
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

**Catatan:** `btn("ghost", "sm")` — pastikan varian `"ghost"` dan ukuran `"sm"` ada di `frontend-next/src/components/admin/ui.tsx`. Bila tidak, pakai varian yang tersedia.

- [x] **Step 7: Tulis halaman**

Buat `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/page.tsx`:

```tsx
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, Panel } from "@/components/admin/ui";
import { getResearchSources } from "@/lib/socialResearchApi";
import { ResearchSearchForm } from "./components/ResearchSearchForm";
import { ResearchSourceManager } from "./components/ResearchSourceManager";

/**
 * Halaman Riset Konstruksi.
 *
 * Server Component: pengambilan data memakai `socialResearchApi`
 * (server-only) — bukan `socialResearchClient` yang membaca `document.cookie`.
 */
export default async function ResearchConstructionPage() {
  // `.catch()` supaya satu endpoint bermasalah tidak menjatuhkan halaman.
  const sources = await getResearchSources().catch(() => []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Riset Topik"
        title="Riset Konstruksi"
        description="Cari topik dan posting orang-orang tentang pembangunan rumah, renovasi, dan biaya pembangunan dari sumber media terbuka."
        actions={
          <Link
            href="/admin/social-topics"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-charcoal-700/50 px-4 py-2 text-xs font-semibold text-charcoal-200 transition-all hover:border-desert-400/40 hover:text-desert-300"
          >
            <ArrowLeft size={14} />
            Kembali ke Riset Topik
          </Link>
        }
      />

      <Panel
        title="Cari Topik Konstruksi"
        description="Kata kunci otomatis diekspansi ke variasi tematik. Setiap sumber menampilkan status sendiri bila bermasalah."
      >
        <ResearchSearchForm sources={sources} />
      </Panel>

      <Panel
        title="Sumber Terkonfigurasi"
        description="Tambahkan channel Telegram, channel YouTube, feed RSS, atau tag Mastodon. Tombol 'Uji' menjalankan pengecekan nyata dan menyimpan statusnya."
      >
        <ResearchSourceManager initialSources={sources} />
      </Panel>
    </div>
  );
}
```

**Catatan:** `PageHeader` menerima prop `eyebrow`, `title`, `description`, `actions` (lihat pemakaiannya di `frontend-next/src/app/admin/(dashboard)/social-topics/page.tsx`). `Panel` menerima `title` & `description` dan merender children.

- [x] **Step 8: Tambahkan sub-tab di halaman Riset Topik**

Di `frontend-next/src/app/admin/(dashboard)/social-topics/page.tsx`, tambahkan action kedua pada `PageHeader` (bersama tombol "Cari Topik" yang sudah ada):

```tsx
<Link
  href="/admin/social-topics/konstruksi"
  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-charcoal-700/50 px-4 py-2 text-xs font-semibold text-charcoal-200 transition-all hover:border-desert-400/40 hover:text-desert-300"
>
  <HardHat size={14} />
  Riset Konstruksi
</Link>
```

Tambahkan import ikon `HardHat` dari `lucide-react` di baris import yang sudah ada.

**Pastikan** `HardHat` memang ada di `lucide-react` versi yang terpasang (dicek di `node_modules/lucide-react`). Bila tidak, ganti dengan `Hammer` atau `Building2`.

- [x] **Step 9: Jalankan test frontend**

Run: `cd frontend-next && npx vitest run`
Expected: PASS — test yang sudah ada (navRegistry, ui, ResponsiveTable, MobileNavDrawer, marketingChatMessages) tetap hijau.

- [x] **Step 10: Build frontend**

Run: `cd frontend-next && npx next build > /tmp/sanata-next-build.log 2>&1; tail -30 /tmp/sanata-next-build.log`
Expected: build selesai tanpa error TypeScript/lint. Route `/admin/social-topics/konstruksi` muncul di tabel route.

**Penting:** jangan jalankan `next build` dua proses sekaligus — muncul error "Another next build process is already running".

- [x] **Step 11: Commit**

```bash
git add frontend-next/src/lib/socialResearchResources.ts frontend-next/src/lib/socialResearchClient.ts frontend-next/src/lib/socialResearchApi.ts "frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi" "frontend-next/src/app/admin/(dashboard)/social-topics/page.tsx"
git commit -m "feat(research): panel admin riset konstruksi"
```

---

### Task 7: Skrip Verifikasi Sumber (Bukti "Tidak Ada Kendala")

**Files:**
- Create: `backend/scripts/verify-research-sources.ts`
- Modify: `backend/tsconfig.scripts.json` (pastikan skrip ini ikut di-typecheck)

**Interfaces:**
- Consumes: Task 3 `getFetcher`, Task 2 `FetchInput`.
- Produces: skrip CLI `npx tsx scripts/verify-research-sources.ts` yang mencetak tabel status per sumber dan **keluar dengan kode 1** bila ada sumber bawaan yang gagal.

**Kenapa skrip ini penting:** sumber media sosial berubah-ubah (channel dihapus, feed mati, robots berubah). Tanpa pemeriksaan berkala, admin baru tahu saat riset gagal. Skrip ini dipakai sebagai gerbang sebelum rilis dan bisa dijalankan berkala.

- [x] **Step 1: Tulis skrip verifikasi**

Buat `backend/scripts/verify-research-sources.ts`:

```ts
/**
 * Verifikasi sumber riset topik konstruksi.
 *
 * Menjalankan fetcher sungguhan ke tiap sumber lalu mencetak statusnya.
 * Tujuannya: membuktikan tiap sumber benar-benar hidup — bukan asumsi.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/verify-research-sources.ts
 *
 * Keluar dengan kode 1 bila ada sumber yang GAGAL/TIDAK DITEMUKAN, supaya
 * bisa dipakai sebagai gerbang di pipeline.
 */

import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  FetchInput,
  ResearchSourceKind,
  ResearchSourceStatus,
} from "@/services/socialResearch/types";

/** Sumber yang selalu diperiksa skrip ini. */
const CHECKS: Array<{ kind: ResearchSourceKind; label: string; target: string }> = [
  { kind: "BING_NEWS", label: "Bing News", target: "bing" },
  { kind: "MASTODON_TAG", label: "Mastodon #bangunrumah", target: "bangunrumah" },
  { kind: "TELEGRAM_CHANNEL", label: "Telegram @sudutsipil", target: "@sudutsipil" },
  { kind: "YOUTUBE_CHANNEL", label: "YouTube @didiksubi", target: "@didiksubi" },
  {
    kind: "RSS_FEED",
    label: "RSS bangunrumah.com",
    target: "https://www.bangunrumah.com/feed/",
  },
  {
    kind: "RSS_FEED",
    label: "RSS griyaonline.com",
    target: "https://griyaonline.com/sitemap.rss",
  },
];

/** Status yang dianggap gagal (tidak boleh muncul pada sumber bawaan). */
const FAILING_STATUSES: ResearchSourceStatus[] = [
  "GAGAL_SUNYI",
  "TIDAK_DITEMUKAN",
  "ERROR",
];

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const results: Array<{
    label: string;
    status: ResearchSourceStatus;
    itemCount: number;
    message?: string;
  }> = [];

  for (const check of CHECKS) {
    const fetcher = getFetcher(check.kind);
    const input: FetchInput = {
      target: check.target,
      keyword,
      limit: 5,
    };

    const outcome = await fetcher(input);
    results.push({
      label: check.label,
      status: outcome.status,
      itemCount: outcome.items.length,
      message: outcome.message,
    });
  }

  console.log(`\nVerifikasi sumber riset — kata kunci: "${keyword}"\n`);
  for (const result of results) {
    const flag = result.status === "OK" ? "OK  " : "GAGAL";
    console.log(
      `[${flag}] ${result.label.padEnd(28)} status=${result.status.padEnd(16)} item=${result.itemCount}` +
        (result.message ? ` — ${result.message}` : "")
    );
  }

  const failed = results.filter((r) => FAILING_STATUSES.includes(r.status));
  console.log(
    `\n${results.length - failed.length}/${results.length} sumber berjalan normal.` +
      (failed.length > 0 ? ` Sumber bermasalah: ${failed.map((f) => f.label).join(", ")}` : "")
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Verifikasi gagal dijalankan:", error);
  process.exit(1);
});
```

- [x] **Step 2: Jalankan skrip**

Run: `cd backend && npx tsx scripts/verify-research-sources.ts`
Expected: tabel 6 baris, semua `[OK ]` dengan `item > 0` (pada saat network normal), dan ringkasan `6/6 sumber berjalan normal.`

Bila ada sumber yang gagal:
- `DIBLOKIR_ROBOTS` → periksa `robots.txt` host; jangan dipaksa — ganti sumber.
- `TIDAK_DITEMUKAN` → channel/handle salah atau dihapus; ganti identifier di `CHECKS`.
- `GAGAL_SUNYI` → feed benar-benar kosong; ganti ke feed lain.
- `ERROR` → cek apakah `assertSafeUrl` menolak; bypass hanya untuk host publik tepercaya.

- [x] **Step 3: Pastikan skrip ikut di-typecheck**

Buka `backend/tsconfig.scripts.json`; pastikan pola `exclude` **tidak** memuat `scripts/verify-research-sources.ts`. Skrip yang berakhiran `-*` bukan otomatis masuk exclude — pola exclude yang ada secara spesifik menyebut nama file, jadi file baru tidak otomatis dikecualikan.

Verifikasi:
Run: `cd backend && npx tsc -p tsconfig.scripts.json --noEmit`
Expected: tanpa error.

- [x] **Step 4: Jalankan seluruh test backend**

Run: `cd backend && npx vitest run`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add backend/scripts/verify-research-sources.ts
git commit -m "chore(research): skrip verifikasi status sumber riset"
```

---

## Ringkasan Task

| Task | Hasil | Verifikasi |
|---|---|---|
| 1 | Harness test backend + tabel `ResearchSource` + migrasi | `npx vitest run` hijau; `prisma migrate status` = 36 migrasi applied |
| 2 | Helper HTTP, cek robots.txt, kamus keyword + filter relevansi | 19 test keywords + 6 test robots hijau |
| 3 | 5 fetcher sumber (Bing News, Telegram, YouTube, Mastodon, RSS) | 11 test parser hijau; `verify-research-sources.ts` 6/6 sumber `OK` |
| 4 | Orkestrasi riset + CRUD & probe sumber | 10 test agregat + 8 test orkestrasi + 3 test deadline hijau |
| 5 | Validator, controller, route API | `tsc --noEmit` exit 0; HTTP nyata: list/create/probe/search/update/delete semua 2xx |
| 6 | Panel admin "Riset Konstruksi" | `npx vitest run` frontend 50 test hijau; `next build` sukses (BUILD_ID `Bee6wSz9NjmwaCBeq51ig`); UI dicek via browser |
| 7 | Skrip verifikasi sumber | 6/6 sumber `OK`; `verify-marketing-chat-archive.ts` 9/9 lulus |

## Perbaikan pada sesi lanjutan (26 Nov 2026)

| Temuan | Akar masalah | Perbaikan |
|---|---|---|
| Sumber "Mastodon #bangunrumah" muncul dua kali di daftar status | `BUILTIN_SOURCES` dan sumber terkonfigurasi hasil seed punya `kind+identifier` yang sama → target dobel, request di-fetch dua kali | Deduplikasi target di `resolveTargets()` memakai kunci `jenis + identifier` ternormalisasi (`sourceKey()`) |
| Sumber hidup tapi tak ada hasil relevan dilaporkan "Kosong" (warning) | Status `GAGAL_SUNYI` dipakai untuk dua kondisi berbeda: feed kosong vs item dibuang filter relevansi | Status baru `TIDAK_RELEVAN` (enum Prisma + migrasi `20261126140000` + label UI + tone `info`); tak masuk daftar `errors` lagi |
| Batas request riset terlalu pendek di browser | `fetchWithTimeout` default 15 detik < deadline backend 45 detik | `timeoutMs` opsional pada `adminFetch`; `RESEARCH_REQUEST_TIMEOUT_MS = 60_000` di client & server API |
| Admin salah pilih batas "60" tapi dapat 15 item per sumber | `limitPerSource` tak mengikuti `limit` | `buildResearchSearchPayload()` menyamakan `limitPerSource` dengan `limit` bila tak eksplisit |
| Arsip percakapan tak ada notifikasi | Toast hanya untuk aksi sendiri, event realtime tak memberi feedback | Toast "Percakapan X dihapus." ditambahkan; event realtime dari admin lain menghapus baris tanpa refresh |

## Urutan Eksekusi

Task 1 → 2 → 3 → 4 → 5 → 6 → 7. Task 2 dan 3 bisa dikerjakan paralel setelah Task 1
(keduanya hanya bergantung pada `types.ts`).

## Risiko &Mitigasi

| Risiko | Mitigasi |
|---|---|
| Platform mengubah markup (YouTube/Telegram) | Parser terisolasi per file + test parser berbasis fixture; `verify-research-sources.ts` mendeteksi regresi cepat |
| robots.txt berubah | `robots.ts` membaca robots.txt **per host** setiap kali cache kosong; sumber yang diblokir berstatus eksplisit |
| Filter relevansi terlalu ketat | Status per sumber membedakan "0 item" dari "item dibuang filter"; `itemCount` ditampilkan |
| Lambat / timeout | Timeout 20 detik per request + `Promise.allSettled` per sumber; satu sumber lambat tak menggagalkan yang lain |
| Google News RSS melanggar robots.txt | Modul baru **tidak** memakai Google News;sumber berita pengganti = Bing News RSS (diizinkan). Modul lama tidak diubah — isu dicatat terpisah |

## Isu Terpisah (di luar cakupan plan ini)

`fetchGoogleNewsTopics` di `backend/src/services/socialTopic.service.ts` memakai
`news.google.com/rss/search`, yang **dilarang** robots.txt (`Disallow: /`).
Modul ini tidak mengubahnya agar flow berjalan tak terganggu. Perbaikannya
(remove atau ganti Bing News) sebaiknya jadi PR terpisah.
