# Bridging Riset Konstruksi → Prospek CRM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hasil riset topik konstruksi berubah menjadi prospek CRM yang ter-segmentasi — item dari sumber yang benar-benar merepresentasikan orang (Mastodon, penulis RSS) menjadi `ScrapedLeadProfile` dan diteruskan ke `MarketingContact` tanpa merusak data yang sudah ada.

**Architecture:** Dua lapis yang dipisah tegas. Lapis **petakan murni** (`leadBridge/plan.ts`) mengubah `ResearchItem[]` menjadi rencana lead + laporan dilewati — tanpa I/O, jadi seluruh aturan eligibilitas & normalisasi bisa diuji tanpa database. Lapis **eksekutor** (`leadBridge/service.ts`) menjalankan rencana itu: upsert lead additive, lalu handoff ke `MarketingContact` secara non-destruktif. Normalisasi kontak memakai `normalizeIndonesianPhone` (bukan `cleanPhone`) dan pencarian kontak existing memakai pola 10 digit terakhir.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Vitest 4.1.12 · React 19 / Next.js 16 App Router

**Spec:** `docs/superpowers/specs/2026-11-26-registry-akun-bridging-mobile-design.md` §5.3, §5.3.1–§5.3.7, §5.4, §6 · **Indeks plan:** `docs/superpowers/plans/2026-11-27-registry-bridging-mobile-index.md`

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. ES Modules + `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src` (`backend/vitest.config.mts`). Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL idempoten (`DO $$ ... EXCEPTION WHEN duplicate_object`) seperti `20261126120000_add_research_sources`.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya. FK baru `onDelete: SetNull`.
- **Ekstraksi kontak pada jalur riset TIDAK PERNAH** memakai isi artikel (`contextSnippet`). Skor intensi tetap boleh memakainya.
- Nomor kanonik = `normalizeIndonesianPhone` (`socialRadar/LeadProfileEnricher.ts`), **bukan** `cleanPhone`. Perilaku `cleanPhone` pada `createContact`/`updateContact` kontak manual **tidak diubah**.
- Semua tulis ke `MarketingContact` **non-destruktif**: `tags` digabung, `notes` di-append, `leadScore = max(existing, baru)`, `name` tak diubah bila kontak sudah ada, `source` diisi hanya bila null, `consentMarketing` & `status` tak diubah.
- Kontak hasil riset: `consentMarketing = false`. Kontak masuk panel Marketing **ter-segmentasi**, tapi **tak bisa** masuk kampanye sampai admin menyetujui.
- Item yang tidak dipromosikan **tidak hilang diam-diam** — hasil promotion melaporkan jumlah per kategori.
- `recordAudit` dipanggil setelah promotion: `action: "IMPORT"`, `entity: "ScrapedLeadProfile"`.
- Pustaka frontend: `socialResearchResources.ts` (tipe murni), `socialResearchApi.ts` (server-only), `socialResearchClient.ts` (browser).

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris dipin satu test di plan ini.

1. **Item riset tanpa penulis** (author/creator null) → item **dilewati** dengan laporan jumlah, bukan disimpan sebagai lead tanpa identitas (akan menabrak unique `(platform, username)`). → Task 3.
2. **Nomor WA ditulis beda format** (`+62 812-3456-7890` vs `081234567890` vs `81234567890`) → ketiganya jadi **satu** kontak `MarketingContact`, bukan tiga. → Task 4.
3. **Kontak yang sudah ada** (dari pesan inbound WA) → `notes` admin tak terhapus, `tags` lama tak hilang, `leadScore` tak turun, `name` tak berubah. → Task 4.
4. **Deskripsi artikel memuat nomor redaksi** ("Hubungi 0812-xxx-xxxx") → nomor itu **tak** jadi kontak prospek, karena `contextSnippet` bukan sumber ekstraksi kontak pada jalur riset. → Task 2 + Task 3.
5. **Channel Telegram/YouTube** → item-nya **tidak** dipromosikan, karena `author`-nya nama channel (sama untuk semua item), bukan orang. → Task 3.

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/src/services/socialResearch/types.ts` | Tambah field `sourceKind` ke `ResearchItem` |
| `backend/src/services/socialResearch/fetchers/{bingNews,mastodon,rssFeed,telegram,youtube}.ts` | Isi `sourceKind` di setiap item |
| `backend/src/services/socialRadar/LeadProfileEnricher.ts` | `enrichLeadProfile` gaining `contactSources` |
| `backend/src/services/socialResearch/leadBridge/plan.ts` | **Baru.** Fungsi murni: eligibilitas, pemetaan item → lead, normalisasi |
| `backend/src/services/socialResearch/leadBridge/service.ts` | **Baru.** Eksekutor: upsert lead additive + handoff kontak |
| `backend/src/validators/socialResearch.validator.ts` | Tambah schema `researchPromoteSchema` |
| `backend/src/controllers/socialResearch.controller.ts` | Tambah handler `promoteLeads` |
| `backend/src/routes/socialTopic.routes.ts` | Daftarkan route `POST /research/promote-leads` |
| `backend/prisma/schema.prisma` | FK `ScrapedLeadProfile.marketingContactId` + back-relation |
| `backend/prisma/migrations/20261127100000_add_lead_marketing_contact/migration.sql` | SQL idempoten |
| `backend/tests/socialResearch/leadBridge.plan.test.ts` | **Baru.** Test fungsi murni perencana |
| `backend/tests/socialResearch/leadProfileEnricher.test.ts` | **Baru.** Test `contactSources` |
| `frontend-next/src/lib/socialResearchResources.ts` | Tipe `PromoteLeadsResult` + label |
| `frontend-next/src/lib/socialResearchClient.ts` | `promoteResearchLeads()` |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/PromoteLeadsPanel.tsx` | **Baru.** Panel hasil promotion |
| `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx` | Tombol "Jadikan Prospek" |

---

### Task 1: Field `sourceKind` pada `ResearchItem` + FK ke `MarketingContact`

**Files:**
- Modify: `backend/src/services/socialResearch/types.ts`
- Modify: `backend/src/services/socialResearch/fetchers/{bingNews,mastodon,rssFeed,telegram,youtube}.ts`
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261127100000_add_lead_marketing_contact/migration.sql`
- Test: `backend/tests/socialResearch/sourceKind.test.ts`

**Interfaces:**
- Consumes: enum `ResearchSourceKind` (sudah ada di `types.ts`), model `ScrapedLeadProfile`, model `MarketingContact`.
- Produces:
  - `ResearchItem.sourceKind: ResearchSourceKind` — **wajib** (bukan opsional), diisi kelima fetcher.
  - `ScrapedLeadProfile.marketingContactId String?` + `marketingContact MarketingContact? @relation(fields: [marketingContactId], references: [id], onDelete: SetNull)` + `@@index([marketingContactId])`.
  - `MarketingContact.researchLeads ScrapedLeadProfile[]` (back-relation).

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialResearch/sourceKind.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guard untuk field `sourceKind` dan FK lead ke kontak.
 *
 * `ResearchItem.source` adalah LABEL tampilan (mis. "#bangunrumah" atau URL
 * feed), bukan identitas sumber. Kalau label itu dipakai sebagai `platform`
 * lead, dedup lintas sumber tak pernah terjadi. Karena itu tiap item wajib
 * membawa `sourceKind`.
 */
const ROOT = join(__dirname, "../..");
const TYPES_PATH = join(ROOT, "src/services/socialResearch/types.ts");
const SCHEMA_PATH = join(ROOT, "prisma/schema.prisma");

describe("ResearchItem.sourceKind", () => {
  const types = readFileSync(TYPES_PATH, "utf-8");

  it("ResearchItem mewajibkan field sourceKind", () => {
    expect(types).toMatch(/sourceKind:\s*ResearchSourceKind;/);
  });

  it("kelima fetcher mengisi sourceKind", () => {
    const fetchers = ["bingNews", "mastodon", "rssFeed", "telegram", "youtube"];
    for (const fetcher of fetchers) {
      const source = readFileSync(
        join(ROOT, `src/services/socialResearch/fetchers/${fetcher}.ts`),
        "utf-8"
      );
      expect(source).toMatch(/sourceKind:\s*"[A-Z_]+"/);
    }
  });
});

describe("FK lead ke kontak marketing", () => {
  const schema = readFileSync(SCHEMA_PATH, "utf-8");

  it("ScrapedLeadProfile punya marketingContactId yang bukan @unique", () => {
    // Bukan @unique: satu kontak bisa mewakili banyak prospek.
    expect(schema).toMatch(/marketingContactId\s+String\?/);
    expect(schema).not.toMatch(/marketingContactId\s+String\?\s+@unique/);
  });

  it("ada back-relation di MarketingContact", () => {
    expect(schema).toMatch(/researchLeads\s+ScrapedLeadProfile\[\]/);
  });

  it("ada indeks pada marketingContactId", () => {
    expect(schema).toMatch(/@@index\(\[marketingContactId\]\)/);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/sourceKind.test.ts`
Expected: FAIL — "ResearchItem mewajibkan field sourceKind".

- [ ] **Step 3: Tambah `sourceKind` ke `ResearchItem`**

Di `backend/src/services/socialResearch/types.ts`, tambahkan field baru pada interface `ResearchItem` (setelah `source: string;`):

```ts
  /**
   * Jenis sumber yang menghasilkan item ini.
   *
   * WAJIB diisi — `source` hanya label tampilan (mis. "#bangunrumah" atau
   * URL feed) dan tak bisa dipakai sebagai identitas sumber, karena
   * dedup lead memakai `@@unique([platform, username])`.
   */
  sourceKind: ResearchSourceKind;
```

- [ ] **Step 4: Isi `sourceKind` di kelima fetcher**

Tambahkan satu baris `sourceKind` pada setiap objek item yang dibuat fetcher:

| Berkas | Nilai |
|---|---|
| `bingNews.ts` | `sourceKind: "BING_NEWS"` |
| `mastodon.ts` | `sourceKind: "MASTODON_TAG"` |
| `rssFeed.ts` | `sourceKind: "RSS_FEED"` |
| `telegram.ts` | `sourceKind: "TELEGRAM_CHANNEL"` |
| `youtube.ts` | `sourceKind: "YOUTUBE_CHANNEL"` |

Letakkan tepat setelah properti `source:` pada tiap objek.

> **Penting:** `research.service.ts` mengirim `ResearchItem` ke UI — field baru ikut terbawa. Frontend (`socialResearchResources.ts`) **wajib** menambahkan `sourceKind` pada interface `ResearchItem`-nya juga, kalau tak maka TypeScript frontend tidak cocok dengan backend. Task ini juga memperbarui berkas frontend tersebut.

- [ ] **Step 5: Tambah FK di `backend/prisma/schema.prisma`**

Pada `model ScrapedLeadProfile`, tambahkan (setelah `sourcePost ScrapedSocialTrend? @relation(...)`):

```prisma
  /// Kontak marketing yang mewakili prospek ini (bisa banyak lead per kontak).
  marketingContactId String?
  marketingContact   MarketingContact? @relation(fields: [marketingContactId], references: [id], onDelete: SetNull)
```

dan tambahkan `@@index([marketingContactId])` di blok `@@index` yang sudah ada.

Pada `model MarketingContact`, tambahkan back-relation (setelah `chatThreads MarketingChatThread[]`):

```prisma
  /// Prospek hasil riset yang dipetakan ke kontak ini.
  researchLeads ScrapedLeadProfile[]
```

- [ ] **Step 6: Buat berkas migrasi SQL idempoten**

Buat `backend/prisma/migrations/20261127100000_add_lead_marketing_contact/migration.sql`:

```sql
-- Migration: FK prospek hasil riset ke kontak marketing.
--
-- LATAR BELAKANG
-- Modul Riset Konstruksi menemukan penulis yang armed: nomor WhatsApp dan
-- email. Supaya daftar prospek itu bisa dipakai tim marketing, tiap lead
-- harus bisa ditelusuri ke kontak marketing yang mewakili orang tersebut.
--
-- FK ini BUKAN @unique: satu orang bisa muncul di beberapa artikel,
-- sehingga satu kontak dapat mewakili banyak lead. Idempotensi handoff
-- dijamin logika service (cari kontak by suffix-10 dulu, baru buat).
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles"
        ADD CONSTRAINT "scraped_lead_profiles_marketingContactId_fkey"
        FOREIGN KEY ("marketingContactId") REFERENCES "MarketingContact"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE INDEX "scraped_lead_profiles_marketingContactId_idx"
        ON "scraped_lead_profiles"("marketingContactId");
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
```

- [ ] **Step 7: Jalankan migrasi & regenerate klien Prisma**

Run:
```bash
cd backend && npx prisma migrate deploy && npx prisma generate
```
Expected: migrasi terpasang & klien ter-regenerate.

- [ ] **Step 8: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/sourceKind.test.ts`
Expected: PASS.

- [ ] **Step 9: Jalankan test riset yang sudah ada**

Run: `cd backend && npx vitest run tests/socialResearch`
Expected: PASS. Bila test lama gagal karena `ResearchItem` sekarang mewajibkan `sourceKind`, tambahkan `sourceKind: "BING_NEWS"` (atau nilai yang sesuai sumber) pada fixture item di test tersebut.

- [ ] **Step 10: Commit**

```bash
git add backend/src/services/socialResearch/types.ts backend/src/services/socialResearch/fetchers backend/prisma/schema.prisma backend/prisma/migrations/20261127100000_add_lead_marketing_contact backend/tests/socialResearch/sourceKind.test.ts frontend-next/src/lib/socialResearchResources.ts
git commit -m "feat(research): field sourceKind pada item riset + FK lead ke kontak"
```

### Task 2: `enrichLeadProfile` dengan `contactSources` terbatas

**Files:**
- Modify: `backend/src/services/socialRadar/LeadProfileEnricher.ts`
- Test: `backend/tests/socialResearch/leadProfileEnricher.test.ts`

**Interfaces:**
- Consumes: fungsi yang sudah ada di `LeadProfileEnricher.ts` — `extractContactInfo`, `scoreLeadIntent`, `normalizeIndonesianPhone`, `RawLeadProfile`, `EnrichedLeadProfile`.
- Produces:
  ```ts
  /** Sumber teks yang boleh dipindai untuk mencari kontak. */
  export type ContactSource = "bio" | "snippet" | "externalUrl";

  export function enrichLeadProfile(
    raw: RawLeadProfile,
    /**
     * Sumber kontak yang dipindai.
     *
     * Default = ketiga sumber (perilaku lama). Jalur riset memakai
     * `["bio", "externalUrl"]` — isi artikel (`snippet`) tak pernah
     * dipindai, karena deskripsi berita sering memuat nomor redaksi.
     */
    contactSources?: ContactSource[]
  ): EnrichedLeadProfile;
  ```

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialResearch/leadProfileEnricher.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  enrichLeadProfile,
  type RawLeadProfile,
} from "@/services/socialRadar/LeadProfileEnricher";

/** Profil dasar dengan bio, cuplikan konteks, dan URL eksternal. */
const PROFIL: RawLeadProfile = {
  platform: "MASTODON",
  username: "budi",
  bioText: "Kontraktor rumah. WA 0812-3456-7890",
  externalUrl: "https://contoh.id/profil",
  contextSnippet: "Hubungi kami di 0812-9999-0000 untuk info lebih lanjut",
};

/** Cuplikan konteks dengan nomor dalam format berbeda. */
const PROFIL_SNIPPET_ONLY: RawLeadProfile = {
  platform: "MASTODON",
  username: "siti",
  bioText: null,
  externalUrl: null,
  contextSnippet: "Kontak 0813-1111-2222",
};

describe("enrichLeadProfile dengan contactSources", () => {
  it("perilaku lama: tanpa parameter, ketiga sumber dipindai", () => {
    const hasil = enrichLeadProfile(PROFIL);
    // Nomor di bio terdeteksi.
    expect(hasil.extractedWhatsapp).toBe("628123456789");
  });

  it("memakai sumber bio saja bila diminta", () => {
    const hasil = enrichLeadProfile(PROFIL, ["bio"]);
    expect(hasil.extractedWhatsapp).toBe("628123456789");
  });

  it("tidak memindai cuplikan konteks saat contactSources tak memuat snippet", () => {
    // Nomor di cuplikan konteks TAK boleh terbaca — di jalur riset, cuplikan
    // adalah isi artikel yang sering memuat nomor redaksi.
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["bio", "externalUrl"]);
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("memindai cuplikan konteks bila snippet diminta secara eksplisit", () => {
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["snippet"]);
    expect(hasil.extractedWhatsapp).toBe("628131111222");
  });

  it("skor intensi tetap memakai cuplikan konteks walau kontak tak dipindai", () => {
    // Klasifikasi bukan kontak — keduanya memang terpisah.
    const hasil = enrichLeadProfile(
      {
        ...PROFIL_SNIPPET_ONLY,
        contextSnippet: "Mau bangun rumah, berapa biayanya?",
      },
      ["bio", "externalUrl"]
    );
    expect(hasil.intentLabel).toBe("ASKING_INFO");
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("daftar sumber kosong menghasilkan tak ada kontak", () => {
    const hasil = enrichLeadProfile(PROFIL, []);
    expect(hasil.extractedWhatsapp).toBeNull();
    expect(hasil.extractedEmail).toBeNull();
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/leadProfileEnricher.test.ts`
Expected: FAIL — TypeScript complains about extra argument / `extractedWhatsapp` masih terbaca dari snippet.

- [ ] **Step 3: Implementasikan `contactSources`**

Di `backend/src/services/socialRadar/LeadProfileEnricher.ts`:

Tambah tipe baru di dekat `ExtractedContact`:

```ts
/**
 * Sumber teks yang boleh dipindai untuk mencari kontak.
 *
 * Pemisahan ini penting: pada jalur riset, cuplikan konteks = isi artikel.
 * Deskripsi berita sering memuat nomor redaksi atau customer service —
 * kalau ikut dipindai, satu kontak palsu dibuat dari nomor newsroom.
 */
export type ContactSource = "bio" | "snippet" | "externalUrl";
```

Ubah tanda tangan `enrichLeadProfile`:

```ts
export function enrichLeadProfile(
  raw: RawLeadProfile,
  contactSources: ContactSource[] = ["bio", "snippet", "externalUrl"]
): EnrichedLeadProfile {
  const sumberKontak: Array<string | null | undefined> = [];
  if (contactSources.includes("bio")) sumberKontak.push(raw.bioText);
  if (contactSources.includes("snippet")) sumberKontak.push(raw.contextSnippet);
  if (contactSources.includes("externalUrl")) sumberKontak.push(raw.externalUrl);

  const contact = extractContactInfo(sumberKontak);

  const intentResult = scoreLeadIntent(
    [raw.contextSnippet, raw.bioText].filter(Boolean).join(" ")
  );
  ...
}
```

Bagian sisanya (perhitungan `notes`, objek yang dikembalikan) **tak berubah**.

Tambahkan komentar di atas parameter:

```ts
  /**
   * Sumber kontak yang dipindai.
   *
   * Default = ketiga sumber (perilaku lama tak berubah). Jalur riset memakai
   * `["bio", "externalUrl"]` — cuplikan konteks tak pernah dipindai di sana.
   */
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/leadProfileEnricher.test.ts`
Expected: PASS — 6 test.

- [ ] **Step 5: Pastikan modul Social Radar tak berubah perilakunya**

Run: `cd backend && npx vitest run tests/socialResearch && npx tsc -p tsconfig.json --noEmit`
Expected: PASS. `radar.service.ts` memanggil `enrichLeadProfile(profile)` tanpa parameter kedua, jadi perilakunya tetap memakai ketiga sumber.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialRadar/LeadProfileEnricher.ts backend/tests/socialResearch/leadProfileEnricher.test.ts
git commit -m "feat(research): batasi sumber ekstraksi kontak pada jalur riset"
```

---

### Task 3: Perencana promotion (fungsi murni) — eligibilitas & normalisasi

**Files:**
- Create: `backend/src/services/socialResearch/leadBridge/plan.ts`
- Test: `backend/tests/socialResearch/leadBridge.plan.test.ts`

**Interfaces:**
- Consumes: Task 1 (`ResearchItem.sourceKind`), `normalizeIndonesianPhone` & `scoreLeadIntent` dari `@/services/socialRadar/LeadProfileEnricher`.
- Produces:
  ```ts
  /** Sumber riset yang boleh dipromosikan jadi prospek. */
  export type PromotableSourceKind = "MASTODON_TAG" | "RSS_FEED";

  /** Alasan sebuah item tidak dipromosikan. */
  export type SkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

  /** satu lead hasil pemetaan item riset. */
  export interface PlannedLead {
    /** Platform lead — dari `sourceKind` yang dinormalisasi. */
    platform: string;
    /** Username lead — dari author tanpa "@"/"#". */
    username: string;
    fullName: string | null;
    profileUrl: string | null;
    bioText: string | null;
    externalUrl: string | null;
    contextSnippet: string | null;
    /** Nomor WA kanonik (hasil `normalizeIndonesianPhone`). */
    whatsapp: string | null;
    email: string | null;
    intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
    intentScore: number;
    /** URL sumber item — dipakai untuk baris `notes` kontak. */
    sourceUrl: string;
  }

  /** Hasil perencana promotion. */
  export interface PromotePlan {
    leads: PlannedLead[];
    /** Item yang dilewati, beserta alasannya. */
    skipped: Array<{ url: string; reason: SkipReason; sourceKind: string }>;
    /** Jumlah item per alasan dilewati. */
    skipCounts: Record<SkipReason, number>;
  }

  export function normalizeLeadPlatform(sourceKind: string): string;
  export function normalizeLeadUsername(author: string): string;
  export function planPromotion(input: {
    items: ResearchItem[];
    keyword: string;
  }): PromotePlan;
  ```

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialResearch/leadBridge.plan.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  normalizeLeadPlatform,
  normalizeLeadUsername,
  planPromotion,
} from "@/services/socialResearch/leadBridge/plan";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Item riset dari Mastodon — sumber yang boleh dipromosikan. */
const MASTODON: ResearchItem = {
  url: "https://mastodon.social/@budi/1",
  title: "Bangun rumah 2 lantai",
  description: "Butuh estimasi biaya",
  author: "budi",
  imageUrl: null,
  publishedAt: new Date("2026-11-01T00:00:00Z"),
  relevance: 80,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG",
};

/** Item dari feed RSS dengan penulis bernama orang. */
const RSS: ResearchItem = {
  ...MASTODON,
  url: "https://contoh.id/artikel",
  author: "Siti Aminah",
  source: "Blog Konstruksi",
  sourceKind: "RSS_FEED",
};

describe("normalizeLeadPlatform", () => {
  it("memetakan MASTODON_TAG menjadi MASTODON", () => {
    expect(normalizeLeadPlatform("MASTODON_TAG")).toBe("MASTODON");
  });

  it("memetakan RSS_FEED menjadi RSS", () => {
    expect(normalizeLeadPlatform("RSS_FEED")).toBe("RSS");
  });

  it("memetakan TELEGRAM_CHANNEL menjadi TELEGRAM", () => {
    expect(normalizeLeadPlatform("TELEGRAM_CHANNEL")).toBe("TELEGRAM");
  });

  it("memetakan YOUTUBE_CHANNEL menjadi YOUTUBE", () => {
    expect(normalizeLeadPlatform("YOUTUBE_CHANNEL")).toBe("YOUTUBE");
  });

  it("memetakan BING_NEWS menjadi BING_NEWS", () => {
    expect(normalizeLeadPlatform("BING_NEWS")).toBe("BING_NEWS");
  });
});

describe("normalizeLeadUsername", () => {
  it("membuang tanda @ di depan", () => {
    expect(normalizeLeadUsername("@budi")).toBe("budi");
  });

  it("membuang tanda # di depan", () => {
    expect(normalizeLeadUsername("#bangunrumah")).toBe("bangunrumah");
  });

  it("memangkas spasi", () => {
    expect(normalizeLeadUsername("  budi  ")).toBe("budi");
  });
});

describe("planPromotion", () => {
  it("mempromosikan item Mastodon", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0]).toMatchObject({
      platform: "MASTODON",
      username: "budi",
      whatsapp: null,
    });
  });

  it("mempromosikan item RSS yang penulisnya ada", () => {
    const plan = planPromotion({ items: [RSS], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0].username).toBe("Siti Aminah");
  });

  it("melewati item tanpa penulis dan melaporkannya", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
    expect(plan.skipped[0].reason).toBe("NO_AUTHOR");
  });

  it("melewati item dari channel Telegram", () => {
    // author-nya nama channel — sama untuk semua item — bukan orang.
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "TELEGRAM_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari channel YouTube", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "YOUTUBE_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari Bing News", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "BING_NEWS", author: "Antara" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati RSS tanpa creator", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
  });

  it("menggabungkan item duplikat dari sumber sama jadi satu lead", () => {
    const plan = planPromotion({
      items: [MASTODON, { ...MASTODON, url: "https://mastodon.social/@budi/2" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(1);
  });

  it("menyimpan cuplikan konteks sebagai bahan sapaan", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads[0].contextSnippet).toBeTruthy();
  });

  it("normalisasi nomor telepon dari contactText ke format kanonik", () => {
    const plan = planPromotion({
      items: [
        {
          ...MASTODON,
          contactText: "WA +62 812-3456-7890",
        },
      ],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBe("628123456789");
  });

  it("tidak memindai isi artikel untuk mencari kontak", () => {
    // Nomor di deskripsi artikel milik redaksi, bukan penulis prospek.
    const plan = planPromotion({
      items: [{ ...MASTODON, description: "Hubungi redaksi 0812-9999-0000" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBeNull();
  });

  it("menghasilkan rencana kosong bila tak ada item", () => {
    const plan = planPromotion({ items: [], keyword: "bangun" });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipped).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.plan.test.ts`
Expected: FAIL — "Cannot find module '@/services/socialResearch/leadBridge/plan'".

- [ ] **Step 3: Implementasikan `backend/src/services/socialResearch/leadBridge/plan.ts`**

Fungsi murni tanpa I/O — seluruh aturan eligibilitas & normalisasi diuji tanpa database.

```ts
/**
 * Perencana promotion hasil riset menjadi prospek.
 *
 * Semua fungsi di berkas ini **murni** (tanpa I/O): ia menerima item
 * riset dan menghasilkan rencana lead + laporan item yang dilewati.
 * Dengan begitu aturan "sumber mana yang boleh dipromosikan" bisa diuji
 * tanpa database dan tanpa jaringan.
 *
 * Aturan eligibilitas:
 * - `MASTODON_TAG` — `author` = akun orang. Dipromosikan.
 * - `RSS_FEED` — `author` = penulis artikel. Dipromosikan bila ada.
 * - `BING_NEWS`, `TELEGRAM_CHANNEL`, `YOUTUBE_CHANNEL` — `author` = newsroom
 *   atau nama channel, bukan orang. Tak dipromosikan.
 */

import {
  extractContactInfo,
  scoreLeadIntent,
} from "@/services/socialRadar/LeadProfileEnricher";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Sumber riset yang boleh dipromosikan jadi prospek. */
export type PromotableSourceKind = "MASTODON_TAG" | "RSS_FEED";

/** Alasan sebuah item tidak dipromosikan. */
export type SkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

/** Pemetaan `sourceKind` ke nilai `platform` untuk lead. */
const PLATFORM_BY_SOURCE: Record<string, string> = {
  MASTODON_TAG: "MASTODON",
  RSS_FEED: "RSS",
  TELEGRAM_CHANNEL: "TELEGRAM",
  YOUTUBE_CHANNEL: "YOUTUBE",
  BING_NEWS: "BING_NEWS",
};

/**
 * Memetakan `sourceKind` ke nilai `platform` untuk lead.
 *
 * Nilai `platform` TAK boleh memakai `ResearchItem.source` — itu label
 * tampilan (mis. "#bangunrumah" atau URL feed) yang berbeda-beda per
 * sumber, sehingga dedup `@@unique([platform, username])` tak pernah
 * terjadi lintas sumber.
 */
export function normalizeLeadPlatform(sourceKind: string): string {
  return PLATFORM_BY_SOURCE[sourceKind] ?? sourceKind;
}

/**
 * Membersihkan nama penulis menjadi username lead.
 *
 * Tanda "@" (akun) dan "#" (tag) dibuang; spasi dipangkas.
 */
export function normalizeLeadUsername(author: string): string {
  return author.trim().replace(/^[@#]+/, "").trim();
}
```

Lanjutkan dengan tipe-tipe yang tercantum di blok **Interfaces**, lalu fungsi `planPromotion`:

1. Siapkan `leads: PlannedLead[]` dan `skipped: Array<{url, reason, sourceKind}>`.
2. Untuk tiap item:
   - bila `sourceKind` bukan `MASTODON_TAG` maupun `RSS_FEED` → catat `skipped` dengan reason `NOT_PROMOTABLE`, lanjut.
   - bila `author` null/kosong → catat `skipped` dengan reason `NO_AUTHOR`, lanjut.
   - `username = normalizeLeadUsername(author)`. Bila hasilnya kosong → `NO_AUTHOR`.
   - `platform = normalizeLeadPlatform(sourceKind)`.
   - Ambil kontak dengan `extractContactInfo([item.contactText ?? null])` — **hanya** dari kontak yang dipublikasikan penulis, bukan dari isi artikel.
   - Normalisasi nomor hasil ekstraksi memakai `normalizeIndonesianPhone`.
   - Skor intensi memakai `scoreLeadIntent([item.title, item.description].join(" "))`.
   - `bioText` = null, `externalUrl` = null, `profileUrl` = null — jalur riset tak punya data profil selain isi artikel.
   - `contextSnippet` = `${item.title} — ${item.description ?? ""}`.trim() (dipakai sebagai bahan sapaan, bukan sumber kontak).
   - `fullName` = null.
   - Tambahkan lead ke daftar **bila** belum ada lead dengan `(platform, username)` yang sama. Bila sudah ada, **biarkan yang pertama** (item pertama paling relevan) dan jangan duplikat.
3. `skipCounts` = hitungan per reason (semua reason selalu punya entri, nilai 0 bila tak terjadi).
4. Kembalikan `{ leads, skipped, skipCounts }`.

> **Keputusan tegas — sumber kontak pada jalur riset.**
>
> Kontak hanya diambil dari field `contactText` yang memang diisi fetcher
> sebagai kontak **penulis**. Field ini opsional pada `ResearchItem`:
>
> ```ts
> /** Kontak yang dipublikasikan penulis (bukan isi artikel). */
> contactText?: string | null;
> ```
>
> - `mastodon.ts` mengisinya dari `status.account.fields` — Mastodon
>   menyimpan kontak profil sebagai pasangan `{name, value}`; ambil nilai
>   dari field yang namanya mengandung "kontak", "contact", "wa",
>   "whatsapp", atau "email". **Perlu dicek** bentuk persis respons API
>   Mastodon sebelum menulis parser-nya.
> - `rssFeed.ts` membiarkannya kosong — `entry.creator` biasanya nama
>   penulis, bukan kontak.
> - Fetcher lain membiarkannya kosong.
>
> `description` dan `contextSnippet` artikel **tidak pernah** jadi sumber
> ekstraksi kontak — di jalur riset keduanya isi artikel, dan nomor di
> dalamnya sering milik redaksi.
>
> Konsekuensi: item tanpa kontak **tetap dipromosikan** sebagai prospek
> (identitas + intensi sudah cukup untuk masuk daftar prospek), sehingga
> alasan `NO_CONTACT` tak dipakai dan sengaja tak ada di tipe.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.plan.test.ts`
Expected: PASS — seluruh test perencana lulus.

> **Review Focus 1, 4, dan 5 dipin di sini:** test "melewati item tanpa penulis dan melaporkannya" (focus 1), test "normalisasi nomor telepon ke format kanonik" (focus 4 — normalisasi), dan test "melewati item dari channel Telegram" + "melewati item dari channel YouTube" (focus 5).

- [ ] **Step 5: Jalankan test riset lengkap & typecheck**

Run: `cd backend && npx vitest run tests/socialResearch && npx tsc -p tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialResearch/leadBridge/plan.ts backend/tests/socialResearch/leadBridge.plan.test.ts backend/src/services/socialResearch/types.ts backend/src/services/socialResearch/fetchers/mastodon.ts
git commit -m "feat(research): perencana promotion hasil riset jadi prospek"
```

### Task 4: Service promotion — upsert lead additive & handoff kontak non-destruktif

**Files:**
- Create: `backend/src/services/socialResearch/leadBridge/service.ts`
- Test: `backend/tests/socialResearch/leadBridge.service.test.ts`

**Interfaces:**
- Consumes: Task 3 (`planPromotion`, `PlannedLead`, `PromotePlan`), `normalizeIndonesianPhone` dari `@/services/socialRadar/LeadProfileEnricher`.
- Produces:
  ```ts
  /** Hasil akhir promotion. */
  export interface PromoteResult {
    /** Berapa lead yang dipromosikan (baru dibuat atau diperbarui). */
    leadsPromoted: number;
    /** Berapa lead yang benar-benar baru dibuat. */
    leadsCreated: number;
    /** Berapa kontak marketing yang dibuat. */
    contactsCreated: number;
    /** Berapa kontak marketing yang diperbarui. */
    contactsUpdated: number;
    /** Item yang dilewati beserta alasannya. */
    skipped: Array<{ url: string; reason: string; sourceKind: string }>;
    /** Jumlah item per alasan dilewati. */
    skipCounts: Record<string, number>;
  }

  export async function promoteResearchLeads(input: {
    items: ResearchItem[];
    keyword: string;
  }): Promise<PromoteResult>;
  ```

- [ ] **Step 1: Tulis test failing untuk aturan non-destruktif**

Buat `backend/tests/socialResearch/leadBridge.service.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  mergeContactTags,
  mergeContactNotes,
  mergeLeadScore,
  proposeContactName,
} from "@/services/socialResearch/leadBridge/service";

/**
 * Test aturan non-destruktif pada handoff ke kontak marketing.
 *
 * Fungsi-fungsi yang diuji di sini **murni** — logika penulisan ke
 * database dipisah agar bisa diuji tanpa koneksi database.
 */
describe("mergeContactTags", () => {
  it("menggabungkan tag lama dan tag baru tanpa duplikat", () => {
    const hasil = mergeContactTags(["manual", "prospek"], ["lead-hot", "manual"]);
    expect(hasil.sort()).toEqual(["lead-hot", "manual", "prospek"]);
  });

  it("menangani kontak tanpa tag", () => {
    expect(mergeContactTags(null, ["lead-hot"]).sort()).toEqual(["lead-hot"]);
  });

  it("menangani tag lama null dan tag baru kosong", () => {
    expect(mergeContactTags(null, [])).toEqual([]);
  });
});

describe("mergeContactNotes", () => {
  it("menyisipkan catatan baru di bawah catatan lama", () => {
    const hasil = mergeContactNotes("Catatan admin lama", "Dari riset:udging");
    expect(hasil.indexOf("Catatan admin lama")).toBeLessThan(
      hasil.indexOf("Dari riset")
    );
  });

  it("mempertahankan catatan lama bila catatan baru kosong", () => {
    expect(mergeContactNotes("Catatan lama", null)).toBe("Catatan lama");
  });

  it("menyisipkan catatan baru bila catatan lama kosong", () => {
    expect(mergeContactNotes(null, "Catatan baru")).toBe("Catatan baru");
  });
});

describe("mergeLeadScore", () => {
  it("mengambil skor yang lebih tinggi", () => {
    expect(mergeLeadScore(40, 70)).toBe(70);
  });

  it("tidak menurunkan skor yang sudah ada", () => {
    expect(mergeLeadScore(90, 20)).toBe(90);
  });

  it("mengambil skor baru bila belum ada", () => {
    expect(mergeLeadScore(0, 35)).toBe(35);
  });
});

describe("proposeContactName", () => {
  it("membuat nama dari nama penulis", () => {
    expect(proposeContactName("Siti Aminah")).toBe("Riset: Siti Aminah");
  });

  it("membuang tanda @ dari nama penulis", () => {
    expect(proposeContactName("@budi")).toBe("Riset: budi");
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.service.test.ts`
Expected: FAIL — "Cannot find module '@/services/socialResearch/leadBridge/service'".

- [ ] **Step 3: Implementasikan fungsi murni di `backend/src/services/socialResearch/leadBridge/service.ts`**

Bagian (a) — fungsi murni non-destruktif:

```ts
/**
 * Merging tag kontak yang tak merusak data lama.
 *
 * Tag lama dan baru digabung sebagai himpunan — tag yang sudah ada
 * tak pernah hilang, dan tag yang sama tak pernah terduplikasi.
 */
export function mergeContactTags(
  existing: unknown,
  incoming: string[]
): string[] {
  const lama = Array.isArray(existing)
    ? existing.map((value) => String(value)).filter(Boolean)
    : [];
  const gabungan = new Set<string>([...lama, ...incoming.filter(Boolean)]);
  return Array.from(gabungan);
}

/**
 * Merging catatan kontak dengan catatan baru di bawah yang lama.
 *
 * Catatan lama milik admin — tak boleh tertimpa. Catatan baru dari riset
 * disisipkan di bawah supaya urutannya kronologis.
 */
export function mergeContactNotes(
  existing: string | null | undefined,
  incoming: string | null | undefined
): string | null {
  const lama = (existing ?? "").trim();
  const baru = (incoming ?? "").trim();
  if (!baru) return lama || null;
  if (!lama) return baru;
  return `${lama}\n${baru}`;
}

/**
 * Skor lead digabung dengan mengambil nilai tertinggi.
 *
 * Skor tak pernah turun — lead yang sudah dinilai 80 tak boleh jadi 20
 * hanya karena diriset ulang dengan skor yang lebih rendah.
 */
export function mergeLeadScore(existing: number, incoming: number): number {
  return Math.max(existing || 0, incoming || 0);
}

/**
 * Membuat nama kontak hasil riset.
 *
 * Hanya dipakai bila kontak belum ada — nama kontak yang sudah ada tak
 * boleh diubah, karena bisa berupa nama yang diketik admin.
 */
export function proposeContactName(author: string): string {
  const bersih = author.trim().replace(/^[@#]+/, "").trim();
  return `Riset: ${bersih || "Tanpa Nama"}`;
}
```

Bagian (b) — pencarian kontak existing. **Pola 10 digit terakhir**, sama seperti `findContactByPhone` di `marketingChat.service.ts`:

```ts
/**
 * Mencari kontak marketing yang mungkin sama dengan sebuah nomor.
 *
 * Pencocokan memakai 10 digit terakhir — nomor bisa tersimpan dengan
 * format berbeda ("+62 812-3456-7890" vs "081234567890" vs
 * "6281234567890") sehingga cocok persis tak pernah terjadi.
 */
async function findExistingContact(
  phone: string
): Promise<{ id: string; name: string; phone: string | null; notes: string | null; tags: unknown; leadScore: number } | null> {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;

  const suffix = digits.slice(-10);
  const kandidat = await prisma.marketingContact.findMany({
    where: { phone: { contains: suffix } },
    select: { id: true, name: true, phone: true, notes: true, tags: true, leadScore: true },
    take: 50,
  });

  for (const kontak of kandidat) {
    const digitKontak = (kontak.phone ?? "").replace(/\D/g, "");
    if (!digitKontak) continue;
    if (digitKontak.endsWith(suffix) || digits.endsWith(digitKontak.slice(-10))) {
      return kontak;
    }
  }

  return null;
}
```

> **Catatan Prisma:** kolom `tags` bertipe `Json`. `where: { phone: { contains: suffix } }` aman dipakai bila `phone` bertipe `String` — kolomnya memang `String?`.

Bagian (c) — upsert lead additive:

```ts
/**
 * Menyimpan satu lead hasil riset.
 *
 * **Aditif, bukan menimpa:** field yang sudah terisi tak pernah ditimpa
 * oleh hasil scrape berikutnya. Contohnya `extractedWhatsapp` — kalau
 * scraping pertama menemukan nomor dan scraping kedua tidak, nomornya
 * tak boleh hilang.
 */
async function upsertLead(planned: PlannedLead): Promise<{ created: boolean }> {
  const key = {
    platform_username: {
      platform: planned.platform,
      username: planned.username,
    },
  };

  const existing = await prisma.scrapedLeadProfile.findUnique({
    where: key,
    select: {
      id: true,
      fullName: true,
      bioText: true,
      externalUrl: true,
      contextSnippet: true,
      extractedWhatsapp: true,
      extractedEmail: true,
      notes: true,
    },
  });

  const notesBaris = `Skor intensi: ${planned.intentScore}`;

  if (!existing) {
    await prisma.scrapedLeadProfile.create({
      data: {
        platform: planned.platform,
        username: planned.username,
        fullName: planned.fullName,
        profileUrl: planned.profileUrl,
        bioText: planned.bioText,
        externalUrl: planned.externalUrl,
        followersCount: 0,
        extractedWhatsapp: planned.whatsapp,
        extractedEmail: planned.email,
        sourceType: "POST_AUTHOR",
        contextSnippet: planned.contextSnippet,
        intentLabel: planned.intentLabel,
        notes: notesBaris,
        scrapedAt: new Date(),
      },
    });
    return { created: true };
  }

  await prisma.scrapedLeadProfile.update({
    where: key,
    data: {
      // Field yang sudah terisi tak ditimpa.
      ...(existing.fullName ? {} : { fullName: planned.fullName }),
      ...(existing.bioText ? {} : { bioText: planned.bioText }),
      ...(existing.externalUrl ? {} : { externalUrl: planned.externalUrl }),
      ...(existing.contextSnippet ? {} : { contextSnippet: planned.contextSnippet }),
      ...(existing.extractedWhatsapp ? {} : { extractedWhatsapp: planned.whatsapp }),
      ...(existing.extractedEmail ? {} : { extractedEmail: planned.email }),
      // Klasifikasi boleh diperbarui — skor lebih baru lebih relevan.
      intentLabel: planned.intentLabel,
      // Catatan di-append, bukan ditimpa.
      notes: mergeContactNotes(existing.notes, notesBaris),
      scrapedAt: new Date(),
    },
  });

  return { created: false };
}
```

Bagian (d) — handoff ke kontak marketing:

```ts
/**
 * Meneruskan satu lead ke kontak marketing.
 *
 * Aturan non-destruktif:
 * - `tags` digabung, tak pernah ditimpa;
 * - `notes` di-append di bawah yang lama;
 * - `leadScore` = nilai tertinggi;
 * - `name` tak diubah bila kontak sudah ada;
 * - `source` diisi hanya bila masih null;
 * - `consentMarketing` & `status` tak disentuh sama sekali.
 *
 * Kontak hasil riset **tak** diberi persetujuan pemasaran — supaya tak
 * ikut terkirim kampanye sebelum admin menyetujuinya.
 */
async function handoffToContact(
  planned: PlannedLead
): Promise<{ created: boolean; contactId: string }> {
  const existing = planned.whatsapp
    ? await findExistingContact(planned.whatsapp)
    : null;

  const tagBaru = [`lead-${planned.intentLabel.toLowerCase()}`];
  const catatanBaru = `Dari riset (${planned.platform}): ${planned.sourceUrl}`;

  if (existing) {
    await prisma.marketingContact.update({
      where: { id: existing.id },
      data: {
        tags: mergeContactTags(existing.tags, tagBaru) as any,
        notes: mergeContactNotes(existing.notes, catatanBaru),
        leadScore: mergeLeadScore(existing.leadScore, planned.intentScore),
      },
    });
    return { created: false, contactId: existing.id };
  }

  const dibuat = await prisma.marketingContact.create({
    data: {
      name: proposeContactName(planned.username),
      phone: planned.whatsapp,
      email: planned.email,
      tags: mergeContactTags(null, tagBaru) as any,
      notes: catatanBaru,
      leadScore: planned.intentScore,
      source: `riset-${planned.platform.toLowerCase()}`,
      // Persetujuan pemasaran diberikan admin secara eksplisit.
      consentMarketing: false,
      status: "ACTIVE",
    },
  });

  return { created: true, contactId: dibuat.id };
}
```

> **Perbaikan:** `handoffToContact` di atas mencari kontak existing **hanya** lewat nomor telepon. Bila lead punya email tapi tak ada nomor, kontak yang sama tak akan ditemukan. Tambahkan pencarian kedua berdasarkan email (lowercase + trim) dan gunakan bila nomor tidak menghasilkan kecocokan. Fungsi `findExistingContactByEmail(email: string)` searching `where: { email: { equals: email, mode: "insensitive" } }` — **cek dukungan `mode: "insensitive"` pada Prisma versi repo** (Prisma 5.22 mendukungnya untuk Postgres).

Bagian (e) — orkestrator:

```ts
/**
 * Mempromosikan hasil riset menjadi prospek CRM.
 *
 * Alur: rencana (murni) → upsert lead → handoff kontak → tautkan lead
 * ke kontak. Semua tulis bersifat additive.
 */
export async function promoteResearchLeads(input: {
  items: ResearchItem[];
  keyword: string;
}): Promise<PromoteResult> {
  const plan = planPromotion(input);

  let leadsPromoted = 0;
  let leadsCreated = 0;
  let contactsCreated = 0;
  let contactsUpdated = 0;

  for (const planned of plan.leads) {
    const upsert = await upsertLead(planned);
    if (upsert.created) leadsCreated += 1;
    leadsPromoted += 1;

    const handoff = await handoffToContact(planned);
    if (handoff.created) contactsCreated += 1;
    else contactsUpdated += 1;

    // Tautkan lead ke kontak marketing-nya.
    await prisma.scrapedLeadProfile.update({
      where: {
        platform_username: {
          platform: planned.platform,
          username: planned.username,
        },
      },
      data: { marketingContactId: handoff.contactId },
    });
  }

  return {
    leadsPromoted,
    leadsCreated,
    contactsCreated,
    contactsUpdated,
    skipped: plan.skipped,
    skipCounts: plan.skipCounts,
  };
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.service.test.ts`
Expected: PASS — seluruh test fungsi murni lulus.

- [ ] **Step 5: Jalankan seluruh test riset & typecheck**

Run: `cd backend && npx vitest run tests/socialResearch && npx tsc -p tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialResearch/leadBridge/service.ts backend/tests/socialResearch/leadBridge.service.test.ts
git commit -m "feat(research): handoff prospek riset ke kontak marketing secara non-destruktif"
```

### Task 5: Endpoint promotion + tombol di panel Riset

**Files:**
- Modify: `backend/src/validators/socialResearch.validator.ts`
- Modify: `backend/src/controllers/socialResearch.controller.ts`
- Modify: `backend/src/routes/socialTopic.routes.ts`
- Modify: `frontend-next/src/lib/socialResearchResources.ts`
- Modify: `frontend-next/src/lib/socialResearchClient.ts`
- Create: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/PromoteLeadsPanel.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx`
- Test: `backend/tests/socialResearch/socialResearch.validator.test.ts` (tambah describe baru)

**Interfaces:**
- Consumes: Task 4 (`promoteResearchLeads`, `PromoteResult`).
- Produces:
  - `POST /api/social-topics/research/promote-leads` — body `{ items: ResearchItem[], keyword: string }` → `{ success: true, data: PromoteResult }`.
  - Frontend: `promoteResearchLeads(input: { items: ResearchItem[]; keyword: string }): Promise<PromoteResult>` di `socialResearchClient.ts`.
  - Frontend: `PromoteLeadsResult` di `socialResearchResources.ts`.

- [ ] **Step 1: Tulis test failing untuk validator promotion**

Tambahkan pada `backend/tests/socialResearch/socialResearch.validator.test.ts`:

```ts
import { researchPromoteSchema } from "@/validators/socialResearch.validator";

describe("researchPromoteSchema", () => {
  const ITEM = {
    url: "https://mastodon.social/@budi/1",
    title: "Bangun rumah",
    description: "Butuh estimasi",
    author: "budi",
    imageUrl: null,
    publishedAt: null,
    relevance: 80,
    source: "#bangunrumah",
    sourceKind: "MASTODON_TAG",
  };

  it("menerima daftar item dan kata kunci", () => {
    const parsed = researchPromoteSchema.parse({ items: [ITEM], keyword: "bangun" });
    expect(parsed.items).toHaveLength(1);
    expect(parsed.keyword).toBe("bangun");
  });

  it("menolak daftar item kosong", () => {
    expect(() =>
      researchPromoteSchema.parse({ items: [], keyword: "bangun" })
    ).toThrow();
  });

  it("menolak kata kunci kosong", () => {
    expect(() =>
      researchPromoteSchema.parse({ items: [ITEM], keyword: "" })
    ).toThrow();
  });

  it("menolak item tanpa url", () => {
    const tanpaUrl = { ...ITEM, url: "" };
    expect(() =>
      researchPromoteSchema.parse({ items: [tanpaUrl], keyword: "bangun" })
    ).toThrow();
  });

  it("membatasi jumlah item agar satu permintaan tak membanjiri database", () => {
    const banyak = Array.from({ length: 201 }, () => ITEM);
    expect(() =>
      researchPromoteSchema.parse({ items: banyak, keyword: "bangun" })
    ).toThrow();
  });
});
```


- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/socialResearch.validator.test.ts`
Expected: FAIL — "researchPromoteSchema is not exported".

- [ ] **Step 3: Tambah schema validator**

Tambahkan di `backend/src/validators/socialResearch.validator.ts`:

```ts
/**
 * Input promotion hasil riset menjadi prospek.
 *
 * Item divalidasi ulang di server — frontend tak boleh dianggap sumber
 * kebenaran. Batas 200 item mencegah satu permintaan menggenapkan database
 * dari hasil riset yang sangat besar.
 */
export const researchPromoteSchema = z.object({
  keyword: z
    .string()
    .min(2, "Kata kunci minimal 2 karakter.")
    .max(120, "Kata kunci maksimal 120 karakter."),
  items: z
    .array(
      z.object({
        url: z.string().min(1).max(1000),
        title: z.string().max(300).optional().default(""),
        description: z.string().max(2000).optional().nullable(),
        author: z.string().max(200).optional().nullable(),
        imageUrl: z.string().max(1000).optional().nullable(),
        publishedAt: z.coerce.date().optional().nullable(),
        relevance: z.coerce.number().min(0).max(100).optional().default(0),
        source: z.string().max(300).optional().default(""),
        sourceKind: researchSourceKindSchema,
        contactText: z.string().max(500).optional().nullable(),
      })
    )
    .min(1, "Tak ada item untuk dipromosikan.")
    .max(200, "Maksimal 200 item per permintaan."),
});
```

- [ ] **Step 4: Tambah handler controller**

Tambahkan di `backend/src/controllers/socialResearch.controller.ts`:

```ts
/**
 * POST /api/social-topics/research/promote-leads
 * Mempromosikan hasil riset menjadi prospek CRM.
 */
export const promoteLeads = asyncHandler(async (req: Request, res: Response) => {
  const input = researchPromoteSchema.parse(req.body);
  const result = await promoteResearchLeads({
    items: input.items as ResearchItem[],
    keyword: input.keyword,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "ScrapedLeadProfile",
    entityId: `research:${input.keyword}`,
    meta: {
      keyword: input.keyword,
      leadsPromoted: result.leadsPromoted,
      contactsCreated: result.contactsCreated,
      skipped: result.skipped.length,
    },
  });

  res.json({ success: true, data: result });
});
```

Tambahkan import:

```ts
import { promoteResearchLeads } from "@/services/socialResearch/leadBridge/service";
import type { ResearchItem } from "@/services/socialResearch/types";
```

dan tambahkan `researchPromoteSchema` ke blok import validator.

- [ ] **Step 5: Daftarkan route**

Di `backend/src/routes/socialTopic.routes.ts`, blok "Riset topik konstruksi", tambahkan:

```ts
router.post("/research/promote-leads", writeLimiter, researchController.promoteLeads);
```

**Penting:** route ini statis (`/research/promote-leads`) dan **tak** bertabrakan dengan `/:id` karena prefix-nya `/research/`. Tetap, letakkan **di atas** `router.delete("/:id", ...)` demi ketoesian.

- [ ] **Step 6: Jalankan test validator, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/socialResearch.validator.test.ts`
Expected: PASS.

- [ ] **Step 7: Tambah tipe & label frontend**

Di `frontend-next/src/lib/socialResearchResources.ts`, tambahkan:

```ts
/** Alasan sebuah item dilewati saat promotion. */
export type PromoteSkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

/** Hasil promotion hasil riset menjadi prospek. */
export interface PromoteLeadsResult {
  leadsPromoted: number;
  leadsCreated: number;
  contactsCreated: number;
  contactsUpdated: number;
  skipped: Array<{ url: string; reason: PromoteSkipReason; sourceKind: string }>;
  skipCounts: Record<PromoteSkipReason, number>;
}

/** Label alasan dilewati untuk ditampilkan di UI. */
export const PROMOTE_SKIP_LABELS: Record<PromoteSkipReason, string> = {
  NOT_PROMOTABLE: "Sumber bukan identitas orang",
  NO_AUTHOR: "Penulis tidak disebutkan",
};
```

Dan tambahkan `sourceKind: ResearchSourceKind;` serta `contactText?: string | null;` pada interface `ResearchItem` di berkas yang sama (Task 1 foothold backend).

> **Penting:** `ResearchSourceKind` di frontend sudah ada di `socialResearchResources.ts` — pakai tipe itu, jangan deklarasi ulang.

- [ ] **Step 8: Tambah fungsi client**

Di `frontend-next/src/lib/socialResearchClient.ts`, tambahkan:

```ts
/**
 * Mempromosikan hasil riset menjadi prospek CRM.
 */
export async function promoteResearchLeads(input: {
  items: ResearchItem[];
  keyword: string;
}): Promise<PromoteLeadsResult> {
  const res = await adminFetch<{ data: PromoteLeadsResult }>(
    "/social-topics/research/promote-leads",
    {
      method: "POST",
      body: JSON.stringify(input),
      timeoutMs: RESEARCH_REQUEST_TIMEOUT_MS,
    }
  );
  return res.data;
}
```

Tambahkan `PromoteLeadsResult` ke blok import tipe.

- [ ] **Step 9: Buat `PromoteLeadsPanel.tsx`**

Buat `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/PromoteLeadsPanel.tsx`:

```tsx
"use client";

/**
 * Panel hasil promotion riset menjadi prospek.
 *
 * Menampilkan angka hasil promotion serta laporan item yang dilewati —
 * item yang tak dipromosikan tak boleh hilang diam-diam, karena admin
 * perlu tahu kenapa.
 */

import { Badge, Panel } from "@/components/admin/ui";
import {
  PROMOTE_SKIP_LABELS,
  type PromoteLeadsResult,
  type PromoteSkipReason,
} from "@/lib/socialResearchResources";

/** Props komponen. */
interface PromoteLeadsPanelProps {
  result: PromoteLeadsResult;
}

export function PromoteLeadsPanel({ result }: PromoteLeadsPanelProps) {
  const alasanTerisi = (
    Object.keys(result.skipCounts) as PromoteSkipReason[]
  ).filter((alasan) => result.skipCounts[alasan] > 0);

  return (
    <Panel
      title="Hasil Promosi ke Prospek"
      description="Prospek hasil riset masuk ke daftar prospek dan terkontak marketing, tapi belum bisa masuk kampanye sampai admin menyetujui persetujuan pemasaran."
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Dipromosikan
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {result.leadsPromoted}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Prospek Baru
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {result.leadsCreated}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Kontak Baru
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {result.contactsCreated}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Kontak Diperbarui
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {result.contactsUpdated}
          </p>
        </div>
      </div>

      {alasanTerisi.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Item yang Dilewati ({result.skipped.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {alasanTerisi.map((alasan) => (
              <Badge key={alasan} tone="warning">
                {PROMOTE_SKIP_LABELS[alasan]}: {result.skipCounts[alasan]}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
```

- [ ] **Step 10: Tambahkan tombol "Jadikan Prospek" di `ResearchSearchForm.tsx`**

Di `frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx`:

Tambah state:

```tsx
  const [promoteResult, setPromoteResult] = useState<PromoteLeadsResult | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);
```

Tambah import:

```tsx
import { promoteResearchLeads } from "@/lib/socialResearchClient";
import { PromoteLeadsPanel } from "./PromoteLeadsPanel";
import type { PromoteLeadsResult } from "@/lib/socialResearchResources";
```

Tambah handler:

```tsx
  /**
   * Mempromosikan hasil riset terakhir menjadi prospek CRM.
   *
   * Hanya bisa dijalankan bila ada hasil riset — tombol dinonaktifkan
   * kalau belum ada hasil, supaya tak pernah mengirim permintaan kosong.
   */
  const handlePromote = async () => {
    if (!result) return;
    setIsPromoting(true);
    setError(null);
    try {
      const data = await promoteResearchLeads({
        items: result.items,
        keyword: keyword.trim(),
      });
      setPromoteResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menjadikan hasil riset sebagai prospek."
      );
    } finally {
      setIsPromoting(false);
    }
  };
```

Tambahkan tombol di bawah blok `ResearchResults` (cari bagian yang merender `<ResearchResults result={result} />`):

```tsx
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handlePromote}
          disabled={isPromoting || !result || result.items.length === 0}
          className={btn("secondary")}
        >
          {isPromoting ? <Loader2 size={14} className="animate-spin" /> : <Users size={14} />}
          {isPromoting ? "Mempromosikan…" : "Jadikan Prospek"}
        </button>
        <p className="text-xs text-charcoal-400">
          Hanya sumber yang mencantumkan identitas orang (Mastodon, penulis RSS)
          yang dipromosikan. Kontak hasil riset perlu disetujui admin sebelum
          bisa masuk kampanye.
        </p>
      </div>

      {promoteResult && <PromoteLeadsPanel result={promoteResult} />}
```

Tambahkan `Users` ke import `lucide-react`.

- [ ] **Step 11: Build frontend & jalankan test**

Run:
```bash
cd frontend-next && npx vitest run && npm run build > ../frontend-build.log 2>&1; tail -40 ../frontend-build.log
```
Expected: test PASS, build sukses.

> **Peringatan:** jangan menjalankan `next build` paralel dengan proses lain.

- [ ] **Step 12: Uji endpoint promotion**

Pastikan backend berjalan, lalu:

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}' | npx tsx -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).data.accessToken))")

curl -s -X POST http://localhost:5000/api/social-topics/research/promote-leads \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"keyword":"bangun rumah","items":[{"url":"https://mastodon.social/@budi/1","title":"Bangun rumah 2 lantai","description":"Butuh estimasi biaya","author":"budi","source":"#bangunrumah","sourceKind":"MASTODON_TAG","relevance":80}]}'
```

Expected: `{"success":true,"data":{"leadsPromoted":1,"leadsCreated":1,"contactsCreated":1,"contactsUpdated":0,...}}`.

> **Catatan kredensial:** bila login `admin@sanatagroup.id` / `admin123` gagal, ambil kredensial admin yang benar dari environment repo (jangan menebak). Pola login ini dipakai skrip `backend/scripts/verify-marketing-chat-archive.ts`.

- [ ] **Step 13: Commit**

```bash
git add backend/src/validators/socialResearch.validator.ts backend/src/controllers/socialResearch.controller.ts backend/src/routes/socialTopic.routes.ts backend/tests/socialResearch/socialResearch.validator.test.ts frontend-next/src/lib/socialResearchResources.ts frontend-next/src/lib/socialResearchClient.ts "frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/PromoteLeadsPanel.tsx" "frontend-next/src/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm.tsx"
git commit -m "feat(research): endpoint promotion & tombol jadikan prospek"
```

---

## Verifikasi Akhir Plan 2

```bash
# Typecheck + test backend
cd backend && npx tsc -p tsconfig.json --noEmit && npx vitest run tests/socialResearch

# Test frontend
cd frontend-next && npx vitest run

# Build frontend (satu per satu, log ke file)
npm run build --workspace frontend-next > ../frontend-build.log 2>&1; tail -40 ../frontend-build.log

# Build backend
npm run build --workspace backend
```

**Semua harus lulus.**

## Catatan Passing ke Plan 3

- `PromoteLeadsPanel.tsx` **tak** memakai `<table>` — tak perlu konversi ke `ResponsiveTable`.
- `ResearchResults.tsx` **memakai** `<table>` dan masuk batch M2 (Plan 3) — kolomnya: Judul, Sumber, Skor, Tanggal. Kolom `Judul` menjadi `primary`; kolom `Tanggal` boleh `mobileHidden` (rendah prioritas di layar sempit).
- `ResearchSearchForm.tsx` bukan file bertabel — tak masuk scope Plan 3.

### Task 2: `enrichLeadProfile` dengan `contactSources` terbatas

**Files:**
- Modify: `backend/src/services/socialRadar/LeadProfileEnricher.ts`
- Test: `backend/tests/socialResearch/leadProfileEnricher.test.ts`

**Interfaces:**
- Consumes: fungsi yang sudah ada di `LeadProfileEnricher.ts` — `extractContactInfo`, `scoreLeadIntent`, `normalizeIndonesianPhone`, `RawLeadProfile`, `EnrichedLeadProfile`.
- Produces:
  ```ts
  /** Sumber teks yang boleh dipindai untuk mencari kontak. */
  export type ContactSource = "bio" | "snippet" | "externalUrl";

  export function enrichLeadProfile(
    raw: RawLeadProfile,
    /**
     * Sumber kontak yang dipindai.
     *
     * Default = ketiga sumber (perilaku lama). Jalur riset memakai
     * `["bio", "externalUrl"]` — isi artikel (`snippet`) tak pernah
     * dipindai, karena deskripsi berita sering memuat nomor redaksi.
     */
    contactSources?: ContactSource[]
  ): EnrichedLeadProfile;
  ```

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialResearch/leadProfileEnricher.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  enrichLeadProfile,
  type RawLeadProfile,
} from "@/services/socialRadar/LeadProfileEnricher";

/** Profil dasar dengan bio, cuplikan konteks, dan URL eksternal. */
const PROFIL: RawLeadProfile = {
  platform: "MASTODON",
  username: "budi",
  bioText: "Kontraktor rumah. WA 0812-3456-7890",
  externalUrl: "https://contoh.id/profil",
  contextSnippet: "Hubungi kami di 0812-9999-0000 untuk info lebih lanjut",
};

/** Cuplikan konteks dengan nomor dalam format berbeda. */
const PROFIL_SNIPPET_ONLY: RawLeadProfile = {
  platform: "MASTODON",
  username: "siti",
  bioText: null,
  externalUrl: null,
  contextSnippet: "Kontak 0813-1111-2222",
};

describe("enrichLeadProfile dengan contactSources", () => {
  it("perilaku lama: tanpa parameter, ketiga sumber dipindai", () => {
    const hasil = enrichLeadProfile(PROFIL);
    // Nomor di bio terdeteksi.
    expect(hasil.extractedWhatsapp).toBe("628123456789");
  });

  it("memakai sumber bio saja bila diminta", () => {
    const hasil = enrichLeadProfile(PROFIL, ["bio"]);
    expect(hasil.extractedWhatsapp).toBe("628123456789");
  });

  it("tidak memindai cuplikan konteks saat contactSources tak memuat snippet", () => {
    // Nomor di cuplikan konteks TAK boleh terbaca — di jalur riset, cuplikan
    // adalah isi artikel yang sering memuat nomor redaksi.
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["bio", "externalUrl"]);
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("memindai cuplikan konteks bila snippet diminta secara eksplisit", () => {
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["snippet"]);
    expect(hasil.extractedWhatsapp).toBe("628131111222");
  });

  it("skor intensi tetap memakai cuplikan konteks walau kontak tak dipindai", () => {
    // Klasifikasi bukan kontak — keduanya memang terpisah.
    const hasil = enrichLeadProfile(
      {
        ...PROFIL_SNIPPET_ONLY,
        contextSnippet: "Mau bangun rumah, berapa biayanya?",
      },
      ["bio", "externalUrl"]
    );
    expect(hasil.intentLabel).toBe("ASKING_INFO");
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("daftar sumber kosong menghasilkan tak ada kontak", () => {
    const hasil = enrichLeadProfile(PROFIL, []);
    expect(hasil.extractedWhatsapp).toBeNull();
    expect(hasil.extractedEmail).toBeNull();
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/leadProfileEnricher.test.ts`
Expected: FAIL — TypeScript complains about extra argument / `extractedWhatsapp` masih terbaca dari snippet.

- [ ] **Step 3: Implementasikan `contactSources`**

Di `backend/src/services/socialRadar/LeadProfileEnricher.ts`:

Tambah tipe baru di dekat `ExtractedContact`:

```ts
/**
 * Sumber teks yang boleh dipindai untuk mencari kontak.
 *
 * Pemisahan ini penting: pada jalur riset, cuplikan konteks = isi artikel.
 * Deskripsi berita sering memuat nomor redaksi atau customer service —
 * kalau ikut dipindai, satu kontak palsu dibuat dari nomor newsroom.
 */
export type ContactSource = "bio" | "snippet" | "externalUrl";
```

Ubah tanda tangan `enrichLeadProfile`:

```ts
export function enrichLeadProfile(
  raw: RawLeadProfile,
  contactSources: ContactSource[] = ["bio", "snippet", "externalUrl"]
): EnrichedLeadProfile {
  const sumberKontak: Array<string | null | undefined> = [];
  if (contactSources.includes("bio")) sumberKontak.push(raw.bioText);
  if (contactSources.includes("snippet")) sumberKontak.push(raw.contextSnippet);
  if (contactSources.includes("externalUrl")) sumberKontak.push(raw.externalUrl);

  const contact = extractContactInfo(sumberKontak);

  const intentResult = scoreLeadIntent(
    [raw.contextSnippet, raw.bioText].filter(Boolean).join(" ")
  );
  ...
}
```

Bagian sisanya (perhitungan `notes`, objek yang dikembalikan) **tak berubah**.

Tambahkan komentar di atas parameter:

```ts
  /**
   * Sumber kontak yang dipindai.
   *
   * Default = ketiga sumber (perilaku lama tak berubah). Jalur riset memakai
   * `["bio", "externalUrl"]` — cuplikan konteks tak pernah dipindai di sana.
   */
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/leadProfileEnricher.test.ts`
Expected: PASS — 6 test.

- [ ] **Step 5: Pastikan modul Social Radar tak berubah perilakunya**

Run: `cd backend && npx vitest run tests/socialResearch && npx tsc -p tsconfig.json --noEmit`
Expected: PASS. `radar.service.ts` memanggil `enrichLeadProfile(profile)` tanpa parameter kedua, jadi perilakunya tetap memakai ketiga sumber.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialRadar/LeadProfileEnricher.ts backend/tests/socialResearch/leadProfileEnricher.test.ts
git commit -m "feat(research): batasi sumber ekstraksi kontak pada jalur riset"
```

---

### Task 3: Perencana promotion (fungsi murni) — eligibilitas & normalisasi

**Files:**
- Create: `backend/src/services/socialResearch/leadBridge/plan.ts`
- Test: `backend/tests/socialResearch/leadBridge.plan.test.ts`

**Interfaces:**
- Consumes: Task 1 (`ResearchItem.sourceKind`), `normalizeIndonesianPhone` & `scoreLeadIntent` dari `@/services/socialRadar/LeadProfileEnricher`.
- Produces:
  ```ts
  /** Sumber riset yang boleh dipromosikan jadi prospek. */
  export type PromotableSourceKind = "MASTODON_TAG" | "RSS_FEED";

  /** Alasan sebuah item tidak dipromosikan. */
  export type SkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

  /** satu lead hasil pemetaan item riset. */
  export interface PlannedLead {
    /** Platform lead — dari `sourceKind` yang dinormalisasi. */
    platform: string;
    /** Username lead — dari author tanpa "@"/"#". */
    username: string;
    fullName: string | null;
    profileUrl: string | null;
    bioText: string | null;
    externalUrl: string | null;
    contextSnippet: string | null;
    /** Nomor WA kanonik (hasil `normalizeIndonesianPhone`). */
    whatsapp: string | null;
    email: string | null;
    intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
    intentScore: number;
    /** URL sumber item — dipakai untuk baris `notes` kontak. */
    sourceUrl: string;
  }

  /** Hasil perencana promotion. */
  export interface PromotePlan {
    leads: PlannedLead[];
    /** Item yang dilewati, beserta alasannya. */
    skipped: Array<{ url: string; reason: SkipReason; sourceKind: string }>;
    /** Jumlah item per alasan dilewati. */
    skipCounts: Record<SkipReason, number>;
  }

  export function normalizeLeadPlatform(sourceKind: string): string;
  export function normalizeLeadUsername(author: string): string;
  export function planPromotion(input: {
    items: ResearchItem[];
    keyword: string;
  }): PromotePlan;
  ```

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialResearch/leadBridge.plan.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  normalizeLeadPlatform,
  normalizeLeadUsername,
  planPromotion,
} from "@/services/socialResearch/leadBridge/plan";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Item riset dari Mastodon — sumber yang boleh dipromosikan. */
const MASTODON: ResearchItem = {
  url: "https://mastodon.social/@budi/1",
  title: "Bangun rumah 2 lantai",
  description: "Butuh estimasi biaya",
  author: "budi",
  imageUrl: null,
  publishedAt: new Date("2026-11-01T00:00:00Z"),
  relevance: 80,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG",
};

/** Item dari feed RSS dengan penulis bernama orang. */
const RSS: ResearchItem = {
  ...MASTODON,
  url: "https://contoh.id/artikel",
  author: "Siti Aminah",
  source: "Blog Konstruksi",
  sourceKind: "RSS_FEED",
};

describe("normalizeLeadPlatform", () => {
  it("memetakan MASTODON_TAG menjadi MASTODON", () => {
    expect(normalizeLeadPlatform("MASTODON_TAG")).toBe("MASTODON");
  });

  it("memetakan RSS_FEED menjadi RSS", () => {
    expect(normalizeLeadPlatform("RSS_FEED")).toBe("RSS");
  });

  it("memetakan TELEGRAM_CHANNEL menjadi TELEGRAM", () => {
    expect(normalizeLeadPlatform("TELEGRAM_CHANNEL")).toBe("TELEGRAM");
  });

  it("memetakan YOUTUBE_CHANNEL menjadi YOUTUBE", () => {
    expect(normalizeLeadPlatform("YOUTUBE_CHANNEL")).toBe("YOUTUBE");
  });

  it("memetakan BING_NEWS menjadi BING_NEWS", () => {
    expect(normalizeLeadPlatform("BING_NEWS")).toBe("BING_NEWS");
  });
});

describe("normalizeLeadUsername", () => {
  it("membuang tanda @ di depan", () => {
    expect(normalizeLeadUsername("@budi")).toBe("budi");
  });

  it("membuang tanda # di depan", () => {
    expect(normalizeLeadUsername("#bangunrumah")).toBe("bangunrumah");
  });

  it("memangkas spasi", () => {
    expect(normalizeLeadUsername("  budi  ")).toBe("budi");
  });
});

describe("planPromotion", () => {
  it("mempromosikan item Mastodon", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0]).toMatchObject({
      platform: "MASTODON",
      username: "budi",
      whatsapp: null,
    });
  });

  it("mempromosikan item RSS yang penulisnya ada", () => {
    const plan = planPromotion({ items: [RSS], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0].username).toBe("Siti Aminah");
  });

  it("melewati item tanpa penulis dan melaporkannya", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
    expect(plan.skipped[0].reason).toBe("NO_AUTHOR");
  });

  it("melewati item dari channel Telegram", () => {
    // author-nya nama channel — sama untuk semua item — bukan orang.
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "TELEGRAM_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari channel YouTube", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "YOUTUBE_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari Bing News", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "BING_NEWS", author: "Antara" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati RSS tanpa creator", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
  });

  it("menggabungkan item duplikat dari sumber sama jadi satu lead", () => {
    const plan = planPromotion({
      items: [MASTODON, { ...MASTODON, url: "https://mastodon.social/@budi/2" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(1);
  });

  it("menyimpan cuplikan konteks sebagai bahan sapaan", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads[0].contextSnippet).toBeTruthy();
  });

  it("normalisasi nomor telepon dari contactText ke format kanonik", () => {
    const plan = planPromotion({
      items: [
        {
          ...MASTODON,
          contactText: "WA +62 812-3456-7890",
        },
      ],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBe("628123456789");
  });

  it("tidak memindai isi artikel untuk mencari kontak", () => {
    // Nomor di deskripsi artikel milik redaksi, bukan penulis prospek.
    const plan = planPromotion({
      items: [{ ...MASTODON, description: "Hubungi redaksi 0812-9999-0000" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBeNull();
  });

  it("menghasilkan rencana kosong bila tak ada item", () => {
    const plan = planPromotion({ items: [], keyword: "bangun" });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipped).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.plan.test.ts`
Expected: FAIL — "Cannot find module '@/services/socialResearch/leadBridge/plan'".

- [ ] **Step 3: Implementasikan `backend/src/services/socialResearch/leadBridge/plan.ts`**

Fungsi murni tanpa I/O — seluruh aturan eligibilitas & normalisasi diuji tanpa database.

```ts
/**
 * Perencana promotion hasil riset menjadi prospek.
 *
 * Semua fungsi di berkas ini **murni** (tanpa I/O): ia menerima item
 * riset dan menghasilkan rencana lead + laporan item yang dilewati.
 * Dengan begitu aturan "sumber mana yang boleh dipromosikan" bisa diuji
 * tanpa database dan tanpa jaringan.
 *
 * Aturan eligibilitas:
 * - `MASTODON_TAG` — `author` = akun orang. Dipromosikan.
 * - `RSS_FEED` — `author` = penulis artikel. Dipromosikan bila ada.
 * - `BING_NEWS`, `TELEGRAM_CHANNEL`, `YOUTUBE_CHANNEL` — `author` = newsroom
 *   atau nama channel, bukan orang. Tak dipromosikan.
 */

import {
  extractContactInfo,
  scoreLeadIntent,
} from "@/services/socialRadar/LeadProfileEnricher";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Sumber riset yang boleh dipromosikan jadi prospek. */
export type PromotableSourceKind = "MASTODON_TAG" | "RSS_FEED";

/** Alasan sebuah item tidak dipromosikan. */
export type SkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

/** Pemetaan `sourceKind` ke nilai `platform` untuk lead. */
const PLATFORM_BY_SOURCE: Record<string, string> = {
  MASTODON_TAG: "MASTODON",
  RSS_FEED: "RSS",
  TELEGRAM_CHANNEL: "TELEGRAM",
  YOUTUBE_CHANNEL: "YOUTUBE",
  BING_NEWS: "BING_NEWS",
};

/**
 * Memetakan `sourceKind` ke nilai `platform` untuk lead.
 *
 * Nilai `platform` TAK boleh memakai `ResearchItem.source` — itu label
 * tampilan (mis. "#bangunrumah" atau URL feed) yang berbeda-beda per
 * sumber, sehingga dedup `@@unique([platform, username])` tak pernah
 * terjadi lintas sumber.
 */
export function normalizeLeadPlatform(sourceKind: string): string {
  return PLATFORM_BY_SOURCE[sourceKind] ?? sourceKind;
}

/**
 * Membersihkan nama penulis menjadi username lead.
 *
 * Tanda "@" (akun) dan "#" (tag) dibuang; spasi dipangkas.
 */
export function normalizeLeadUsername(author: string): string {
  return author.trim().replace(/^[@#]+/, "").trim();
}
```

Lanjutkan dengan tipe-tipe yang tercantum di blok **Interfaces**, lalu fungsi `planPromotion`:

1. Siapkan `leads: PlannedLead[]` dan `skipped: Array<{url, reason, sourceKind}>`.
2. Untuk tiap item:
   - bila `sourceKind` bukan `MASTODON_TAG` maupun `RSS_FEED` → catat `skipped` dengan reason `NOT_PROMOTABLE`, lanjut.
   - bila `author` null/kosong → catat `skipped` dengan reason `NO_AUTHOR`, lanjut.
   - `username = normalizeLeadUsername(author)`. Bila hasilnya kosong → `NO_AUTHOR`.
   - `platform = normalizeLeadPlatform(sourceKind)`.
   - Ambil kontak dengan `extractContactInfo([item.contactText ?? null])` — **hanya** dari kontak yang dipublikasikan penulis, bukan dari isi artikel.
   - Normalisasi nomor hasil ekstraksi memakai `normalizeIndonesianPhone`.
   - Skor intensi memakai `scoreLeadIntent([item.title, item.description].join(" "))`.
   - `bioText` = null, `externalUrl` = null, `profileUrl` = null — jalur riset tak punya data profil selain isi artikel.
   - `contextSnippet` = `${item.title} — ${item.description ?? ""}`.trim() (dipakai sebagai bahan sapaan, bukan sumber kontak).
   - `fullName` = null.
   - Tambahkan lead ke daftar **bila** belum ada lead dengan `(platform, username)` yang sama. Bila sudah ada, **biarkan yang pertama** (item pertama paling relevan) dan jangan duplikat.
3. `skipCounts` = hitungan per reason (semua reason selalu punya entri, nilai 0 bila tak terjadi).
4. Kembalikan `{ leads, skipped, skipCounts }`.

> **Keputusan tegas — sumber kontak pada jalur riset.**
>
> Kontak hanya diambil dari field `contactText` yang memang diisi fetcher
> sebagai kontak **penulis**. Field ini opsional pada `ResearchItem`:
>
> ```ts
> /** Kontak yang dipublikasikan penulis (bukan isi artikel). */
> contactText?: string | null;
> ```
>
> - `mastodon.ts` mengisinya dari `status.account.fields` — Mastodon
>   menyimpan kontak profil sebagai pasangan `{name, value}`; ambil nilai
>   dari field yang namanya mengandung "kontak", "contact", "wa",
>   "whatsapp", atau "email". **Perlu dicek** bentuk persis respons API
>   Mastodon sebelum menulis parser-nya.
> - `rssFeed.ts` membiarkannya kosong — `entry.creator` biasanya nama
>   penulis, bukan kontak.
> - Fetcher lain membiarkannya kosong.
>
> `description` dan `contextSnippet` artikel **tidak pernah** jadi sumber
> ekstraksi kontak — di jalur riset keduanya isi artikel, dan nomor di
> dalamnya sering milik redaksi.
>
> Konsekuensi: item tanpa kontak **tetap dipromosikan** sebagai prospek
> (identitas + intensi sudah cukup untuk masuk daftar prospek), sehingga
> alasan `NO_CONTACT` tak dipakai dan sengaja tak ada di tipe.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialResearch/leadBridge.plan.test.ts`
Expected: PASS — seluruh test perencana lulus.

> **Review Focus 1, 4, dan 5 dipin di sini:** test "melewati item tanpa penulis dan melaporkannya" (focus 1), test "normalisasi nomor telepon ke format kanonik" (focus 4 — normalisasi), dan test "melewati item dari channel Telegram" + "melewati item dari channel YouTube" (focus 5).

- [ ] **Step 5: Jalankan test riset lengkap & typecheck**

Run: `cd backend && npx vitest run tests/socialResearch && npx tsc -p tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialResearch/leadBridge/plan.ts backend/tests/socialResearch/leadBridge.plan.test.ts backend/src/services/socialResearch/types.ts backend/src/services/socialResearch/fetchers/mastodon.ts
git commit -m "feat(research): perencana promotion hasil riset jadi prospek"
```

<!-- APPEND-HERE -->
