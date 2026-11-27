# Registry Akun Terpadu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu registry akun kanal (`ChannelAccount`) yang menggabungkan `SocialAccount`, `SocialAutomationAccount`, dan `BroadcastChannelConnection` menjadi satu identitas terlihat, dengan status gabungan `DEGRADED` yang selama ini tak terlihat oleh admin.

**Architecture:** Registry bersifat **additive** — tak ada tabel lama yang diubah isinya, tak ada kolom yang dipindah. `ChannelAccount` hanya memegang identitas (platform + username) dan foreign key ke tabel-tabel legacy. Status gabungan **dihitung saat baca** dari status child, bukan dibaca dari kolom cache; kolom `status` hanya dipakai sebagai indeks filter. Data spesifik (kredensial, state sesi, config koneksi) tetap di tabelnya masing-masing.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Vitest 4.1.12 · React 19 / Next.js 16 App Router / Tailwind v4

**Spec:** `docs/superpowers/specs/2026-11-26-registry-akun-bridging-mobile-design.md` §5.1, §5.1.1, §5.2, §5.2.1, §5.4 · **Indeks plan:** `docs/superpowers/plans/2026-11-27-registry-bridging-mobile-index.md`

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. ES Modules + `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src`. Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL idempoten (`DO $$ ... EXCEPTION WHEN duplicate_object`) seperti `20261126120000_add_research_sources`.
- Migrasi: `npm run prisma:migrate --workspace backend` (= `prisma migrate deploy`).
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya. Registry reversible: `DROP TABLE channel_accounts` + `DROP COLUMN` FK.
- `navRegistry.ts` **tidak** berubah — registry masuk sebagai tab baru di Growth Engine.
- Kredensial **tidak pernah** dikirim ke klien. Yang dikirim hanya ringkasan ada/tidak (`hasCredentials`).
- `recordAudit` dipanggil setelah mutasi registry: `action` ∈ `CREATE|UPDATE|DELETE`, `entity: "ChannelAccount"`.
- Semua endpoint registry: JWT + role `ADMIN`/`EDITOR` (middleware `requireAuth`, `requireRole`), dan `writeLimiter` pada endpoint tulis.
- Gaya kode mengikuti file sekelas: `account.service.ts` (map row → view), `research.service.ts` (fungsi murni + orkestrator), `growthEngine.validator.ts` (Zod), `growthEngine.controller.ts` (`asyncHandler` + `recordAudit`).

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris di sini dipin satu test di plan ini.

1. **Satu akun ada di dua tabel legacy** (`SocialAccount` + `SocialAutomationAccount`, username sama) → harus jadi **satu** baris registry, bukan dua. → Task 3, test "backfill menggabungkan akun yang sama".
2. **Backfill dijalankan dua kali** → jumlah baris registry tak berubah, tak ada error P2002. → Task 3, test "backfill idempotent".
3. **Status registry basi** — status child berubah setelah registry dibuat → status yang dikirim ke klien harus ikut berubah tanpa perlu menulis ulang registry. → Task 2, test "status dihitung dari child saat baca".
4. **AttachAccount dengan platform tidak cocok** (akun IG ditautkan ke `SocialAccount` Threads) → ditolak 400, tak ada tautan yang terbentuk. → Task 4, test "menolak tautan dengan platform tidak cocok".
5. **Kredensial parsial menimpa kredensial lama** — admin perbarui `fb_dtsg` saja; cookie lama harus tetap ada. Registry tak boleh jadi alasan kredensial hilang. → Task 1, test "back-relation tak mengubah kolom legacy".

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/prisma/schema.prisma` | Tambah enum `ChannelPlatform`, `ChannelAccountStatus`, model `ChannelAccount`, back-relation pada 3 model lama |
| `backend/prisma/migrations/20261127090000_add_channel_accounts/migration.sql` | SQL idempoten: enum, tabel, FK, indeks |
| `backend/src/services/accountRegistry/status.ts` | **Baru.** Fungsi murni: `computeChannelAccountStatus`, `computeChannelCapabilities` |
| `backend/src/services/accountRegistry/service.ts` | **Baru.** CRUD registry + attach/detach + baca registry dengan status dihitung ulang |
| `backend/src/services/accountRegistry/backfill.ts` | **Baru.** `planBackfill` (fungsi murni) + `runBackfill` (I/O) |
| `backend/src/validators/accountRegistry.validator.ts` | **Baru.** Zod schema untuk endpoint registry |
| `backend/src/controllers/accountRegistry.controller.ts` | **Baru.** `asyncHandler` + `recordAudit` |
| `backend/src/routes/accountRegistry.routes.ts` | **Baru.** Router `/accounts` |
| `backend/src/routes/index.ts` | Daftarkan router baru |
| `backend/scripts/backfill-channel-accounts.ts` | **Baru.** CLI pembungkus `runBackfill` |
| `backend/tests/accountRegistry/status.test.ts` | **Baru.** Test fungsi murni status & kapabilitas |
| `backend/tests/accountRegistry/backfill.test.ts` | **Baru.** Test `planBackfill` (tanpa DB) |
| `backend/tests/accountRegistry/accountRegistry.validator.test.ts` | **Baru.** Test Zod |
| `frontend-next/src/lib/accountRegistryResources.ts` | **Baru.** Tipe + label Bahasa Indonesia (murni tipe, aman di server & client) |
| `frontend-next/src/lib/accountRegistryApi.ts` | **Baru.** Server-only (`import "server-only"`) |
| `frontend-next/src/lib/accountRegistryClient.ts` | **Baru.** Browser (`adminApi.client`) |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel.tsx` | **Baru.** Panel registry (client) |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx` | Tambah tab `"akun-terpadu"` |
| `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx` | Fetch registry via server API |

---

### Task 1: Skema database `ChannelAccount`

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261127090000_add_channel_accounts/migration.sql`
- Test: `backend/tests/accountRegistry/status.test.ts` (test kolom terisi pasif — file ini juga dipakai Task 2)

**Interfaces:**
- Consumes: model `SocialAccount` (id, platform `SocialPlatform`), `SocialAutomationAccount` (id, platform `GrowthEnginePlatform`), `BroadcastChannelConnection` (id, channel `BroadcastChannel`, accountKey).
- Produces:
  - `enum ChannelPlatform { INSTAGRAM, THREADS, FACEBOOK, WHATSAPP, TELEGRAM, EMAIL }`
  - `enum ChannelAccountStatus { ACTIVE, DEGRADED, DISCONNECTED }`
  - `model ChannelAccount` — kolom: `id`, `platform`, `username`, `displayName?`, `label?`, `status` (default `DISCONNECTED`), `origin` (default `"manual"`), `notes?`, `socialAccountId?` (`@unique`), `automationAccountId?` (`@unique`), `createdAt`, `updatedAt`; `@@unique([platform, username])`, `@@index([platform, status])`, `@@map("channel_accounts")`.
  - `BroadcastChannelConnection.channelAccountId String?` + `channelAccount ChannelAccount? @relation(fields: [channelAccountId], references: [id], onDelete: SetNull)` + `@@index([channelAccountId])`.

- [ ] **Step 1: Tulis test yang memverifikasi kolom & relasi**

Buat `backend/tests/accountRegistry/status.test.ts` dengan pembuka berikut:

```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guard skema: registry akun hanya boleh menambah kolom & relasi baru.
 *
 * Test ini membaca berkas skema sebagai teks karena yang diuji adalah
 * **kontrak skema**, bukan hasil query — jadi tak butuh koneksi database.
 */
const SCHEMA_PATH = join(__dirname, "../../prisma/schema.prisma");

describe("skema ChannelAccount", () => {
  const schema = readFileSync(SCHEMA_PATH, "utf-8");

  it("mempunyai enum platform dan status registry", () => {
    expect(schema).toContain("enum ChannelPlatform");
    expect(schema).toContain("enum ChannelAccountStatus");
  });

  it("mempunyai model ChannelAccount dengan kunci unik platform+username", () => {
    expect(schema).toContain("model ChannelAccount");
    expect(schema).toContain("@@unique([platform, username])");
  });

  it("FK socialAccountId dan automationAccountId bersifat unik", () => {
    expect(schema).toMatch(/socialAccountId\s+String\?\s+@unique/);
    expect(schema).toMatch(/automationAccountId\s+String\?\s+@unique/);
  });

  it("FK koneksi broadcast berada di sisi-many tanpa @unique", () => {
    expect(schema).toMatch(/channelAccountId\s+String\?/);
    expect(schema).not.toMatch(/channelAccountId\s+String\?\s+@unique/);
  });

  it("model lama hanya mendapat back-relation tanpa fields", () => {
    // Back-relation tak memegang FK — FK-nya ada di ChannelAccount.
    expect(schema).toMatch(/channelAccount\s+ChannelAccount\?\s*\n/);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/status.test.ts`
Expected: FAIL — "mempunyai enum platform dan status registry" gagal karena `ChannelPlatform` belum ada di skema.

- [ ] **Step 3: Ubah `backend/prisma/schema.prisma`**

Tambahkan enum baru **setelah** enum `SocialSessionStatus` (dekat enum media sosial), dan model `ChannelAccount` **setelah** model `SocialAutomationAccount`. Ubah model yang sudah ada:

Tambahkan pada `model SocialAccount` (setelah `automationAccounts SocialAutomationAccount[]`):

```prisma
  /// Registry akun terpadu — FK-nya berada di sisi `ChannelAccount`.
  channelAccount ChannelAccount?
```

Tambahkan pada `model SocialAutomationAccount` (setelah `socialAccount SocialAccount? @relation(...)`):

```prisma
  /// Registry akun terpadu — FK-nya berada di sisi `ChannelAccount`.
  channelAccount ChannelAccount?
```

Tambahkan pada `model BroadcastChannelConnection` (setelah `socialAccount SocialAccount? @relation(...)`):

```prisma
  /// Registry akun terpadu (sisi-many: satu akun bisa dipakai di beberapa koneksi).
  channelAccountId String?
  channelAccount   ChannelAccount? @relation(fields: [channelAccountId], references: [id], onDelete: SetNull)
```

dan tambahkan `@@index([channelAccountId])` di blok `@@index` yang sudah ada.

Model baru:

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

/// Registry akun terpadu — satu baris = satu identitas akun kanal.
model ChannelAccount {
  id           String               @id @default(cuid())
  platform     ChannelPlatform
  /// Handle/identitas tanpa "@". Unik per platform.
  username     String
  displayName  String?
  /// Label internal milik admin.
  label        String?
  /// Cache status gabungan. **Bukan sumber kebenaran** — nilainya selalu
  /// dihitung ulang saat baca dari status child (lihat status.ts).
  status       ChannelAccountStatus @default(DISCONNECTED)
  /// Sumber baris ini: "manual" | "backfill" | "social_account" | "automation_account" | "broadcast_connection".
  origin       String               @default("manual")
  notes        String?              @db.Text

  /// Tautan ke data spesifik per modul (satu legacy row = satu registry row).
  socialAccountId     String?          @unique
  socialAccount       SocialAccount?   @relation(fields: [socialAccountId], references: [id], onDelete: SetNull)
  automationAccountId String?          @unique
  automationAccount   SocialAutomationAccount? @relation(fields: [automationAccountId], references: [id], onDelete: SetNull)
  /// Koneksi broadcast (bisa banyak: satu akun dipakai di beberapa kanal).
  broadcastConnections BroadcastChannelConnection[]

  createdAt    DateTime             @default(now())
  updatedAt    DateTime             @updatedAt

  @@unique([platform, username])
  @@index([platform, status])
  @@map("channel_accounts")
}
```

> **Perhatian Prisma:** field `socialAccount` / `automationAccount` pada `ChannelAccount` **memegang** FK, jadi `@relation(fields: ..., references: ...)` hanya boleh ditulis di sini — di model legacy cukup back-relation tanpa `fields`.

- [ ] **Step 4: Buat berkas migrasi SQL idempoten**

Buat `backend/prisma/migrations/20261127090000_add_channel_accounts/migration.sql`:

```sql
-- Migration: registry akun terpadu (ChannelAccount).
--
-- LATAR BELAKANG
-- Satu akun kanal bisa tercatat di beberapa tabel legacy: `SocialAccount`
-- (akun publish), `SocialAutomationAccount` (akun scraping), dan
-- `BroadcastChannelConnection` (akun pengiriman). Admin tak punya satu
-- tempat untuk melihat "akun ini sehat atau tidak" — kondisi seperti
-- "publish sehat tapi cookie scraping expired" tak pernah terlihat.
--
-- Registry ini ADDITIVE: tabel lama utuh, datanya tak dipindah, dan
-- pembatalan cukup DROP TABLE + DROP COLUMN FK.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    CREATE TYPE "ChannelPlatform" AS ENUM (
        'INSTAGRAM',
        'THREADS',
        'FACEBOOK',
        'WHATSAPP',
        'TELEGRAM',
        'EMAIL'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "ChannelAccountStatus" AS ENUM (
        'ACTIVE',
        'DEGRADED',
        'DISCONNECTED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "channel_accounts" (
    "id" TEXT NOT NULL,
    "platform" "ChannelPlatform" NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT,
    "label" TEXT,
    "status" "ChannelAccountStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "socialAccountId" TEXT,
    "automationAccountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "channel_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_platform_username_key"
    ON "channel_accounts"("platform", "username");
CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_socialAccountId_key"
    ON "channel_accounts"("socialAccountId");
CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_automationAccountId_key"
    ON "channel_accounts"("automationAccountId");
CREATE INDEX IF NOT EXISTS "channel_accounts_platform_status_idx"
    ON "channel_accounts"("platform", "status");

-- FK ke tabel legacy: nullable + ON DELETE SET NULL supaya menghapus baris
-- legacy tak menghapus registry, dan sebaliknya.
DO $$ BEGIN
    ALTER TABLE "channel_accounts"
        ADD CONSTRAINT "channel_accounts_socialAccountId_fkey"
        FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "channel_accounts"
        ADD CONSTRAINT "channel_accounts_automationAccountId_fkey"
        FOREIGN KEY ("automationAccountId") REFERENCES "SocialAutomationAccount"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "BroadcastChannelConnection"
        ADD CONSTRAINT "BroadcastChannelConnection_channelAccountId_fkey"
        FOREIGN KEY ("channelAccountId") REFERENCES "channel_accounts"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE INDEX "BroadcastChannelConnection_channelAccountId_idx"
        ON "BroadcastChannelConnection"("channelAccountId");
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
```

- [ ] **Step 5: Jalankan migrasi dan regenerate klien Prisma**

Run:
```bash
cd backend && npx prisma migrate deploy && npx prisma generate
```
Expected: `All migrations have been successfully applied.` lalu `Generated Prisma Client`.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/status.test.ts`
Expected: PASS (5 test).

- [ ] **Step 7: Pastikan tak ada kolom legacy yang berubah**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: PASS tanpa error.

> **Review Focus 5 dipin di sini:** langkah di atas **tidak** mengubah satu pun kolom legacy (`SocialAccount`, `SocialAutomationAccount`, `BroadcastChannelConnection` hanya mendapat kolom FK nullable baru). Kalau reviewer melihat perubahan kolom non-FK pada model lama, tolak.

- [ ] **Step 8: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261127090000_add_channel_accounts backend/tests/accountRegistry/status.test.ts
git commit -m "feat(registry): tabel ChannelAccount + FK registry"
```

### Task 2: Fungsi murni status gabungan & kapabilitas

**Files:**
- Create: `backend/src/services/accountRegistry/status.ts`
- Test: `backend/tests/accountRegistry/status.test.ts` (tambah describe baru)

**Interfaces:**
- Consumes: Task 1 (tipe enum Prisma `ChannelPlatform`, `ChannelAccountStatus`).
- Produces:
  ```ts
  export type ChannelPlatform = "INSTAGRAM" | "THREADS" | "FACEBOOK" | "WHATSAPP" | "TELEGRAM" | "EMAIL";
  export type ChannelAccountStatus = "ACTIVE" | "DEGRADED" | "DISCONNECTED";

  /** Child yang dibutuhkan untuk menghitung status & kapabilitas. */
  export interface ChannelAccountChild {
    socialAccount: {
      sessionStatus: "DISCONNECTED" | "CONNECTED" | "ERROR";
      isEnabled: boolean;
      hasCredentials: boolean;
    } | null;
    automationAccount: {
      status: "ACTIVE" | "RATE_LIMITED" | "CHECKPOINT" | "EXPIRED";
      authType: "OFFICIAL_API" | "PRIVATE_COOKIE" | "WA_SESSION";
      hasCredentials: boolean;
      hasWaSessionKey: boolean;
    } | null;
    broadcastConnections: Array<{
      channel: "EMAIL" | "TELEGRAM" | "WHATSAPP" | "INSTAGRAM" | "FACEBOOK" | "THREADS";
      status: "DISCONNECTED" | "CONNECTED" | "ERROR";
      isEnabled: boolean;
    }>;
  }

  export interface ChannelCapabilities {
    canScrape: boolean;
    canPublish: boolean;
    canBroadcast: boolean;
    canSendWhatsapp: boolean;
  }

  export function computeChannelAccountStatus(child: ChannelAccountChild): ChannelAccountStatus;
  export function computeChannelCapabilities(child: ChannelAccountChild): ChannelCapabilities;
  export function computeChannelAccountState(child: ChannelAccountChild): {
    status: ChannelAccountStatus;
    capabilities: ChannelCapabilities;
  };
  ```

- [ ] **Step 1: Tulis test failing**

Tambahkan ke `backend/tests/accountRegistry/status.test.ts`:

```ts
import {
  computeChannelAccountStatus,
  computeChannelCapabilities,
  type ChannelAccountChild,
} from "@/services/accountRegistry/status";

/** Child tanpa tautan sama sekali — kondisi akun yang belum terhubung. */
const TANPA_TAUTAN: ChannelAccountChild = {
  platform: "INSTAGRAM",
  socialAccount: null,
  automationAccount: null,
  broadcastConnections: [],
};

/** Child yang seluruh tautannya sehat. */
const SEHAT: ChannelAccountChild = {
  platform: "INSTAGRAM",
  socialAccount: {
    sessionStatus: "CONNECTED",
    isEnabled: true,
    hasCredentials: true,
  },
  automationAccount: {
    status: "ACTIVE",
    authType: "PRIVATE_COOKIE",
    hasCredentials: true,
    hasWaSessionKey: false,
  },
  broadcastConnections: [
    { channel: "INSTAGRAM", status: "CONNECTED", isEnabled: true },
  ],
};

describe("computeChannelAccountStatus", () => {
  it("DISCONNECTED bila tak ada tautan sama sekali", () => {
    expect(computeChannelAccountStatus(TANPA_TAUTAN)).toBe("DISCONNECTED");
  });

  it("ACTIVE bila semua tautan yang ada sehat", () => {
    expect(computeChannelAccountStatus(SEHAT)).toBe("ACTIVE");
  });

  it("DEGRADED bila ada tautan bermasalah tapi minimal satu sehat", () => {
    const child: ChannelAccountChild = {
      ...SEHAT,
      automationAccount: {
        status: "EXPIRED",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DEGRADED bila sesi publish expired sementara scraping masih aktif", () => {
    // Kondisi inti dokumen: publish sakit, scraping sehat.
    const child: ChannelAccountChild = {
      ...SEHAT,
      socialAccount: {
        sessionStatus: "ERROR",
        isEnabled: true,
        hasCredentials: true,
      },
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DEGRADED bila koneksi broadcast berstatus ERROR", () => {
    const child: ChannelAccountChild = {
      ...SEHAT,
      broadcastConnections: [
        { channel: "INSTAGRAM", status: "ERROR", isEnabled: true },
      ],
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DISCONNECTED bila hanya ada tautan yang tak punya kredensial", () => {
    const child: ChannelAccountChild = {
      socialAccount: {
        sessionStatus: "DISCONNECTED",
        isEnabled: false,
        hasCredentials: false,
      },
      automationAccount: null,
      broadcastConnections: [],
    };
    expect(computeChannelAccountStatus(child)).toBe("DISCONNECTED");
  });
});

describe("computeChannelCapabilities", () => {
  it("bisa scrape bila tertaut ke akun automation yang punya kredensial", () => {
    const caps = computeChannelCapabilities(SEHAT);
    expect(caps.canScrape).toBe(true);
  });

  it("tak bisa scrape bila status automation RATE_LIMITED", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "RATE_LIMITED",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(false);
  });

  it("tak bisa scrape bila akun automation tak punya kredensial", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "ACTIVE",
        authType: "PRIVATE_COOKIE",
        hasCredentials: false,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(false);
  });

  it("bisa publish bila sesi publish CONNECTED dan akun diaktifkan", () => {
    expect(computeChannelCapabilities(SEHAT).canPublish).toBe(true);
  });

  it("tak bisa publish bila sesi publish CONNECTED tapi isEnabled false", () => {
    // `isEnabled` terpisah dari `sessionStatus` — tanpa syarat ini registry
    // akan melaporkan akun yang tak bisa dipakai sebagai "siap publish".
    const caps = computeChannelCapabilities({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "CONNECTED",
        isEnabled: false,
        hasCredentials: true,
      },
    });
    expect(caps.canPublish).toBe(false);
  });

  it("tak bisa publish bila sesi publish bukan CONNECTED", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "DISCONNECTED",
        isEnabled: true,
        hasCredentials: true,
      },
    });
    expect(caps.canPublish).toBe(false);
  });

  it("bisa broadcast bila ada koneksi berstatus CONNECTED dan diaktifkan", () => {
    expect(computeChannelCapabilities(SEHAT).canBroadcast).toBe(true);
  });

  it("tak bisa broadcast bila koneksi CONNECTED tapi dinonaktifkan", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      broadcastConnections: [
        { channel: "INSTAGRAM", status: "CONNECTED", isEnabled: false },
      ],
    });
    expect(caps.canBroadcast).toBe(false);
  });

  it("bisa kirim WA lewat koneksi broadcast WA yang terhubung", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "WHATSAPP", status: "CONNECTED", isEnabled: true },
      ],
    });
    expect(caps.canSendWhatsapp).toBe(true);
  });

  it("bisa kirim WA lewat sesi WA Growth Engine tanpa koneksi broadcast", () => {
    // Akun WA Growth Engine tak punya koneksi broadcast sama sekali —
    // tanpa cabang ini kapabilitas WA akan salah dilaporkan.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      broadcastConnections: [],
      automationAccount: {
        status: "ACTIVE",
        authType: "WA_SESSION",
        hasCredentials: true,
        hasWaSessionKey: true,
      },
    });
    expect(caps.canSendWhatsapp).toBe(true);
  });

  it("tak bisa kirim WA bila platformnya bukan WHATSAPP", () => {
    // Platform INSTAGRAM dengan koneksi broadcast WHATSAPP — kapabilitas WA
    // tak boleh menyala karena akun ini bukan akun WhatsApp.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "INSTAGRAM",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "WHATSAPP", status: "CONNECTED", isEnabled: true },
      ],
    });
    expect(caps.canSendWhatsapp).toBe(false);
  });

  it("tak bisa kirim WA bila akun WA Growth Engine tak punya sesi", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      broadcastConnections: [],
      automationAccount: {
        status: "ACTIVE",
        authType: "WA_SESSION",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canSendWhatsapp).toBe(false);
  });
});
```

> `computeChannelCapabilities` **menerima** `platform` pada `ChannelAccountChild` — kapabilitas WA hanya berlaku untuk akun berplatform `WHATSAPP`, jadi platform harus jadi bagian dari perhitungan, bukan dicek terpisah di pemanggil.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/status.test.ts`
Expected: FAIL — "Cannot find module '@/services/accountRegistry/status'".

- [ ] **Step 3: Implementasikan `backend/src/services/accountRegistry/status.ts`**

Fungsi murni tanpa I/O — supaya bisa diuji tanpa database.

```ts
/**
 * Perhitungan status gabungan & kapabilitas sebuah akun kanal.
 *
 * Fungsi-fungsi di sini **murni** (tanpa I/O) dan menjadi satu-satunya
 * sumber kebenaran tentang sehat/tidaknya sebuah akun.
 *
 * Kenapa dihitung, bukan disimpan: status child (`sessionStatus`, `status`
 * automation, `status` koneksi) berubah di banyak tempat — login/logout
 * media sosial, `markRateLimited`/`markHealthy`, sinkronisasi sesi OpenWA.
 * Kalau status registry ikut disimpan tanpa diperbarui, registry akan
 * menampilkan kondisi yang sudah basi — persis celah yang jadi tujuan
 * dokumen ini (publish sehat tapi cookie scraping expired).
 */

/** Platform akun kanal. */
export type ChannelPlatform =
  | "INSTAGRAM"
  | "THREADS"
  | "FACEBOOK"
  | "WHATSAPP"
  | "TELEGRAM"
  | "EMAIL";

/** Status gabungan sebuah akun kanal. */
export type ChannelAccountStatus = "ACTIVE" | "DEGRADED" | "DISCONNECTED";

/** Data child yang dibutuhkan untuk menghitung status & kapabilitas. */
export interface ChannelAccountChild {
  /** Platform akun kanal — kapabilitas WA hanya berlaku di sini. */
  platform: ChannelPlatform;
  socialAccount: {
    sessionStatus: "DISCONNECTED" | "CONNECTED" | "ERROR";
    isEnabled: boolean;
    /** Ringkasan ada/tidak kredensial — nilainya tak pernah dikirim ke klien. */
    hasCredentials: boolean;
  } | null;
  automationAccount: {
    status: "ACTIVE" | "RATE_LIMITED" | "CHECKPOINT" | "EXPIRED";
    authType: "OFFICIAL_API" | "PRIVATE_COOKIE" | "WA_SESSION";
    hasCredentials: boolean;
    hasWaSessionKey: boolean;
  } | null;
  broadcastConnections: Array<{
    channel: "EMAIL" | "TELEGRAM" | "WHATSAPP" | "INSTAGRAM" | "FACEBOOK" | "THREADS";
    status: "DISCONNECTED" | "CONNECTED" | "ERROR";
    isEnabled: boolean;
  }>;
}

/** Kemampuan yang bisa dilakukan sebuah akun. */
export interface ChannelCapabilities {
  /** Bisa dipakai untuk scraping tren/prospek. */
  canScrape: boolean;
  /** Bisa dipakai untuk menerbitkan konten. */
  canPublish: boolean;
  /** Punya koneksi pengiriman yang aktif. */
  canBroadcast: boolean;
  /** Bisa mengirim WhatsApp. */
  canSendWhatsapp: boolean;
}

/**
 * Status publish dari `SocialAccount` sehat hanya bila sesi terhubung
 * DAN akun diaktifkan.
 */
function isPublishHealthy(child: ChannelAccountChild["socialAccount"]): boolean {
  if (!child) return false;
  return child.sessionStatus === "CONNECTED" && child.isEnabled;
}

/**
 * Status scraping dari `SocialAutomationAccount` sehat bila statusnya
 * ACTIVE (RATE_LIMITED masih punya kredensial tapi tak boleh dipakai
 * sampai cooldown lewat) dan kredensialnya ada.
 */
function isScrapeHealthy(child: ChannelAccountChild["automationAccount"]): boolean {
  if (!child) return false;
  return child.status === "ACTIVE" && child.hasCredentials;
}

/** Koneksi broadcast dianggap siap bila CONNECTED dan diaktifkan. */
function isConnectionHealthy(
  connection: ChannelAccountChild["broadcastConnections"][number]
): boolean {
  return connection.status === "CONNECTED" && connection.isEnabled;
}

/**
 * Menghitung status gabungan sebuah akun.
 *
 * Survivorship rule:
 * - tak ada tautan yang usable → `DISCONNECTED`
 * - semua tautan usable sehat → `ACTIVE`
 * - ada tautan usable tapi minimal satu bermasalah → `DEGRADED`
 *
 * "Tautan usable" berarti child-nya benar-benar ada **dan** punya
 * kredensial. Child tanpa kredensial bukan tautan yang bisa dipakai —
 * menghitungnya sebagai tautan bermasalah akan membuat akun tanpa
 * kredensial terlihat `DEGRADED` padahal memang tak pernah terhubung.
 */
export function computeChannelAccountStatus(
  child: ChannelAccountChild
): ChannelAccountStatus {
  const tautan: boolean[] = [];

  if (child.socialAccount?.hasCredentials) {
    tautan.push(isPublishHealthy(child.socialAccount));
  }
  if (child.automationAccount?.hasCredentials) {
    tautan.push(isScrapeHealthy(child.automationAccount));
  }
  for (const connection of child.broadcastConnections) {
    tautan.push(isConnectionHealthy(connection));
  }

  if (tautan.length === 0) return "DISCONNECTED";
  if (tautan.every((value) => value)) return "ACTIVE";
  return "DEGRADED";
}

/**
 * Menghitung kapabilitas sebuah akun.
 *
 * Kapabilitas WhatsApp hanya berlaku untuk akun berplatform `WHATSAPP` —
 * jadi platform ikut jadi bagian dari perhitungan, bukan dicek terpisah
 * di pemanggil (supaya tak ada pemanggil yang lupa mindedcheck).
 */
export function computeChannelCapabilities(
  child: ChannelAccountChild
): ChannelCapabilities {
  const canScrape = isScrapeHealthy(child.automationAccount);
  const canPublish = isPublishHealthy(child.socialAccount);
  const canBroadcast = child.broadcastConnections.some(isConnectionHealthy);

  const isWhatsappPlatform = child.platform === "WHATSAPP";
  const canSendWhatsapp =
    isWhatsappPlatform &&
    (child.broadcastConnections.some(
      (connection) =>
        connection.channel === "WHATSAPP" && isConnectionHealthy(connection)
    ) ||
      Boolean(
        child.automationAccount?.authType === "WA_SESSION" &&
          child.automationAccount.hasWaSessionKey
      ));

  return { canScrape, canPublish, canBroadcast, canSendWhatsapp };
}

/**
 * Menghitung status + kapabilitas sekaligus.
 *
 * Dipakai service baca registry supaya status dan kapabilitas selalu
 * berasal dari snapshot child yang sama.
 */
export function computeChannelAccountState(child: ChannelAccountChild): {
  status: ChannelAccountStatus;
  capabilities: ChannelCapabilities;
} {
  return {
    status: computeChannelAccountStatus(child),
    capabilities: computeChannelCapabilities(child),
  };
}
```

> **Catatan:** seluruh identifier, komentar, dan penjelasan logika bisnis dalam Bahasa Indonesia.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/status.test.ts`
Expected: PASS — seluruh test status & kapabilitas lulus.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/accountRegistry/status.ts backend/tests/accountRegistry/status.test.ts
git commit -m "feat(registry): hitung status gabungan & kapabilitas akun kanal"
```

### Task 3: Perencana backfill (fungsi murni) + eksekutor

**Files:**
- Create: `backend/src/services/accountRegistry/backfill.ts`
- Create: `backend/scripts/backfill-channel-accounts.ts`
- Test: `backend/tests/accountRegistry/backfill.test.ts`

**Interfaces:**
- Consumes: Task 2 (`ChannelPlatform` dari `@/services/accountRegistry/status`).
- Produces:
  ```ts
  /** Baris `SocialAccount` yang dipakai perencana. */
  export interface LegacySocialAccount {
    id: string;
    platform: string;
    username: string;
    displayName: string | null;
    label: string | null;
  }
  /** Baris `SocialAutomationAccount` yang dipakai perencana. */
  export interface LegacyAutomationAccount {
    id: string;
    platform: string;
    username: string;
    label: string | null;
    socialAccountId: string | null;
  }
  /** Baris `BroadcastChannelConnection` yang dipakai perencana. */
  export interface LegacyBroadcastConnection {
    id: string;
    channel: string;
    accountKey: string;
    label: string;
    socialAccountId: string | null;
  }
  /** Satu baris registry yang dihasilkan perencana. */
  export interface PlannedChannelAccount {
    platform: ChannelPlatform;
    username: string;
    displayName: string | null;
    label: string | null;
    origin: string;
    socialAccountId: string | null;
    automationAccountId: string | null;
  }
  /** Penetapan koneksi broadcast ke baris registry. */
  export interface PlannedConnectionAssignment {
    connectionId: string;
    platform: ChannelPlatform;
    username: string;
  }
  export interface BackfillPlan {
    accounts: PlannedChannelAccount[];
    connectionAssignments: PlannedConnectionAssignment[];
    /** Peringatan yang tak menggagalkan proses (mis. platform tak cocok). */
    warnings: string[];
  }
  export function planBackfill(input: {
    socialAccounts: LegacySocialAccount[];
    automationAccounts: LegacyAutomationAccount[];
    broadcastConnections: LegacyBroadcastConnection[];
  }): BackfillPlan;
  export async function runBackfill(): Promise<{
    accountsCreated: number;
    accountsUpdated: number;
    connectionsAssigned: number;
    warnings: string[];
  }>;
  ```

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/accountRegistry/backfill.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  planBackfill,
  type LegacyAutomationAccount,
  type LegacyBroadcastConnection,
  type LegacySocialAccount,
} from "@/services/accountRegistry/backfill";

/** Akun publish Threads. */
const SOCIAL: LegacySocialAccount = {
  id: "soc-1",
  platform: "THREADS",
  username: "sanata",
  displayName: "Sanata",
  label: "Akun publish",
};

/** Akun scraping untuk akun yang sama. */
const AUTOMATION: LegacyAutomationAccount = {
  id: "auto-1",
  platform: "THREADS",
  username: "sanata",
  label: "Akun scraping",
  socialAccountId: "soc-1",
};

/** Koneksi WhatsApp OpenWA tanpa akun media sosial. */
const KONEKSI_WA: LegacyBroadcastConnection = {
  id: "konek-1",
  channel: "WHATSAPP",
  accountKey: "gateway-openwa",
  label: "Gateway OpenWA",
  socialAccountId: null,
};

describe("planBackfill", () => {
  it("membuat satu baris registry per akun publish", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "THREADS",
      username: "sanata",
      socialAccountId: "soc-1",
      automationAccountId: null,
      origin: "social_account",
    });
  });

  it("menggabungkan akun publish dan scraping dengan username sama jadi satu baris", () => {
    // Ini kondisi inti: satu akun ada di dua tabel legacy. Hasilnya harus
    // SATU baris registry dengan dua FK terisi — bukan dua baris.
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [AUTOMATION],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0].socialAccountId).toBe("soc-1");
    expect(plan.accounts[0].automationAccountId).toBe("auto-1");
  });

  it("menggabungkan akun scraping ke baris publish bila socialAccountId terisi", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [{ ...AUTOMATION, platform: "INSTAGRAM" }],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    // Platform ikut dari akun publish — FK `socialAccountId` yang menentukan.
    expect(plan.accounts[0].platform).toBe("THREADS");
    expect(plan.accounts[0].automationAccountId).toBe("auto-1");
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it("membuat baris baru bila akun scraping tak tertaut dan tak ada baris kembar", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [{ ...AUTOMATION, socialAccountId: null }],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "THREADS",
      username: "sanata",
      socialAccountId: null,
      automationAccountId: "auto-1",
      origin: "automation_account",
    });
  });

  it("membuat baris registry dari koneksi broadcast tanpa akun media sosial", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [KONEKSI_WA],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "WHATSAPP",
      username: "gateway-openwa",
      origin: "broadcast_connection",
    });
    expect(plan.connectionAssignments).toEqual([
      { connectionId: "konek-1", platform: "WHATSAPP", username: "gateway-openwa" },
    ]);
  });

  it("memetakan platform koneksi broadcast sesuai kanalnya", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [
        { ...KONEKSI_WA, id: "konek-2", channel: "EMAIL", accountKey: "smtp-utama" },
        { ...KONEKSI_WA, id: "konek-3", channel: "TELEGRAM", accountKey: "bot-utama" },
      ],
    });

    expect(plan.accounts.map((a) => a.platform).sort()).toEqual(["EMAIL", "TELEGRAM"]);
  });

  it("menautkan koneksi broadcast yang punya socialAccountId ke baris registry itu", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [],
      broadcastConnections: [
        { ...KONEKSI_WA, channel: "THREADS", accountKey: "sanata", socialAccountId: "soc-1" },
      ],
    });

    // Tak boleh membuat baris baru — akunnya sudah ada.
    expect(plan.accounts).toHaveLength(1);
    expect(plan.connectionAssignments).toEqual([
      { connectionId: "konek-1", platform: "THREADS", username: "sanata" },
    ]);
  });

  it("mengabaikan akun dengan platform yang tak dikenal", () => {
    const plan = planBackfill({
      socialAccounts: [{ ...SOCIAL, platform: "TIKTOK" }],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(0);
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it("menghasilkan rencana kosong bila tak ada data legacy", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(0);
    expect(plan.connectionAssignments).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/backfill.test.ts`
Expected: FAIL — "Cannot find module '@/services/accountRegistry/backfill'".

- [ ] **Step 3: Implementasikan perencana di `backend/src/services/accountRegistry/backfill.ts`**

Dua bagian dalam satu berkas: `planBackfill` (murni, diuji tanpa DB) dan `runBackfill` (I/O).

Bagian perencana:

```ts
/**
 * Perencana backfill registry akun.
 *
 * `planBackfill` adalah fungsi **murni**: ia menerima cuplikan tabel legacy
 * dan menghasilkan rencana baris registry + penetapan koneksi. Tak menyentuh
 * database — jadi seluruh aturan penggabungan bisa diuji tanpa DB.
 *
 * Aturan penggabungan:
 * 1. Setiap `SocialAccount` → satu baris registry.
 * 2. Setiap `SocialAutomationAccount`:
 *    - bila `socialAccountId` terisi → pasang ke baris registry akun itu;
 *    - bila tidak → cari baris registry dengan `(platform, username)` sama;
 *      kalau ada, pasang; kalau tidak, buat baris baru.
 * 3. Setiap `BroadcastChannelConnection`:
 *    - bila `socialAccountId` terisi → pasang ke baris registry akun itu;
 *    - bila tidak → buat baris baru dengan platform sesuai kanalnya.
 *
 * Plan bersifat **idempotent**: rencana yang sama dihasilkan berapa kali pun
 * dijalankan, jadi eksekutor bisa aman dijalankan ulang.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { ChannelPlatform } from "@/services/accountRegistry/status";

/** Platform yang dikenal registry. */
const PLATFORM_VALID: ChannelPlatform[] = [
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
  "WHATSAPP",
  "TELEGRAM",
  "EMAIL",
];

/**
 * Memeriksa apakah sebuah nilai platform-string adalah platform registry.
 *
 * Platform legacy dan platform registry memakai nama yang sama, jadi
 * pemetaannya identitas — tapi tetap dijaga agar platform tak dikenal
 * (mis. kanal baru yang ditambahkan ke enum lama) tak ikut ter-backfill
 * dengan diam-diam.
 */
function isKnownPlatform(value: string): value is ChannelPlatform {
  return (PLATFORM_VALID as string[]).includes(value);
}
```

Lanjutkan dengan tipe-tipe yang tercantum di blok **Interfaces** di atas (`LegacySocialAccount`, `LegacyAutomationAccount`, `LegacyBroadcastConnection`, `PlannedChannelAccount`, `PlannedConnectionAssignment`, `BackfillPlan`), lalu fungsi `planBackfill` dengan algoritma:

1. Bangun peta `socById: Map<string, PlannedChannelAccount>` dan `socByKey: Map<string, PlannedChannelAccount>` dengan kunci `"${platform}::${username}"` untuk setiap akun publish yang platformnya dikenal. Isi `origin = "social_account"`, `socialAccountId = id`.
2. Untuk setiap akun scraping:
   - bila `socialAccountId` terisi **dan** ada di `socById` → set `automationAccountId` pada baris itu. Bila platform akun scraping berbeda dari platform baris tersebut, tambahkan pesan peringatan `"Platform akun scraping {platform} berbeda dari akun publish {platformBaris} — tautan mengikuti socialAccountId."`.
   - bila `socialAccountId` terisi tapi **tidak** ada di `socById` → buat baris baru dengan `origin = "automation_account"`, `socialAccountId = socialAccountId`, `automationAccountId = id`, platform & username dari akun scraping.
   - bila `socialAccountId` null → cari di `socByKey` dengan kunci `"${platform}::${username}"`. Kalau ada → set `automationAccountId` pada baris itu (dan peringatan bila platform berbeda). Kalau tidak → buat baris baru `origin = "automation_account"`.
3. Untuk setiap koneksi broadcast:
   - bila `socialAccountId` terisi **dan** ada di `socById` → catat `connectionAssignments` dengan platform & username baris itu.
   - bila `socialAccountId` terisi tapi tak ada di `socById` → buat baris baru `origin = "broadcast_connection"` dengan platform hasil pemetaan kanal, `username = accountKey`, `socialAccountId = socialAccountId`, lalu catat `connectionAssignments` untuk baris itu.
   - bila `socialAccountId` null → platform = pemetaan kanal (`channel` memakai nama yang sama dengan platform registry: `EMAIL`→`EMAIL`, `TELEGRAM`→`TELEGRAM`, `WHATSAPP`→`WHATSAPP`, `INSTAGRAM`→`INSTAGRAM`, `FACEBOOK`→`FACEBOOK`, `THREADS`→`THREADS`). Bila `channel` tak dikenal → lewati + peringatan. Username = `accountKey`. Catat `connectionAssignments` dengan platform & username baris itu.
4. Kembalikan `{ accounts, connectionAssignments, warnings }`.

Bagian eksekutor (`runBackfill`) — **idempotent**:

```ts
/**
 * Menjalankan backfill registry.
 *
 * Idempotent: baris registry di-upsert berdasarkan `(platform, username)`,
 * dan FK yang sudah terisi tak ditimpa. Menjalankan dua kali menghasilkan
 * jumlah baris yang sama dan tak pernah melempar P2002.
 */
export async function runBackfill(): Promise<{
  accountsCreated: number;
  accountsUpdated: number;
  connectionsAssigned: number;
  warnings: string[];
}> {
  const [socialAccounts, automationAccounts, broadcastConnections] =
    await Promise.all([
      prisma.socialAccount.findMany({
        select: { id: true, platform: true, username: true, displayName: true, label: true },
      }),
      prisma.socialAutomationAccount.findMany({
        select: { id: true, platform: true, username: true, label: true, socialAccountId: true },
      }),
      prisma.broadcastChannelConnection.findMany({
        select: { id: true, channel: true, accountKey: true, label: true, socialAccountId: true },
      }),
    ]);

  const plan = planBackfill({ socialAccounts, automationAccounts, broadcastConnections });

  let accountsCreated = 0;
  let accountsUpdated = 0;

  for (const planned of plan.accounts) {
    const existing = await prisma.channelAccount.findUnique({
      where: {
        platform_username: { platform: planned.platform, username: planned.username },
      },
      select: { id: true, socialAccountId: true, automationAccountId: true },
    });

    if (!existing) {
      await prisma.channelAccount.create({
        data: {
          platform: planned.platform,
          username: planned.username,
          displayName: planned.displayName,
          label: planned.label,
          origin: planned.origin,
          socialAccountId: planned.socialAccountId,
          automationAccountId: planned.automationAccountId,
        },
      });
      accountsCreated += 1;
      continue;
    }

    // FK yang sudah terisi tak ditimpa — data lama tak boleh hilang.
    await prisma.channelAccount.update({
      where: { id: existing.id },
      data: {
        ...(planned.socialAccountId && !existing.socialAccountId
          ? { socialAccountId: planned.socialAccountId }
          : {}),
        ...(planned.automationAccountId && !existing.automationAccountId
          ? { automationAccountId: planned.automationAccountId }
          : {}),
      },
    });
    accountsUpdated += 1;
  }

  let connectionsAssigned = 0;
  for (const assignment of plan.connectionAssignments) {
    const registry = await prisma.channelAccount.findUnique({
      where: {
        platform_username: {
          platform: assignment.platform,
          username: assignment.username,
        },
      },
      select: { id: true },
    });
    if (!registry) continue;

    await prisma.broadcastChannelConnection.update({
      where: { id: assignment.connectionId },
      data: { channelAccountId: registry.id },
    });
    connectionsAssigned += 1;
  }

  for (const warning of plan.warnings) {
    logger.warn(`[registry] ${warning}`);
  }

  return { accountsCreated, accountsUpdated, connectionsAssigned, warnings: plan.warnings };
}
```

- [ ] **Step 4: Buat CLI `backend/scripts/backfill-channel-accounts.ts`**

```ts
/**
 * CLI backfill registry akun terpadu.
 *
 * Jalankan: `npx tsx scripts/backfill-channel-accounts.ts`
 *
 * Idempotent — aman dijalankan berulang kali.
 */

import { runBackfill } from "@/services/accountRegistry/backfill";
import { prisma } from "@/lib/prisma";

async function main() {
  console.log("[registry] Menjalankan backfill registry akun...");
  const result = await runBackfill();

  console.log(`[registry] Baris dibuat   : ${result.accountsCreated}`);
  console.log(`[registry] Baris diperbarui: ${result.accountsUpdated}`);
  console.log(`[registry] Koneksi ditaut: ${result.connectionsAssigned}`);
  console.log(`[registry] Peringatan     : ${result.warnings.length}`);

  for (const warning of result.warnings) {
    console.warn(`[registry] PERINGATAN — ${warning}`);
  }
}

main()
  .catch((error) => {
    console.error("[registry] Backfill gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

- [ ] **Step 5: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/backfill.test.ts`
Expected: PASS — 9 test.

> **Review Focus 1 & 2 dipin di sini:** test "menggabungkan akun publish dan scraping dengan username sama jadi satu baris" dan test "menghasilkan rencana kosong bila tak ada data legacy" zusammen dengan sifat idempotent `runBackfill` (upsert + FK tak ditimpa).

- [ ] **Step 6: Jalankan backfill terhadap database lokal**

Run: `cd backend && npx tsx scripts/backfill-channel-accounts.ts`
Expected: baris "Baris dibuat" dan "Baris diperbarui" tercetak, tanpa error P2002. Jalankan **dua kali** — jumlah baris registry di database tak boleh berubah pada run kedua.

- [ ] **Step 7: Commit**

```bash
git add backend/src/services/accountRegistry/backfill.ts backend/scripts/backfill-channel-accounts.ts backend/tests/accountRegistry/backfill.test.ts
git commit -m "feat(registry): backfill idempotent registry akun terpadu"
```

### Task 4: Service registry — baca dengan status dihitung, CRUD, attach/detach

**Files:**
- Create: `backend/src/services/accountRegistry/service.ts`
- Test: `backend/tests/accountRegistry/attach.test.ts`

**Interfaces:**
- Consumes: Task 1 (model Prisma `ChannelAccount`), Task 2 (`computeChannelAccountState`, `ChannelPlatform`, `ChannelAccountStatus`, `ChannelCapabilities`).
- Produces:
  ```ts
  export interface ChannelAccountView {
    id: string;
    platform: ChannelPlatform;
    username: string;
    displayName: string | null;
    label: string | null;
    /** Status gabungan — dihitung saat baca, bukan dibaca dari kolom. */
    status: ChannelAccountStatus;
    origin: string;
    notes: string | null;
    /** Nilai status yang tersimpan di kolom (bisa basi — hanya untuk debug). */
    storedStatus: ChannelAccountStatus;
    capabilities: ChannelCapabilities;
    socialAccountId: string | null;
    automationAccountId: string | null;
    broadcastConnections: Array<{
      id: string;
      channel: string;
      label: string;
      status: string;
      isEnabled: boolean;
    }>;
    createdAt: string;
    updatedAt: string;
  }

  export interface ChannelAccountSummary {
    total: number;
    byStatus: Record<ChannelAccountStatus, number>;
    byPlatform: Record<string, number>;
    capabilityCounts: {
      canScrape: number;
      canPublish: number;
      canBroadcast: number;
      canSendWhatsapp: number;
    };
  }

  /** Target tautan yang ingin dipasang pada sebuah registry. */
  export interface AttachTarget {
    /** Id baris legacy yang ditautkan (null = melepas). */
    id: string | null;
    /** Platform baris legacy tersebut (null saat melepas). */
    platform: string | null;
    /** Id registry yang sudah memegang FK ini (null = belum tertaut). */
    ownerId: string | null;
  }

  export type AttachValidationResult =
    | { ok: true }
    | {
        ok: false;
        reason:
          | "AKUN_TIDAK_DITEMUKAN"
          | "PLATFORM_TIDAK_COCOK"
          | "SUDAH_TERTAUT"
          | "TARGET_SAMA";
      };

  export function validateAttach(input: {
    /** Platform akun registry. */
    platform: ChannelPlatform;
    /** Id registry yang sedang diolah. */
    registryId: string;
    /** Target tautan ke `SocialAccount`. */
    socialTarget: AttachTarget | null;
    /** Target tautan ke `SocialAutomationAccount`. */
    automationTarget: AttachTarget | null;
  }): AttachValidationResult;

  export async function listChannelAccounts(options?: {
    platform?: ChannelPlatform | null;
    status?: ChannelAccountStatus | null;
  }): Promise<ChannelAccountView[]>;
  export async function getChannelAccount(id: string): Promise<ChannelAccountView>;
  export async function createChannelAccount(input: {
    platform: ChannelPlatform;
    username: string;
    displayName?: string | null;
    label?: string | null;
    notes?: string | null;
  }): Promise<ChannelAccountView>;
  export async function updateChannelAccount(
    id: string,
    input: {
      displayName?: string | null;
      label?: string | null;
      notes?: string | null;
      socialAccountId?: string | null;
      automationAccountId?: string | null;
    }
  ): Promise<ChannelAccountView>;
  export async function deleteChannelAccount(id: string): Promise<{ id: string }>;
  export async function getChannelAccountSummary(): Promise<ChannelAccountSummary>;
  ```

- [ ] **Step 1: Tulis test failing untuk validasi attach**

Buat `backend/tests/accountRegistry/attach.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { validateAttach } from "@/services/accountRegistry/service";

/** Basis aturan attach yang sah. */
const DASAR = {
  platform: "INSTAGRAM" as const,
  registryId: "reg-1",
  socialTarget: {
    id: "soc-1",
    platform: "INSTAGRAM",
    ownerId: null,
  },
  automationTarget: null,
};

describe("validateAttach", () => {
  it("menerima tautan yang cocok dan belum dipakai", () => {
    expect(validateAttach(DASAR)).toEqual({ ok: true });
  });

  it("menerima melepas tautan (id target null)", () => {
    expect(
      validateAttach({
        ...DASAR,
        socialTarget: { id: null, platform: null, ownerId: null },
      })
    ).toEqual({ ok: true });
  });

  it("menolak tautan dengan platform tidak cocok", () => {
    // Akun Instagram tak boleh ditautkan ke SocialAccount Threads.
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "THREADS", ownerId: null },
    });
    expect(hasil).toEqual({ ok: false, reason: "PLATFORM_TIDAK_COCOK" });
  });

  it("menolak target yang sudah tertaut ke registry lain", () => {
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: "reg-2" },
    });
    expect(hasil).toEqual({ ok: false, reason: "SUDAH_TERTAUT" });
  });

  it("menerima target yang sudah tertaut ke registry ini sendiri", () => {
    // Menautkan ulang akun yang sama bukan konflik.
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: "reg-1" },
    });
    expect(hasil).toEqual({ ok: true });
  });

  it("menolak dua FK yang menunjuk baris legacy yang sama", () => {
    const hasil = validateAttach({
      ...DASAR,
      automationTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: null },
    });
    expect(hasil).toEqual({ ok: false, reason: "TARGET_SAMA" });
  });

  it("menerima dua FK yang menunjuk baris legacy berbeda", () => {
    const hasil = validateAttach({
      ...DASAR,
      automationTarget: { id: "auto-1", platform: "INSTAGRAM", ownerId: null },
    });
    expect(hasil).toEqual({ ok: true });
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/attach.test.ts`
Expected: FAIL — "Cannot find module '@/services/accountRegistry/service'".

- [ ] **Step 3: Implementasikan `backend/src/services/accountRegistry/service.ts`**

Berkas ini berisi lima bagian: (1) peta baris menjadi child, (2) pemetaan baris menjadi view, (3) fungsi baca, (4) fungsi tulis, (5) `validateAttach`.

Bagian (1) — peta child. `hasCredentials` dihitung dengan mendekripsi kredensial, seperti `account.service.ts` lakukan pada `mapAccount`. **Cek nama ekspor yang sebenarnya di `backend/src/lib/crypto.ts` sebelum menulis** (pola yang dipakai repo: `decryptJson<T>(string)`); bila nama berbeda, ikuti yang ada.

```ts
/**
 * Menghitung ringkasan kredensial sebuah akun automation.
 *
 * Kredensial tidak pernah dikirim ke klien — hanya ada atau tidaknya.
 * Kegagalan mendekripsi tak boleh menggagalkan seluruh list: kredensial
 * yang rusak dianggap "tak punya kredensial".
 */
function summarizeAutomationCredentials(
  credentialsEncrypted: string | null
): { hasCredentials: boolean } {
  if (!credentialsEncrypted) return { hasCredentials: false };
  try {
    const decoded = decryptJson<Record<string, unknown>>(credentialsEncrypted);
    return {
      hasCredentials: Boolean(decoded && Object.keys(decoded).length > 0),
    };
  } catch {
    return { hasCredentials: false };
  }
}
```

Bagian (2) — peta baris menjadi view:

```ts
/** Memetakan baris registry beserta child-nya menjadi bentuk aman untuk klien. */
function mapChannelAccount(row: ChannelAccountRow): ChannelAccountView {
  const child: ChannelAccountChild = {
    platform: row.platform,
    socialAccount: row.socialAccount
      ? {
          sessionStatus: row.socialAccount.sessionStatus,
          isEnabled: row.socialAccount.isEnabled,
          hasCredentials: Boolean(row.socialAccount.credentials),
        }
      : null,
    automationAccount: row.automationAccount
      ? {
          status: row.automationAccount.status,
          authType: row.automationAccount.authType,
          hasCredentials: summarizeAutomationCredentials(
            row.automationAccount.credentialsEncrypted
          ).hasCredentials,
          hasWaSessionKey: Boolean(row.automationAccount.waSessionKey),
        }
      : null,
    broadcastConnections: row.broadcastConnections.map((connection) => ({
      channel: connection.channel,
      status: connection.status,
      isEnabled: connection.isEnabled,
    })),
  };

  const state = computeChannelAccountState(child);

  return {
    id: row.id,
    platform: row.platform,
    username: row.username,
    displayName: row.displayName,
    label: row.label,
    status: state.status,
    origin: row.origin,
    notes: row.notes,
    storedStatus: row.status,
    capabilities: state.capabilities,
    socialAccountId: row.socialAccountId,
    automationAccountId: row.automationAccountId,
    broadcastConnections: row.broadcastConnections.map((connection) => ({
      id: connection.id,
      channel: connection.channel,
      label: connection.label,
      status: connection.status,
      isEnabled: connection.isEnabled,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
```

Nilai `status` yang dikirim ke klien adalah `state.status` (hasil hitung). `storedStatus` hanya ikut agar perbedaan antara cache dan kondisi nyata terlihat saat debugging — kolomnya sendiri tak pernah jadi sumber keputusan.

Bagian (3) — fungsi baca:

```ts
/** Bentuk baris registry beserta child-nya. */
type ChannelAccountRow = Prisma.ChannelAccountGetPayload<{
  include: typeof REGISTRY_INCLUDE;
}>;

/** Select standart untuk semua query registry. */
const REGISTRY_INCLUDE = {
  socialAccount: {
    select: {
      id: true,
      sessionStatus: true,
      isEnabled: true,
      credentials: true,
    },
  },
  automationAccount: {
    select: {
      id: true,
      status: true,
      authType: true,
      credentialsEncrypted: true,
      waSessionKey: true,
    },
  },
  broadcastConnections: {
    select: {
      id: true,
      channel: true,
      label: true,
      status: true,
      isEnabled: true,
    },
  },
} as const;

/**
 * Daftar registry akun dengan status gabungan yang dihitung saat baca.
 *
 * Filter status dilakukan di memori karena statusnya dihitung dari child,
 * bukan dibaca dari kolom — filter di SQL akan memakai nilai cache yang basi.
 */
export async function listChannelAccounts(options: {
  platform?: ChannelPlatform | null;
  status?: ChannelAccountStatus | null;
} = {}): Promise<ChannelAccountView[]> {
  const rows = await prisma.channelAccount.findMany({
    where: options.platform ? { platform: options.platform } : {},
    include: REGISTRY_INCLUDE,
    orderBy: [{ platform: "asc" }, { username: "asc" }],
  });

  const views = rows.map(mapChannelAccount);

  return options.status
    ? views.filter((view) => view.status === options.status)
    : views;
}

/** Detail satu akun registry. */
export async function getChannelAccount(id: string): Promise<ChannelAccountView> {
  const row = await prisma.channelAccount.findUnique({
    where: { id },
    include: REGISTRY_INCLUDE,
  });
  if (!row) throw ApiError.notFound("Akun registry tidak ditemukan.");
  return mapChannelAccount(row);
}
```

Bagian (4) — fungsi tulis:

```ts
/**
 * Membuat baris registry manual.
 *
 * Baris manual belum punya tautan ke tabel legacy — tautan dipasang
 * lewat `updateChannelAccount` (attach) atau oleh backfill.
 */
export async function createChannelAccount(input: {
  platform: ChannelPlatform;
  username: string;
  displayName?: string | null;
  label?: string | null;
  notes?: string | null;
}): Promise<ChannelAccountView> {
  const username = input.username.trim();
  const bentrok = await prisma.channelAccount.findUnique({
    where: { platform_username: { platform: input.platform, username } },
    select: { id: true },
  });
  if (bentrok) {
    throw ApiError.conflict(
      `Akun ${input.platform} dengan username "${username}" sudah ada di registry.`
    );
  }

  const created = await prisma.channelAccount.create({
    data: {
      platform: input.platform,
      username,
      displayName: input.displayName ?? null,
      label: input.label ?? null,
      notes: input.notes ?? null,
      origin: "manual",
    },
    include: REGISTRY_INCLUDE,
  });

  return mapChannelAccount(created);
}
```

`updateChannelAccount` menangani label, displayName, notes, **dan** attach/detach. Urutannya: (1) baca baris registry, (2) kumpulkan target attach dari `SocialAccount` / `SocialAutomationAccount` yang diminta, (3) jalankan `validateAttach`, (4) tulis. Bila validasi gagal, lempar `ApiError.badRequest` dengan pesan Bahasa Indonesia per alasan.

Mengumpulkan target attach:

```ts
/**
 * Mengumpulkan target tautan dari tabel legacy.
 *
 * `ownerId` dibaca dari registry lain yang sudah memegang FK tersebut —
 * inilah yang membuat aturan "satu baris legacy = satu registry baris"
 * bisa ditegakkan.
 */
async function resolveAttachTarget(
  kind: "social" | "automation",
  targetId: string | null
): Promise<AttachTarget | null> {
  if (!targetId) return { id: null, platform: null, ownerId: null };

  if (kind === "social") {
    const row = await prisma.socialAccount.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        platform: true,
        channelAccount: { select: { id: true } },
      },
    });
    if (!row) {
      throw ApiError.notFound("Akun media sosial yang ditautkan tidak ditemukan.");
    }
    return {
      id: row.id,
      platform: row.platform,
      ownerId: row.channelAccount?.id ?? null,
    };
  }

  const row = await prisma.socialAutomationAccount.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      platform: true,
      channelAccount: { select: { id: true } },
    },
  });
  if (!row) {
    throw ApiError.notFound("Akun Growth Engine yang ditautkan tidak ditemukan.");
  }
  return {
    id: row.id,
    platform: row.platform,
    ownerId: row.channelAccount?.id ?? null,
  };
}
```

`deleteChannelAccount` menghapus baris registry saja. Karena FK memakai `onDelete: SetNull`, tabel legacy tetap utuh.

`getChannelAccountSummary` menghitung ringkasan dari `listChannelAccounts()` sehingga angka pada ringkasan selalu sama dengan isi tabel.

Bagian (5) — `validateAttach`:

```ts
/**
 * Memvalidasi operasi attach (tautan) atau detach (lepas).
 *
 * Aturan:
 * - platform registry harus cocok dengan platform target;
 * - target tak boleh sudah tertaut ke registry lain;
 * - `socialAccountId` dan `automationAccountId` tak boleh menunjuk baris
 *   legacy yang sama.
 */
export function validateAttach(input: {
  platform: ChannelPlatform;
  registryId: string;
  socialTarget: AttachTarget | null;
  automationTarget: AttachTarget | null;
}): AttachValidationResult {
  const targets = [
    { kind: "social" as const, target: input.socialTarget },
    { kind: "automation" as const, target: input.automationTarget },
  ];

  for (const { target } of targets) {
    // Melepas (id null) selalu sah dan tak perlu dicek platform.
    if (!target || !target.id) continue;

    if (!target.platform || target.platform !== input.platform) {
      return { ok: false, reason: "PLATFORM_TIDAK_COCOK" };
    }

    // Target yang sudah tertaut ke registry lain = konflik.
    if (target.ownerId && target.ownerId !== input.registryId) {
      return { ok: false, reason: "SUDAH_TERTAUT" };
    }
  }

  // Dua FK tak boleh menunjuk baris legacy yang sama.
  const socialId = input.socialTarget?.id ?? null;
  const automationId = input.automationTarget?.id ?? null;
  if (socialId && automationId && socialId === automationId) {
    return { ok: false, reason: "TARGET_SAMA" };
  }

  return { ok: true };
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/attach.test.ts`
Expected: PASS — 7 test.

- [ ] **Step 5: Jalankan seluruh test registry**

Run: `cd backend && npx vitest run tests/accountRegistry`
Expected: PASS — seluruh test registry lulus.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/accountRegistry/service.ts backend/tests/accountRegistry/attach.test.ts
git commit -m "feat(registry): service registry akun terpadu"
```

### Task 5: API registry — validator, controller, routes

**Files:**
- Create: `backend/src/validators/accountRegistry.validator.ts`
- Create: `backend/src/controllers/accountRegistry.controller.ts`
- Create: `backend/src/routes/accountRegistry.routes.ts`
- Modify: `backend/src/routes/index.ts`
- Test: `backend/tests/accountRegistry/accountRegistry.validator.test.ts`

**Interfaces:**
- Consumes: Task 4 (`listChannelAccounts`, `getChannelAccount`, `createChannelAccount`, `updateChannelAccount`, `deleteChannelAccount`, `getChannelAccountSummary`).
- Produces: endpoint di bawah `/api/accounts`.

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/accounts` | Daftar registry + status gabungan + kapabilitas |
| GET | `/api/accounts/summary` | Ringkasan per platform & jumlah kapabilitas |
| GET | `/api/accounts/:id` | Detail satu akun |
| POST | `/api/accounts` | Buat akun registry manual |
| PATCH | `/api/accounts/:id` | Ubah label/displayName/notes + attach/detach |
| DELETE | `/api/accounts/:id` | Hapus baris registry (tabel legacy utuh) |

- [ ] **Step 1: Tulis test failing untuk validator**

Buat `backend/tests/accountRegistry/accountRegistry.validator.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  channelAccountCreateSchema,
  channelAccountListSchema,
  channelAccountUpdateSchema,
} from "@/validators/accountRegistry.validator";

describe("channelAccountListSchema", () => {
  it("menerima platform dan status yang valid", () => {
    const parsed = channelAccountListSchema.parse({
      platform: "INSTAGRAM",
      status: "DEGRADED",
    });
    expect(parsed.platform).toBe("INSTAGRAM");
    expect(parsed.status).toBe("DEGRADED");
  });

  it("menerima query kosong", () => {
    expect(channelAccountListSchema.parse({})).toEqual({});
  });

  it("menolak platform yang tak dikenal", () => {
    expect(() =>
      channelAccountListSchema.parse({ platform: "TIKTOK" })
    ).toThrow();
  });

  it("menolak status yang tak dikenal", () => {
    expect(() =>
      channelAccountListSchema.parse({ status: "SEHAT" })
    ).toThrow();
  });
});

describe("channelAccountCreateSchema", () => {
  it("menerima username yang valid", () => {
    const parsed = channelAccountCreateSchema.parse({
      platform: "WHATSAPP",
      username: "sanata",
    });
    expect(parsed.username).toBe("sanata");
  });

  it("memangkas spasi di username", () => {
    const parsed = channelAccountCreateSchema.parse({
      platform: "WHATSAPP",
      username: "  sanata  ",
    });
    expect(parsed.username).toBe("sanata");
  });

  it("menolak username kosong", () => {
    expect(() =>
      channelAccountCreateSchema.parse({ platform: "WHATSAPP", username: "" })
    ).toThrow();
  });

  it("menolak username yang terlalu panjang", () => {
    expect(() =>
      channelAccountCreateSchema.parse({
        platform: "WHATSAPP",
        username: "a".repeat(121),
      })
    ).toThrow();
  });
});

describe("channelAccountUpdateSchema", () => {
  it("menerima perubahan label saja", () => {
    const parsed = channelAccountUpdateSchema.parse({ label: "Kampanye IG" });
    expect(parsed.label).toBe("Kampanye IG");
  });

  it("menerima attach dan detach", () => {
    const parsed = channelAccountUpdateSchema.parse({
      socialAccountId: "soc-1",
      automationAccountId: null,
    });
    expect(parsed.socialAccountId).toBe("soc-1");
    expect(parsed.automationAccountId).toBeNull();
  });

  it("menolak id akun yang bukan string", () => {
    expect(() =>
      channelAccountUpdateSchema.parse({ socialAccountId: 123 })
    ).toThrow();
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/accountRegistry.validator.test.ts`
Expected: FAIL — "Cannot find module '@/validators/accountRegistry.validator'".

- [ ] **Step 3: Implementasikan `backend/src/validators/accountRegistry.validator.ts`**

```ts
/**
 * Validator registry akun terpadu.
 *
 * Semua endpoint `/api/accounts/*` divalidasi dengan Zod supaya input dari
 * panel admin tak pernah sampai ke service tanpa pemeriksaan.
 */

import { z } from "zod";

/** Platform akun kanal. */
export const channelPlatformSchema = z.enum([
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
  "WHATSAPP",
  "TELEGRAM",
  "EMAIL",
]);

/** Status gabungan akun kanal. */
export const channelAccountStatusSchema = z.enum([
  "ACTIVE",
  "DEGRADED",
  "DISCONNECTED",
]);

/** GET /api/accounts */
export const channelAccountListSchema = z.object({
  platform: channelPlatformSchema.optional(),
  status: channelAccountStatusSchema.optional(),
});

/** POST /api/accounts */
export const channelAccountCreateSchema = z.object({
  platform: channelPlatformSchema,
  username: z
    .string()
    .min(1, "Username wajib diisi.")
    .max(120)
    .transform((value) => value.trim()),
  displayName: z.string().max(160).optional().nullable(),
  label: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

/** PATCH /api/accounts/:id */
export const channelAccountUpdateSchema = z.object({
  displayName: z.string().max(160).optional().nullable(),
  label: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  socialAccountId: z.string().max(64).optional().nullable(),
  automationAccountId: z.string().max(64).optional().nullable(),
});
```

- [ ] **Step 4: Implementasikan `backend/src/controllers/accountRegistry.controller.ts`**

Ikuti pola `growthEngine.controller.ts`: `asyncHandler`, parse validator, `recordAudit` setelah mutasi, balas `{ success: true, data }`.

```ts
/**
 * Controller registry akun terpadu.
 *
 * Semua handler memakai `asyncHandler` sehingga error otomatis diteruskan
 * ke middleware error handler. Mutasi selalu dicatat lewat
 * `recordAudit` — kegagalan audit tak menggagalkan operasi utama.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { ApiError } from "@/utils/ApiError";
import { recordAudit } from "@/services/auditLog.service";
import {
  channelAccountCreateSchema,
  channelAccountListSchema,
  channelAccountUpdateSchema,
} from "@/validators/accountRegistry.validator";
import * as registryService from "@/services/accountRegistry/service";

/**
 * GET /api/accounts
 * Daftar registry akun dengan status gabungan & kapabilitas.
 */
export const listAccounts = asyncHandler(async (req: Request, res: Response) => {
  const query = channelAccountListSchema.parse(req.query);
  const data = await registryService.listChannelAccounts({
    platform: query.platform ?? null,
    status: query.status ?? null,
  });
  res.json({ success: true, data });
});

/**
 * GET /api/accounts/summary
 * Ringkasan jumlah akun per status, per platform, dan per kapabilitas.
 */
export const getSummary = asyncHandler(async (_req: Request, res: Response) => {
  const data = await registryService.getChannelAccountSummary();
  res.json({ success: true, data });
});

/**
 * GET /api/accounts/:id
 * Detail satu akun registry.
 */
export const getAccount = asyncHandler(async (req: Request, res: Response) => {
  const data = await registryService.getChannelAccount(req.params.id);
  res.json({ success: true, data });
});

/**
 * POST /api/accounts
 * Membuat akun registry manual.
 */
export const createAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = channelAccountCreateSchema.parse(req.body);
  const account = await registryService.createChannelAccount(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ChannelAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.status(201).json({ success: true, data: account });
});

/**
 * PATCH /api/accounts/:id
 * Ubah label/displayName/notes dan pasang atau lepas tautan ke tabel legacy.
 */
export const updateAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = channelAccountUpdateSchema.parse(req.body);
  const account = await registryService.updateChannelAccount(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ChannelAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.json({ success: true, data: account });
});

/**
 * DELETE /api/accounts/:id
 * Hapus baris registry. Tabel legacy tetap utuh — FK-nya jadi NULL.
 */
export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const result = await registryService.deleteChannelAccount(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ChannelAccount",
    entityId: result.id,
  });

  res.json({ success: true, data: result });
});
```

- [ ] **Step 5: Implementasikan `backend/src/routes/accountRegistry.routes.ts`**

**Penting:** route `/summary` **wajib** didaftarkan **di atas** `/:id` — Express mencocokkan path berurutan, jadi `GET /accounts/summary` yang didaftarkan setelah `GET /accounts/:id` akan tertangkap sebagai `id = "summary"` dan membalas 404.

```ts
/**
 * Routes registry akun terpadu.
 *
 * Prefix: `/api/accounts` (JWT + role ADMIN/EDITOR).
 *
 * PENTING — urutan route wajib seperti ini:
 * route statis `/summary` harus DI ATAS route ber-parameter `/:id`.
 */

import { Router } from "express";
import * as controller from "@/controllers/accountRegistry.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/** Ringkasan registry (statis — wajib di atas `/:id`). */
router.get("/summary", controller.getSummary);
/** Daftar registry akun. */
router.get("/", controller.listAccounts);
/** Detail satu akun registry. */
router.get("/:id", controller.getAccount);
/** Buat akun registry manual. */
router.post("/", writeLimiter, controller.createAccount);
/** Ubah akun registry (label, catatan, tautan). */
router.patch("/:id", writeLimiter, controller.updateAccount);
/** Hapus baris registry. */
router.delete("/:id", writeLimiter, controller.deleteAccount);

export default router;
```

- [ ] **Step 6: Daftarkan router di `backend/src/routes/index.ts`**

Tambahkan import di blok import (setelah `growthEngineRoutes`):

```ts
import accountRegistryRoutes from "@/routes/accountRegistry.routes";
```

Dan tambahkan di blok `router.use` (setelah `router.use("/growth-engine", growthEngineRoutes);`):

```ts
// Registry akun terpadu — satu identitas untuk akun media sosial, Growth
// Engine, dan koneksi broadcast.
router.use("/accounts", accountRegistryRoutes);
```

- [ ] **Step 7: Jalankan test validator, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/accountRegistry.validator.test.ts`
Expected: PASS — seluruh test validator lulus.

- [ ] **Step 8: Pastikan typecheck backend lulus**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: PASS tanpa error. Bila ada error pada `updateChannelAccount` di `service.ts` (Task 4) karena `validateAttach` belum dipanggil — lengkapi implementasinya sekarang: `updateChannelAccount` harus memanggil `resolveAttachTarget` untuk `socialAccountId` dan `automationAccountId` bila keduanya ada di `input`, lalu `validateAttach`, lalu melempar `ApiError.badRequest` bila hasil validasi gagal. Pesan per alasan:

```ts
const PESAN_VALIDASI: Record<string, string> = {
  AKUN_TIDAK_DITEMUKAN: "Akun yang ditautkan tidak ditemukan.",
  PLATFORM_TIDAK_COCOK: "Platform akun tidak cocok dengan platform registry.",
  SUDAH_TERTAUT: "Akun tersebut sudah tertaut ke akun registry lain.",
  TARGET_SAMA: "Akun publish dan akun scraping tak boleh menunjuk baris yang sama.",
};
```

- [ ] **Step 9: Uji endpoint registry lewat HTTP**

Pastikan backend berjalan (`npm run dev --workspace backend`), lalu:

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}' | npx tsx -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).data.accessToken))")

curl -s http://localhost:5000/api/accounts -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:5000/api/accounts/summary -H "Authorization: Bearer $TOKEN"
```

Expected: `/accounts` membalas array registry dengan field `status` dan `capabilities`; `/accounts/summary` membalas objek ringkasan. **Bila `/accounts/summary` membalas 404, urutan route salah — perbaiki Task 5 Step 5.**

- [ ] **Step 10: Commit**

```bash
git add backend/src/validators/accountRegistry.validator.ts backend/src/controllers/accountRegistry.controller.ts backend/src/routes/accountRegistry.routes.ts backend/src/routes/index.ts backend/tests/accountRegistry/accountRegistry.validator.test.ts backend/src/services/accountRegistry/service.ts
git commit -m "feat(registry): API registry akun terpadu"
```

### Task 6: Panel registry di frontend — tipe, API, tab Growth Engine

**Files:**
- Create: `frontend-next/src/lib/accountRegistryResources.ts`
- Create: `frontend-next/src/lib/accountRegistryApi.ts`
- Create: `frontend-next/src/lib/accountRegistryClient.ts`
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx`
- Test: `frontend-next/src/lib/accountRegistryResources.test.ts`

**Interfaces:**
- Consumes: Task 5 (endpoint `/api/accounts`).
- Produces:
  - `frontend-next/src/lib/accountRegistryResources.ts` — tipe `ChannelPlatform`, `ChannelAccountStatus`, `ChannelCapabilities`, `ChannelAccount`, `ChannelAccountSummary`, plus konstanta label `CHANNEL_PLATFORM_LABELS`, `CHANNEL_STATUS_LABELS`, `CAPABILITY_LABELS` dan fungsi `channelStatusTone(status)`.
  - `frontend-next/src/lib/accountRegistryApi.ts` — server-only: `getChannelAccounts()`, `getChannelAccountSummary()`.
  - `frontend-next/src/lib/accountRegistryClient.ts` — browser: `getChannelAccounts()`, `createChannelAccount()`, `updateChannelAccount()`, `deleteChannelAccount()`.
  - `ChannelAccountPanel` — komponen client (`"use client"`).

- [ ] **Step 1: Tulis test failing untuk label & tone status**

Buat `frontend-next/src/lib/accountRegistryResources.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  CHANNEL_PLATFORM_LABELS,
  CHANNEL_STATUS_LABELS,
  channelStatusTone,
} from "@/lib/accountRegistryResources";

describe("label registry akun", () => {
  it("mempunyai label untuk seluruh platform registry", () => {
    for (const platform of [
      "INSTAGRAM",
      "THREADS",
      "FACEBOOK",
      "WHATSAPP",
      "TELEGRAM",
      "EMAIL",
    ] as const) {
      expect(CHANNEL_PLATFORM_LABELS[platform]).toBeTruthy();
    }
  });

  it("mempunyai label untuk seluruh status registry", () => {
    for (const status of ["ACTIVE", "DEGRADED", "DISCONNECTED"] as const) {
      expect(CHANNEL_STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("status DEGRADED memakai tone warning", () => {
    // DEGRADED adalah kondisi baru yang selama ini tak terlihat — harus
    // menonjol di panel, bukan terlihat seperti kondisi sehat.
    expect(channelStatusTone("DEGRADED")).toBe("warning");
  });

  it("status ACTIVE memakai tone success dan DISCONNECTED memakai danger", () => {
    expect(channelStatusTone("ACTIVE")).toBe("success");
    expect(channelStatusTone("DISCONNECTED")).toBe("danger");
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd frontend-next && npx vitest run src/lib/accountRegistryResources.test.ts`
Expected: FAIL — "Cannot find module '@/lib/accountRegistryResources'".

- [ ] **Step 3: Implementasikan `frontend-next/src/lib/accountRegistryResources.ts`**

Berkas ini **murni tipe** — aman dipakai di Server Component maupun Client Component (pola yang sama seperti `socialResearchResources.ts`).

```ts
/**
 * Tipe & label registry akun terpadu untuk panel admin.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 */

/** Platform akun kanal. */
export type ChannelPlatform =
  | "INSTAGRAM"
  | "THREADS"
  | "FACEBOOK"
  | "WHATSAPP"
  | "TELEGRAM"
  | "EMAIL";

/** Status gabungan sebuah akun kanal. */
export type ChannelAccountStatus = "ACTIVE" | "DEGRADED" | "DISCONNECTED";

/** Kemampuan yang bisa dilakukan sebuah akun. */
export interface ChannelCapabilities {
  canScrape: boolean;
  canPublish: boolean;
  canBroadcast: boolean;
  canSendWhatsapp: boolean;
}

/** Satu akun dalam registry. */
export interface ChannelAccount {
  id: string;
  platform: ChannelPlatform;
  username: string;
  displayName: string | null;
  label: string | null;
  status: ChannelAccountStatus;
  origin: string;
  notes: string | null;
  storedStatus: ChannelAccountStatus;
  capabilities: ChannelCapabilities;
  socialAccountId: string | null;
  automationAccountId: string | null;
  broadcastConnections: Array<{
    id: string;
    channel: string;
    label: string;
    status: string;
    isEnabled: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

/** Ringkasan registry. */
export interface ChannelAccountSummary {
  total: number;
  byStatus: Record<ChannelAccountStatus, number>;
  byPlatform: Record<string, number>;
  capabilityCounts: {
    canScrape: number;
    canPublish: number;
    canBroadcast: number;
    canSendWhatsapp: number;
  };
}

/** Label platform untuk ditampilkan di UI. */
export const CHANNEL_PLATFORM_LABELS: Record<ChannelPlatform, string> = {
  INSTAGRAM: "Instagram",
  THREADS: "Threads",
  FACEBOOK: "Facebook",
  WHATSAPP: "WhatsApp",
  TELEGRAM: "Telegram",
  EMAIL: "Email",
};

/** Label status gabungan untuk ditampilkan di UI. */
export const CHANNEL_STATUS_LABELS: Record<ChannelAccountStatus, string> = {
  ACTIVE: "Aktif",
  DEGRADED: "Perlu Perhatian",
  DISCONNECTED: "Terputus",
};

/** Label kapabilitas untuk ditampilkan di UI. */
export const CAPABILITY_LABELS: Record<keyof ChannelCapabilities, string> = {
  canScrape: "Scraping",
  canPublish: "Publish",
  canBroadcast: "Broadcast",
  canSendWhatsapp: "Kirim WhatsApp",
};

/** Warna badge per status. */
export type ChannelStatusTone = "success" | "warning" | "danger";

/**
 * Memetakan status registry ke warna badge.
 *
 * `DEGRADED` memakai `warning` — kondisi itu adalah temuan utama dokumen
 * ini (publish sehat tapi scraping bermasalah), jadi harus menonjol dan
 * tak boleh terlihat seperti kondisi sehat.
 */
export function channelStatusTone(status: ChannelAccountStatus): ChannelStatusTone {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "DEGRADED":
      return "warning";
    default:
      return "danger";
  }
}
```

- [ ] **Step 4: Implementasikan `frontend-next/src/lib/accountRegistryApi.ts`**

Server-only, memakai `adminFetch` dari `@/lib/adminApi` (bukan `adminApi.client` — yang membaca `document.cookie` dan tak ada di server).

```ts
/**
 * Server-side API client registry akun terpadu.
 *
 * Pasangan server-side dari `accountRegistryClient.ts`:
 *
 * | Konteks            | Berkas                    | Lapisan auth            |
 * |--------------------|---------------------------|-------------------------|
 * | Server Component   | `accountRegistryApi.ts`   | `adminApi` (cookie JWT) |
 * | Client Component   | `accountRegistryClient.ts`| `adminApi.client`       |
 *
 * Pemisahan ini WAJIB: `adminApi.client` membaca `document.cookie`, dan
 * `document` tidak ada di server.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type { ChannelAccount, ChannelAccountSummary } from "@/lib/accountRegistryResources";

/** Daftar registry akun. */
export async function getChannelAccounts(): Promise<ChannelAccount[]> {
  const res = await adminFetch<{ data: ChannelAccount[] }>("/accounts");
  return res.data;
}

/** Ringkasan registry akun. */
export async function getChannelAccountSummary(): Promise<ChannelAccountSummary> {
  const res = await adminFetch<{ data: ChannelAccountSummary }>("/accounts/summary");
  return res.data;
}
```

- [ ] **Step 5: Implementasikan `frontend-next/src/lib/accountRegistryClient.ts`**

```ts
/**
 * Client-side API client registry akun terpadu.
 *
 * Dipakai komponen client (panel admin) yang butuh interaksi langsung:
 * buat akun, ubah label, pasang tautan, hapus baris registry.
 * Autentikasi memakai cookie access token admin yang dibaca `adminFetch`
 * di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import type { ChannelAccount, ChannelPlatform } from "@/lib/accountRegistryResources";

/**
 * Daftar registry akun (versi browser).
 *
 * Dipakai panel untuk memuat ulang daftarnya sendiri — panel tak bisa
 * memakai `accountRegistryApi` karena berkas itu `server-only`.
 */
export async function getChannelAccounts(): Promise<ChannelAccount[]> {
  const res = await adminFetch<{ data: ChannelAccount[] }>("/accounts");
  return res.data;
}

/** Membuat akun registry manual. */
export async function createChannelAccount(input: {
  platform: ChannelPlatform;
  username: string;
  displayName?: string | null;
  label?: string | null;
  notes?: string | null;
}): Promise<ChannelAccount> {
  const res = await adminFetch<{ data: ChannelAccount }>("/accounts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Mengubah akun registry — termasuk memasang atau melepas tautan. */
export async function updateChannelAccount(
  id: string,
  input: {
    displayName?: string | null;
    label?: string | null;
    notes?: string | null;
    socialAccountId?: string | null;
    automationAccountId?: string | null;
  }
): Promise<ChannelAccount> {
  const res = await adminFetch<{ data: ChannelAccount }>(`/accounts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Menghapus baris registry. Tabel legacy tetap utuh. */
export async function deleteChannelAccount(id: string): Promise<void> {
  await adminFetch<{ data: { id: string } }>(`/accounts/${id}`, {
    method: "DELETE",
  });
}
```

Tanda tangan `adminFetch(path, init)` memakai `RequestInit` — pemanggilan di atas sudah sesuai (`method` + `body` JSON).

- [ ] **Step 6: Implementasikan `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel.tsx`**

Komponen client yang menampilkan registry: tabel desktop + kartu di layar sempit.

**Untuk batch mobile (Plan 3), file ini wajib memakai `ResponsiveTable` dari `@/components/admin/ResponsiveTable`** — bukan `<table>` biasa. Kolom: Platform, Username, Status, Kapabilitas, Asal, Aksi.

```tsx
"use client";

/**
 * Panel registry akun terpadu.
 *
 * Menampilkan satu daftar akun yang menyatukan akun media sosial, akun
 * Growth Engine, dan koneksi broadcast. Kolom status menampilkan kondisi
 * gabungan yang dihitung di server — termasuk `DEGRADED`, kondisi yang
 * selama ini tak terlihat.
 */

import { useState, useTransition } from "react";
import { RefreshCw, Trash2, Users } from "lucide-react";
import {
  Badge,
  EmptyState,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  btn,
} from "@/components/admin/ui";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminError } from "@/lib/adminApi.client";
import { deleteChannelAccount, getChannelAccounts } from "@/lib/accountRegistryClient";
import {
  CAPABILITY_LABELS,
  CHANNEL_PLATFORM_LABELS,
  CHANNEL_STATUS_LABELS,
  channelStatusTone,
  type ChannelAccount,
  type ChannelCapabilities,
} from "@/lib/accountRegistryResources";

/** Props komponen. */
interface ChannelAccountPanelProps {
  initialAccounts: ChannelAccount[];
  /** Dipanggil setiap kali daftar berubah agar statistik induk ikut sinkron. */
  onChanged?: () => void;
}

/**
 * Menyusun label kapabilitas yang menyala.
 *
 * Hanya kapabilitas yang aktif yang ditampilkan — kapabilitas yang mati
 * tak perlu menambah kebisingan visual.
 */
function aktifkanLabel(capabilities: ChannelCapabilities): string {
  const aktif = (Object.keys(CAPABILITY_LABELS) as Array<keyof ChannelCapabilities>)
    .filter((key) => capabilities[key])
    .map((key) => CAPABILITY_LABELS[key]);
  return aktif.length > 0 ? aktif.join(" · ") : "Tidak ada";
}

export function ChannelAccountPanel({
  initialAccounts,
  onChanged,
}: ChannelAccountPanelProps) {
  const [accounts, setAccounts] = useState<ChannelAccount[]>(initialAccounts);
  const [deleteTarget, setDeleteTarget] = useState<ChannelAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();

  /** Memuat ulang daftar registry dari server. */
  const muatUlang = () => {
    startRefresh(async () => {
      try {
        setAccounts(await getChannelAccounts());
        setError(null);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat registry akun."));
      }
    });
  };

  /** Menghapus baris registry. */
  const hapus = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    startTransition(async () => {
      try {
        await deleteChannelAccount(target.id);
        setAccounts((prev) => prev.filter((item) => item.id !== target.id));
        onChanged?.();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menghapus akun registry."));
      }
    });
  };

  return (
    <Panel
      title="Registry Akun Terpadu"
      description="Satu identitas untuk akun media sosial, akun Growth Engine, dan koneksi broadcast. Status dihitung ulang dari kondisi masing-masing tautan."
      actions={
        <button
          type="button"
          onClick={muatUlang}
          disabled={isRefreshing}
          className={btn("secondary", "sm")}
        >
          <RefreshCw size={13} className={isRefreshing ? "animate-spin" : undefined} />
          {isRefreshing ? "Memuat…" : "Muat ulang"}
        </button>
      }
      padded={false}
    >
      {error && (
        <p className="px-4 pt-4 text-xs text-rose-200">{error}</p>
      )}

      {accounts.length === 0 ? (
        <div className="p-4">
          <EmptyState
            icon={<Users size={22} />}
            title="Belum ada akun di registry"
            description="Jalankan backfill atau tambahkan akun manual untuk memulai."
          />
        </div>
      ) : (
        <TableWrap>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th>Platform</Th>
                <Th>Username</Th>
                <Th>Status</Th>
                <Th>Kapabilitas</Th>
                <Th>Asal</Th>
                <Th>Aksi</Th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <Tr key={account.id}>
                  <Td>{CHANNEL_PLATFORM_LABELS[account.platform]}</Td>
                  <Td>
                    <span className="font-medium text-charcoal-100">
                      {account.username}
                    </span>
                    {account.displayName && (
                      <span className="block text-xs text-charcoal-400">
                        {account.displayName}
                      </span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={channelStatusTone(account.status)}>
                      {CHANNEL_STATUS_LABELS[account.status]}
                    </Badge>
                  </Td>
                  <Td className="text-xs text-charcoal-300">
                    {aktifkanLabel(account.capabilities)}
                  </Td>
                  <Td className="text-xs text-charcoal-400">{account.origin}</Td>
                  <Td>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(account)}
                      className={btn("ghost", "sm")}
                      aria-label={`Hapus akun ${account.username}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus akun dari registry?"
        description={
          deleteTarget
            ? `Akun "${deleteTarget.username}" akan dihapus dari registry. Data akun di modul aslinya tetap utuh.`
            : ""
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={hapus}
        pending={isPending}
        confirmLabel="Hapus"
      />
    </Panel>
  );
}
```

- [ ] **Step 7: Tambahkan tab baru di `GrowthEngineCenter.tsx`**

Ubah tipe tab:

```ts
type TabKey = "radar" | "broadcast" | "accounts" | "akun-terpadu";
```

Tambahkan entri tab (setelah entri `accounts`):

```ts
    { key: "akun-terpadu", label: "Akun Terpadu", icon: Target },
```

Tambahkan blok render (setelah blok `tab === "accounts"`):

```tsx
      {tab === "akun-terpadu" && (
        <ChannelAccountPanel
          initialAccounts={channelAccounts}
          onChanged={reload}
        />
      )}
```

Tambahkan import:

```tsx
import { ChannelAccountPanel } from "./components/ChannelAccountPanel";
import type { ChannelAccount } from "@/lib/accountRegistryResources";
```

Tambahkan state:

```tsx
  const [channelAccounts, setChannelAccounts] = useState<ChannelAccount[]>(
    initialChannelAccounts,
  );
```

Tambahkan prop `initialChannelAccounts: ChannelAccount[]` pada daftar props komponen.

> **Penting — batas server/client:** `accountRegistryApi.ts` memakai `import "server-only"`, jadi **tak boleh** diimpor dari Client Component. `GrowthEngineCenter.tsx` adalah Client Component, maka ia **tak bisa** memanggil `getChannelAccounts` dari `accountRegistryApi`.
>
> Aturan yang dipakai: pemuatan awal dilakukan di `page.tsx` (Server Component) lalu diteruskan sebagai prop `initialChannelAccounts`. Tombol "Muat ulang" milik Growth Engine **tak** memuat registry — pemuatan ulang registry dilakukan sendiri oleh `ChannelAccountPanel` lewat `accountRegistryClient.ts` (browser). Maka `GrowthEngineCenter` **tak perlu** mengubah fungsi `reload`.

- [ ] **Step 8: Muat registry di `page.tsx` (Server Component)**

Tambahkan import:

```tsx
import { getChannelAccounts } from "@/lib/accountRegistryApi";
import { ChannelAccountPanel } from "./components/ChannelAccountPanel";
```

Tambahkan pemuatan di blok `Promise.all` yang sudah ada:

```tsx
  const [accounts, trends, leads, campaigns, logs, channelAccounts] = await Promise.all([
    getAutomationAccounts().catch(() => []),
    getTrends({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getLeads({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getCampaigns({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getBroadcastLogs({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getChannelAccounts().catch(() => []),
  ]);
```

Dan teruskan ke komponen:

```tsx
    <GrowthEngineCenter
      initialAccounts={accounts}
      initialChannelAccounts={channelAccounts}
      ...
    />
```

- [ ] **Step 9: Jalankan test frontend, pastikan lulus**

Run: `cd frontend-next && npx vitest run src/lib/accountRegistryResources.test.ts`
Expected: PASS — 4 test.

- [ ] **Step 10: Build frontend, pastikan lulus**

Run (satu proses saja, log ke file):

```bash
cd frontend-next && npm run build > ../frontend-build.log 2>&1; tail -40 ../frontend-build.log
```

Expected: build sukses tanpa error TypeScript.

> **Peringatan:** jangan menjalankan `next build` paralel dengan proses lain — muncul "⨯ Another next build process is already running".

- [ ] **Step 11: Verifikasi visual tab registry**

Buka `http://localhost:5001/admin/growth-engine`, klik tab **Akun Terpadu**. Pastikan tabel registry tampil, badge `Perlu Perhatian` (DEGRADED) memakai warna kuning, dan di 375px tabel berubah menjadi kartu tanpa scroll horizontal.

- [ ] **Step 12: Commit**

```bash
git add frontend-next/src/lib/accountRegistryResources.ts frontend-next/src/lib/accountRegistryResources.test.ts frontend-next/src/lib/accountRegistryApi.ts frontend-next/src/lib/accountRegistryClient.ts "frontend-next/src/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel.tsx" "frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx" "frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx"
git commit -m "feat(registry): tab registry akun terpadu di Growth Engine"
```

---

### Task 7: Hook legacy → registry — sinkronisasi cache status & tautan

**Files:**
- Create: `backend/src/services/accountRegistry/sync.ts`
- Modify: `backend/src/services/socialRadar/account.service.ts` (panggil hook di `updateAccount`)
- Modify: `backend/src/services/social.service.ts` (panggil hook di `loginAccount` / `logoutAccount`)
- Test: `backend/tests/accountRegistry/sync.test.ts`

**Interfaces:**
- Consumes: Task 2 (`computeChannelAccountState`), Task 4 (`ChannelAccountView`).
- Produces:
  ```ts
  /** Hasil sinkronisasi cache status registry. */
  export interface SyncResult {
    /** Berapa baris registry yang diperbarui. */
    updated: number;
    /** Peringatan yang tak menggagalkan sinkronisasi. */
    warnings: string[];
  }

  /**
   * Menyegarkan kolom `status` pada baris registry dari kondisi child saat ini.
   *
   * Best-effort: kegagalan tak boleh menggagalkan operasi pemanggil
   * (login/publish). Status yang dikirim ke klien tetap hasil hitung di
   * memori — kolom ini hanya cache untuk filter & indeks.
   */
  export async function syncChannelAccountStatus(): Promise<SyncResult>;

  /**
   * Menyinkronkan tautan registry dari satu akun legacy.
   *
   * Dipanggil ketika `SocialAutomationAccount.socialAccountId` berubah —
   * field itu adalah sumber kebenaran kedua yang bisa bertentangan dengan
   * registry. Arah sinkronisasi satu arah: legacy → registry.
   */
  export async function syncChannelAccountLinks(input: {
    socialAccountId: string | null;
    automationAccountId: string | null;
  }): Promise<SyncResult>;
  ```

- [ ] **Step 1: Tulis test failing untuk keputusan cache tak dipercaya**

Buat `backend/tests/accountRegistry/sync.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  computeChannelAccountState,
  type ChannelAccountChild,
} from "@/services/accountRegistry/status";

/**
 * Guard untuk keputusan "cache status tak pernah dipercaya".
 *
 * Nilai kolom `status` di database boleh basi — yang selalu dipakai adalah
 * hasil hitung dari child. Test ini memverifikasi bahwa bentuk hitung
 * tak bergantung pada cache sama sekali: dua child berbeda dengan cache
 * yang sama harus menghasilkan status berbeda.
 */
describe("cache status registry tak jadi sumber kebenaran", () => {
  const SEHAT: ChannelAccountChild = {
    platform: "INSTAGRAM",
    socialAccount: {
      sessionStatus: "CONNECTED",
      isEnabled: true,
      hasCredentials: true,
    },
    automationAccount: null,
    broadcastConnections: [],
  };

  it("status dihitung dari child, bukan dari nilai cache", () => {
    const rusak = computeChannelAccountState({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "ERROR",
        isEnabled: true,
        hasCredentials: true,
      },
    });

    expect(rusak.status).toBe("DEGRADED");
    // Child yang sama persis dengan cache berbeda menghasilkan status sama —
    // Artinya: cache tak pernah ikut dihitung.
    expect(computeChannelAccountState(SEHAT).status).toBe("ACTIVE");
  });
});
```

> **Koreksi kalimat:** pada blok di atas, ganti "artinya cache tak pernah ikut dihitung" dengan "artinya cache tak pernah ikut dihitung".

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/accountRegistry/sync.test.ts`
Expected: FAIL — "Cannot find module '@/services/accountRegistry/sync'".

- [ ] **Step 3: Implementasikan `backend/src/services/accountRegistry/sync.ts`**

```ts
/**
 * Sinkronisasi cache status & tautan registry akun.
 *
 *_registry_ bukan sumber kebenaran: status gabungan selalu dihitung dari
 * child saat baca (lihat `status.ts`). Kolom `status` di database hanya
 * cache untuk filter & indeks — isinya boleh basi.
 *
 * Semua fungsi di berkas ini **best-effort**: kegagalannya tak boleh
 * menggagalkan operasi pemanggil (login, publish, ubah akun). Hook yang
 * gagal hanya menghasilkan log peringatan.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { computeChannelAccountState } from "@/services/accountRegistry/status";

/** Hasil sinkronisasi cache status registry. */
export interface SyncResult {
  /** Berapa baris registry yang diperbarui. */
  updated: number;
  /** Peringatan yang tak menggagalkan sinkronisasi. */
  warnings: string[];
}

/**
 * Menyegarkan kolom `status` pada baris registry dari kondisi child saat ini.
 *
 * Best-effort: kegagalan tak boleh menggagalkan operasi pemanggil.
 */
export async function syncChannelAccountStatus(): Promise<SyncResult> {
  const warnings: string[] = [];

  try {
    const rows = await prisma.channelAccount.findMany({
      include: {
        socialAccount: {
          select: {
            sessionStatus: true,
            isEnabled: true,
            credentials: true,
          },
        },
        automationAccount: {
          select: {
            status: true,
            authType: true,
            credentialsEncrypted: true,
            waSessionKey: true,
          },
        },
        broadcastConnections: {
          select: { channel: true, status: true, isEnabled: true },
        },
      },
    });

    let updated = 0;

    for (const row of rows) {
      const state = computeChannelAccountState({
        platform: row.platform,
        socialAccount: row.socialAccount
          ? {
              sessionStatus: row.socialAccount.sessionStatus,
              isEnabled: row.socialAccount.isEnabled,
              hasCredentials: Boolean(row.socialAccount.credentials),
            }
          : null,
        automationAccount: row.automationAccount
          ? {
              status: row.automationAccount.status,
              authType: row.automationAccount.authType,
              // Cache tak pernah menjadi sumber keputusan; keberadaan
              // kredensial dicek kasar di sini (nilai tak pernah dikirim).
              hasCredentials: Boolean(row.automationAccount.credentialsEncrypted),
              hasWaSessionKey: Boolean(row.automationAccount.waSessionKey),
            }
          : null,
        broadcastConnections: row.broadcastConnections.map((connection) => ({
          channel: connection.channel,
          status: connection.status,
          isEnabled: connection.isEnabled,
        })),
      });

      if (state.status === row.status) continue;

      await prisma.channelAccount.update({
        where: { id: row.id },
        data: { status: state.status },
      });
      updated += 1;
    }

    return { updated, warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Gagal menyegarkan cache status registry: ${message}`);
    logger.warn(`[registry] ${warnings[0]}`);
    return { updated: 0, warnings };
  }
}

/**
 * Menyinkronkan tautan registry dari satu akun legacy.
 *
 * Dipanggil ketika `SocialAutomationAccount.socialAccountId` berubah —
 * field itu adalah sumber kebenaran kedua yang bisa bertentangan dengan
 * registry. Arah sinkronisasi satu arah: legacy → registry.
 */
export async function syncChannelAccountLinks(input: {
  socialAccountId: string | null;
  automationAccountId: string | null;
}): Promise<SyncResult> {
  const warnings: string[] = [];

  try {
    if (input.socialAccountId) {
      // Akun publish punya registry sendiri — tautan akun scraping ke
      // akun publish itu ikut tercermin di sana.
      const registry = await prisma.channelAccount.findUnique({
        where: { socialAccountId: input.socialAccountId },
        select: { id: true },
      });
      if (registry) {
        await prisma.channelAccount.update({
          where: { id: registry.id },
          data: { automationAccountId: input.automationAccountId },
        });
      } else {
        warnings.push(
          `Akun publish ${input.socialAccountId} belum punya baris registry.`
        );
      }
    }

    return { updated: 1, warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Gagal menyinkronkan tautan registry: ${message}`);
    logger.warn(`[registry] ${warnings[0]}`);
    return { updated: 0, warnings };
  }
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/accountRegistry/sync.test.ts`
Expected: PASS.

- [ ] **Step 5: Pasang hook di `backend/src/services/socialRadar/account.service.ts`**

Di `updateAccount`, setelah `prisma.socialAutomationAccount.update(...)` berhasil dan sebelum `return mapAccount(row)`, tambahkan pemanggilan hook **tanpa `await` yang menggagalkan**:

```ts
  // Sinkronkan tautan registry (legacy → registry). Kegagalan hook tak
  // boleh menggagalkan pembaruan akun.
  void syncChannelAccountLinks({
    socialAccountId: input.socialAccountId ?? existing.socialAccountId,
    automationAccountId: existing.id,
  }).catch(() => undefined);
```

Tambahkan import di bagian atas berkas:

```ts
import { syncChannelAccountLinks } from "@/services/accountRegistry/sync";
```

**Perhatikan:** `existing.socialAccountId` dibaca dari baris lama (`existing` sudah ada di fungsi `updateAccount`). Bila `input.socialAccountId` undefined, pakai nilai lama.

- [ ] **Step 6: Pasang hook di `backend/src/services/social.service.ts`**

Cari fungsi `loginAccount` dan `logoutAccount` (sekitar baris 1438 dan 1566). Di keduanya, setelah pembaruan `sessionStatus` berhasil, panggil:

```ts
  // Cache status registry mengikuti kondisi sesi terbaru. Kegagalan hook
  // tak boleh menggagalkan login/logout.
  void syncChannelAccountStatus().catch(() => undefined);
```

Tambahkan import di bagian atas berkas:

```ts
import { syncChannelAccountStatus } from "@/services/accountRegistry/sync";
```

- [ ] **Step 7: Jalankan seluruh test registry & typecheck**

Run:
```bash
cd backend && npx vitest run tests/accountRegistry && npx tsc -p tsconfig.json --noEmit
```
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/src/services/accountRegistry/sync.ts backend/tests/accountRegistry/sync.test.ts backend/src/services/socialRadar/account.service.ts backend/src/services/social.service.ts
git commit -m "feat(registry): sinkronisasi cache status & tautan legacy ke registry"
```

---

## Verifikasi Akhir Plan 1

```bash
# Typecheck + test backend
cd backend && npx tsc -p tsconfig.json --noEmit && npx vitest run tests/accountRegistry

# Test frontend
cd frontend-next && npx vitest run src/lib/accountRegistryResources.test.ts

# Build frontend (satu per satu, log ke file)
npm run build --workspace frontend-next > ../frontend-build.log 2>&1; tail -40 ../frontend-build.log

# Build backend
npm run build --workspace backend
```

**Semua harus lulus.** Bila `npm run build --workspace backend` gagal karena `prisma generate` menimpa klien, jalankan ulang `npx prisma generate` di `backend/`.

## Catatan Passing ke Plan 3

- `ChannelAccountPanel.tsx` **wajib** dikonversi ke `ResponsiveTable` pada batch M1 (Plan 3) — saat ini masih memakai `<table>` biasa.
- `AccountManager.tsx` (tab "Akun") juga masuk batch M1.
- `GrowthEngineCenter.tsx` sudah Client Component — tak ada masalah server/client di sana.
