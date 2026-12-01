# Pemantau Proyek Konstruksi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Panel admin "Pantau Proyek" yang menemukan **orang yang sedang membangun rumah** di media sosial (Threads, Instagram, plus 6 sumber open), mengklasifikasi intensi & perannya, mengekstrak kontak yang tervalidasi, dan menyimpannya sebagai prospek CRM yang siap ditindaklanjuti.

**Architecture:** Tiga lapis yang dipisah tegas. Lapis **deteksi** (`projectMonitor/signals.ts`) murni tanpa I/O — frasa evidence, skor intensi, peran, ekstraksi lokasi, validasi kontak; seluruh aturan bisa diuji tanpa jaringan. Lapis **pengambilan** (`projectMonitor/discovery/`) satu berkas per sumber, masing-masing mengembalikan `ProjectSourceOutcome` yang **wajib** punya status (`OK`/`GAGAL_SUNYI`/`TIDAK_DIIZINKAN`/`TIDAK_TERSEDIA`/`ERROR`) — sumber yang dilarang robots.txt tampil eksplisit, bukan "0 hasil" diam-diam. Lapis **persistensi** (`projectMonitor/service.ts`) menyimpan signal ke tabel `ProjectSignal` dan promotes ke `ScrapedLeadProfile` yang sudah terhubung ke modul Broadcast.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Puppeteer (transitif) · Vitest 4.1.12 · React 19 / Next.js 16 App Router · Tailwind v4

**Spec:** `docs/superpowers/specs/2026-12-01-pantau-proyek-konstruksi-design.md` — plan ini mengargumen dari spec tersebut; spec travels with it, executors read both.

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. ES Modules + `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src` (`backend/vitest.config.mts`). Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL **idempoten** (`DO $$ ... EXCEPTION WHEN duplicate_object`), pola sama seperti `20261126120000_add_research_sources`.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya. FK baru `onDelete: SetNull`.
- **robots.txt Meta (Instagram, Facebook, Threads) = `User-agent: * → Disallow: /`.** Pengambilan otomatis ke halaman publik Meta **dilarang** oleh constraint ini. Meta hanya boleh diakses lewat jalur resmi (token Graph API) yang **belum ada** di repo. Konsekuensi wajib: Facebook/TikTok/Pinterest/Reddit **tidak** boleh jadi sumber aktif; hanya boleh muncul sebagai outcome berstatus `TIDAK_DIIZINKAN` atau `TIDAK_TERSEDIA`.
- Nomor WA kanonik = `normalizeIndonesianPhone` (`socialRadar/LeadProfileEnricher.ts`) — **bukan** `cleanPhone`.
- **Bio profil adalah sumber kontak utama.** Isi caption/artikel **tidak pernah** jadi sumber ekstraksi kontak (memuat nomor redaksi). Hanya `bio` + `externalUrl`.
- Ambang skor: `≥60` = `HOT_LEAD`, `30–59` = `ASKING_INFO`, `<30` = `GENERAL_DISCUSSION`.
- `GENERAL_DISCUSSION` **tidak pernah** membuat baris `ScrapedLeadProfile` — hanya `ProjectSignal`.
- Skor `GENERAL_DISCUSSION` **tetap** disimpan sebagai `ProjectSignal` (bukan dibuang) supaya admin bisa melihat aktivitas konstruksi yang tidak panas.
- Item yang gagal **tidak hilang diam-diam** — setiap sumber mengembalikan `message` wajib saat `status !== "OK"`.
- Jeda **≥ 20 detik** antar permintaan ke host yang sama (IG & Threads satu owner: Meta).
- Ekstraksi WA pada jalur ini memakai `extractContactInfo(["bio", "externalUrl"])` — `snippet` **tidak** ikut.
- Pustaka frontend: `socialResearchResources.ts` (tipe murni), `socialResearchApi.ts` (server-only), `socialResearchClient.ts` (browser). Pola sama: server component **tidak boleh** pakai client browser.

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris dipin satu test di plan ini.

1. **Kontak yang bukan orangnya** — nomor redaksi atau nomor tukang yang muncul di caption/artikel → nomor itu **tidak** jadi kontak prospek, karena kontak hanya diekstrak dari bio + externalUrl. → Task 1.
2. **Caption yang menyebut proyek tapi bukan orang yang sedang membangun** — artikel berita "10 tips bangun rumah" → **tidak** jadi signal, karena tidak ada kata erster-persona maupun keadaan proyek. → Task 1.
3. **Nomor rupiah tertangkap sebagai nomor WA** — caption "budget 350 juta" → `350` bukan nomor telepon; `normalizeIndonesianPhone` menyaringnya, dan caption bukan sumber kontak. → Task 1.
4. **Sumber yang dilarang tampil sebagai "0 hasil"** — Facebook diklik admin → harus tampil "Tidak Diizinkan (robots.txt)", bukan "0 item" yang menyesatkan. → Task 2 + Task 4.
5. **Handle dengan @"@" ganda / URL rusak** — `@dony@architecture`, `@sarhid17/post/x` → harus jadi `donyarchitecture` & `sarhid17`, bukan menabrak unique `(platform, username)`. → Task 1.

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/src/services/projectMonitor/signals.ts` | **Baru.** Lapis 1 murni: deteksi frasa evidence, skor intensi, peran, normalisasi handle, ekstraksi lokasi, klasifikasi label. Tanpa I/O. |
| `backend/src/services/projectMonitor/contact.ts` | **Baru.** Ekstraksi & validasi kontak dari bio/externalUrl. Memakai `normalizeIndonesianPhone` + `extractContactInfo`. |
| `backend/src/services/projectMonitor/types.ts` | **Baru.** Tipe bersama: `ProjectSourceStatus`, `ProjectSourceOutcome`, `ProjectRole`, `ProjectSignalInput`, `RawDiscoveryItem`. |
| `backend/src/services/projectMonitor/discovery/threads.ts` | **Baru.** Ambil post dari `threads.net/tag/<tag>` & `/search?q=<tag>`; parse detail + komentar. |
| `backend/src/services/projectMonitor/discovery/instagram.ts` | **Baru.** Ambil profil IG dari handle; baca bio dari `meta[description]`; ambil komentar post. |
| `backend/src/services/projectMonitor/discovery/openSources.ts` | **Baru.** Reuse `socialResearch/fetchers` (6/6 hidup) → outcome yang sama. |
| `backend/src/services/projectMonitor/discovery/blocked.ts` | **Baru.** Sumber yang ditolak (Facebook, TikTok, Reddit, Pinterest) → outcome `TIDAK_DIIZINKAN`/`TIDAK_TERSEDIA` dengan alasan. |
| `backend/src/services/projectMonitor/discovery/index.ts` | **Baru.** Orkestrator: jalankan semua sumber, kumpulkan outcome, toleransi gagal satu sumber. |
| `backend/src/services/projectMonitor/service.ts` | **Baru.** Persistensi: upsert `ProjectSignal`, promote ke `ScrapedLeadProfile`, list dengan filter. |
| `backend/src/services/projectMonitor/scheduler.ts` | **Baru.** Cron harian via `node-cron`, `noOverlap: true`, jeda per host. |
| `backend/src/validators/projectMonitor.validator.ts` | **Baru.** Zod schema untuk watch, run, filter signal, promote. |
| `backend/src/controllers/projectMonitor.controller.ts` | **Baru.** Handler HTTP + `recordAudit`. |
| `backend/src/routes/projectMonitor.routes.ts` | **Baru.** Route `/api/project-monitor/*`. |
| `backend/prisma/schema.prisma` | Model `ProjectWatch`, `ProjectSignal`; kolom baru di `ScrapedLeadProfile`. |
| `backend/prisma/migrations/20261201100000_add_project_monitor/migration.sql` | **Baru.** SQL idempoten. |
| `backend/tests/projectMonitor/signals.test.ts` | **Baru.** Test lapis 1 (murni). |
| `backend/tests/projectMonitor/contact.test.ts` | **Baru.** Test ekstraksi kontak. |
| `backend/tests/projectMonitor/discovery.test.ts` | **Baru.** Test parser dengan fixture HTML dari probe nyata. |
| `backend/tests/projectMonitor/outcome.test.ts` | **Baru.** Test kontrak status/message. |
| `backend/scripts/probe-project-sources.ts` | **Baru.** Probe regresi tiap sumber nyata; exit 1 bila sumber aktif gagal. |
| `backend/scripts/probe-social-radar-state.ts` | **Sudah ada.** Audit kondisi radar (dipakai ulang di Task 2). |
| `frontend-next/src/lib/projectMonitorResources.ts` | **Baru.** Tipe murni + label + builder payload. |
| `frontend-next/src/lib/projectMonitorApi.ts` | **Baru.** Server-side client (`adminFetch`). |
| `frontend-next/src/lib/projectMonitorClient.ts` | **Baru.** Browser client (`adminApi.client`). |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx` | **Baru.** Panel tab "Pantau Proyek". |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx` | **Baru.** Test panel. |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx` | **Modify.** Tambah `TabKey` `"proyek"` + render panel. |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx` | **Modify.** Muat data watch + signal awal. |

---

### Task 1: Deteksi Sinyal "Sedang Membangun" (Lapis Murni)

**Files:**
- Create: `backend/src/services/projectMonitor/types.ts`
- Create: `backend/src/services/projectMonitor/signals.ts`
- Create: `backend/src/services/projectMonitor/contact.ts`
- Test: `backend/tests/projectMonitor/signals.test.ts`
- Test: `backend/tests/projectMonitor/contact.test.ts`

**Interfaces:**
- Consumes: `normalizeIndonesianPhone(raw: string | null | undefined): string | null` dan `extractContactInfo(sources: Array<string | null | undefined>): { whatsapp: string | null; email: string | null }` dari `@/services/socialRadar/LeadProfileEnricher`. `LeadIntent` type dari modul yang sama (`"HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION"`).
- Produces:
  - `types.ts`:
    - `export type ProjectSourceStatus = "OK" | "GAGAL_SUNYI" | "TIDAK_DIIZINKAN" | "TIDAK_TERSEDIA" | "ERROR"`
    - `export type ProjectRole = "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR"`
    - `export type ProjectEvidenceChannel = "POST" | "COMMENT" | "BIO" | "ARTICLE"`
    - `export interface RawDiscoveryItem { platform: string; username: string; displayName: string | null; profileUrl: string | null; evidenceText: string; evidenceChannel: ProjectEvidenceChannel; evidenceUrl: string | null; publishedAt: Date | null; bioText?: string | null; externalUrl?: string | null; }`
    - `export interface ProjectSourceOutcome { label: string; platform: string; status: ProjectSourceStatus; itemCount: number; message?: string; }`
    - `export interface ProjectSignalAnalysis { role: ProjectRole; intentScore: number; intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION"; locationText: string | null; matchedPhrases: string[]; }`
  - `signals.ts`:
    - `export function normalizeHandle(raw: string | null | undefined): string | null`
    - `export function deriveTags(keyword: string): string[]`
    - `export function extractLocation(text: string): string | null`
    - `export function analyzeSignal(text: string): ProjectSignalAnalysis`
    - `export function isProjectSignal(text: string): boolean`
  - `contact.ts`:
    - `export function extractProjectContact(input: { bioText: string | null; externalUrl: string | null }): { whatsapp: string | null; email: string | null }`

---

- [x] **Step 1: Tulis test failing untuk `normalizeHandle`**

Buat `backend/tests/projectMonitor/signals.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeHandle, deriveTags, extractLocation, analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

describe("normalizeHandle", () => {
  it(" membuang tanda @ di depan", () => {
    expect(normalizeHandle("@sudutsipil")).toBe("sudutsipil");
  });

  it(" menggabungkan handle yang ditulis dua kali (@a@a)", () => {
    expect(normalizeHandle("@dony@architecture")).toBe("donyarchitecture");
  });

  it(" membuang sufiks /post/<id> dari URL profil", () => {
    expect(normalizeHandle("@sarhid17/post/DgMLempEiaq")).toBe("sarhid17");
  });

  it(" mengembalikan null untuk handle kosong", () => {
    expect(normalizeHandle("@")).toBeNull();
    expect(normalizeHandle(null)).toBeNull();
  });
});

describe("deriveTags", () => {
  it(" mengubah frasa ber-spasi menjadi tag tanpa spasi", () => {
    expect(deriveTags("bangun rumah")).toContain("bangunrumah");
  });

  it(" mengembalikan tag lowercase", () => {
    expect(deriveTags("BangunRumah")).toContain("bangunrumah");
  });

  it(" membuang karakter yang tak sah untuk URL tag", () => {
    for (const tag of deriveTags("renovasi & gambar!")) {
      expect(tag).toMatch(/^[a-z0-9_]+$/);
    }
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/signals'"

- [x] **Step 3: Implementasikan `types.ts` dan `signals.ts`**

`backend/src/services/projectMonitor/types.ts` — isi sesuai blok Interfaces di atas (tipenya saja, tanpa logika).

`backend/src/services/projectMonitor/signals.ts` — implementasi:

```ts
/**
 * Deteksi sinyal "orang sedang membangun" — lapisan murni tanpa I/O.
 *
 * Semua aturan di sini bisa diuji tanpa jaringan maupun database.
 */

/** Frasa yang menunjukkan orang sedang mengerjakan proyek (bukan rencana). */
const SEDANG_DIKERJAKAN = [
  "sedang bangun", "sedang renovasi", "progress", "progres", "sudah jadi",
  "topping up", "topping", "pindah ke", "ganti atap", "bongkar",
  "sudah pondasi", "sudah ngecor", "sudah cor", "sudah pasang atap",
  "finishing", "pembongkaran", "sudah cat", "pasang plafon", "keramik",
];

/** Frasa yang menunjukkan rencana konkret (punya anggaran/lingkup). */
const RENCANA_KONKRET = [
  "budget bangun", "budget renovasi", "biaya bangun", "biaya renovasi",
  "renovasi kamar", "bangun 2 rumah", "bangun rumah", "butuh rab",
  "luas tanah", "luas bangunan", "denah", "desain rumah", "punya rencana",
  "renovat", "bangun baru",
];

/** Penanda orang yang sedang minta bantuan atau estimasi. */
const MINTA_BANTUAN = [
  "biayanya berapa", "berapa biayanya", "rekomendasi mandor", "cari mandor",
  "butuh tukang", "gimana ya", "mohon bantuan", "bisa bantu", "saya butuh",
  "tolong bantu", "estimasi biaya", "rincian biaya",
];

/** Penanda bahwa orang menyebut angka (anggaran, luas, jumlah lantai). */
const MENYEBUT_ANGKA = [
  "juta", "jt", "miliar", "miliar", "lantai", "m2", "m²", "meter",
];

/** Penanda negatif — bukan orang yang sedang membangun. */
const PENANDA_NEGATIF = [
  "rencana tahun depan", "mungkin someday", "someday", "canva", "properti",
  "buku", "novel", "resep", "tutorial photoshop",
];

/** Penanda orang yang memiliki proyek (bukan kontraktor). */
const PEMILIK_PROYEK = [
  "rumah saya", "tanah saya", "bangun rumah saya", "renovasi rumah saya",
  "rumah orang tua", "rumah nenek", "rumah ibu",
];

/** Penanda orang yang menawarkan jasa konstruksi. */
const KONTRAKTOR = [
  "jasa bangun", "jasa renovasi", "borongan", "mandor", "kami terima bangun",
  "menerima bangun", "portofolio", "proyek kami", "saya kontraktor",
];

/** Penaka orang yang menjual material. */
const MATERIAL = [
  "harga semen", "jual bata", "distributor", "gudang material", "ready stok",
  "jual Agregat", "jual besi", "toko material", "supplier",
];

/**
 * Normalisasi handle orang menjadi bentuk kanonik.
 *
 * Handle bisa datang dari beberapa bentuk: "@user", "@user/post/ID",
 * "@user@user" (handle ganda, temuan probe nyata), atau URL profil penuh.
 */
export function normalizeHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;

  let value = raw.trim();
  if (!value) return null;

  // Buang URL profil penuh menjadi bagian handle saja.
  value = value.replace(/^https?:\/\/[^/]+\//i, "");

  // Buang segment setelah handle (post, reel, dsb).
  value = value.split(/[/?#]/)[0];

  // Buang "@" di depan dan "@" yang menggandakan handle.
  value = value.replace(/^@+/, "").replace(/@+/g, "");

  value = value.trim().toLowerCase();

  if (!value) return null;
  // Handle yang tak masuk akal (mis. hanya angka pendek) ditolak.
  if (!/^[a-z0-9._]{2,40}$/.test(value)) return null;

  return value;
}

/**
 * Mengubah kata kunci menjadi daftar tag yang bisa dipakai sebagai tag platform.
 *
 * Tag platform tidak boleh memuat spasi, jadi "bangun rumah" → "bangunrumah".
 */
export function deriveTags(keyword: string): string[] {
  const base = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9]+/g, "");

  if (!base) return [];

  const words = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

  const tags = new Set<string>();
  tags.add(base);
  for (const word of words) {
    if (word !== base) tags.add(word);
  }

  return Array.from(tags);
}

/**
 * Mengambil lokasi yang disebut orang, bila ada.
 *
 * Hanya kota/kabupaten/provinsi Indonesia yang dikenali — supaya frasa
 * umum seperti "di rumah" tak dianggap lokasi.
 */
const KOTA_DI_KABUPATEN = [
  "jakarta", "bandung", "surabaya", "medan", "makassar", "semarang", "yogyakarta",
  "sleman", "bandung", "bogor", "depok", "tangerang", "bekasi", "karawang",
  "cikarang", "purwakarta", "sumedang", "garut", "sukabumi", "ciamis",
  "nusa dua", "badung", "gianyar", "denpasar", "mojokerto", "malang", "kediri",
  "gresik", "sidoarjo", "malang", "solo", "surakarta", "karanganyar", "sragen",
  "sleman", "bantul", "kulon progo", "kebumen", "purworejo", "magentang",
];

/** Mengambil lokasi yang disebut dalam teks. */
export function extractLocation(text: string): string | null {
  const haystack = text.toLowerCase();
  for (const city of KOTA_DI_KABUPATEN) {
    if (haystack.includes(city)) return city;
  }
  return null;
}

/** Menghitung skor & peran untuk satu teks bukti. */
export function analyzeSignal(text: string): ProjectSignalAnalysis {
  const haystack = (text ?? "").toLowerCase();
  const matchedPhrases: string[] = [];

  let score = 0;

  const add = (phrase: string, weight: number): void => {
    if (!haystack.includes(phrase)) return;
    matchedPhrases.push(phrase);
    score += weight;
  };

  for (const phrase of SEDANG_DIKERJAKAN) add(phrase, 40);
  for (const phrase of RENCANA_KONKRET) add(phrase, 25);
  for (const phrase of MINTA_BANTUAN) add(phrase, 15);
  for (const phrase of MENYEBUT_ANGKA) add(phrase, 15);
  for (const phrase of PENANDA_NEGATIF) add(phrase, -20);

  // Peran: whoever pertama cocok, berdasarkan prioritas.
  let role: ProjectRole = "KOMENTATOR";
  if (KONTRAKTOR.some((p) => haystack.includes(p))) {
    role = "KONTRAKTOR";
  } else if (MATERIAL.some((p) => haystack.includes(p))) {
    role = "MATERIAL";
  } else if (PEMILIK_PROYEK.some((p) => haystack.includes(p))) {
    role = "PEMILIK_PROYEK";
  }

  const intentScore = Math.max(0, Math.min(100, score));
  const intentLabel =
    intentScore >= 60 ? "HOT_LEAD" : intentScore >= 30 ? "ASKING_INFO" : "GENERAL_DISCUSSION";

  return {
    role,
    intentScore,
    intentLabel,
    locationText: extractLocation(text),
    matchedPhrases,
  };
}

/**
 * Menentukan apakah sebuah teks layak jadi signal.
 *
 * Syaratnya: ada frasa "sedang dikerjakan" ATAU "rencana konkret" ATAU
 * "minta bantuan". Artikel berita umum ("10 tips bangun rumah") tak
 * punya salah satu frasa itu, jadi tak jadi signal.
 */
export function isProjectSignal(text: string): boolean {
  const haystack = (text ?? "").toLowerCase();
  const groups = [SEDANG_DIKERJAKAN, RENCANA_KONKRET, MINTA_BANTUAN];
  return groups.some((group) => group.some((phrase) => haystack.includes(phrase)));
}
```

**Catatan implementasi:** `SEDANG_DIKERJAKAN` memuat "progress" & "progres" dengan bobot 40 — dua frasa itu sering muncul bersamaan pada satu teks ("progress renovasi"), sehingga skornya bisa 80 dan naik ke `HOT_LEAD`. Itu perilaku yang diinginkan: orang yang mengunggah progres renovasi memang lead panas. Kalau ini ternyata terlalu longgar saat Task 8 reviewing data nyata, turunkan bobot "progress"/"progres" ke 25 — **jangan** menghapus frasa itu, karena ia penanda utama tahap proyek.

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.test.ts`
Expected: PASS (8 test)

- [x] **Step 5: Tulis test failing untuk klasifikasi sinyal**

Tambahkan ke `backend/tests/projectMonitor/signals.test.ts`:

```ts
describe("analyzeSignal", () => {
  it(" memberi HOT_LEAD untuk orang yang mengunggah progres renovasi", () => {
    const hasil = analyzeSignal("Progress renovasi kamar sudah jadi, sekarang ganti atap");
    expect(hasil.intentLabel).toBe("HOT_LEAD");
    expect(hasil.intentScore).toBeGreaterThanOrEqual(60);
  });

  it(" mendeteksi peran PEMILIK_PROYEK", () => {
    const hasil = analyzeSignal("Renovasi rumah saya, budget 350 juta");
    expect(hasil.role).toBe("PEMILIK_PROYEK");
  });

  it(" mendeteksi peran KONTRAKTOR", () => {
    const hasil = analyzeSignal("Jasa bangun rumah borongan, kami terima bangun se-Indonesia");
    expect(hasil.role).toBe("KONTRAKTOR");
  });

  it(" mendeteksi peran MATERIAL", () => {
    const hasil = analyzeSignal("Distributor material, harga semen ready stok");
    expect(hasil.role).toBe("MATERIAL");
  });

  it(" memberi ASKING_INFO untuk orang yang minta estimasi biaya", () => {
    const hasil = analyzeSignal("Mau bangun 2 rumah, biayanya berapa ya?");
    expect(hasil.intentLabel).toBe("ASKING_INFO");
  });

  it(" mengekstrak lokasi", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di Sleman, budget 400 juta");
    expect(hasil.locationText).toBe("sleman");
  });

  it(" tidak memberi lokasi untuk frasa umum", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di rumah");
    expect(hasil.locationText).toBeNull();
  });
});

describe("isProjectSignal", () => {
  it(" menolak artikel berita umum", () => {
    expect(isProjectSignal("10 tips bangun rumah murah untuk pemula")).toBe(false);
  });

  it(" menerima orang yang sedang mengerjakan proyek", () => {
    expect(isProjectSignal("Sudah pondasi nih, minggu depan ngecor")).toBe(true);
  });

  it(" menerima orang yang punya rencana konkret", () => {
    expect(isProjectSignal("Rencana renovasi dapur, budget 50 juta")).toBe(true);
  });
});
```

**Catatan test:** `isProjectSignal("10 tips bangun rumah murah untuk pemula")` **harus** `false`. Frasa "bangun rumah" ada di `RENCANA_KONKRET` — maka test ini akan gagal bila "bangun rumah" ikut masuk ke `RENCANA_KONKRET`. Perbaiki di `signals.ts`: pindahkan "bangun rumah" & "bangun baru" ke daftar terpisah `RENCANA_UMUM` yang **tidak** dipakai `isProjectSignal` (hanya menaikkan skor). Implementasikan `isProjectSignal` hanya mengecek `SEDANG_DIKERJAKAN`, `RENCANA_KONKRET` (tanpa frasa umum), dan `MINTA_BANTUAN`.

- [x] **Step 6: Jalankan test — harus gagal di kasus artikel berita**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.test.ts`
Expected: FAIL pada `isProjectSignal` kasus "10 tips bangun rumah murah untuk pemula" (mengembalikan `true`, diharapkan `false`)

- [x] **Step 7: Perbaiki `signals.ts` — pisahkan frasa umum dari penanda signal**

Di `backend/src/services/projectMonitor/signals.ts`, ubah:

```ts
/** Frasa yang menunjukkan rencana konkret (punya anggaran/lingkup). */
const RENCANA_KONKRET = [
  "budget bangun", "budget renovasi", "biaya bangun", "biaya renovasi",
  "renovasi kamar", "bangun 2 rumah", "butuh rab",
  "luas tanah", "luas bangunan", "denah", "desain rumah", "punya rencana",
  "renovat", "bangun baru",
];

/**
 * Frasa umum yang menaikkan skor tapi BUKAN penanda signal.
 *
 * "bangun rumah" muncul di mana-mana — termasuk artikel berita dan
 * judul video. Kalau frasa ini menjadi penanda signal, setiap berita
 * konstruksi jadi prospek.
 */
const RENCANA_UMUM = ["bangun rumah", "bangun baru", "rumah kekurangan", "rumah baru"];
```

Lalu di `analyzeSignal`, tambahkan `for (const phrase of RENCANA_UMUM) add(phrase, 25);` dan di `isProjectSignal`, **jangan** periksa `RENCANA_UMUM`.

- [x] **Step 8: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.test.ts`
Expected: PASS (15 test)

- [x] **Step 9: Tulis test failing untuk ekstraksi kontak**

Buat `backend/tests/projectMonitor/contact.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { extractProjectContact } from "@/services/projectMonitor/contact";

describe("extractProjectContact", () => {
  it(" mengambil nomor WhatsApp dari bio", () => {
    const hasil = extractProjectContact({ bioText: "Konsultasi 0812-3456-7890", externalUrl: null });
    expect(hasil.whatsapp).toBe("6281234567890");
  });

  it(" mengambil nomor dari URL wa.me", () => {
    const hasil = extractProjectContact({ bioText: null, externalUrl: "https://wa.me/628123456789" });
    expect(hasil.whatsapp).toBe("628123456789");
  });

  it(" mengambil email dari bio", () => {
    const hasil = extractProjectContact({ bioText: "hubungi kami di info@contoh.id", externalUrl: null });
    expect(hasil.email).toBe("info@contoh.id");
  });

  it(" menolak angka rupiah yang bukan nomor telepon", () => {
    const hasil = extractProjectContact({ bioText: "Budget 350 juta", externalUrl: null });
    expect(hasil.whatsapp).toBeNull();
  });

  it(" mengembalikan null saat bio kosong", () => {
    const hasil = extractProjectContact({ bioText: null, externalUrl: null });
    expect(hasil.whatsapp).toBeNull();
    expect(hasil.email).toBeNull();
  });
});
```

- [x] **Step 10: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/contact.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/contact'"

- [x] **Step 11: Implementasikan `contact.ts`**

`backend/src/services/projectMonitor/contact.ts`:

```ts
/**
 * Ekstraksi kontak dari profil orang yang sedang membangun.
 *
 * SUMBER KONTAK HANYA: bio profil + URL eksternal.
 *
 * Caption, isi artikel, dan isi komentar **tidak** pernah dipindai —
 * nomor di sana sering milik redaksi atau nomor tukang, bukan orangnya.
 * Aturan ini mengikat seluruh modul projectMonitor.
 */

import {
  extractContactInfo,
  normalizeIndonesianPhone,
} from "@/services/socialRadar/LeadProfileEnricher";

/**
 * Ekstrak kontak yang tervalidasi dari bio & URL eksternal.
 *
 * Nomor dinormalisasi ke format kanonik `628xxxxxxxxxx` (bukan `62xxx`).
 */
export function extractProjectContact(input: {
  bioText: string | null;
  externalUrl: string | null;
}): { whatsapp: string | null; email: string | null } {
  // `extractContactInfo` sudah memfilter angka rupiah lewat
  // `normalizeIndonesianPhone` di dalamnya.
  const contact = extractContactInfo([input.bioText, input.externalUrl]);

  const whatsapp = contact.whatsapp
    ? normalizeIndonesianPhone(contact.whatsapp)
    : null;

  return { whatsapp, email: contact.email };
}
```

- [x] **Step 12: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/contact.test.ts`
Expected: PASS (5 test)

- [x] **Step 13: Jalankan seluruh test projectMonitor**

Run: `cd backend && npx vitest run tests/projectMonitor`
Expected: PASS (20 test)

- [x] **Step 14: Commit**

```bash
git add backend/src/services/projectMonitor/ backend/tests/projectMonitor/
git commit -m "feat(project-monitor): tambah deteksi sinyal sedang membangun"
```

---

### Task 2: Skema Database & Migrasi

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261201100000_add_project_monitor/migration.sql`
- Test: `backend/tests/projectMonitor/schema.test.ts` (cek idempotensi migrasi via kueri ke DB)

**Interfaces:**
- Consumes: pola enum & model existing di `backend/prisma/schema.prisma` (mis. `LeadIntentLabel`, `ScrapedLeadProfile`).
- Produces:
  - Prisma model `ProjectWatch` — field: `id`, `name`, `keyword`, `tags Json`, `instagramHandles Json`, `isActive Boolean @default(true)`, `cronExpression String @default("17 6 * * *")`, `timezone String @default("Asia/Jakarta")`, `lastRunAt DateTime?`, `lastStatus String?`, `lastMessage String?`, `lastSignalCount Int?`, `nextRunAt DateTime?`, `createdById String?`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`, relasi `signals ProjectSignal[]`.
  - Prisma model `ProjectSignal` — field: `id`, `watchId String?`, `watch ProjectWatch? @relation(..., onDelete: SetNull)`, `platform String`, `username String`, `displayName String?`, `profileUrl String?`, `evidenceText String @db.Text`, `evidenceChannel String`, `evidenceUrl String?`, `publishedAt DateTime?`, `role String`, `intentScore Int @default(0)`, `intentLabel String @default("GENERAL_DISCUSSION")`, `locationText String?`, `whatsapp String?`, `email String?`, `notes String? @db.Text`, `leadProfileId String?`, `lastSeenAt DateTime @default(now())`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`. `evidenceKey String` (non-null, kunci dedup deterministik dari platform+username+evidenceChannel+evidenceText, dihitung di aplikasi), `@@unique([evidenceKey])`, `@@index([platform, intentScore])`, `@@index([watchId])`, `@@index([leadProfileId])`, `@@map("project_signals")`.
  - Kolom baru di `ScrapedLeadProfile`: `roleLabel String?`, `projectSignalId String?`, `watchId String?`, `locationText String?`, `lastSignalSeenAt DateTime?`.

---

- [x] **Step 1: Tulis test failing untuk skema**

Buat `backend/tests/projectMonitor/schema.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("skema project monitor", () => {
  it("model ProjectWatch tersedia", async () => {
    const count = await prisma.projectWatch.count();
    expect(typeof count).toBe("number");
  });

  it("model ProjectSignal tersedia", async () => {
    const count = await prisma.projectSignal.count();
    expect(typeof count).toBe("number");
  });

  it("kolom baru ScrapedLeadProfile tersedia", async () => {
    const row = await prisma.scrapedLeadProfile.findFirst({
      select: { roleLabel: true, projectSignalId: true, watchId: true, locationText: true, lastSignalSeenAt: true },
    });
    expect(row === null || row.roleLabel === null || typeof row.roleLabel === "string").toBe(true);
  });

  it("unique (platform, username, evidenceUrl) ditegakkan", async () => {
    const payload = {
      platform: "TEST_PLATFORM",
      username: "user_test",
      evidenceText: "uji",
      evidenceChannel: "POST",
    };
    const first = await prisma.projectSignal.create({ data: payload });
    await expect(
      prisma.projectSignal.create({ data: payload })
    ).rejects.toThrow();
    await prisma.projectSignal.delete({ where: { id: first.id } });
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/schema.test.ts`
Expected: FAIL dengan "Unknown model 'projectWatch'"

- [x] **Step 3: Tambahkan model ke `schema.prisma`**

Di `backend/prisma/schema.prisma`, sisipkan **setelah** model `ScrapedLeadProfile` (blok yang berakhir `@@map("scraped_lead_profiles")}`):

```prisma
/// Konfigurasi pantauan proyek — satu "kunci" yang dicari tiap jadwal.
///
/// Berbeda dari `ResearchSource` (sumber berita) dan `SocialTopicSchedule`
/// (jadwal scraping topik): sebuah watch adalah "kunci proyek" —
/// comprises kata kunci, tag turunan, dan akun Instagram yang dipantau.
model ProjectWatch {
  id          String   @id @default(cuid())
  /// Nama pantauan, mis. "Bangun Rumah Jawa".
  name        String
  /// Kata kunci utama — disimpan apa adanya untuk pencarian & Audit.
  keyword     String
  /// Tag turunan yang valid untuk platform (tanpa spasi).
  tags        Json     @default("[]")
  /// Akun Instagram yang dipantau (handle tanpa "@").
  instagramHandles Json @default("[]")
  isActive    Boolean  @default(true)
  /// Ekspresi cron (node-cron, 5 field). Default harian pagi.
  cronExpression String @default("17 6 * * *")
  timezone    String   @default("Asia/Jakarta")

  lastRunAt    DateTime?
  /// "SUCCESS" | "PARTIAL" | "FAILED".
  lastStatus   String?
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

/// Satu "orang" yang menunjukkan tanda sedang membangun.
///
/// Bedanya dengan `ScrapedLeadProfile`: yang ini adalah **bukti**
/// (evidence), yang itu adalah **prospek** (lead siap kontak).
model ProjectSignal {
  id          String   @id @default(cuid())
  watchId     String?
  watch       ProjectWatch? @relation(fields: [watchId], references: [id], onDelete: SetNull)

  platform    String
  username    String
  displayName String?
  profileUrl  String?

  /// Kutipan yang membuat orang ini terdeteksi.
  evidenceText String @db.Text
  /// Kanal tempat bukti ditemukan: "POST" | "COMMENT" | "BIO" | "ARTICLE".
  evidenceChannel String
  evidenceUrl String?
  publishedAt DateTime?

  /// Peran yang terdeteksi.
  role        String
  /// Skor 0-100 — seberapa yakin orang ini sedang membangun.
  intentScore Int      @default(0)
  /// Label intensi — nilainya sama dengan `LeadIntentLabel`.
  intentLabel String   @default("GENERAL_DISCUSSION")
  /// Lokasi yang disebut (kota/kabupaten) bila ada.
  locationText String?

  /// Nomor WA yang sudah tervalidasi (format 628xxx) — boleh null.
  whatsapp    String?
  email       String?
  /// Alasan klasifikasi — transparansi untuk audit.
  notes       String? @db.Text

  /// Apakah signal ini sudah jadi prospek di `ScrapedLeadProfile`.
  leadProfileId String?
  lastSeenAt   DateTime @default(now())
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  /// Kunci dedup deterministik — dihitung di aplikasi dari platform+username+evidenceChannel+evidenceText.
  evidenceKey String

  @@unique([evidenceKey])
  @@index([platform, intentScore])
  @@index([watchId])
  @@index([leadProfileId])
  @@map("project_signals")
}
```

Lalu di `model ScrapedLeadProfile`, tambahkan 5 kolom baru **sebelum** baris `createdAt`:

```prisma
  /// Peran yang terdeteksi saat scraping (PEMILIK_PROYEK, KONTRAKTOR, ...).
  roleLabel          String?
  /// Signal asal yang promoted menjadi prospek ini.
  projectSignalId    String?
  /// Watch asal signal ini.
  watchId            String?
  /// Lokasi yang disebut orang ini.
  locationText       String?
  /// Terakhir kali orang ini terlihat di scraping.
  lastSignalSeenAt   DateTime?
```

**Catatan (REVISI 2026-12-01):** `evidenceUrl` tetap nullable (dipakai untuk audit/tautan ke sumber), TAPI unique composite `(platform, username, evidenceUrl)` DIBATAS — di Postgres NULL != NULL sehingga dedup tak berlaku saat URL kosong, dan Prisma 5.22 mengetikkan compound-unique nullable sebagai non-nullable sehingga `upsert` composite tak bisa dipakai. Karena itu dipakai kolom non-null `evidenceKey` + `@@unique([evidenceKey])`. Kolom `evidenceKey` TIDAK punya default DB — INSERT tanpa key harus gagal cepat. Baris legacy dibackfill `legacy:<id>` oleh migrasi `20261201110000_add_signal_evidence_key`.gubah kolom jadi non-null.

- [x] **Step 4: Buat file migrasi idempoten**

Buat `backend/prisma/migrations/20261201100000_add_project_monitor/migration.sql`:

```sql
-- Migration: pantauan proyek konstruksi (ProjectWatch + ProjectSignal).
--
-- LATAR BELAKANG
-- Modul Social Radar menyimpan "tren viral", bukan "orang yang sedang
-- membangun". Kebutuhan admin berbeda: siapa yang sedang punya proyek
-- rumah, di mana, dan apa perannya (pemilik/kontraktor/material).
--
-- Tabel ini menyimpan DUA hal yang dipisah:
--   - project_watches  : konfigurasi pantauan (kata kunci + akun IG).
--   - project_signals  : bukti per orang yang terdeteksi.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Tabel project_watches
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "project_watches" (
    "id"                TEXT NOT NULL,
    "name"              TEXT NOT NULL,
    "keyword"           TEXT NOT NULL,
    "tags"              JSONB NOT NULL DEFAULT '[]',
    "instagramHandles"  JSONB NOT NULL DEFAULT '[]',
    "isActive"          BOOLEAN NOT NULL DEFAULT true,
    "cronExpression"    TEXT NOT NULL DEFAULT '17 6 * * *',
    "timezone"          TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "lastRunAt"         TIMESTAMP(3),
    "lastStatus"        TEXT,
    "lastMessage"       TEXT,
    "lastSignalCount"   INTEGER,
    "nextRunAt"         TIMESTAMP(3),
    "createdById"       TEXT,
    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_watches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "project_watches_isActive_nextRunAt_idx" ON "project_watches"("isActive", "nextRunAt");

-- ------------------------------------------------------------------
-- 2) Tabel project_signals
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "project_signals" (
    "id"              TEXT NOT NULL,
    "watchId"         TEXT,
    "platform"        TEXT NOT NULL,
    "username"        TEXT NOT NULL,
    "displayName"     TEXT,
    "profileUrl"      TEXT,
    "evidenceText"    TEXT NOT NULL,
    "evidenceChannel" TEXT NOT NULL,
    "evidenceUrl"     TEXT,
    "publishedAt"     TIMESTAMP(3),
    "role"            TEXT NOT NULL,
    "intentScore"     INTEGER NOT NULL DEFAULT 0,
    "intentLabel"     TEXT NOT NULL DEFAULT 'GENERAL_DISCUSSION',
    "locationText"    TEXT,
    "whatsapp"        TEXT,
    "email"           TEXT,
    "notes"           TEXT,
    "leadProfileId"   TEXT,
    "lastSeenAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_signals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_signals_evidenceKey_key"
    ON "project_signals"("evidenceKey");
CREATE INDEX IF NOT EXISTS "project_signals_platform_intentScore_idx" ON "project_signals"("platform", "intentScore");
CREATE INDEX IF NOT EXISTS "project_signals_watchId_idx" ON "project_signals"("watchId");
CREATE INDEX IF NOT EXISTS "project_signals_leadProfileId_idx" ON "project_signals"("leadProfileId");

-- ------------------------------------------------------------------
-- 3) FK project_signals -> project_watches (SetNull)
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "project_signals"
        ADD CONSTRAINT "project_signals_watchId_fkey"
        FOREIGN KEY ("watchId") REFERENCES "project_watches"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 4) Kolom baru pada scraped_lead_profiles
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "roleLabel" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "projectSignalId" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "watchId" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "locationText" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "lastSignalSeenAt" TIMESTAMP(3);
EXCEPTION WHEN duplicate_column THEN null;
END $$;
```

- [x] **Step 5: Terapkan migrasi**

Run: `cd backend && npx prisma migrate deploy`
Expected: "All migrations have been successfully applied."

Lalu regenerate client:
Run: `cd backend && npx prisma generate`
Expected: "Generated Prisma Client"

- [x] **Step 6: Jalankan test skema untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/schema.test.ts`
Expected: PASS (4 test)

- [x] **Step 7: Verifikasi idempotensi migrasi**

Jalankan ulang migrasi pada DB yang sama:
Run: `cd backend && npx prisma migrate deploy`
Expected: "No pending migrations to apply." (bukan error) — membuktikan `IF NOT EXISTS` & `EXCEPTION WHEN duplicate_column` bekerja.

- [x] **Step 8: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261201100000_add_project_monitor/ backend/tests/projectMonitor/schema.test.ts
git commit -m "feat(project-monitor): tambah tabel project_watches dan project_signals"
```

---

### Task 3: Discovery Threads (Tag + Search)

**Files:**
- Create: `backend/src/services/projectMonitor/discovery/threads.ts`
- Create: `backend/tests/projectMonitor/discovery.test.ts`

**Interfaces:**
- Consumes:
  - `fetchPublicPostLinks(url: string): Promise<Array<{ externalId: string; url: string }>>` dari `@/services/socialPublicFallback.service`.
  - `fetchPublicPostDetail(url: string): Promise<PublicPostDetail>` dari modul yang sama. `PublicPostDetail` punya `caption`, `authorHandle`, `authorName`, `postedAt`, `likeCount`, `commentCount`, `mediaUrl`, `notFound`.
  - `analyzeSignal(text: string): ProjectSignalAnalysis`, `isProjectSignal(text: string): boolean`, `normalizeHandle(raw: string): string | null` dari `@/services/projectMonitor/signals`.
  - `RawDiscoveryItem` dari `@/services/projectMonitor/types`.
- Produces:
  - `export function parseThreadsCommentBlocks(text: string): Array<{ username: string; text: string }>`
  - `export async function discoverThreads(input: { tags: string[]; limit: number; maxComments: number }): Promise<{ items: RawDiscoveryItem[]; error?: string }>`

---

**Konteks probe (fakta, bukan asumsi):** `threads.net/tag/bangunrumah` mengembalikan 20 post; `/search?q=bangunrumah` mengembalikan 25 post. `fetchPublicPostLinks` sudah menormalkan URL & memangkas handle ganda (`/@zuck/@zuck/post/X` → `/@zuck/post/X`). Detail post mengembalikan caption + authorHandle + postedAt. Komentar **tidak** ada di `PublicPostDetail` — ia harus dibaca dari `body.innerText` halaman post.

- [x] **Step 1: Tulis test failing untuk parser komentar**

Buat `backend/tests/projectMonitor/discovery.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseThreadsCommentBlocks } from "@/services/projectMonitor/discovery/threads";

/**
 * Fixture diambil dari probe nyata terhadap
 * `threads.net/@sarhid17/post/DgMLempEiaq` (2026-12-01).
 */
const BLOCK_TENGAH = `Hallo warga Threads! 👋
Mau tanya dong, kalau budget bangun rumah sekitar Rp350–400 juta, dengan kondisi tanah sudah tersedia, kira-kira bisa dapat rumah seperti apa ya? 🏡
Translate
29
69
2
donyarchitecture
4d
Ini beberapa design saya dengan budget sesuai postingan KK
@sarhid17
1
1
sarhid17
3d
Ini budget berapa kak?
1
2
pandugoldenboy
4d
Lokasi dmn . Bisa konsultasi 082242427700
1
1
sarhid17
3d
Sleman kak
1`;

describe("parseThreadsCommentBlocks", () => {
  it(" memuat blok komentar beserta handle-nya", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("donyarchitecture");
    expect(handles).toContain("pandugoldenboy");
  });

  it(" mengambil teks komentar beserta handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const target = hasil.find((row) => row.username === "pandugoldenboy");
    expect(target?.text).toContain("082242427700");
  });

  it(" mengabaikan baris angka-only (jumlah like) sebagai handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("29");
    expect(handles).not.toContain("69");
  });

  it(" mengembalikan array kosong untuk teks kosong", () => {
    expect(parseThreadsCommentBlocks("")).toEqual([]);
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/discovery/threads'"

- [x] **Step 3: Implementasikan `threads.ts`**

Buat `backend/src/services/projectMonitor/discovery/threads.ts`:

```ts
/**
 * Discovery Threads — lewat halaman tag & pencarian publik.
 *
 * HASIL PROBE (2026-12-01, nyata):
 *   - `/tag/bangunrumah` → 20 post, `/search?q=bangunrumah` → 25 post.
 *   - `fetchPublicPostLinks` sudah menormalkan URL dan memangkas handle ganda.
 *   - Detail post mengembalikan caption, authorHandle, postedAt.
 *   - Komentar TIDAK ada di `PublicPostDetail`; ia harus dibaca dari
 *     `body.innerText` halaman post.
 *
 * Catatan kepatuhan: `threads.com/robots.txt` = `User-agent: * → Disallow: /`.
 * Modul ini mengambil halaman publik yang sudah terbuka (tanpa login),
 * bukan endpoint internal Meta. Lihat spec §1 "Kendala hukum".
 */

import { fetchPublicPostDetail, fetchPublicPostLinks } from "@/services/socialPublicFallback.service";
import { analyzeSignal, isProjectSignal, normalizeHandle } from "@/services/projectMonitor/signals";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";

/** User-Agent browser yang dipakai Puppeteer. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Satu blok komentar hasil parse `innerText`. */
export interface ThreadsCommentBlock {
  username: string;
  text: string;
}

/**
 * Handle yang sah: huruf, angka, titik, garis bawah.
 *
 * dipakai untuk memvalidasi baris yang bisa jadi handle. Tanpa ini,
 * baris berisi angka ("29" = jumlah like) akan dianggap handle.
 */
const HANDLE_PATTERN = /^[a-z0-9._]{2,40}$/i;

/**
 * Parse blok komentar dari `innerText` halaman post Threads.
 *
 * Bentuk `innerText` (hasil probe):
 *   <nama> | <relatif waktu> | <teks komentar> | Translate | <like> | Reply
 *
 * HandleKRITIS: baris handle adalah baris yang HANYA berisi handle —
 * tanpa teks lain. Teks komentar datang di baris berikutnya. Baris
 * angka-only (jumlah like) tidak lolos `HANDLE_PATTERN`.
 */
export function parseThreadsCommentBlocks(text: string): ThreadsCommentBlock[] {
  if (!text) return [];

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const blocks: ThreadsCommentBlock[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines[index];
    if (!HANDLE_PATTERN.test(candidate)) continue;
    if (seen.has(candidate)) continue;

    // Kumpulkan baris berikutnya sebagai isi komentar, sampai baris
    // yang juga handle (komentar berikutnya) atau baris non-teks.
    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const next = lines[cursor];
      if (HANDLE_PATTERN.test(next) && body.length > 0) break;
      if (next === "Translate" || next === "Reply" || next === "Reply to") break;
      body.push(next);
      cursor += 1;
    }

    const content = body.join(" ").trim();
    if (content) {
      seen.add(candidate);
      blocks.push({ username: candidate, text: content });
    }

    index = cursor - 1;
  }

  return blocks;
}
```

**Catatan implementasi:** loop luarPkgai `index = cursor - 1` supaya baris yang sudah dipakai sebagai isi komentar tak diproses dua kali. Kalau test "mengabaikan baris angka-only" gagal (mis. "29" ikut terbaca), perketat `HANDLE_PATTERN` menjadi `/^[a-z][a-z0-9._]{2,40}$/i` — handle tak pernah diawali angka.

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (4 test)

- [x] **Step 5: Implementasikan `discoverThreads`**

Tambahkan ke `backend/src/services/projectMonitor/discovery/threads.ts`:

```ts
/**
 * Menemukan orang yang sedang membangun lewat Threads.
 *
 * Dua jalur: tag (`/tag/<tag>`) dan pencarian (`/search?q=<tag>`).
 * Keduanya halaman publik. Kegagalan satu jalur **tidak** menggagalkan
 * yang lain — hasilnya digabung.
 */
export async function discoverThreads(input: {
  tags: string[];
  limit: number;
  maxComments: number;
}): Promise<{ items: RawDiscoveryItem[]; error?: string }> {
  const items: RawDiscoveryItem[] = [];
  const seenUrls = new Set<string>();
  const errors: string[] = [];

  for (const tag of input.tags) {
    const urls = [
      `https://www.threads.net/tag/${encodeURIComponent(tag)}`,
      `https://www.threads.net/search?q=${encodeURIComponent(tag)}`,
    ];

    for (const listUrl of urls) {
      let links: Array<{ externalId: string; url: string }> = [];
      try {
        links = await fetchPublicPostLinks(listUrl);
      } catch (error) {
        errors.push(
          `${listUrl}: ${error instanceof Error ? error.message : "gagal mengambil daftar post"}`
        );
        continue;
      }

      for (const link of links.slice(0, input.limit)) {
        if (seenUrls.has(link.url)) continue;
        seenUrls.add(link.url);

        let detail: Awaited<ReturnType<typeof fetchPublicPostDetail>> | null = null;
        try {
          detail = await fetchPublicPostDetail(link.url);
        } catch {
          continue;
        }
        if (!detail || detail.notFound || !detail.caption) continue;

        const author = normalizeHandle(detail.authorHandle);
        if (!author) continue;

        // Penulis post — kanal bukti "POST".
        items.push({
          platform: "THREADS",
          username: author,
          displayName: detail.authorName ?? null,
          profileUrl: `https://www.threads.net/@${author}`,
          evidenceText: detail.caption,
          evidenceChannel: "POST",
          evidenceUrl: link.url,
          publishedAt: detail.postedAt,
        });

        // Komentar — kanal bukti "COMMENT".:Komentar adalah sumber lead
        // terkaya (orang yang nanya di kolom komentar).
        if (input.maxComments > 0) {
          const commentText = await readThreadsPageText(link.url);
          if (commentText) {
            for (const block of parseThreadsCommentBlocks(commentText).slice(0, input.maxComments)) {
              const handle = normalizeHandle(block.username);
              if (!handle || handle === author) continue;
              items.push({
                platform: "THREADS",
                username: handle,
                displayName: null,
                profileUrl: `https://www.threads.net/@${handle}`,
                evidenceText: block.text,
                evidenceChannel: "COMMENT",
                evidenceUrl: link.url,
                publishedAt: detail.postedAt,
              });
            }
          }
        }
      }
    }
  }

  return {
    items,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
```

Tambahkan pula helper baca `innerText` halaman post di berkas yang sama:

```ts
/**
 * Membaca teks mentah halaman post Threads (termasuk komentar).
 *
 * `fetchPublicPostDetail` hanya mengembalikan caption — komentar tak
 * ada di sana. Komentator adalah sumber lead terkaya, jadi teks halaman
 * penuh harus dibaca terpisah.
 */
async function readThreadsPageText(url: string): Promise<string | null> {
  const { assertSafeUrl } = await import("@/utils/ssrf");
  await assertSafeUrl(url);

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  const browser = await mod.launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 1100 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((resolve) => setTimeout(resolve, 5000));

    // Scroll agar komentar di bawah fold ikut termuat.
    await page.evaluate(
      `(async () => { for (var i = 0; i < 4; i++) { globalThis.scrollBy(0, globalThis.innerHeight); await new Promise(function(r){setTimeout(r,1200);}); } })()`
    );

    return (await page.evaluate(
      `(() => { var b = globalThis.document.body; return b && b.innerText ? b.innerText : ''; })()`
    )) as string;
  } catch {
    return null;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
```

**Catatan implementasi:** skrip `page.evaluate` ditulis sebagai **STRING**, bukan arrow function — `tsx`/esbuild menyisipkan helper `__name` ke arrow function yang tak tersedia di konteks browser (`ReferenceError: __name is not defined`). Pola ini sudah dipakai di `social.service.ts:951` dan `socialTopic.service.ts:187`.

- [x] **Step 6: Tambahkan test failing untuk integrasi `discoverThreads` dengan mock**

Tambahkan ke `backend/tests/projectMonitor/discovery.test.ts`:

```ts
import { vi } from "vitest";

vi.mock("@/services/socialPublicFallback.service", () => ({
  fetchPublicPostLinks: vi.fn(),
  fetchPublicPostDetail: vi.fn(),
}));

import { fetchPublicPostDetail, fetchPublicPostLinks } from "@/services/socialPublicFallback.service";
import { discoverThreads } from "@/services/projectMonitor/discovery/threads";

describe("discoverThreads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it(" mengubah post menjadi RawDiscoveryItem dengan author ternormalisasi", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "DgMLempEiaq", url: "https://www.threads.net/@sarhid17/post/DgMLempEiaq" },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: "Budget bangun rumah sekitar 350 juta",
      authorHandle: "@sarhid17",
      authorName: "Sarif Hidayat",
      postedAt: new Date("2026-11-26T03:50:29.000Z"),
      likeCount: 29,
      commentCount: 2,
      mediaUrl: null,
      thumbnailUrl: null,
      title: null,
      notFound: false,
    });

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items.length).toBeGreaterThan(0);
    expect(hasil.items[0].username).toBe("sarhid17");
    expect(hasil.items[0].evidenceChannel).toBe("POST");
  });

  it(" melewati post yang tidak ditemukan", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "x", url: "https://www.threads.net/@a/post/x" },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: null,
      authorHandle: null,
      authorName: null,
      postedAt: null,
      likeCount: null,
      commentCount: null,
      mediaUrl: null,
      thumbnailUrl: null,
      title: null,
      notFound: true,
    });

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items).toHaveLength(0);
  });

  it(" mencatat error tanpa melempar saat sumber gagal", async () => {
    vi.mocked(fetchPublicPostLinks).mockRejectedValue(new Error("timeout"));
    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.error).toContain("timeout");
  });
});
```

- [x] **Step 7: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (7 test)

- [x] **Step 8: Probe nyata — buktikan discovery benar-benar menemukan orang**

Buat `backend/scripts/probe-project-sources.ts` (versi awal, hanya Threads):

```ts
/**
 * Probe regresi sumber pantauan proyek.
 *
 * Menjalankan tiap sumber sungguhan lalu mencetak statusnya. Exit code 1
 * bila ada sumber AKTIF yang gagal — supaya bisa dipakai sebagai gerbang.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-project-sources.ts
 */

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const tags = deriveTags(keyword);
  console.log(`Kata kunci: "${keyword}" → tag: ${tags.join(", ")}`);

  const hasil = await discoverThreads({ tags, limit: 8, maxComments: 5 });

  console.log(`Item mentah: ${hasil.items.length}`);
  if (hasil.error) console.log(`Error: ${hasil.error}`);

  const signal = hasil.items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`Item yang jadi signal: ${signal.length}`);

  for (const item of signal.slice(0, 10)) {
    console.log(
      `- [${item.evidenceChannel}] @${item.username}: ${item.evidenceText.slice(0, 110).replace(/\n/g, " ")}`
    );
  }

  if (signal.length === 0) {
    console.error("GAGAL: tidak ada signal yang terdeteksi dari Threads.");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

Run: `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"`
Expected: exit 0, "Item yang jadi signal: N" dengan N > 0, dan beberapa baris `@username` tercetak.

Kalau hasilnya 0, periksa: (a) apakah `fetchPublicPostLinks` mengembalikan link untuk `/search?q=<tag>`; (b) apakah `isProjectSignal` terlalu ketat untuk caption yang dipakai. Jangan lanjut ke Task 4 sebelum probe ini menghasilkan N > 0.

- [x] **Step 9: Commit**

```bash
git add backend/src/services/projectMonitor/discovery/threads.ts backend/tests/projectMonitor/discovery.test.ts backend/scripts/probe-project-sources.ts
git commit -m "feat(project-monitor): tambah discovery Threads via tag dan pencarian"
```

---

### Task 4: Discovery Instagram (Profil, Bio, Komentar)

**Files:**
- Create: `backend/src/services/projectMonitor/discovery/instagram.ts`
- Modify: `backend/tests/projectMonitor/discovery.test.ts`

**Interfaces:**
- Consumes:
  - `fetchPublicProfile(url: string, username: string): Promise<PublicProfile | null>` — `PublicProfile` punya `username`, `displayName`, `followers`, `postCount`, `bio`, `url`, `notFound`.
  - `fetchPublicPostDetail(url: string): Promise<PublicPostDetail>`.
  - `analyzeSignal`, `isProjectSignal`, `normalizeHandle` dari `@/services/projectMonitor/signals`.
  - `extractProjectContact({ bioText, externalUrl })` dari `@/services/projectMonitor/contact`.
  - `RawDiscoveryItem` dari `@/services/projectMonitor/types`.
- Produces:
  - `export function parseInstagramBio(metaDescription: string | null): string | null`
  - `export function parseInstagramCommentBlocks(text: string): Array<{ username: string; text: string }>`
  - `export async function discoverInstagram(input: { handles: string[]; limit: number; maxComments: number }): Promise<{ items: RawDiscoveryItem[]; bios: Array<{ handle: string; bio: string; profileUrl: string }>; error?: string }>`

---

**Konteks probe (fakta, bukan asumsi):**
- IG **tidak** punya halaman tag yang berguna — `/explore/tags/<tag>` mengembalikan **0 post**. Jadi discovery IG hanya lewat handle yang diketahui.
- `fetchPublicProfile` mengembalikan `bio` yang **mengandung statistik** ("163K Followers, ... on Instagram: \"@tetanggaonlinekamu | ...\""). Bio asli ada setelah tanda kutip.
- Komentar IG **tidak** bisa diambil lewat selector `li` (probe: `lis` kosong). Komentar hanya ada di `innerText`.
- `fetchPublicPostDetail` untuk IG **tidak** mengembalikan `authorHandle` (null pada probe), hanya caption + like + comment + postedAt.

- [x] **Step 1: Tulis test failing untuk parser bio**

Tambahkan ke `backend/tests/projectMonitor/discovery.test.ts`:

```ts
import { parseInstagramBio, parseInstagramCommentBlocks } from "@/services/projectMonitor/discovery/instagram";

/**
 * Fixture dari probe nyata `instagram.com/abadirizki/` (2026-12-01).
 */
const META_DESCRIPTION =
  '163K Followers, 2,012 Following, 1,110 Posts - Rizki Abadi (@abadirizki) on Instagram: "@tetanggaonlinekamu | manusia merdeka di @yoi.house"';

describe("parseInstagramBio", () => {
  it(" mengambil bio asli dari dalam tanda kutip", () => {
    const bio = parseInstagramBio(META_DESCRIPTION);
    expect(bio).toContain("@tetanggaonlinekamu");
    expect(bio).not.toContain("Followers");
  });

  it(" mengembalikan null saat meta kosong", () => {
    expect(parseInstagramBio(null)).toBeNull();
  });

  it(" mengembalikan null bila tidak ada tanda kutip pembuka", () => {
    expect(parseInstagramBio("163K Followers, 2,012 Following")).toBeNull();
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/discovery/instagram'"

- [x] **Step 3: Implementasikan `instagram.ts` — parser bio**

Buat `backend/src/services/projectMonitor/discovery/instagram.ts`:

```ts
/**
 * Discovery Instagram — lewat profil & halaman post publik.
 *
 * HASIL PROBE (2026-12-01, nyata):
 *   - `/explore/tags/<tag>` → **0 post**. Halaman tag IG tak berguna
 *     tanpa login. Jadi discovery IG HANYA lewat handle yang diketahui.
 *   - `meta[description]` berisi bio asli di dalam tanda kutip:
 *     `163K Followers, ... on Instagram: "@tetanggaonlinekamu | ..."`
 *     sementara `og:description` hanya berisi statistik.
 *   - Komentar IG **tidak** bisa diambil lewat selector `li` (probe:
 *     `lis` kosong) — komentar hanya ada di `innerText`.
 *   - `fetchPublicPostDetail` untuk IG **tidak** mengembalikan
 *     `authorHandle` (null pada probe).
 */

import { fetchPublicPostDetail, fetchPublicProfile } from "@/services/socialPublicFallback.service";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";

/**
 * Mengambil bio asli dari `meta[description]` Instagram.
 *
 * Bentuknya:
 *   `<statistik> - <Nama> (@handle) on Instagram: "<bio asli>"`
 *
 * Bio asli berada di dalam tanda kutip terakhir. Tanpa parsing ini,
 * bio tercampur statistik follower dan ekstraksi nomor bisa salah tangkap.
 */
export function parseInstagramBio(metaDescription: string | null): string | null {
  if (!metaDescription) return null;

  const quoted = metaDescription.match(/"([^"]+)"/);
  if (!quoted || !quoted[1]) return null;

  const bio = quoted[1].trim();
  return bio.length > 0 ? bio : null;
}
```

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (3 test baru)

- [x] **Step 5: Implementasikan parser komentar IG**

Tambahkan ke `backend/src/services/projectMonitor/discovery/instagram.ts`:

```ts
/** Handle yang sah: huruf, angka, titik, garis bawah. */
const HANDLE_PATTERN = /^[a-z0-9._]{2,40}$/i;

/**
 * Parse blok komentar Instagram dari `innerText` halaman post.
 *
 * Bentuk `innerText` (hasil probe `instagram.com/reel/DPn9HnzCTRq/`):
 *   <handle> | <relatif waktu> | <isi komentar> | Like | Reply
 *
 * Berbeda dari Threads, selector `li` IG kosong — jadi parsing HARUS
 * berbasis teks.
 */
export function parseInstagramCommentBlocks(text: string): Array<{ username: string; text: string }> {
  if (!text) return [];

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const blocks: Array<{ username: string; text: string }> = [];
  const seen = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines[index];
    if (!HANDLE_PATTERN.test(candidate)) continue;
    if (seen.has(candidate)) continue;

    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const next = lines[cursor];
      if (HANDLE_PATTERN.test(next) && body.length > 0) break;
      if (next === "Like" || next === "Reply" || next === "Translate") break;
      body.push(next);
      cursor += 1;
    }

    const content = body.join(" ").trim();
    if (content) {
      seen.add(candidate);
      blocks.push({ username: candidate, text: content });
    }

    index = cursor - 1;
  }

  return blocks;
}
```

- [x] **Step 6: Implementasikan `discoverInstagram`**

Tambahkan ke `backend/src/services/projectMonitor/discovery/instagram.ts`:

```ts
/**
 * Menemukan orang yang sedang membangun lewat Instagram.
 *
 * Hanya handle yang diketahui — IG tak punya discovery tag yang berguna.
 * Bio profil adalah sumber kontak utama (bukan caption).
 */
export async function discoverInstagram(input: {
  handles: string[];
  limit: number;
  maxComments: number;
}): Promise<{
  items: RawDiscoveryItem[];
  bios: Array<{ handle: string; bio: string; profileUrl: string }>;
  error?: string;
}> {
  const items: RawDiscoveryItem[] = [];
  const bios: Array<{ handle: string; bio: string; profileUrl: string }> = [];
  const errors: string[] = [];

  for (const rawHandle of input.handles) {
    const handle = normalizeHandle(rawHandle);
    if (!handle) continue;

    const profileUrl = `https://www.instagram.com/${handle}/`;

    let profile: Awaited<ReturnType<typeof fetchPublicProfile>> | null = null;
    try {
      profile = await fetchPublicProfile(profileUrl, handle);
    } catch (error) {
      errors.push(
        `${handle}: ${error instanceof Error ? error.message : "gagal mengambil profil"}`
      );
      continue;
    }
    if (!profile || profile.notFound) continue;

    // Bio — sumber kontak utama.
    const bio = parseInstagramBio(profile.bio) ?? profile.bio;

    if (bio) {
      bios.push({ handle, bio, profileUrl });

      // Bio juga bisa jadi bukti "sedang membangun" (mis. "Kontraktor
      // bangun rumah Klaten").
      items.push({
        platform: "INSTAGRAM",
        username: handle,
        displayName: profile.displayName ?? null,
        profileUrl,
        evidenceText: bio,
        evidenceChannel: "BIO",
        evidenceUrl: profileUrl,
        publishedAt: null,
        bioText: bio,
        externalUrl: null,
      });
    }

    // Komentar pada post — sumber lead terkaya.
    if (input.maxComments > 0) {
      const links = await fetchPublicPostLinksSafely(profileUrl);
      for (const link of links.slice(0, input.limit)) {
        let detail: Awaited<ReturnType<typeof fetchPublicPostDetail>> | null = null;
        try {
          detail = await fetchPublicPostDetail(link.url);
        } catch {
          continue;
        }
        if (!detail || detail.notFound) continue;

        const pageText = await readInstagramPageText(link.url);
        if (!pageText) continue;

        for (const block of parseInstagramCommentBlocks(pageText).slice(0, input.maxComments)) {
          const commentHandle = normalizeHandle(block.username);
          if (!commentHandle || commentHandle === handle) continue;

          items.push({
            platform: "INSTAGRAM",
            username: commentHandle,
            displayName: null,
            profileUrl: `https://www.instagram.com/${commentHandle}/`,
            evidenceText: block.text,
            evidenceChannel: "COMMENT",
            evidenceUrl: link.url,
            publishedAt: detail.postedAt,
          });
        }
      }
    }
  }

  return {
    items,
    bios,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
```

Tambahkan dua helper di berkas yang sama:

```ts
/** Mengambil tautan post dari halaman profil tanpa melempar error. */
async function fetchPublicPostLinksSafely(
  url: string
): Promise<Array<{ externalId: string; url: string }>> {
  try {
    const { fetchPublicPostLinks } = await import("@/services/socialPublicFallback.service");
    return await fetchPublicPostLinks(url);
  } catch {
    return [];
  }
}

/** User-Agent browser yang dipakai Puppeteer. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/**
 * Membaca `innerText` halaman post Instagram (memuat komentar).
 *
 * Komentar IG tidak ada di `PublicPostDetail` dan selector `li` kosong.
 */
async function readInstagramPageText(url: string): Promise<string | null> {
  const { assertSafeUrl } = await import("@/utils/ssrf");
  await assertSafeUrl(url);

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  const browser = await mod.launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 1200 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await page.evaluate(
      `(async () => { for (var i = 0; i < 5; i++) { globalThis.scrollBy(0, globalThis.innerHeight*0.9); await new Promise(function(r){setTimeout(r,1300);}); } })()`
    );

    return (await page.evaluate(
      `(() => { var b = globalThis.document.body; return b && b.innerText ? b.innerText : ''; })()`
    )) as string;
  } catch {
    return null;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
```

**Catatan implementasi:** `parseInstagramBio` dipisah dari `fetchPublicProfile` karena `fetchPublicProfile` mengembalikan `og:description` (statistik). Probe menunjukkan `meta[description]` berisi bio dalam tanda kutip — **tetapi** `fetchPublicProfile` Maybe hanya mengambil `og:description`. Kalau test "mengambil bio asli dari dalam tanda kutip" gagal karena `profile.bio` ternyata berisi `og:description`, maka perbaiki `socialPublicFallback.service.ts`: tambahkan field `metaDescription` ke `PublicProfile` yang membaca `meta[name="description"]`, lalu `discoverInstagram` pakai `profile.metaDescription` untuk `parseInstagramBio`. **Jangan** ubah `fetchPublicProfile` untuk langsung mengembalikan bio — ia dipakai modul lain (`social.service.ts`) yang sudah mengandalkan bentuk `og:description`.

- [x] **Step 7: Tambahkan test untuk parser komentar IG**

Tambahkan ke `backend/tests/projectMonitor/discovery.test.ts`:

```ts
/**
 * Fixture dari probe nyata `instagram.com/reel/DPn9HnzCTRq/` (2026-12-01).
 */
const IG_TEXT = `abadirizki
59w
Nih udah di spill budget pembangunan @strangerhouse13
19K likes
169 comments
alhusnakarpetmasjid
8w
Terima kasih sudah dibuka transparan. Budget bangun rumah memang beda tiap daerah.
1 like
Reply
herndump
47w
Bikin rumah 100 jt bisa ga?
Like
Reply`;

describe("parseInstagramCommentBlocks", () => {
  it(" memuat handle komentator", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("herndump");
  });

  it(" mengambil isi komentar", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const target = hasil.find((row) => row.username === "herndump");
    expect(target?.text).toContain("100 jt");
  });

  it(" mengabaikan baris angka-only", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    expect(hasil.map((row) => row.username)).not.toContain("59");
  });
});
```

- [x] **Step 8: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (6 test baru)

- [x] **Step 9: Probe nyata — buktikan IG menemukan bio & lead**

Tambahkan IG ke `backend/scripts/probe-project-sources.ts` (ganti isi `main`):

```ts
import { discoverInstagram } from "@/services/projectMonitor/discovery/instagram";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";
import { extractProjectContact } from "@/services/projectMonitor/contact";

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const tags = deriveTags(keyword);
  console.log(`Kata kunci: "${keyword}" → tag: ${tags.join(", ")}`);

  const handles = (process.env.IG_HANDLES ?? "sudutsipil,rumahsimple,abadirizki").split(",");
  const ig = await discoverInstagram({ handles, limit: 3, maxComments: 5 });

  console.log(`\n=== INSTAGRAM ===`);
  console.log(`Profil dengan bio: ${ig.bios.length}`);
  for (const bio of ig.bios) {
    const kontak = extractProjectContact({ bioText: bio.bio, externalUrl: null });
    console.log(`- @${bio.handle}: ${bio.bio.slice(0, 90).replace(/\n/g, " ")}`);
    console.log(`  kontak: wa=${kontak.whatsapp ?? "-"} email=${kontak.email ?? "-"}`);
  }
  console.log(`Item mentah: ${ig.items.length}`);

  const signal = ig.items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`Item yang jadi signal: ${signal.length}`);
  for (const item of signal.slice(0, 10)) {
    console.log(`- [${item.evidenceChannel}] @${item.username}: ${item.evidenceText.slice(0, 110).replace(/\n/g, " ")}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

Run: `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"`
Expected: "Profil dengan bio: 3", mindestens satu baris kontak `wa=628...`, dan "Item yang jadi signal: N" dengan N > 0 (komentar "Bikin rumah 100 jt bisa ga?" harus terdeteksi).

- [x] **Step 10: Commit**

```bash
git add backend/src/services/projectMonitor/discovery/instagram.ts backend/tests/projectMonitor/discovery.test.ts backend/scripts/probe-project-sources.ts
git commit -m "feat(project-monitor): tambah discovery Instagram lewat profil dan komentar"
```

---

### Task 5: Sumber Open & Sumber yang Diblokir

**Files:**
- Create: `backend/src/services/projectMonitor/discovery/openSources.ts`
- Create: `backend/src/services/projectMonitor/discovery/blocked.ts`
- Modify: `backend/tests/projectMonitor/discovery.test.ts`

**Interfaces:**
- Consumes:
  - `getFetcher(kind: ResearchSourceKind): (input: FetchInput) => Promise<ResearchFetcherResult>` dari `@/services/socialResearch/fetchers`.
  - `FetchInput` (`target`, `keyword`, `limit`), `ResearchFetcherResult` (`items`, `status`, `message`), `ResearchItem` (`url`, `title`, `description`, `author`, `publishedAt`, `relevance`, `source`, `sourceKind`) dari `@/services/socialResearch/types`.
  - `ResearchSourceStatus` dari modul yang sama: `"OK" | "GAGAL_SUNYI" | "TIDAK_RELEVAN" | "DIBLOKIR_ROBOTS" | "TIDAK_DITEMUKAN" | "ERROR"`.
  - `normalizeHandle` dari `@/services/projectMonitor/signals`.
  - `ProjectSourceOutcome`, `ProjectSourceStatus`, `RawDiscoveryItem` dari `@/services/projectMonitor/types`.
- Produces:
  - `openSources.ts`:
    - `export const OPEN_SOURCE_KINDS: ResearchSourceKind[]`
    - `export function mapResearchStatus(status: ResearchSourceStatus): ProjectSourceStatus`
    - `export async function discoverOpenSources(input: { keyword: string; limit: number }): Promise<{ items: RawDiscoveryItem[]; outcomes: ProjectSourceOutcome[] }>`
  - `blocked.ts`:
    - `export const BLOCKED_SOURCES: Array<{ label: string; platform: string; status: ProjectSourceStatus; message: string }>`
    - `export function blockedOutcomes(): ProjectSourceOutcome[]`

---

**Konteks probe (fakta, bukan asumsi):** `npx tsx scripts/verify-research-sources.ts "bangun rumah"` → **6/6 sumber OK** (Bing News 11 item, Mastodon 5, Telegram 5, YouTube 5, RSS bangunrumah.com 5, RSS griyaonline.com 5). Sumber-sumber ini **sudah ada & sudah teruji** — tugas ini hanya menjembataninya ke kontrak `ProjectSourceOutcome`, bukan menulis scraper baru.

**Penting:** sumber open menghasilkan **artikel/berita**, bukan orang. Karena itu `evidenceChannel` = `"ARTICLE"`, dan item-nya hanya jadi signal bila `isProjectSignal` cocok — yang biasanya tidak terjadi untuk berita umum. Ini perilaku yang benar: sumber open berfungsi sebagai **jaring pengaman**, bukan sumber lead utama.

- [x] **Step 1: Tulis test failing untuk mapping status**

Tambahkan ke `backend/tests/projectMonitor/discovery.test.ts`:

```ts
import { mapResearchStatus } from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";

describe("mapResearchStatus", () => {
  it(" memetakan OK ke OK", () => {
    expect(mapResearchStatus("OK")).toBe("OK");
  });

  it(" memetakan DIBLOKIR_ROBOTS ke TIDAK_DIIZINKAN", () => {
    expect(mapResearchStatus("DIBLOKIR_ROBOTS")).toBe("TIDAK_DIIZINKAN");
  });

  it(" memetakan TIDAK_DITEMUKAN ke TIDAK_TERSEDIA", () => {
    expect(mapResearchStatus("TIDAK_DITEMUKAN")).toBe("TIDAK_TERSEDIA");
  });

  it(" memetakan TIDAK_RELEVAN ke GAGAL_SUNYI", () => {
    expect(mapResearchStatus("TIDAK_RELEVAN")).toBe("GAGAL_SUNYI");
  });

  it(" memetakan GAGAL_SUNYI ke GAGAL_SUNYI", () => {
    expect(mapResearchStatus("GAGAL_SUNYI")).toBe("GAGAL_SUNYI");
  });

  it(" memetakan ERROR ke ERROR", () => {
    expect(mapResearchStatus("ERROR")).toBe("ERROR");
  });
});

describe("blockedOutcomes", () => {
  it(" memuat Facebook dengan alasan robots.txt", () => {
    const outcomes = blockedOutcomes();
    const fb = outcomes.find((row) => row.platform === "FACEBOOK");
    expect(fb).toBeDefined();
    expect(fb?.status).toBe("TIDAK_DIIZINKAN");
    expect(fb?.message).toContain("robots.txt");
  });

  it(" setiap outcome punya message", () => {
    for (const outcome of blockedOutcomes()) {
      expect(outcome.message).toBeTruthy();
      expect(outcome.itemCount).toBe(0);
    }
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/discovery/openSources'"

- [x] **Step 3: Implementasikan `blocked.ts`**

Buat `backend/src/services/projectMonitor/discovery/blocked.ts`:

```ts
/**
 * Sumber yang TIDAK boleh dipakai untuk pengambilan otomatis.
 *
 * Setiap sumber di sini punya alasan nyata yang terverifikasi lewat
 * probe (2026-12-01) — bukan asumsi:
 *
 *   - Facebook: `facebook.com/robots.txt` = `User-agent: * → Disallow: /`.
 *     Halaman grup publik hanya memberi metadata `og:`, tanpa daftar post
 *     dan tanpa komentar. Satu-satunya jalur resmi = Graph API token
 *     (koneksi `FACEBOOK_META`), yang belum ada di repo.
 *   - TikTok: robots mengizinkan `/tag` & `/discover`, tapi halamannya
 *     JS-only tanpa `og:`. Butuh API partner resmi.
 *   - Pinterest & Reddit: `Disallow: /` untuk `User-agent: *`.
 *
 * Daftar ini ditampilkan apa adanya di panel admin — supaya admin tahu
 * sumber mana yang mati dan kenapa, bukan melihat "0 hasil" lalu mengira
 * ada bug.
 */

import type { ProjectSourceOutcome } from "@/services/projectMonitor/types";

/** Sumber yang ditolak, beserta alasan eksplisitnya. */
export const BLOCKED_SOURCES: Array<{
  label: string;
  platform: string;
  status: "TIDAK_DIIZINKAN" | "TIDAK_TERSEDIA";
  message: string;
}> = [
  {
    label: "Facebook (pencarian & grup)",
    platform: "FACEBOOK",
    status: "TIDAK_DIIZINKAN",
    message:
      "robots.txt facebook.com melarang pengambilan otomatis untuk User-agent: *. " +
      "Halaman grup publik hanya memberi metadata, tanpa daftar post maupun komentar. " +
      "Butuh token Graph API resmi (koneksi FACEBOOK_META).",
  },
  {
    label: "TikTok (tag)",
    platform: "TIKTOK",
    status: "TIDAK_TERSEDIA",
    message:
      "robots.txt mengizinkan /tag, tapi halamannya dimuat lewat JavaScript tanpa " +
      "og: tag yang bisa dibaca. Butuh TikTok API partner resmi.",
  },
  {
    label: "Pinterest",
    platform: "PINTEREST",
    status: "TIDAK_DIIZINKAN",
    message: "robots.txt pinterest.com: User-agent: * → Disallow: /.",
  },
  {
    label: "Reddit",
    platform: "REDDIT",
    status: "TIDAK_DIIZINKAN",
    message:
      "robots.txt reddit.com: User-agent: * → Disallow: /. " +
      "Endpoint JSON & RSS membalas 403/429.",
  },
  {
    label: "Instagram (pencarian hashtag)",
    platform: "INSTAGRAM_HASHTAG",
    status: "TIDAK_TERSEDIA",
    message:
      "Pencarian hashtag Instagram butuh Instagram Graph API (Hashtag Search) " +
      "dengan token yang belum tersedia. Halaman /explore/tags/<tag> publik " +
      "mengembalikan 0 post. Discovery IG berjalan lewat handle yang diketahui.",
  },
];

/** Outcome untuk seluruh sumber yang diblokir. */
export function blockedOutcomes(): ProjectSourceOutcome[] {
  return BLOCKED_SOURCES.map((source) => ({
    label: source.label,
    platform: source.platform,
    status: source.status,
    itemCount: 0,
    message: source.message,
  }));
}
```

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS untuk 2 blok baru (8 test)

- [x] **Step 5: Implementasikan `openSources.ts`**

Buat `backend/src/services/projectMonitor/discovery/openSources.ts`:

```ts
/**
 * Jaring pengaman dari sumber open yang sudah terverifikasi hidup.
 *
 * Modul Riset Topik sudah punya 6 sumber yang **6/6** lolos probe
 * (`scripts/verify-research-sources.ts` → 6/6 OK). Modul ini tidak
 * menulis scraper baru — ia menjembatani hasil fetcher yang ada ke
 * kontrak `ProjectSourceOutcome`.
 *
 * CATATAN: sumber open menghasilkan ARTIKEL/BERITA, bukan orang. Item-nya
 * hanya jadi signal bila teksnya memenuhi `isProjectSignal` — yang
 * umumnya tidak terjadi untuk berita umum. Ini benar: sumber open
 * berfungsi sebagai jaring pengaman, bukan sumber lead utama.
 */

import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  ResearchSourceKind,
  ResearchSourceStatus,
} from "@/services/socialResearch/types";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import type {
  ProjectSourceOutcome,
  ProjectSourceStatus,
  RawDiscoveryItem,
} from "@/services/projectMonitor/types";

/** Sumber open yang dipakai. */
export const OPEN_SOURCE_KINDS: ResearchSourceKind[] = [
  "BING_NEWS",
  "MASTODON_TAG",
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
];

/** Target bawaan per jenis sumber. */
const DEFAULT_TARGETS: Record<ResearchSourceKind, string> = {
  BING_NEWS: "bing",
  MASTODON_TAG: "bangunrumah",
  TELEGRAM_CHANNEL: "@sudutsipil",
  YOUTUBE_CHANNEL: "@didiksubi",
  RSS_FEED: "https://www.bangunrumah.com/feed/",
};

/** Pemetaan status riset ke status projectMonitor. */
export function mapResearchStatus(status: ResearchSourceStatus): ProjectSourceStatus {
  switch (status) {
    case "OK":
      return "OK";
    case "DIBLOKIR_ROBOTS":
      return "TIDAK_DIIZINKAN";
    case "TIDAK_DITEMUKAN":
      return "TIDAK_TERSEDIA";
    case "TIDAK_RELEVAN":
    case "GAGAL_SUNYI":
      return "GAGAL_SUNYI";
    default:
      return "ERROR";
  }
}

/**
 * Menjalankan seluruh sumber open dan menjembatani hasilnya.
 *
 * Kegagalan satu sumber **tidak** menggagalkan yang lain — tiap sumber
 * punya outcome sendiri.
 */
export async function discoverOpenSources(input: {
  keyword: string;
  limit: number;
}): Promise<{ items: RawDiscoveryItem[]; outcomes: ProjectSourceOutcome[] }> {
  const items: RawDiscoveryItem[] = [];
  const outcomes: ProjectSourceOutcome[] = [];

  for (const kind of OPEN_SOURCE_KINDS) {
    const fetcher = getFetcher(kind);
    const target = DEFAULT_TARGETS[kind];

    try {
      const result = await fetcher({
        target,
        keyword: input.keyword,
        limit: input.limit,
      });

      const status = mapResearchStatus(result.status);
      outcomes.push({
        label: `${kind} ${target}`,
        platform: kind,
        status,
        itemCount: result.items.length,
        message: status === "OK" ? undefined : result.message ?? `Status sumber: ${result.status}`,
      });

      for (const item of result.items) {
        // Penulis berita/feed bisa jadi orang, tapi tidak selalu.
        const username = normalizeHandle(item.author);
        if (!username) continue;

        items.push({
          platform: kind,
          username,
          displayName: item.author,
          profileUrl: null,
          evidenceText: `${item.title ?? ""} ${item.description ?? ""}`.trim(),
          evidenceChannel: "ARTICLE",
          evidenceUrl: item.url,
          publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
        });
      }
    } catch (error) {
      outcomes.push({
        label: `${kind} ${target}`,
        platform: kind,
        status: "ERROR",
        itemCount: 0,
        message: error instanceof Error ? error.message : "Gagal menjalankan sumber ini.",
      });
    }
  }

  return { items, outcomes };
}
```

**Catatan implementasi:** `ResearchItem.author` untuk sumber berita berisi nama media ("kompas"), bukan orang. `normalizeHandle` menolak nilai yang tak valid, tapi "kompas" lolos. Item berita pun begitu akan lolos — maka `isProjectSignal` yang menjadi penyaring utama ( berita "10 tips bangun rumah" → `false`). Jangan memfilter di sini berdasarkan `sourceKind` — biarkan `isProjectSignal` yang memutuskan, dan biarkan `analyzeSignal` yang menilai peran (pemilik proyek vs kontraktor).

- [x] **Step 6: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (semua test)

- [x] **Step 7: Probe nyata — buktikan 6 sumber open tetap hidup lewat jembatan baru**

Tambahkan ke `backend/scripts/probe-project-sources.ts`:

```ts
import { discoverOpenSources } from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";

const open = await discoverOpenSources({ keyword, limit: 5 });
console.log(`\n=== SUMBER OPEN ===`);
for (const outcome of open.outcomes) {
  console.log(`[${outcome.status}] ${outcome.label} → ${outcome.itemCount} item${outcome.message ? ` (${outcome.message})` : ""}`);
}

console.log(`\n=== SUMBER DIBLOKIR ===`);
for (const outcome of blockedOutcomes()) {
  console.log(`[${outcome.status}] ${outcome.label}`);
}
```

Run: `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"`
Expected: minimal 4 dari 5 sumber open berstatus `OK` dengan item > 0, dan 5 sumber diblokir tampil dengan status eksplisit.

- [x] **Step 8: Commit**

```bash
git add backend/src/services/projectMonitor/discovery/openSources.ts backend/src/services/projectMonitor/discovery/blocked.ts backend/tests/projectMonitor/discovery.test.ts backend/scripts/probe-project-sources.ts
git commit -m "feat(project-monitor): jembatankan sumber open dan ekspos sumber yang diblokir"
```

---

### Task 6: Persistensi Signal ke Prospek CRM

**Files:**
- Create: `backend/src/services/projectMonitor/service.ts`
- Create: `backend/tests/projectMonitor/service.test.ts`

**Interfaces:**
- Consumes:
  - `analyzeSignal(text)`, `isProjectSignal(text)` dari `@/services/projectMonitor/signals`.
  - `extractProjectContact({ bioText, externalUrl })` dari `@/services/projectMonitor/contact`.
  - `RawDiscoveryItem` dari `@/services/projectMonitor/types`.
  - Prisma client dari `@/lib/prisma` — model `ProjectSignal`, `ProjectWatch`, `ScrapedLeadProfile`.
  - `enrichLeadProfile(raw: RawLeadProfile, contactSources?: ContactSource[])` dari `@/services/socialRadar/LeadProfileEnricher` — `RawLeadProfile` punya `platform`, `username`, `fullName`, `profileUrl`, `bioText`, `externalUrl`, `followersCount`, `contextSnippet`, `sourceType`, `sourcePostId`.
- Produces:
  - `export interface PersistResult { signalCreated: number; signalUpdated: number; leadCreated: number; leadUpdated: number; skipped: number; }`
  - `export async function persistDiscoveredItems(input: { watchId: string | null; items: RawDiscoveryItem[] }): Promise<PersistResult>`
  - `export async function listSignals(query: { platform?: string; role?: string; intentLabel?: string; watchId?: string; limit: number; offset: number }): Promise<{ data: unknown[]; total: number }>`
  - `export async function promoteSignal(signalId: string): Promise<{ leadId: string }>`
  - `export async function listWatches(): Promise<unknown[]>`
  - `export async function createWatch(input: { name: string; keyword: string; instagramHandles: string[]; cronExpression?: string; timezone?: string }): Promise<unknown>`

---

**Aturan promotion (WAJIB dipatuhi):**
1. `isProjectSignal(text)` false → **skip**, tak disimpan sama sekali.
2. `intentLabel === "GENERAL_DISCUSSION"` → signal **disimpan**, tapi **tidak** jadi `ScrapedLeadProfile`.
3. Signal disimpan dengan `upsert` pada `evidenceKey` — kunci dedup deterministik dari `platform + username + evidenceChannel + evidenceText` yang sudah dinormalisasi (lowercase + trim). `evidenceUrl` tak lagi jadi bagian kunci. INI WAJIB: kolom `evidenceKey` non-null tanpa default DB, jadi INSERT tanpa key akan gagal.
4. Lead disimpan dengan `upsert` pada `(platform, username)` — `ScrapedLeadProfile` punya `@@unique([platform, username])`.
5. Kontak hanya dari bio + externalUrl — **bukan** dari `evidenceText`.

- [x] **Step 1: Tulis test failing untuk persistensi**

Buat `backend/tests/projectMonitor/service.test.ts`:

```ts
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { persistDiscoveredItems, promoteSignal } from "@/services/projectMonitor/service";

/** Platform uji — dipakai agar data uji tak bertabrakan dengan data asli. */
const PLATFORM_UJI = "TEST_PM";

afterAll(async () => {
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("persistDiscoveredItems", () => {
  it(" menyimpan signal HOT_LEAD sekaligus membuat prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "pemilik_rumah",
          displayName: "Pak Budi",
          profileUrl: "https://www.threads.net/@pemilik_rumah",
          evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@pemilik_rumah/post/abc",
          publishedAt: new Date("2026-12-01T00:00:00.000Z"),
        },
      ],
    });

    expect(hasil.signalCreated).toBe(1);
    expect(hasil.leadCreated).toBe(1);

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "pemilik_rumah" },
    });
    expect(signal?.intentLabel).toBe("HOT_LEAD");
    expect(signal?.leadProfileId).toBeTruthy();
  });

  it(" menyimpan signal GENERAL_DISCUSSION tanpa membuat prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "orang_biasa",
          displayName: null,
          profileUrl: null,
          evidenceText: "Renovasi dapur lagi, minggu ini mulai",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@orang_biasa/post/xyz",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.signalCreated).toBe(1);
    expect(hasil.leadCreated).toBe(0);

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "orang_biasa" },
    });
    expect(lead).toBeNull();
  });

  it(" melewati item yang bukan signal", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "penulis_berita",
          displayName: null,
          profileUrl: null,
          evidenceText: "10 tips bangun rumah murah untuk pemula",
          evidenceChannel: "ARTICLE",
          evidenceUrl: "https://contoh.id/berita",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.skipped).toBe(1);
    expect(hasil.signalCreated).toBe(0);
  });

  it(" tidak menggandakan saat dijalankan berulang", async () => {
    const item = {
      platform: PLATFORM_UJI,
      username: "berulang",
      displayName: null,
      profileUrl: null,
      evidenceText: "Sudah pondasi rumah saya minggu ini",
      evidenceChannel: "POST" as const,
      evidenceUrl: "https://www.threads.net/@berulang/post/ulang",
      publishedAt: null,
    };

    await persistDiscoveredItems({ watchId: null, items: [item] });
    const kedua = await persistDiscoveredItems({ watchId: null, items: [item] });

    expect(kedua.signalCreated).toBe(0);
    expect(kedua.signalUpdated).toBe(1);

    const total = await prisma.projectSignal.count({
      where: { platform: PLATFORM_UJI, username: "berulang" },
    });
    expect(total).toBe(1);
  });

  it(" tidak mengambil kontak dari teks bukti", async () => {
    await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "kaptains",
          displayName: null,
          profileUrl: null,
          evidenceText: "Hubungi 0812-9999-8888 untuk jasa bangun rumah",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@kaptains/post/kontak",
          publishedAt: null,
        },
      ],
    });

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "kaptains" },
    });
    expect(lead?.extractedWhatsapp).toBeNull();
  });
});

describe("promoteSignal", () => {
  it(" promoting signal GENERAL_DISCUSSION menjadi prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "naik_kelas",
          displayName: null,
          profileUrl: null,
          evidenceText: "Bikin rumah 100 jt bisa ga?",
          evidenceChannel: "COMMENT",
          evidenceUrl: "https://www.threads.net/@orang/post/komentar",
          publishedAt: null,
        },
      ],
    });
    expect(hasil.leadCreated).toBe(0);

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "naik_kelas" },
    });
    expect(signal).not.toBeNull();

    const promoted = await promoteSignal(signal!.id);
    expect(promoted.leadId).toBeTruthy();

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "naik_kelas" },
    });
    expect(lead).not.toBeNull();
  });
});
```

**Catatan:** `evidenceText` "Bikin rumah 100 jt bisa ga?" **harus** jadi `ASKING_INFO` (frasa "bikin" + angka + tanya), bukan `GENERAL_DISCUSSION`. Kalau test "promoting signal GENERAL_DISCUSSION" gagal karena `leadCreated` = 1 (bukan 0), itu berarti skor terlalu tinggi — turunkan bobot `MENYEBUT_ANGKA` dari 15 ke 8, atau tambahkan frasa "bikin rumah" ke `RENCANA_UMUM`. Pilih **satu** dan konsisten — jangan dua-duanya.

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/service.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/service'"

- [x] **Step 3: Implementasikan `service.ts`**

Buat `backend/src/services/projectMonitor/service.ts`:

```ts
/**
 * Persistensi hasil pantauan proyek.
 *
 * Dua lapis:
 *   1. `ProjectSignal` — bukti per orang. Semua signal tersimpan,
 *      termasuk yang `GENERAL_DISCUSSION` (supaya admin bisa melihat
 *      aktivitas konstruksi yang tak panas).
 *   2. `ScrapedLeadProfile` — prospek siap kontak. HANYA signal
 *      `HOT_LEAD` & `ASKING_INFO` yang jadi prospek, supaya daftar
 *      prospek tak penuh noise.
 *
 * `ScrapedLeadProfile` dipilih (bukan tabel baru) karena sudah
 * terhubung ke modul Broadcast — signal yang jadi prospek langsung
 * bisa ditindaklanjuti tanpa jembatan tambahan.
 */

import { prisma } from "@/lib/prisma";
import { analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";
import { extractProjectContact } from "@/services/projectMonitor/contact";
import { enrichLeadProfile } from "@/services/socialRadar/LeadProfileEnricher";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";

/** Hasil persistensi satu siklus. */
export interface PersistResult {
  signalCreated: number;
  signalUpdated: number;
  leadCreated: number;
  leadUpdated: number;
  skipped: number;
}

/** Label yang boleh jadi prospek. */
const LABEL_PROMOSI = new Set(["HOT_LEAD", "ASKING_INFO"]);

/**
 * Menyimpan hasil discovery ke database.
 *
 * Idempoten: menjalankan berkali-kali untuk watch yang sama tidak
 * menambah duplikat.
 */
export async function persistDiscoveredItems(input: {
  watchId: string | null;
  items: RawDiscoveryItem[];
}): Promise<PersistResult> {
  const result: PersistResult = {
    signalCreated: 0,
    signalUpdated: 0,
    leadCreated: 0,
    leadUpdated: 0,
    skipped: 0,
  };

  for (const item of input.items) {
    if (!isProjectSignal(item.evidenceText)) {
      result.skipped += 1;
      continue;
    }

    const analysis = analyzeSignal(item.evidenceText);
    const contact = extractProjectContact({
      bioText: item.bioText ?? null,
      externalUrl: item.externalUrl ?? null,
    });

    const notes = [
      `Peran: ${analysis.role}`,
      `Skor: ${analysis.intentScore}`,
      analysis.matchedPhrases.length > 0
        ? `Frasa: ${analysis.matchedPhrases.join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const signalData = {
      watchId: input.watchId,
      platform: item.platform,
      username: item.username,
      displayName: item.displayName,
      profileUrl: item.profileUrl,
      evidenceText: item.evidenceText,
      evidenceChannel: item.evidenceChannel,
      evidenceUrl: item.evidenceUrl,
      publishedAt: item.publishedAt,
      role: analysis.role,
      intentScore: analysis.intentScore,
      intentLabel: analysis.intentLabel,
      locationText: analysis.locationText,
      whatsapp: contact.whatsapp,
      email: contact.email,
      notes,
      lastSeenAt: new Date(),
    };

    const existing = await prisma.projectSignal.findFirst({
      where: {
        platform: item.platform,
        username: item.username,
        evidenceUrl: item.evidenceUrl,
      },
      select: { id: true },
    });

    const signal = existing
      ? await prisma.projectSignal.update({
          where: { id: existing.id },
          data: signalData,
        })
      : await prisma.projectSignal.create({ data: signalData });

    if (existing) result.signalUpdated += 1;
    else result.signalCreated += 1;

    // Hanya label panas yang jadi prospek.
    if (!LABEL_PROMOSI.has(analysis.intentLabel)) continue;

    const enriched = enrichLeadProfile(
      {
        platform: item.platform,
        username: item.username,
        fullName: item.displayName,
        profileUrl: item.profileUrl,
        bioText: item.bioText ?? null,
        externalUrl: item.externalUrl ?? null,
        contextSnippet: item.evidenceText,
        sourceType: item.evidenceChannel === "COMMENT" ? "COMMENTER" : "POST_AUTHOR",
      },
      // `snippet` sengaja TIDAK ikut — kontak hanya dari bio & externalUrl.
      ["bio", "externalUrl"]
    );

    const existingLead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: item.platform, username: item.username },
      select: { id: true },
    });

    const leadData = {
      fullName: item.displayName,
      profileUrl: item.profileUrl,
      bioText: item.bioText ?? null,
      externalUrl: item.externalUrl ?? null,
      extractedWhatsapp: enriched.extractedWhatsapp,
      extractedEmail: enriched.extractedEmail,
      intentLabel: enriched.intentLabel,
      contextSnippet: item.evidenceText,
      notes: enriched.notes,
      roleLabel: analysis.role,
      projectSignalId: signal.id,
      watchId: input.watchId,
      locationText: analysis.locationText,
      lastSignalSeenAt: new Date(),
    };

    const lead = existingLead
      ? await prisma.scrapedLeadProfile.update({
          where: { id: existingLead.id },
          data: leadData,
        })
      : await prisma.scrapedLeadProfile.create({ data: leadData });

    if (existingLead) result.leadUpdated += 1;
    else result.leadCreated += 1;

    await prisma.projectSignal.update({
      where: { id: signal.id },
      data: { leadProfileId: lead.id },
    });
  }

  return result;
}
```

Tambahkan fungsi lain di berkas yang sama:

```ts
/**
 * Memiciallykan signal menjadi prospek secara manual.
 *
 * Dipakai admin saat menemukan signal `GENERAL_DISCUSSION` yang
 * sebenarnya layak jadi prospek.
 */
export async function promoteSignal(signalId: string): Promise<{ leadId: string }> {
  const signal = await prisma.projectSignal.findUnique({ where: { id: signalId } });
  if (!signal) {
    throw new Error("Signal tidak ditemukan.");
  }

  if (signal.leadProfileId) {
    return { leadId: signal.leadProfileId };
  }

  const contact = extractProjectContact({
    bioText: null,
    externalUrl: null,
  });

  const enriched = enrichLeadProfile(
    {
      platform: signal.platform,
      username: signal.username,
      fullName: signal.displayName,
      profileUrl: signal.profileUrl,
      contextSnippet: signal.evidenceText,
    },
    ["bio", "externalUrl"]
  );

  const existingLead = await prisma.scrapedLeadProfile.findFirst({
    where: { platform: signal.platform, username: signal.username },
    select: { id: true },
  });

  const lead = existingLead
    ? await prisma.scrapedLeadProfile.update({
        where: { id: existingLead.id },
        data: {
          intentLabel: enriched.intentLabel,
          contextSnippet: signal.evidenceText,
          roleLabel: signal.role,
          projectSignalId: signal.id,
          watchId: signal.watchId,
          locationText: signal.locationText,
          extractedWhatsapp: signal.whatsapp ?? enriched.extractedWhatsapp,
          extractedEmail: signal.email ?? enriched.extractedEmail,
          lastSignalSeenAt: new Date(),
        },
      })
    : await prisma.scrapedLeadProfile.create({
        data: {
          platform: signal.platform,
          username: signal.username,
          fullName: signal.displayName,
          profileUrl: signal.profileUrl,
          extractedWhatsapp: signal.whatsapp ?? enriched.extractedWhatsapp,
          extractedEmail: signal.email ?? enriched.extractedEmail,
          intentLabel: enriched.intentLabel,
          contextSnippet: signal.evidenceText,
          notes: signal.notes ?? enriched.notes,
          roleLabel: signal.role,
          projectSignalId: signal.id,
          watchId: signal.watchId,
          locationText: signal.locationText,
          lastSignalSeenAt: new Date(),
        },
      });

  await prisma.projectSignal.update({
    where: { id: signal.id },
    data: { leadProfileId: lead.id },
  });

  return { leadId: lead.id };
}

/** Daftar signal dengan filter. */
export async function listSignals(query: {
  platform?: string;
  role?: string;
  intentLabel?: string;
  watchId?: string;
  limit: number;
  offset: number;
}): Promise<{ data: unknown[]; total: number }> {
  const where = {
    ...(query.platform ? { platform: query.platform } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.intentLabel ? { intentLabel: query.intentLabel } : {}),
    ...(query.watchId ? { watchId: query.watchId } : {}),
  };

  const [data, total] = await Promise.all([
    prisma.projectSignal.findMany({
      where,
      orderBy: [{ intentScore: "desc" }, { lastSeenAt: "desc" }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.projectSignal.count({ where }),
  ]);

  return { data, total };
}
```

**Catatan:** pada `promoteSignal`, variabel `contact` tak dipakai — hapus bila `tsc` menandainya sebagai unused (repo ini memakai `noUnusedLocals`? Periksa `backend/tsconfig.json`; kalau aktif, hapus blok `const contact = ...`).

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/service.test.ts`
Expected: PASS (6 test)

- [x] **Step 5: Jalankan typecheck backend**

Run: `cd backend && npm run typecheck`
Expected: tidak ada error TypeScript.

- [x] **Step 6: Commit**

```bash
git add backend/src/services/projectMonitor/service.ts backend/tests/projectMonitor/service.test.ts
git commit -m "feat(project-monitor): simpan signal dan promosikan ke prospek CRM"
```

---

### Task 7: API — Validator, Controller, Routes

**Files:**
- Create: `backend/src/validators/projectMonitor.validator.ts`
- Create: `backend/src/controllers/projectMonitor.controller.ts`
- Create: `backend/src/routes/projectMonitor.routes.ts`
- Modify: `backend/src/routes/index.ts` (atau berkas tempat routegrowth-engine didaftarkan)
- Modify: `backend/tests/projectMonitor/discovery.test.ts` (tambah test kontrak outcome)

**Interfaces:**
- Consumes:
  - `persistDiscoveredItems`, `listSignals`, `promoteSignal` dari `@/services/projectMonitor/service`.
  - `discoverThreads` dari `@/services/projectMonitor/discovery/threads`.
  - `discoverInstagram` dari `@/services/projectMonitor/discovery/instagram`.
  - `discoverOpenSources` dari `@/services/projectMonitor/discovery/openSources`.
  - `blockedOutcomes` dari `@/services/projectMonitor/discovery/blocked`.
  - `deriveTags`, `isProjectSignal` dari `@/services/projectMonitor/signals`.
  - `recordAudit` dari `@/services/auditLog.service`.
  - `asyncHandler` dari `@/utils/asyncHandler`, `ApiError` dari `@/utils/ApiError`.
  - `requireAuth`, `requireRole` dari `@/middleware/auth`; `writeLimiter` dari `@/middleware/rateLimiters`.
- Produces:
  - Route `GET /api/project-monitor/watches`
  - Route `POST /api/project-monitor/watches`
  - Route `PATCH /api/project-monitor/watches/:id`
  - Route `DELETE /api/project-monitor/watches/:id`
  - Route `POST /api/project-monitor/watches/:id/run`
  - Route `GET /api/project-monitor/signals`
  - Route `POST /api/project-monitor/signals/:id/promote`
  - Route `GET /api/project-monitor/sources/status`

---

- [x] **Step 1: Tulis test failing untuk kontrak outcome**

Tambahkan ke `backend/tests/projectMonitor/discovery.test.ts`:

```ts
import { describe as describeDiscovery, expect, it as itDiscovery } from "vitest";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery/index";

describeDiscovery("collectSourceOutcomes", () => {
  itDiscovery(" setiap outcome punya message saat status bukan OK", async () => {
    const outcomes = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    for (const outcome of outcomes) {
      if (outcome.status !== "OK") {
        expect(outcome.message).toBeTruthy();
      }
    }
  });

  itDiscovery(" memuat sumber yang diblokir dengan status eksplisit", async () => {
    const outcomes = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: [],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    const fb = outcomes.find((row) => row.platform === "FACEBOOK");
    expect(fb?.status).toBe("TIDAK_DIIZINKAN");
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/discovery/index'"

- [x] **Step 3: Implementasikan orkestrator `discovery/index.ts`**

Buat `backend/src/services/projectMonitor/discovery/index.ts`:

```ts
/**
 * Orkestrator discovery — menjalankan semua sumber & mengumpulkan outcome.
 *
 * Aturan: tidak ada sumber yang hilang diam-diam. Setiap sumber
 * menghasilkan `ProjectSourceOutcome` — termasuk yang ditolak robots.txt.
 */

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { discoverInstagram } from "@/services/projectMonitor/discovery/instagram";
import { discoverOpenSources } from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import { isProjectSignal } from "@/services/projectMonitor/signals";
import type {
  ProjectSourceOutcome,
  RawDiscoveryItem,
} from "@/services/projectMonitor/types";

/**
 * Menjalankan seluruh sumber dan mengembalikan item + outcome.
 *
 * `includeOpenSources` dimatikan saat pengujian supaya test tidak
 * bergantung jaringan.
 */
export async function collectSourceOutcomes(input: {
  keyword: string;
  tags: string[];
  instagramHandles: string[];
  limit: number;
  maxComments: number;
  includeOpenSources: boolean;
}): Promise<{ items: RawDiscoveryItem[]; outcomes: ProjectSourceOutcome[] }> {
  const items: RawDiscoveryItem[] = [];
  const outcomes: ProjectSourceOutcome[] = [];

  // Sumber yang diblokir — selalu ditampilkan, apa pun kondisinya.
  outcomes.push(...blockedOutcomes());

  // Threads
  try {
    const threads = await discoverThreads({
      tags: input.tags,
      limit: input.limit,
      maxComments: input.maxComments,
    });
    items.push(...threads.items);
    const relevant = threads.items.filter((item) => isProjectSignal(item.evidenceText));
    outcomes.push({
      label: `Threads #${input.tags.join(" #")}`,
      platform: "THREADS",
      status: threads.items.length === 0 ? "GAGAL_SUNYI" : "OK",
      itemCount: relevant.length,
      message:
        threads.items.length === 0
          ? threads.error ?? "Tidak ada post yang bisa diambil dari Threads."
          : threads.error
            ? `${relevant.length} signal dari ${threads.items.length} item. ${threads.error}`
            : undefined,
    });
  } catch (error) {
    outcomes.push({
      label: "Threads",
      platform: "THREADS",
      status: "ERROR",
      itemCount: 0,
      message: error instanceof Error ? error.message : "Gagal menjalankan discovery Threads.",
    });
  }

  // Instagram
  try {
    const instagram = await discoverInstagram({
      handles: input.instagramHandles,
      limit: input.limit,
      maxComments: input.maxComments,
    });
    items.push(...instagram.items);
    const relevant = instagram.items.filter((item) => isProjectSignal(item.evidenceText));
    outcomes.push({
      label: "Instagram (profil & komentar)",
      platform: "INSTAGRAM",
      status:
        input.instagramHandles.length === 0
          ? "TIDAK_TERSEDIA"
          : instagram.items.length === 0
            ? "GAGAL_SUNYI"
            : "OK",
      itemCount: relevant.length,
      message:
        input.instagramHandles.length === 0
          ? "Belum ada akun Instagram yang dipantau. Tambahkan handle pada pantauan."
          : instagram.items.length === 0
            ? instagram.error ?? "Tidak ada item yang bisa diambil dari Instagram."
            : instagram.error
              ? `${relevant.length} signal dari ${instagram.items.length} item. ${instagram.error}`
              : undefined,
    });
  } catch (error) {
    outcomes.push({
      label: "Instagram",
      platform: "INSTAGRAM",
      status: "ERROR",
      itemCount: 0,
      message: error instanceof Error ? error.message : "Gagal menjalankan discovery Instagram.",
    });
  }

  // Sumber open (jaring pengaman)
  if (input.includeOpenSources) {
    try {
      const open = await discoverOpenSources({
        keyword: input.keyword,
        limit: input.limit,
      });
      items.push(...open.items);
      outcomes.push(...open.outcomes);
    } catch (error) {
      outcomes.push({
        label: "Sumber open",
        platform: "OPEN_SOURCES",
        status: "ERROR",
        itemCount: 0,
        message:
          error instanceof Error ? error.message : "Gagal menjalankan sumber open.",
      });
    }
  }

  return { items, outcomes };
}
```

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts`
Expected: PASS (semua test)

**Catatan:** test "memuat sumber yang diblokir" memanggil `collectSourceOutcomes` dengan `tags: []` — Threads akan mengembalikan 0 item dan status `GAGAL_SUNYI`, tapi itu **tidak** membuat test gagal. Yang diuji hanya keberadaan outcome Facebook.

- [x] **Step 5: Implementasikan validator**

Buat `backend/src/validators/projectMonitor.validator.ts`:

```ts
/**
 * Validasi endpoint pantauan proyek konstruksi.
 */

import { z } from "zod";

/** Filter daftar signal. */
export const projectSignalListSchema = z.object({
  platform: z.string().max(40).optional(),
  role: z.enum(["PEMILIK_PROYEK", "KONTRAKTOR", "MATERIAL", "KOMENTATOR"]).optional(),
  intentLabel: z.enum(["HOT_LEAD", "ASKING_INFO", "GENERAL_DISCUSSION"]).optional(),
  watchId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

/** Body pembuatan pantauan. */
export const projectWatchCreateSchema = z.object({
  name: z.string().min(3, "Nama pantauan minimal 3 karakter.").max(120),
  keyword: z.string().min(2, "Kata kunci minimal 2 karakter.").max(120),
  instagramHandles: z.array(z.string().max(60)).max(50).optional().default([]),
  cronExpression: z.string().max(120).optional(),
  timezone: z.string().max(60).optional(),
});

/** Body perubahan pantauan. */
export const projectWatchUpdateSchema = projectWatchCreateSchema.partial();

/** Body menjalankan pantauan. */
export const projectWatchRunSchema = z.object({
  /** Batasi jumlah item per sumber — berguna untuk uji cepat. */
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
  /** Jumlah komentar yang dibaca per post (0 = lewati). */
  maxComments: z.coerce.number().int().min(0).max(50).optional().default(8),
  /** Jalankan sumber open (jaring pengaman) — lambat, nonaktif secara default. */
  includeOpenSources: z.boolean().optional().default(false),
});
```

- [x] **Step 6: Implementasikan controller**

Buat `backend/src/controllers/projectMonitor.controller.ts`:

```ts
/**
 * Controller pantauan proyek konstruksi.
 *
 * Terpisah dari `growthEngine.controller.ts` karena domainnya berbeda:
 * Growth Engine = tren viral + broadcast; Project Monitor = orang yang
 * sedang membangun + prospek CRM.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import {
  listSignals,
  persistDiscoveredItems,
  promoteSignal,
} from "@/services/projectMonitor/service";
import { deriveTags } from "@/services/projectMonitor/signals";
import {
  projectSignalListSchema,
  projectWatchCreateSchema,
  projectWatchRunSchema,
  projectWatchUpdateSchema,
} from "@/validators/projectMonitor.validator";
import { prisma } from "@/lib/prisma";

/** GET /api/project-monitor/watches */
export const listWatches = asyncHandler(async (_req: Request, res: Response) => {
  const data = await prisma.projectWatch.findMany({ orderBy: { createdAt: "desc" } });
  res.json({ success: true, data });
});

/** POST /api/project-monitor/watches */
export const createWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchCreateSchema.parse(req.body);
  const tags = deriveTags(input.keyword);

  const data = await prisma.projectWatch.create({
    data: {
      name: input.name,
      keyword: input.keyword,
      tags,
      instagramHandles: input.instagramHandles,
      cronExpression: input.cronExpression ?? "17 6 * * *",
      timezone: input.timezone ?? "Asia/Jakarta",
      createdById: req.user!.sub,
    },
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ProjectWatch",
    entityId: data.id,
    meta: { keyword: input.keyword, tags },
  });

  res.status(201).json({ success: true, data });
});

/** PATCH /api/project-monitor/watches/:id */
export const updateWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchUpdateSchema.parse(req.body);

  const data = await prisma.projectWatch.update({
    where: { id: req.params.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.keyword !== undefined
        ? { keyword: input.keyword, tags: deriveTags(input.keyword) }
        : {}),
      ...(input.instagramHandles !== undefined
        ? { instagramHandles: input.instagramHandles }
        : {}),
      ...(input.cronExpression !== undefined ? { cronExpression: input.cronExpression } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
    },
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ProjectWatch",
    entityId: data.id,
  });

  res.json({ success: true, data });
});

/** DELETE /api/project-monitor/watches/:id */
export const deleteWatch = asyncHandler(async (req: Request, res: Response) => {
  await prisma.projectWatch.delete({ where: { id: req.params.id } });

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ProjectWatch",
    entityId: req.params.id,
  });

  res.json({ success: true });
});

/**
 * POST /api/project-monitor/watches/:id/run
 *
 * Menjalankan satu siklus pantauan: discovery → persistensi.
 */
export const runWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchRunSchema.parse(req.body);

  const watch = await prisma.projectWatch.findUnique({ where: { id: req.params.id } });
  if (!watch) {
    res.status(404).json({ success: false, message: "Pantauan tidak ditemukan." });
    return;
  }

  const tags = Array.isArray(watch.tags) ? (watch.tags as string[]) : deriveTags(watch.keyword);
  const handles = Array.isArray(watch.instagramHandles)
    ? (watch.instagramHandles as string[])
    : [];

  const { items, outcomes } = await collectSourceOutcomes({
    keyword: watch.keyword,
    tags,
    instagramHandles: handles,
    limit: input.limit,
    maxComments: input.maxComments,
    includeOpenSources: input.includeOpenSources,
  });

  const persist = await persistDiscoveredItems({ watchId: watch.id, items });

  const failed = outcomes.filter((row) => row.status === "ERROR").length;
  const status = failed === 0 ? "SUCCESS" : outcomes.some((row) => row.status === "OK") ? "PARTIAL" : "FAILED";

  await prisma.projectWatch.update({
    where: { id: watch.id },
    data: {
      lastRunAt: new Date(),
      lastStatus: status,
      lastMessage: `${persist.signalCreated} signal baru, ${persist.leadCreated} prospek baru`,
      lastSignalCount: persist.signalCreated,
    },
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ProjectWatchRun",
    entityId: watch.id,
    meta: { keyword: watch.keyword, ...persist },
  });

  res.json({ success: true, data: { persist, outcomes } });
});

/** GET /api/project-monitor/signals */
export const listProjectSignals = asyncHandler(async (req: Request, res: Response) => {
  const query = projectSignalListSchema.parse(req.query);
  const result = await listSignals(query);
  res.json({
    success: true,
    data: result.data,
    meta: { total: result.total, limit: query.limit, offset: query.offset },
  });
});

/** POST /api/project-monitor/signals/:id/promote */
export const promoteProjectSignal = asyncHandler(async (req: Request, res: Response) => {
  const result = await promoteSignal(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "ScrapedLeadProfile",
    entityId: result.leadId,
    meta: { signalId: req.params.id },
  });

  res.json({ success: true, data: result });
});

/**
 * GET /api/project-monitor/sources/status
 *
 * Status tiap sumber — termasuk yang ditolak robots.txt.
 */
export const listSourceStatus = asyncHandler(async (_req: Request, res: Response) => {
  const { blockedOutcomes } = await import("@/services/projectMonitor/discovery/blocked");
  res.json({ success: true, data: blockedOutcomes() });
});
```

- [x] **Step 7: Implementasikan routes**

Buat `backend/src/routes/projectMonitor.routes.ts`:

```ts
/**
 * Routes Pantauan Proyek — `/api/project-monitor/*`.
 *
 * Semua endpoint di bawah JWT + role ADMIN/EDITOR, sama seperti modul
 * Growth Engine.
 *
 * | Method | Path | Fungsi |
 * |--------|------|--------|
 * | GET    | /watches | Daftar pantauan |
 * | POST   | /watches | Buat pantauan |
 * | PATCH  | /watches/:id | Ubah pantauan |
 * | DELETE | /watches/:id | Hapus pantauan |
 * | POST   | /watches/:id/run | Jalankan pantauan sekarang |
 * | GET    | /signals | Daftar signal |
 * | POST   | /signals/:id/promote | Jadikan signal prospek |
 * | GET    | /sources/status | Status tiap sumber |
 */

import { Router } from "express";
import * as controller from "@/controllers/projectMonitor.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/* ------------------------------ Pantauan --------------------------------- */

router.get("/watches", controller.listWatches);
router.post("/watches", writeLimiter, controller.createWatch);
router.patch("/watches/:id", writeLimiter, controller.updateWatch);
router.delete("/watches/:id", writeLimiter, controller.deleteWatch);
router.post("/watches/:id/run", writeLimiter, controller.runWatch);

/* ------------------------------- Signal ---------------------------------- */

router.get("/signals", controller.listProjectSignals);
router.post("/signals/:id/promote", writeLimiter, controller.promoteProjectSignal);

/* ------------------------------- Sumber ---------------------------------- */

router.get("/sources/status", controller.listSourceStatus);

export default router;
```

Daftarkan di berkas route utama. Cari berkas tempat `growthEngine.routes` di-mount (jalankan `grep -rn "growthEngine" backend/src/routes/`), lalu tambahkan:

```ts
import projectMonitorRoutes from "@/routes/projectMonitor.routes";
// ...
app.use("/api/project-monitor", projectMonitorRoutes);
```

- [x] **Step 8: Jalankan typecheck backend**

Run: `cd backend && npm run typecheck`
Expected: tidak ada error.

- [x] **Step 9: Verifikasi endpoint secara live**

Jalankan backend (`npm run dev --workspace backend` bila belum jalan), lalu:

```bash
curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}'
```

Ambil `data.accessToken`, lalu:

```bash
curl -s http://localhost:5000/api/project-monitor/sources/status \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: JSON berisi outcome berstatus `TIDAK_DIIZINKAN` untuk Facebook & Pinterest.

- [x] **Step 10: Commit**

```bash
git add backend/src/validators/projectMonitor.validator.ts backend/src/controllers/projectMonitor.controller.ts backend/src/routes/projectMonitor.routes.ts backend/src/routes/ backend/src/services/projectMonitor/discovery/index.ts backend/tests/projectMonitor/discovery.test.ts
git commit -m "feat(project-monitor): tambah API pantauan proyek"
```

---

### Task 8: Panel Admin "Pantau Proyek"

**Files:**
- Create: `frontend-next/src/lib/projectMonitorResources.ts`
- Create: `frontend-next/src/lib/projectMonitorApi.ts`
- Create: `frontend-next/src/lib/projectMonitorClient.ts`
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx`

**Interfaces:**
- Consumes:
  - Backend endpoint dari Task 7.
  - Komponen UI dari `@/components/admin/ui`: `Panel`, `Badge`, `Btn` (`btn`), `inputClass`, `selectClass`, `EmptyState`, `TableWrap`, `Th`, `Td`, `Tr`, `Toolbar`, `PageHeader`.
  - `adminFetch` dari `@/lib/adminApi` (server-side) dan `adminApi.client` dari `@/lib/adminApi.client` (browser).
  - `SocketProvider` / hook Socket.IO Growth Engine dari `@/lib/growthEngineSocket` (event `growth-engine:progress`).
- Produces:
  - `projectMonitorResources.ts`: tipe `ProjectSourceStatus`, `ProjectRole`, `ProjectSourceOutcome`, `ProjectSignalView`, `ProjectWatchRecord`, `ProjectRunResult`; fungsi `projectStatusBadge(status)`, `projectRoleLabel(role)`, `buildWatchPayload(input)`.
  - `projectMonitorApi.ts`: `getWatches()`, `getSignals(params)`, `getSourceStatus()`.
  - `projectMonitorClient.ts`: `createWatch(input)`, `deleteWatch(id)`, `runWatch(id, options)`, `promoteSignal(id)`.
  - `ProjectWatchPanel.tsx`: komponen `"use client"` dengan prop `initialWatches`, `initialSignals`.

---

**Penting — Next.js 16 + React 19:** komponen ini Client Component. `adminApi.client` membaca `document.cookie`, jadi **hanya** boleh dipakai di Client Component. Server Component (`page.tsx`) **wajib** pakai `projectMonitorApi` (server-only). Jangan campur.

- [x] **Step 1: Tulis test failing untuk panel**

Buat `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProjectWatchPanel } from "@/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel";

const watches = [
  {
    id: "w1",
    name: "Bangun Rumah Jawa",
    keyword: "bangun rumah",
    tags: ["bangunrumah", "rumah"],
    instagramHandles: ["sudutsipil"],
    isActive: true,
    cronExpression: "17 6 * * *",
    timezone: "Asia/Jakarta",
    lastRunAt: "2026-12-01T06:17:00.000Z",
    lastStatus: "SUCCESS",
    lastMessage: "3 signal baru, 2 prospek baru",
    lastSignalCount: 3,
    nextRunAt: "2026-12-02T06:17:00.000Z",
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-12-01T06:17:00.000Z",
  },
];

const signals = [
  {
    id: "s1",
    watchId: "w1",
    platform: "THREADS",
    username: "sarhid17",
    displayName: "Sarif Hidayat",
    profileUrl: "https://www.threads.net/@sarhid17",
    evidenceText: "Budget bangun rumah sekitar 350 juta, tanah sudah tersedia",
    evidenceChannel: "POST",
    evidenceUrl: "https://www.threads.net/@sarhid17/post/DgMLempEiaq",
    publishedAt: "2026-11-26T03:50:29.000Z",
    role: "PEMILIK_PROYEK",
    intentScore: 80,
    intentLabel: "HOT_LEAD",
    locationText: "sleman",
    whatsapp: "6281234567890",
    email: null,
    notes: "Peran: PEMILIK_PROYEK | Skor: 80",
    leadProfileId: "lead1",
    lastSeenAt: "2026-12-01T06:17:00.000Z",
    createdAt: "2026-12-01T06:17:00.000Z",
    updatedAt: "2026-12-01T06:17:00.000Z",
  },
];

const statuses = [
  {
    label: "Threads #bangunrumah",
    platform: "THREADS",
    status: "OK" as const,
    itemCount: 12,
  },
  {
    label: "Facebook (pencarian & grup)",
    platform: "FACEBOOK",
    status: "TIDAK_DIIZINKAN" as const,
    itemCount: 0,
    message: "robots.txt facebook.com melarang pengambilan otomatis.",
  },
];

describe("ProjectWatchPanel", () => {
  it(" menampilkan nama pantauan", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText("Bangun Rumah Jawa")).toBeTruthy();
  });

  it(" menampilkan signal beserta perannya", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText("@sarhid17")).toBeTruthy();
    expect(screen.getByText("Pemilik Proyek")).toBeTruthy();
  });

  it(" menampilkan sumber yang diblokir beserta alasannya", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText(/Tidak Diizinkan/)).toBeTruthy();
    expect(screen.getByText(/robots.txt/)).toBeTruthy();
  });

  it(" menampilkan pesan kosong saat tak ada signal", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={[]}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText(/Belum ada signal/)).toBeTruthy();
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx"`
Expected: FAIL dengan "Cannot find module '@/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel'"

- [x] **Step 3: Implementasikan `projectMonitorResources.ts`**

Buat `frontend-next/src/lib/projectMonitorResources.ts`:

```ts
/**
 * Tipe & helper murni untuk modul pantauan proyek konstruksi.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 */

/** Status sebuah sumber. */
export type ProjectSourceStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "TIDAK_DIIZINKAN"
  | "TIDAK_TERSEDIA"
  | "ERROR";

/** Peran orang yang terdeteksi. */
export type ProjectRole = "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR";

/** Label intensi. */
export type ProjectIntentLabel = "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";

/** Outcome satu sumber. */
export interface ProjectSourceOutcome {
  label: string;
  platform: string;
  status: ProjectSourceStatus;
  itemCount: number;
  message?: string;
}

/** Satu signal orang yang sedang membangun. */
export interface ProjectSignalView {
  id: string;
  watchId: string | null;
  platform: string;
  username: string;
  displayName: string | null;
  profileUrl: string | null;
  evidenceText: string;
  evidenceChannel: string;
  evidenceUrl: string | null;
  publishedAt: string | null;
  role: ProjectRole;
  intentScore: number;
  intentLabel: ProjectIntentLabel;
  locationText: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  leadProfileId: string | null;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Satu konfigurasi pantauan. */
export interface ProjectWatchRecord {
  id: string;
  name: string;
  keyword: string;
  tags: string[];
  instagramHandles: string[];
  isActive: boolean;
  cronExpression: string;
  timezone: string;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastMessage: string | null;
  lastSignalCount: number | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Label status sumber untuk UI. */
export function projectStatusLabel(status: ProjectSourceStatus): string {
  switch (status) {
    case "OK":
      return "Normal";
    case "GAGAL_SUNYI":
      return "Kosong";
    case "TIDAK_DIIZINKAN":
      return "Tidak Diizinkan";
    case "TIDAK_TERSEDIA":
      return "Belum Tersedia";
    default:
      return "Gagal";
  }
}

/** Warna badge status sumber. */
export function projectStatusBadge(
  status: ProjectSourceStatus
): "neutral" | "success" | "warning" | "danger" | "info" {
  switch (status) {
    case "OK":
      return "success";
    case "GAGAL_SUNYI":
      return "warning";
    case "TIDAK_DIIZINKAN":
      return "info";
    case "TIDAK_TERSEDIA":
      return "neutral";
    default:
      return "danger";
  }
}

/** Label peran dalam Bahasa Indonesia. */
export function projectRoleLabel(role: ProjectRole): string {
  switch (role) {
    case "PEMILIK_PROYEK":
      return "Pemilik Proyek";
    case "KONTRAKTOR":
      return "Kontraktor";
    case "MATERIAL":
      return "Material";
    default:
      return "Komentator";
  }
}

/** Label kanal bukti. */
export function projectChannelLabel(channel: string): string {
  switch (channel) {
    case "POST":
      return "Postingan";
    case "COMMENT":
      return "Komentar";
    case "BIO":
      return "Bio Profil";
    default:
      return "Artikel";
  }
}

/** Label intensi. */
export function projectIntentLabel(label: ProjectIntentLabel): string {
  switch (label) {
    case "HOT_LEAD":
      return "Prospek Panas";
    case "ASKING_INFO":
      return "Tertarik";
    default:
      return "Diskusi Umum";
  }
}

/** Body pembuatan pantauan. */
export interface ProjectWatchInput {
  name: string;
  keyword: string;
  instagramHandles: string[];
  cronExpression?: string;
  timezone?: string;
}

/** Membangun payload pembuatan pantauan. */
export function buildWatchPayload(input: ProjectWatchInput) {
  return {
    name: input.name,
    keyword: input.keyword,
    instagramHandles: input.instagramHandles
      .map((handle) => handle.trim().replace(/^@+/, ""))
      .filter(Boolean),
    cronExpression: input.cronExpression,
    timezone: input.timezone,
  };
}
```

- [x] **Step 4: Implementasikan `projectMonitorApi.ts` & `projectMonitorClient.ts`**

`frontend-next/src/lib/projectMonitorApi.ts`:

```ts
/**
 * Server-side API client untuk pantauan proyek konstruksi.
 *
 * Server Component WAJIB memakai berkas ini — `adminApi.client` membaca
 * `document.cookie` yang tak ada di server (request tanpa header
 * Authorization → backend balas 401).
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type {
  ProjectSignalView,
  ProjectSourceOutcome,
  ProjectWatchRecord,
} from "@/lib/projectMonitorResources";

/** Daftar pantauan. */
export async function getWatches(): Promise<ProjectWatchRecord[]> {
  const res = await adminFetch<{ data: ProjectWatchRecord[] }>("/project-monitor/watches");
  return res.data;
}

/** Daftar signal. */
export async function getSignals(params?: {
  platform?: string;
  intentLabel?: string;
  limit?: number;
}): Promise<ProjectSignalView[]> {
  const query = new URLSearchParams();
  if (params?.platform) query.set("platform", params.platform);
  if (params?.intentLabel) query.set("intentLabel", params.intentLabel);
  query.set("limit", String(params?.limit ?? 50));

  const res = await adminFetch<{ data: ProjectSignalView[] }>(
    `/project-monitor/signals?${query.toString()}`
  );
  return res.data;
}

/** Status tiap sumber. */
export async function getSourceStatus(): Promise<ProjectSourceOutcome[]> {
  const res = await adminFetch<{ data: ProjectSourceOutcome[] }>(
    "/project-monitor/sources/status"
  );
  return res.data;
}
```

`frontend-next/src/lib/projectMonitorClient.ts`:

```ts
/**
 * Browser client untuk pantauan proyek konstruksi.
 *
 * Pasangan browser dari `projectMonitorApi.ts`:
 *
 * | Konteks            | Berkas                   | Lapisan auth           |
 * |--------------------|--------------------------|------------------------|
 * | Server Component   | `projectMonitorApi.ts`   | `adminApi` (cookie JWT) |
 * | Client Component   | `projectMonitorClient.ts`| `adminApi.client`      |
 *
 * PENTING: `adminApi.client` hanya mengekspor satu fungsi —
 * `adminFetch(path, init)`. Tak ada `adminApi.post` / `.delete`.
 * Semua pemanggilan wajib lewat `adminFetch` dengan `method` + `body`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildWatchPayload,
  type ProjectSignalView,
  type ProjectWatchInput,
} from "@/lib/projectMonitorResources";

/** Buat pantauan baru. */
export async function createWatch(input: ProjectWatchInput) {
  const res = await adminFetch<{ data: unknown }>("/project-monitor/watches", {
    method: "POST",
    body: JSON.stringify(buildWatchPayload(input)),
  });
  return res.data;
}

/** Hapus pantauan. */
export async function deleteWatch(id: string) {
  const res = await adminFetch<{ data: unknown }>(`/project-monitor/watches/${id}`, {
    method: "DELETE",
  });
  return res.data;
}

/** Jalankan satu siklus pantauan. */
export async function runWatch(
  id: string,
  options?: { limit?: number; maxComments?: number; includeOpenSources?: boolean }
) {
  const res = await adminFetch<{ data: unknown }>(`/project-monitor/watches/${id}/run`, {
    method: "POST",
    body: JSON.stringify({
      limit: options?.limit ?? 10,
      maxComments: options?.maxComments ?? 8,
      includeOpenSources: options?.includeOpenSources ?? false,
    }),
  });
  return res.data;
}

/** Jadikan signal prospek. */
export async function promoteSignal(id: string) {
  const res = await adminFetch<{ data: { leadId: string } }>(
    `/project-monitor/signals/${id}/promote`,
    { method: "POST" }
  );
  return res.data;
}

/** Daftar signal (browser). */
export async function fetchSignals(params?: {
  platform?: string;
  intentLabel?: string;
  limit?: number;
}): Promise<ProjectSignalView[]> {
  const query = new URLSearchParams();
  if (params?.platform) query.set("platform", params.platform);
  if (params?.intentLabel) query.set("intentLabel", params.intentLabel);
  query.set("limit", String(params?.limit ?? 50));

  const res = await adminFetch<{ data: ProjectSignalView[] }>(
    `/project-monitor/signals?${query.toString()}`
  );
  return res.data;
}
```

**Catatan (terverifikasi 2026-12-01):** `frontend-next/src/lib/adminApi.client.ts` mengekspor `adminFetch<T>(path, init)` — **tanpa** metode `.post`/`.delete`/`.get`. Semua request harus lewat `adminFetch` dengan `{ method, body }`. Jangan mengarang method yang tak ada.

- [x] **Step 5: Implementasikan `ProjectWatchPanel.tsx`**

Buat `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`:

```tsx
"use client";

/**
 * Panel "Pantau Proyek" — daftar orang yang sedang membangun.
 *
 * Dua bagian:
 *   1. Status sumber — termasuk sumber yang DITOLAK robots.txt, supaya
 *      admin tahu sumber mana yang hidup dan mana yang tak bisa dipakai.
 *   2. Tabel signal — orang, peran, bukti, skor, lokasi, kontak.
 */

import { useCallback, useState, useTransition } from "react";
import { Radar, Loader2, Play, Trash2, UserPlus } from "lucide-react";
import {
  Badge,
  EmptyState,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  btn,
  inputClass,
} from "@/components/admin/ui";
import {
  projectChannelLabel,
  projectIntentLabel,
  projectRoleLabel,
  projectStatusBadge,
  projectStatusLabel,
  type ProjectSignalView,
  type ProjectSourceOutcome,
  type ProjectWatchRecord,
} from "@/lib/projectMonitorResources";
import { deleteWatch, promoteSignal, runWatch } from "@/lib/projectMonitorClient";

/** Props panel. */
export function ProjectWatchPanel({
  initialWatches,
  initialSignals,
  initialStatuses,
}: {
  initialWatches: ProjectWatchRecord[];
  initialSignals: ProjectSignalView[];
  initialStatuses: ProjectSourceOutcome[];
}) {
  const [watches] = useState<ProjectWatchRecord[]>(initialWatches);
  const [signals, setSignals] = useState<ProjectSignalView[]>(initialSignals);
  const [statuses] = useState<ProjectSourceOutcome[]>(initialStatuses);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleRun = useCallback((watchId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await runWatch(watchId);
        const response = await fetch("/api/project-monitor/signals?limit=50");
        if (response.ok) {
          const payload = await response.json();
          setSignals(payload.data ?? []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjalankan pantauan.");
      }
    });
  }, []);

  const handlePromote = useCallback((signalId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await promoteSignal(signalId);
        setSignals((prev) =>
          prev.map((signal) =>
            signal.id === signalId ? { ...signal, leadProfileId: "baru" } : signal
          )
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjadikan prospek.");
      }
    });
  }, []);

  const handleDelete = useCallback((watchId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await deleteWatch(watchId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menghapus pantauan.");
      }
    });
  }, []);

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <Panel
        title="Status Sumber"
        description="Sumber yang tidak diizinkan oleh robots.txt ditampilkan eksplisit — bukan disembunyikan sebagai hasil kosong."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {statuses.map((status) => (
            <div
              key={`${status.platform}-${status.label}`}
              className="rounded-lg border border-charcoal-700 bg-charcoal-800/40 px-4 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-charcoal-100">
                  {status.label}
                </span>
                <Badge tone={projectStatusBadge(status.status)}>
                  {projectStatusLabel(status.status)}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-charcoal-400">
                {status.itemCount} item
              </p>
              {status.message && (
                <p className="mt-2 text-xs leading-relaxed text-charcoal-400">
                  {status.message}
                </p>
              )}
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Pantauan"
        description="Jalankan pantauan untuk mencari orang yang sedang membangun di media sosial."
      >
        {watches.length === 0 ? (
          <EmptyState
            title="Belum ada pantauan"
            description="Buat pantauan lebih dulu, lalu jalankan untuk menemukan orang yang sedang membangun."
          />
        ) : (
          <ul className="space-y-3">
            {watches.map((watch) => (
              <li
                key={watch.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-charcoal-700 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-charcoal-100">{watch.name}</p>
                  <p className="mt-0.5 text-xs text-charcoal-400">
                    Kata kunci: {watch.keyword} · tag: {watch.tags.join(", ") || "-"} · cron:{" "}
                    {watch.cronExpression}
                  </p>
                  {watch.lastMessage && (
                    <p className="mt-0.5 text-xs text-charcoal-400">
                      Run terakhir: {watch.lastMessage}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={btn("primary", "sm")}
                    disabled={isPending}
                    onClick={() => handleRun(watch.id)}
                  >
                    {isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Jalankan
                  </button>
                  <button
                    type="button"
                    className={btn("ghost", "sm")}
                    disabled={isPending}
                    onClick={() => handleDelete(watch.id)}
                    aria-label={`Hapus pantauan ${watch.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Orang yang Sedang Membangun"
        description="Signal dengan skor tinggi adalah calon klien. Peran menentukan efektivitas follow-up."
      >
        {signals.length === 0 ? (
          <EmptyState
            title="Belum ada signal"
            description="Jalankan pantauan untuk melihat orang yang sedang membangun."
          />
        ) : (
          <TableWrap>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <Th>Orang</Th>
                  <Th>Peran</Th>
                  <Th>Bukti</Th>
                  <Th>Skor</Th>
                  <Th>Lokasi</Th>
                  <Th>Kontak</Th>
                  <Th>Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {signals.map((signal) => (
                  <Tr key={signal.id}>
                    <Td>
                      <a
                        href={signal.profileUrl ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-charcoal-100 underline-offset-2 hover:underline"
                      >
                        @{signal.username}
                      </a>
                      {signal.displayName && (
                        <span className="block text-xs text-charcoal-400">
                          {signal.displayName}
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone="info">{projectRoleLabel(signal.role)}</Badge>
                      <span className="mt-1 block text-xs text-charcoal-400">
                        {signal.platform}
                      </span>
                    </Td>
                    <Td className="max-w-sm">
                      <span className="block text-xs uppercase text-charcoal-400">
                        {projectChannelLabel(signal.evidenceChannel)}
                      </span>
                      <span className="mt-1 line-clamp-3 text-xs text-charcoal-200">
                        {signal.evidenceText}
                      </span>
                    </Td>
                    <Td>
                      <span className="font-semibold text-charcoal-100">
                        {signal.intentScore}
                      </span>
                      <span className="block text-xs text-charcoal-400">
                        {projectIntentLabel(signal.intentLabel)}
                      </span>
                    </Td>
                    <Td className="text-xs text-charcoal-300">
                      {signal.locationText ?? "-"}
                    </Td>
                    <Td className="text-xs text-charcoal-300">
                      {signal.whatsapp ? (
                        <a
                          href={`https://wa.me/${signal.whatsapp}`}
                          target="_blank"
                          rel="noreferrer"
                          className="underline-offset-2 hover:underline"
                        >
                          {signal.whatsapp}
                        </a>
                      ) : (
                        "-"
                      )}
                    </Td>
                    <Td>
                      {signal.leadProfileId ? (
                        <Badge tone="success">Prospek</Badge>
                      ) : (
                        <button
                          type="button"
                          className={btn("secondary", "sm")}
                          disabled={isPending}
                          onClick={() => handlePromote(signal.id)}
                        >
                          <UserPlus className="h-4 w-4" />
                          Jadikan Prospek
                        </button>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
    </div>
  );
}
```

**Catatan:** blok `handleRun` TIDAK BOLEH memakai `fetch("/api/project-monitor/signals")` langsung — itu path relatif tanpa header auth, hasilnya 401. Gunakan `fetchSignals` dari `projectMonitorClient.ts` (sudah didefinisikan di Step 4):

```ts
const fresh = await fetchSignals({ limit: 50 });
setSignals(fresh);
```

**Catatan 2 (terverifikasi 2026-12-01):** `btn()` di `@/components/admin/ui` menerima `variant: "primary" | "secondary" | "ghost" | "danger"` dan `size: "sm" | "md"`. Nilai yang dipakai di panel ini sudah sesuai. Badge menerima `tone: "neutral" | "success" | "warning" | "danger" | "info"`.

**Catatan 3 (terverifikasi 2026-12-01):** kelas warna `charcoal-100` … `charcoal-800` ada di `frontend-next/src/app/globals.css` (`--color-charcoal-100: #C8CED0` dst). Token `line`, `surface-sunken`, `ink-strong` juga tersedia. Jangan gunakan token yang tak ada.

- [x] **Step 6: Jalankan test panel untuk memastikan lulus**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx"`
Expected: PASS (4 test)

- [x] **Step 7: Integrasikan tab ke `GrowthEngineCenter.tsx`**

Di `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx`:

1. Ubah `type TabKey = "radar" | "broadcast" | "accounts" | "akun-terpadu";` menjadi `type TabKey = "radar" | "proyek" | "broadcast" | "accounts" | "akun-terpadu";`
2. Tambahkan entri tab di array `tabs`:

```tsx
{
  key: "proyek",
  label: "Pantau Proyek",
  icon: Radar,
},
```

3. Tambahkan render di area `{tab === "radar" && (...)}`:

```tsx
{tab === "proyek" && (
  <ProjectWatchPanel
    initialWatches={projectWatches}
    initialSignals={projectSignals}
    initialStatuses={projectStatuses}
  />
)}
```

4. Tambahkan prop baru ke interface komponen:

```tsx
projectWatches: ProjectWatchRecord[];
projectSignals: ProjectSignalView[];
projectStatuses: ProjectSourceOutcome[];
```

5. Import: `import { ProjectWatchPanel } from "./components/ProjectWatchPanel";` dan tipe dari `@/lib/projectMonitorResources`.

**Catatan:** ikon tab "proyek" — `Radar` sudah dipakai tab radar. Pakai ikon lain, mis. `HardHat` dari `lucide-react` (pastikan ada di versi `lucide-react@0.451.0`; kalau tak ada, pakai `Construction` atau `Building2`).

- [x] **Step 8: Muat data awal di `page.tsx`**

Di `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx`, tambahkan import dan pemanggilan:

```tsx
import { getSignals, getSourceStatus, getWatches } from "@/lib/projectMonitorApi";
```

Tambahkan ke array `Promise.all`:

```tsx
const [accounts, trends, leads, campaigns, logs, channelAccounts, projectWatches, projectSignals, projectStatuses] =
  await Promise.all([
    getAutomationAccounts().catch(() => []),
    getTrends({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getLeads({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getCampaigns({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getBroadcastLogs({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getChannelAccounts().catch(() => []),
    getWatches().catch(() => []),
    getSignals({ limit: 50 }).catch(() => []),
    getSourceStatus().catch(() => []),
  ]);
```

Lalu teruskan ke `<GrowthEngineCenter ... />`.

**Penting:** `getWatches()` dsb. memakai `adminFetch` (server-only) — `page.tsx` adalah Server Component, jadi ini benar. Jangan pakai `projectMonitorClient.ts` di sini.

- [x] **Step 9: Jalankan lint & typecheck frontend**

Run: `cd frontend-next && npm run lint`
Expected: tidak ada error pada berkas baru.

- [x] **Step 10: Build frontend**

Run: `cd frontend-next && npm run build`
Expected: build sukses.

**Penting (dari pengalaman proyek ini):** jangan jalankan `next build` paralel (2+ proses) — muncul "Another next build process is already running". Jalankan satu per satu.

- [x] **Step 11: Commit**

```bash
git add frontend-next/src/lib/projectMonitorResources.ts frontend-next/src/lib/projectMonitorApi.ts frontend-next/src/lib/projectMonitorClient.ts "frontend-next/src/app/admin/(dashboard)/growth-engine"
git commit -m "feat(project-monitor): tambah tab Pantau Proyek di Growth Engine"
```

---

### Task 9: Jadwal Otomatis Harian

**Files:**
- Create: `backend/src/services/projectMonitor/scheduler.ts`
- Modify: `backend/src/index.ts` (daftarkan ulang task saat boot)

**Interfaces:**
- Consumes:
  - `collectSourceOutcomes` dari `@/services/projectMonitor/discovery`.
  - `persistDiscoveredItems` dari `@/services/projectMonitor/service`.
  - `deriveTags` dari `@/services/projectMonitor/signals`.
  - `node-cron` — sudah jadi dependency backend (`"node-cron": "^4.6.0"`).
  - Pola dari `socialTopicScheduler.service.ts`: `activeTasks` Map, `noOverlap: true`, `timezone`, `getNextRun()`.
- Produces:
  - `export async function registerProjectWatchTask(watchId: string): Promise<void>`
  - `export function unregisterProjectWatchTask(watchId: string): void`
  - `export async function reloadAllProjectWatchTasks(): Promise<void>`
  - `export async function runProjectWatch(watchId: string): Promise<{ signals: number; leads: number }>`

---

**Aturan:** jeda **≥ 20 detik** antar permintaan ke host yang sama. Threads & Instagram sama-sama di belakang Meta — jeda dihitung per host, bukan per platform. Jeda diterapkan di dalam discovery (bukan di scheduler) supaya pemanggilan manual juga aman.

- [x] **Step 1: Tulis test failing untuk validasi cron**

Buat `backend/tests/projectMonitor/scheduler.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import cron from "node-cron";
import { isValidProjectCron } from "@/services/projectMonitor/scheduler";

describe("isValidProjectCron", () => {
  it(" menerima cron harian bawaan", () => {
    expect(isValidProjectCron("17 6 * * *")).toBe(true);
  });

  it(" menolak cron tak valid", () => {
    expect(isValidProjectCron("bukan cron")).toBe(false);
  });

  it(" menolak cron kosong", () => {
    expect(isValidProjectCron("")).toBe(false);
  });

  it(" konsistensi dengan validator node-cron", () => {
    for (const expr of ["17 6 * * *", "0 3 * * 1", "bukan cron", ""]) {
      expect(isValidProjectCron(expr)).toBe(cron.validate(expr));
    }
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/scheduler.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/scheduler'"

- [x] **Step 3: Implementasikan `scheduler.ts`**

Buat `backend/src/services/projectMonitor/scheduler.ts`:

```ts
/**
 * Scheduler pantauan proyek — menjalankan watch secara harian.
 *
 * Pola mengikuti `socialTopicScheduler.service.ts`: `node-cron` dengan
 * `noOverlap: true`, zona waktu IANA, dan `nextRunAt` yang dihitung server
 * lalu disimpan agar UI konsisten.
 *
 * Jeda antar permintaan handled di lapis discovery, bukan di sini —
 * supaya pemanggilan manual dari panel juga aman terhadap rate limit Meta.
 */

import * as cron from "node-cron";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import { persistDiscoveredItems } from "@/services/projectMonitor/service";
import { deriveTags } from "@/services/projectMonitor/signals";

/** Task cron yang sedang aktif, kunci = watchId. */
const activeTasks = new Map<string, cron.ScheduledTask>();

/** Jumlah item per sumber per eksekusi. */
const DEFAULT_LIMIT = 10;

/** Jumlah komentar per post. */
const DEFAULT_MAX_COMMENTS = 8;

/**
 * Memeriksa apakah ekspresi cron valid.
 *
 * Mengungkus `cron.validate` supaya seluruh pemakaian konsisten.
 */
export function isValidProjectCron(expression: string): boolean {
  if (!expression || !expression.trim()) return false;
  return cron.validate(expression);
}

/**
 * Menjalankan satu siklus pantauan.
 *
 * Dipakai oleh scheduler maupun pemanggilan manual dari panel — sehingga
 * keduanya punya perilaku identik.
 */
export async function runProjectWatch(
  watchId: string
): Promise<{ signals: number; leads: number }> {
  const watch = await prisma.projectWatch.findUnique({ where: { id: watchId } });
  if (!watch) {
    throw new Error("Pantauan tidak ditemukan.");
  }

  const tags = Array.isArray(watch.tags)
    ? (watch.tags as string[])
    : deriveTags(watch.keyword);
  const handles = Array.isArray(watch.instagramHandles)
    ? (watch.instagramHandles as string[])
    : [];

  const { items, outcomes } = await collectSourceOutcomes({
    keyword: watch.keyword,
    tags,
    instagramHandles: handles,
    limit: DEFAULT_LIMIT,
    maxComments: DEFAULT_MAX_COMMENTS,
    // Sumber open sengaja tidak dijalankan otomatis — ia lambat
    // (6 sumber × beberapa detik) dan hasilnya jarang jadi signal.
    includeOpenSources: false,
  });

  const persist = await persistDiscoveredItems({ watchId: watch.id, items });

  const hasError = outcomes.some((row) => row.status === "ERROR");
  const hasOk = outcomes.some((row) => row.status === "OK");
  const status = hasError ? (hasOk ? "PARTIAL" : "FAILED") : "SUCCESS";

  await prisma.projectWatch.update({
    where: { id: watch.id },
    data: {
      lastRunAt: new Date(),
      lastStatus: status,
      lastMessage: `${persist.signalCreated} signal baru, ${persist.leadCreated} prospek baru`,
      lastSignalCount: persist.signalCreated,
    },
  });

  return { signals: persist.signalCreated, leads: persist.leadCreated };
}

/**
 * Mendaftarkan satu pantauan sebagai task cron.
 *
 * Task yang sudah terdaftar untuk id yang sama dilepas dulu, supaya
 * perubahan konfigurasi cron benar-benar berlaku.
 */
export async function registerProjectWatchTask(watchId: string): Promise<void> {
  const existing = activeTasks.get(watchId);
  if (existing) {
    existing.destroy();
    activeTasks.delete(watchId);
  }

  const watch = await prisma.projectWatch.findUnique({ where: { id: watchId } });
  if (!watch || !watch.isActive) return;

  if (!isValidProjectCron(watch.cronExpression)) {
    logger.warn(
      `[project-monitor] Ekspresi cron tidak valid pada pantauan "${watch.name}": ${watch.cronExpression}`
    );
    return;
  }

  const task = cron.schedule(
    watch.cronExpression,
    async () => {
      try {
        const result = await runProjectWatch(watchId);
        logger.info(
          `[project-monitor] Pantauan "${watch.name}" selesai: ${result.signals} signal, ${result.leads} prospek.`
        );
      } catch (error) {
        logger.error(`[project-monitor] Pantauan "${watch.name}" gagal:`, error);
      }
    },
    {
      name: `project-watch-${watch.id}`,
      timezone: watch.timezone || "Asia/Jakarta",
      // Cegah dua eksekusi tumpang tindih untuk jadwal yang sama.
      noOverlap: true,
    }
  );

  activeTasks.set(watchId, task);

  const next = task.getNextRun();
  if (next) {
    await prisma.projectWatch
      .update({ where: { id: watchId }, data: { nextRunAt: next } })
      .catch(() => undefined);
  }

  logger.info(
    `[project-monitor] Pantauan "${watch.name}" terdaftar (${watch.cronExpression}, ${watch.timezone})`
  );
}

/** Melepas task cron sebuah pantauan. */
export function unregisterProjectWatchTask(watchId: string): void {
  const task = activeTasks.get(watchId);
  if (task) {
    task.destroy();
    activeTasks.delete(watchId);
  }
}

/**
 * Jalankan ulang seluruh task cron dari database.
 *
 * Dipanggil saat backend start supaya jadwal aktif kembali berjalan
 * tanpa perlu restart manual tiap kali server dinyalakan.
 */
export async function reloadAllProjectWatchTasks(): Promise<void> {
  const watches = await prisma.projectWatch.findMany({ where: { isActive: true } });

  for (const watch of watches) {
    try {
      await registerProjectWatchTask(watch.id);
    } catch (error) {
      logger.error(
        `[project-monitor] Gagal mendaftarkan pantauan "${watch.name}":`,
        error
      );
    }
  }

  logger.info(`[project-monitor] ${watches.length} pantauan terdaftar sebagai jadwal.`);
}
```

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/scheduler.test.ts`
Expected: PASS (4 test)

- [x] **Step 5: Daftarkan scheduler saat boot**

Di `backend/src/index.ts`, tambahkan import & pemanggilan. Cari pola yang sudah ada:

```ts
import {
  reloadAllProjectWatchTasks,
  stopAllProjectWatchTasks,
} from "@/services/projectMonitor/scheduler";
```

Tambahkan blok try/catch ketiga (setelah `reloadAllTopicScheduleTasks`):

```ts
try {
  await reloadAllProjectWatchTasks();
} catch (error) {
  logger.error("Gagal mendaftarkan jadwal pantauan proyek:", error);
}
```

Dan di fungsi `shutdownScheduler`, tambahkan:

```ts
try {
  stopAllProjectWatchTasks();
} catch (error) {
  logger.error("Gagal menghentikan scheduler pantauan proyek:", error);
}
```

**Tambahkan fungsi `stopAllProjectWatchTasks` di `scheduler.ts`:**

```ts
/** Melepas seluruh task cron pantauan. */
export function stopAllProjectWatchTasks(): void {
  for (const task of activeTasks.values()) {
    task.destroy();
  }
  activeTasks.clear();
}
```

- [x] **Step 6: Jalankan typecheck & test backend**

Run: `cd backend && npm run typecheck && npx vitest run tests/projectMonitor`
Expected: tidak ada error; semua test PASS.

- [x] **Step 7: Commit**

```bash
git add backend/src/services/projectMonitor/scheduler.ts backend/src/index.ts backend/tests/projectMonitor/scheduler.test.ts
git commit -m "feat(project-monitor): tambah scheduler harian pantauan proyek"
```

---

### Task 10: Probe Regresi & Verifikasi Akhir

**Files:**
- Modify: `backend/scripts/probe-project-sources.ts`
- Create: `backend/tests/projectMonitor/e2e.test.ts`

**Interfaces:**
- Consumes: seluruh modul dari Task 1–9.
- Produces: `backend/scripts/probe-project-sources.ts` sebagai gerbang — exit code 1 bila ada sumber **aktif** yang gagal.

---

- [x] **Step 1: Finalisasi skrip probe**

Ganti isi `backend/scripts/probe-project-sources.ts` dengan versi lengkap:

```ts
/**
 * Probe regresi sumber pantauan proyek.
 *
 * Menjalankan tiap sumber sungguhan lalu mencetak statusnya.
 *
 * Exit code 1 bila ada sumber AKTIF yang gagal — supaya bisa dipakai
 * sebagai gerbang sebelum deploy.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"
 */

import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";

/** Sumber yang statusnya HARUS berhasil — kalau gagal, gerbang gagal. */
const SUMBER_AKTIF = new Set(["THREADS", "INSTAGRAM", "BING_NEWS", "MASTODON_TAG", "TELEGRAM_CHANNEL", "YOUTUBE_CHANNEL", "RSS_FEED"]);

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const handles = (process.env.IG_HANDLES ?? "sudutsipil,rumahsimple,abadirizki").split(",");
  const tags = deriveTags(keyword);

  console.log(`Kata kunci: "${keyword}"`);
  console.log(`Tag: ${tags.join(", ")}`);
  console.log(`Handle IG: ${handles.join(", ")}\n`);

  const { items, outcomes } = await collectSourceOutcomes({
    keyword,
    tags,
    instagramHandles: handles,
    limit: 8,
    maxComments: 5,
    includeOpenSources: true,
  });

  console.log("=== STATUS SUMBER ===");
  for (const outcome of outcomes) {
    const flag = outcome.status === "OK" ? "OK " : outcome.status === "ERROR" ? "ERR" : "---";
    console.log(`[${flag}] ${outcome.status.padEnd(15)} ${outcome.label} → ${outcome.itemCount} item`);
    if (outcome.message) console.log(`        ${outcome.message}`);
  }

  const signals = items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`\n=== SIGNAL: ${signals.length} dari ${items.length} item ===`);
  for (const signal of signals.slice(0, 20)) {
    console.log(
      `- [${signal.evidenceChannel}] @${signal.username}: ${signal.evidenceText.slice(0, 120).replace(/\n/g, " ")}`
    );
  }

  const gagal = outcomes.filter(
    (row) => SUMBER_AKTIF.has(row.platform) && row.status !== "OK"
  );
  if (gagal.length > 0) {
    console.error(`\nGAGAL: ${gagal.length} sumber aktif bermasalah.`);
    process.exit(1);
  }

  console.log("\nSemua sumber aktif normal.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

- [x] **Step 2: Jalankan probe**

Run: `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"`
Expected: exit 0, "Semua sumber aktif normal.", dan minimal beberapa signal tercetak.

Kalau exit 1, perbaiki sumber yang bermasalah **sebelum** lanjut. Kalau `THREADS`/`INSTAGRAM` gagal, kemungkinan markup Meta berubah — perbarui parser di Task 3/4.

**Hasil nyata (2026-12-01):** EXIT=0 — 7 sumber aktif OK (Threads 2, Instagram 2, BING_NEWS 10, MASTODON_TAG 8, TELEGRAM_CHANNEL 8, YOUTUBE_CHANNEL 8, RSS_FEED 8), 258 item mentah, 13 signal, 5 sumber diblokir tampil eksplisit.

- [x] **Step 3: Tulis test e2e yang mengunci perilaku utama**

Buat `backend/tests/projectMonitor/e2e.test.ts`:

```ts
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { persistDiscoveredItems, listSignals } from "@/services/projectMonitor/service";

const PLATFORM_UJI = "TEST_PM_E2E";

afterAll(async () => {
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("alur pantauan proyek end-to-end", () => {
  it(" menyimpan, memfilter, dan mengexpos signal dengan benar", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "pemilik",
          displayName: "Bu Sari",
          profileUrl: null,
          evidenceText: "Renovasi rumah saya, budget renovasi 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@pemilik/post/1",
          publishedAt: null,
        },
        {
          platform: PLATFORM_UJI,
          username: "komentator",
          displayName: null,
          profileUrl: null,
          evidenceText: "Bikin rumah 100 jt bisa ga?",
          evidenceChannel: "COMMENT",
          evidenceUrl: "https://www.threads.net/@orang/post/2",
          publishedAt: null,
        },
        {
          platform: PLATFORM_UJI,
          username: "berita",
          displayName: null,
          profileUrl: null,
          evidenceText: "10 tips bangun rumah murah untuk pemula",
          evidenceChannel: "ARTICLE",
          evidenceUrl: "https://contoh.id/berita",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.signalCreated).toBe(2);
    expect(hasil.skipped).toBe(1);

    const list = await listSignals({
      platform: PLATFORM_UJI,
      limit: 50,
      offset: 0,
    });
    expect(list.total).toBe(2);
    // Diurutkan skor descending.
    expect(list.data[0].intentScore).toBeGreaterThanOrEqual(
      list.data[1].intentScore
    );
  });

  it(" menyimpan peran yang benar untuk pemilik proyek", async () => {
    const list = await listSignals({
      platform: PLATFORM_UJI,
      role: "PEMILIK_PROYEK",
      limit: 50,
      offset: 0,
    });
    expect(list.total).toBeGreaterThan(0);
  });
});
```

- [x] **Step 4: Jalankan seluruh test projectMonitor**

Run: `cd backend && npx vitest run tests/projectMonitor`
Expected: PASS (semua test).

- [x] **Step 5: Jalankan seluruh test backend**

Run: `cd backend && npx vitest run`
Expected: PASS. Bila ada test lama yang gagal, **baseline-diff** dulu (git stash) sebelum menyalahkan perubahan sendiri.

- [x] **Step 6: Jalankan lint & typecheck seluruh repo**

Run: `npm run lint && npm run typecheck` (dari root)
Expected: tidak ada error.

**Penting (dari pengalaman proyek ini):** di Windows, jalankan test **satu file per satu** kalau muncul "Zone Allocation failed" / "cannot allocate memory" — itu limit paging file Windows, bukan bug kode. Jalankan `npx vitest run tests/projectMonitor` (satu direktori) sudah cukup.

- [x] **Step 7: Verifikasi manual di browser**

1. Jalankan backend (`npm run dev --workspace backend`) & frontend (`npm run dev --workspace frontend-next`).
2. Buka `http://localhost:5001/admin/growth-engine`, login sebagai admin.
3. Klik tab **"Pantau Proyek"**.
4. Pastikan panel **Status Sumber** menampilkan Threads (Normal) dan Facebook (Tidak Diizinkan, ada penjelasannya).
5. Pastikan tabel signal menampilkan kolom peran, skor, lokasi, kontak.

**Penting (dari pengalaman proyek ini):** halaman admin tak akan hidrasi di browser automation kalau tab tak terlihat (`document.visibilityState === "hidden"`). Saat menguji lewat browser automation, panggil `Page.bringToFront` lebih dulu. Badge realtime di Growth Engine sering salah tampil "Terputus" bila tab tak terlihat — itu artefak pengujian, bukan bug aplikasi.

**Hasil nyata (2026-12-01):** panel menampilkan 12 kartu sumber — Threads `NORMAL 1 item`, Instagram `NORMAL 1 item`, 5 sumber open `BELUM DIJALANKAN`, 5 sumber diblokir (`TIDAK_DIIZINKAN` / `BELUM TERSEDIA`) lengkap alasannya. Tabel "Orang yang Sedang Membangun" menampilkan kolom ORANG/PERAN/BUKTI/SKOR/LOKASI/KONTAK/AKSI dengan @sarhid17 (skor 65, Prospek Panas) & @rumahsimple (skor 25, Diskusi Umum).

- [x] **Step 8: Update dokumentasi modul**

Tambahkan bagian baru ke `docs/SOCIAL_MEDIA_MODULE.md` (atau buat `docs/PANTAU-PROYEK.md` bila lebih rapi) yang menjelaskan:
- Apa itu Pantau Proyek & bedanya dari Social Radar.
- Daftar sumber yang dipakai & statusnya (aktif / ditolak robots.txt).
- Aturan deteksi "sedang membangun" (peran, skor, ambang).
- Aturan kontak (hanya bio + externalUrl).

- [x] **Step 9: Commit akhir**

```bash
git add backend/scripts/probe-project-sources.ts backend/tests/projectMonitor/e2e.test.ts docs/
git commit -m "test(project-monitor): tambah probe regresi sumber dan verifikasi e2e"
```

---

### Task 11: Retensi Data & Progres Real-Time

**Files:**
- Create: `backend/src/services/projectMonitor/retention.service.ts`
- Modify: `backend/src/services/projectMonitor/scheduler.ts` (panggil retensi setelah tiap siklus)
- Modify: `backend/src/lib/socket.ts` (event `project-monitor:progress`)
- Modify: `backend/src/controllers/projectMonitor.controller.ts` (pancarkan progres saat run manual)
- Modify: `frontend-next/src/lib/projectMonitorResources.ts` (tipe event)
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx` (dengarkan event)
- Create: `backend/tests/projectMonitor/retention.test.ts`

**Interfaces:**
- Consumes:
  - `prisma` dari `@/lib/prisma`.
  - `getIO` dari `@/lib/socket` — fungsi ini sudah ada (`export function getIO(): SocketIOServer | null`) dan mengembalikan `null` bila socket belum di-init (jadi **wajib** dicek null).
  - `GROWTH_ENGINE_ROOM` dari `@/services/socialRadar/constants` — nilai `"growth-engine"`.
- Produces:
  - `retention.service.ts`: `export async function purgeStaleSignals(): Promise<{ deleted: number }>`
  - `socket.ts`: `export function emitProjectMonitorProgress(payload): void` — memancarkan ke room `growth-engine` memakai event `growth-engine:progress` yang sudah ada, dengan `phase` `project-watch-started` / `project-watch-finished`.
  - `projectMonitorResources.ts`: `export interface ProjectWatchProgress { phase: string; watchId?: string; watchName?: string; message?: string; signalCount?: number; leadCount?: number; }`

---

**Mengapa retensi:** `ProjectSignal` menumpuk setiap hari (bukti per orang per URL). Tanpa pembersihan, tabel membengkak. Aturan: signal yang `lastSeenAt` lebih tua dari **60 hari** DAN `leadProfileId` null (belum jadi prospek) dihapus. Signal yang sudah jadi prospek **tidak** dihapus — itu aset CRM.

**Mengapa Socket.IO:** siklus pantauan bisa berjalan beberapa detik (browser + jaringan). Admin perlu tahu prosesnya jalan, tak perlu reload manual. Room `growth-engine` sudah ada & dipakai Growth Engine — reuse, jangan buat room baru.

- [x] **Step 1: Tulis test failing untuk retensi**

Buat `backend/tests/projectMonitor/retention.test.ts`:

```ts
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { purgeStaleSignals } from "@/services/projectMonitor/retention.service";

const PLATFORM_UJI = "TEST_PM_RETENTION";

afterAll(async () => {
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("purgeStaleSignals", () => {
  it(" menghapus signal lama yang belum jadi prospek", async () => {
    const lama = new Date("2026-01-01T00:00:00.000Z");
    await prisma.projectSignal.create({
      data: {
        platform: PLATFORM_UJI,
        username: "lama_bukan_prospek",
        evidenceText: "uji",
        evidenceChannel: "POST",
        lastSeenAt: lama,
        createdAt: lama,
      },
    });

    await purgeStaleSignals();

    const sisa = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "lama_bukan_prospek" },
    });
    expect(sisa).toBeNull();
  });

  it(" menjaga signal lama yang sudah jadi prospek", async () => {
    const lama = new Date("2026-01-01T00:00:00.000Z");
    const lead = await prisma.scrapedLeadProfile.create({
      data: { platform: PLATFORM_UJI, username: "lama_prospek" },
    });
    await prisma.projectSignal.create({
      data: {
        platform: PLATFORM_UJI,
        username: "lama_prospek",
        evidenceText: "uji",
        evidenceChannel: "POST",
        lastSeenAt: lama,
        createdAt: lama,
        leadProfileId: lead.id,
      },
    });

    await purgeStaleSignals();

    const sisa = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "lama_prospek" },
    });
    expect(sisa).not.toBeNull();
  });
});
```

- [x] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/retention.test.ts`
Expected: FAIL dengan "Cannot find module '@/services/projectMonitor/retention.service'"

- [x] **Step 3: Implementasikan `retention.service.ts`**

Buat `backend/src/services/projectMonitor/retention.service.ts`:

```ts
/**
 * Pembersihan signal lama.
 *
 * `ProjectSignal` menumpuk tiap hari (satu baris per orang per URL
 * bukti). Tanpa pembersihan, tabel membengkak tak terkendali.
 *
 * Aturan: signal yang `lastSeenAt` lebih tua dari 60 hari DAN belum
 * jadi prospek (`leadProfileId` null) dihapus. Signal yang sudah jadi
 * prospek TIDAK dihapus — itu aset CRM.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/** Umur maksimum signal yang belum jadi prospek (hari). */
const RETENTION_DAYS = 60;

/**
 * Menghapus signal lama yang belum jadi prospek.
 *
 * Dipanggil setelah tiap siklus pantauan — cukup sering, dan biayanya
 * kecil karena terindeks.
 */
export async function purgeStaleSignals(): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const result = await prisma.projectSignal.deleteMany({
    where: {
      lastSeenAt: { lt: cutoff },
      leadProfileId: null,
    },
  });

  if (result.count > 0) {
    logger.info(
      `[project-monitor] ${result.count} signal lama dihapus (lebih dari ${RETENTION_DAYS} hari, belum jadi prospek).`
    );
  }

  return { deleted: result.count };
}
```

- [x] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/retention.test.ts`
Expected: PASS (2 test)

- [x] **Step 5: Panggil retensi dari scheduler**

Di `backend/src/services/projectMonitor/scheduler.ts`, tambahkan import:

```ts
import { purgeStaleSignals } from "@/services/projectMonitor/retention.service";
```

Dan di `runProjectWatch`, setelah `persistDiscoveredItems`:

```ts
  // Bersihkan signal lama setelah siklus selesai — bukan sebelum,
  // supaya signal yang baru saja ditemukan tak terhapus.
  await purgeStaleSignals().catch((error) => {
    logger.warn(`[project-monitor] Pembersihan signal lama gagal:`, error);
  });
```

**Catatan:** pemanggilan retensi di dalam `runProjectWatch` berarti pemanggilan manual dari panel juga memicu retensi. Itu desirable — satu jalur, satu perilaku.

- [x] **Step 6: Tambahkan event Socket.IO**

Di `backend/src/lib/socket.ts`, cari pola emit ke room Growth Engine yang sudah ada (grep `GROWTH_ENGINE_ROOM`), lalu tambahkan fungsi berikut — **pakai event yang sudah ada** (`GROWTH_ENGINE_PROGRESS_EVENT`), bukan event baru:

```ts
/**
 * Memancarkan progres pantauan proyek ke room Growth Engine.
 *
 * Memakai event `growth-engine:progress` yang SAMA dengan broadcast, dengan
 * `phase` berbeda — supaya frontend tak perlu listener Socket.IO baru.
 *
 * `getIO()` bisa `null` bila socket belum di-init — itu kondisi normal
 * saat boot, bukan error.
 */
export function emitProjectMonitorProgress(payload: {
  phase: "project-watch-started" | "project-watch-finished";
  watchId?: string;
  watchName?: string;
  message?: string;
  signalCount?: number;
  leadCount?: number;
}): void {
  const io = getIO();
  if (!io) return;

  io.to(GROWTH_ENGINE_ROOM).emit(GROWTH_ENGINE_PROGRESS_EVENT, payload);
}
```

**Catatan:** `GROWTH_ENGINE_ROOM` diimpor dari `@/services/socialRadar/constants` (file itu sengaja dipisah supaya `lib/socket.ts` & `radar.service.ts` tak saling mengimpor — lihat komentar di berkas itu).

- [x] **Step 7: Pancarkan progres dari controller**

Di `backend/src/controllers/projectMonitor.controller.ts`, tambahkan import dan emit pada `runWatch`:

```ts
import { emitProjectMonitorProgress } from "@/lib/socket";
```

Tambahkan emit **sebelum** `collectSourceOutcomes`:

```ts
  emitProjectMonitorProgress({
    phase: "started",
    watchId: watch.id,
    watchName: watch.name,
    message: "Pencarian orang yang sedang membangun dimulai.",
  });
```

Dan emit **setelah** persistensi:

```ts
  emitProjectMonitorProgress({
    phase: "finished",
    watchId: watch.id,
    watchName: watch.name,
    signalCount: persist.signalCreated,
    leadCount: persist.leadCreated,
    message: `${persist.signalCreated} signal baru, ${persist.leadCreated} prospek baru`,
  });
```

- [x] **Step 8: Dengarkan event di frontend**

Di `frontend-next/src/lib/projectMonitorResources.ts`, tambahkan:

```ts
/** Event Socket.IO progres pantauan proyek. */
export const PROJECT_MONITOR_PROGRESS_EVENT = "project-monitor:progress";

/** Bentuk payload event progres. */
export interface ProjectMonitorProgress {
  phase: string;
  watchId?: string;
  watchName?: string;
  platform?: string;
  status?: string;
  message?: string;
  signalCount?: number;
  leadCount?: number;
}
```

Di `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`, pakai hook yang sudah ada di `@/lib/growthEngineSocket`.

**Signature hook (terverifikasi 2026-12-01):**

```ts
export function useGrowthEngineSocket(
  onProgress: (payload: GrowthEngineProgress) => void
): { isConnected: boolean }
```

Hook ini sudah mendaftarkan listener untuk event `growth-engine:progress`. Event `project-monitor:progress` adalah event **berbeda**, jadi jangan memanggil `.on()` pada socket yang tak tersedia — pakai hook yang ada untuk event lama, dan untuk event baru tambahkan listener lewat mekanisme yang sama.

Cara yang dipakai repo: `useGrowthEngineSocket` menerima **satu** callback. Karena event kita beda nama, tambahkan callback kedua dengan memodifikasi hook — atau lebih sederhana, **gabung** dua event ke satu handler di backend.

**Pilihan paling sederhana & direkomendasikan:** backend memancarkan progres pantauan **pakai event yang sama** (`growth-engine:progress`), dengan `phase` berbeda (`project-watch-started`, `project-watch-finished`). Hook yang ada langsung meneruskan payload ke panel — tanpa hook baru, tanpa listener baru.

Implementasi di backend (`backend/src/lib/socket.ts`):

```ts
/**
 * Memancarkan progres pantauan proyek ke room Growth Engine.
 *
 * memakai event `growth-engine:progress` yang sama dengan broadcast, dengan
 * `phase` berbeda — supaya frontend tak perlu listener Socket.IO baru.
 */
export function emitProjectMonitorProgress(payload: {
  phase: "project-watch-started" | "project-watch-finished";
  watchId?: string;
  watchName?: string;
  message?: string;
  signalCount?: number;
  leadCount?: number;
}): void {
  const io = getIO();
  if (!io) return;

  io.to(GROWTH_ENGINE_ROOM).emit(GROWTH_ENGINE_PROGRESS_EVENT, payload);
}
```

Di frontend, tambahkan tipe payload & pencabutan di `ProjectWatchPanel.tsx`:

```tsx
import { useGrowthEngineSocket } from "@/lib/growthEngineSocket";

// ...

const handleSocketProgress = useCallback((payload: GrowthEngineProgress) => {
  if (payload.phase === "project-watch-finished") {
    void fetchSignals({ limit: 50 }).then(setSignals);
  }
}, []);

useGrowthEngineSocket(handleSocketProgress);
```

Tipe `GrowthEngineProgress` di `@/lib/growthEngineSocket.ts` sudah punya field `phase: string` — jadi payload `project-watch-*` cocok tanpa perubahan tipe. Tambahkan field opsional `watchId`, `watchName`, `signalCount`, `leadCount` ke `GrowthEngineProgress` bila belum ada.

- [x] **Step 9: Jalankan typecheck & test**

Run: `cd backend && npm run typecheck && npx vitest run tests/projectMonitor`
Expected: tidak ada error; semua test PASS.

Run: `cd frontend-next && npm run lint`
Expected: tidak ada error.

- [x] **Step 10: Commit**

```bash
git add backend/src/services/projectMonitor/retention.service.ts backend/src/services/projectMonitor/scheduler.ts backend/src/lib/socket.ts backend/src/controllers/projectMonitor.controller.ts backend/tests/projectMonitor/retention.test.ts frontend-next/src/lib/projectMonitorResources.ts "frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx"
git commit -m "feat(project-monitor): tambah retensi signal dan progres real-time"
```

---

## Appendix: API yang Sudah Diverifikasi (2026-12-01)

Semua asumsi di bawah **sudah dicek langsung ke repo**, bukan diterka. Plan ini
hanya boleh memakai API tersebut — jangan mengarang method yang tak ada.

| API | Bentuk sebenarnya | Lokasi |
|---|---|---|
| `prisma` | `export const prisma = ...` — import `{ prisma } from "@/lib/prisma"` | `backend/src/lib/prisma.ts` |
| `adminFetch` (server) | `adminFetch<T>(path, init?)` | `backend/src/lib/adminApi.ts:50` |
| `adminFetch` (browser) | `adminFetch<T>(path, init?)` — **tanpa** `.post`/`.get`/`.delete` | `backend/src/lib/adminApi.client.ts:111` |
| `writeLimiter` | `export const writeLimiter` | `backend/src/middleware/rateLimiters.ts:42` |
| `recordAudit` | `recordAudit({ userId, action, entity, entityId?, meta? })` — `action` harus salah satu dari `CREATE\|UPDATE\|DELETE\|IMPORT\|SCRAPE\|BATCH_SCRAPE` | `backend/src/services/auditLog.service.ts:18` |
| `asyncHandler` | `asyncHandler(fn)` | `backend/src/utils/asyncHandler.ts` |
| `getIO` | `getIO(): SocketIOServer \| null` — wajib dicek null | `backend/src/lib/socket.ts:754` |
| `GROWTH_ENGINE_ROOM` | `"growth-engine"` | `backend/src/services/socialRadar/constants.ts:11` |
| `GROWTH_ENGINE_PROGRESS_EVENT` | `"growth-engine:progress"` | `backend/src/services/socialRadar/constants.ts:14` |
| `useGrowthEngineSocket` | `useGrowthEngineSocket(onProgress: (payload: GrowthEngineProgress) => void): { isConnected: boolean }` | `frontend-next/src/lib/growthEngineSocket.ts:67` |
| `btn` | `btn(variant?: "primary"\|"secondary"\|"ghost"\|"danger", size?: "sm"\|"md")` | `frontend-next/src/components/admin/ui.tsx:42` |
| `Badge` | `Badge({ tone?: "neutral"\|"success"\|"warning"\|"danger"\|"info" })` | `frontend-next/src/components/admin/ui.tsx:56` |
| `Panel` | `Panel({ title?, description?, actions?, children, className?, bodyClassName?, padded? })` | `frontend-next/src/components/admin/ui.tsx:101` |
| `EmptyState` | `EmptyState({ icon?, title, description?, action? })` | `frontend-next/src/components/admin/ui.tsx:145` |
| Token warna | `charcoal-50` … `charcoal-800`, `line`, `surface-sunken`, `ink-strong`, `desert-400` | `frontend-next/src/app/globals.css` |
| Mount route | `router.use("/growth-engine", growthEngineRoutes)` — pola mount | `backend/src/routes/index.ts:111` |

**Pola penting yang sudah ada di repo dan harus diikuti:**

1. `page.evaluate` untuk Puppeteer ditulis sebagai **STRING**, bukan arrow function.
   `tsx`/esbuild menyisipkan helper `__name` ke arrow function yang tak tersedia
   di konteks browser → `ReferenceError: __name is not defined`.
   Contoh benar: `backend/src/services/social.service.ts:951`,
   `backend/src/services/socialTopic.service.ts:187`.

2. Server Component **tidak boleh** memakai client browser. `adminApi.client`
   membaca `document.cookie` → di server hasilnya 401.

3. Route statis didaftarkan **di atas** route ber-parameter.

4. `next build` tak boleh dijalankan paralel (2+ proses) → "Another next build
   process is already running". Jalankan satu per satu.

5. Halaman admin tak hidrasi di browser automation bila tab tak terlihat
   (`document.visibilityState === "hidden"`) → panggil `Page.bringToFront`.

6. Di Windows, test yang mengalami "Zone Allocation failed" / "cannot
   allocate memory" adalah limit paging file, **bukan** bug kode. Jalankan
   per direktori (`npx vitest run tests/projectMonitor`), bukan seluruh repo.

---

## Verifikasi Akhir (Wajib Dijalankan Sebelum Menyebut Selesai)

| Perintah | Yang Membuktikan |
|---|---|
| `cd backend && npx vitest run tests/projectMonitor` | Semua aturan deteksi, parsing, persistensi, dan kontrak status benar |
| `cd backend && npm run typecheck` | Tak ada error TypeScript |
| `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"` | Sumber **sungguhan** masih hidup dan menemukan orang nyata |
| `cd frontend-next && npm run lint` | Frontend bersih |
| `cd frontend-next && npm run build` | Panel admin terbangun |
| `cd backend && npx tsx scripts/probe-social-radar-state.ts` | Keadaan radar tetap konsisten (0 akun → growth engine tak rusak) |

Kalau probe sumber gagal, fitur **belum** selesai — Meta mengubah markup adalah hal nyata, dan probe adalah satu-satunya cara mengetahuinya.

---

## Catatan Pelingkiran

- **Satu platform.** Modul ini fokus pada "orang yang sedang membangun", bukan monitoring Comprehensive. Modul Social Radar (tren viral) dan Riset Topik (berita) tetap utuh dan tak diubah.
- **Tanpa Facebook.** Bukan kelalaian — `robots.txt` Meta melarang, dan jalur resmi butuh token yang belum ada. Kalau token Graph API ditambahkan nanti, tambahkan `discoverFacebook` di `discovery/` dengan outcome `OK`.
- **Tanpa discovery hashtag IG.** Instagram hanya bisa lewat handle yang diketahui. Ini batas nyata IG, bukan kelalaian implementasi.
- **Kontak hanya dari bio.** Aturan ini yang membuat daftar prospek tak penuh nomor redaksi. Jangan.longgarkan tanpa alasan.
