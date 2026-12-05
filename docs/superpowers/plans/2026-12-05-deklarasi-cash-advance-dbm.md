# Deklarasi Cash Advance (DBM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul cash advance / uang muka (DBM): satu dokumen per proyek untuk mendeklarasikan berapa persen dari nilai kontrak yang dimuka, beserta persetujuan atasan, pencairan, dan pemotongannya otomatis dari termin pertama.

**Architecture:** Backend Prisma model `CashAdvance` + enum `CashAdvanceStatus`, service `cashAdvance.service.ts` yang memegang seluruh aturan alur dan perhitungan, plus helper murni `cashAdvance/calc.ts` (`computeAdvanceAmount`, `disbursedAdvanceTotal`) yang bisa diuji tanpa I/O. Potongan termin terjadi di `billing.service.ts`: `billedSoFar` ditambah total DBM berstatus `CAIR`, sehingga `currentValue` termin pertama otomatis berkurang. Frontend: satu halaman global `/admin/cash-advances` + tab per proyek `cash-advances`, tipe murni di `src/lib/cashAdvance.ts`.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Vitest 4.1.12 · React 19 / Next.js 16 App Router · Tailwind v4 · lucide-react

**Spec:** `docs/superpowers/specs/2026-12-05-deklarasi-cash-advance-dbm-design.md` — plan ini mengargumen dari spec tersebut; spec travels with it, executors read both.

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src` (`backend/vitest.config.mts`). Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL **idempoten** (`DO $$ ... EXCEPTION WHEN duplicate_object`), pola sama seperti `20261126120000_add_research_sources`.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya. FK baru `onDelete: Cascade` untuk `CashAdvance.rabId` (dokumen ikut hilang bersama proyeknya, seperti `ProjectSubmission`).
- **Nilai kontrak = `Rab.subtotal`** (sebelum PPN), bukan `Rab.total`. Basis yang sama dipakai `ProgressBilling.currentValue`.
- **Nominal DBM selalu dihitung server** (`computeAdvanceAmount`). Nilai `amount` dari klien tidak pernah dipercaya — validator tidak menerima field `amount`.
- **Potong termin hanya berlaku untuk DBM berstatus `CAIR`.** DBM `APPROVED_INTERNAL` hanya *meng reserving* batas, tidak memotong termin.
- **Setelah `APPROVED_INTERNAL`, isi DBM tidak bisa diubah** — persetujuan tidak boleh menempel pada dokumen yang isinya sudah berubah.
- Nomor dokumen memakai `allocateDocumentNumber` dengan seri baru `DBM` (`DOCUMENT_SERIES` di `backend/src/services/documentNumber.service.ts`), tanpa kode perusahaan (seperti `AJU-*`).
- Mutasi DBM **wajib** `recordAudit` di controller (entity `"CashAdvance"`), mengikuti `projectDoc.controller.ts`.
- Pustaka frontend: `src/lib/cashAdvance.ts` (tipe murni, **tanpa** `server-only`), `src/lib/cashAdvanceApi.ts` (server-only, `adminFetch`), server action di `src/app/admin/(dashboard)/cash-advances/actions.ts`.
- Task frontend **wajib** `npm run lint` (workspace frontend-next) dan `npm run typecheck` (workspace backend) hijau sebelum commit.
- **Perintah test frontend**: `cd frontend-next && ../node_modules/.bin/vitest run <path>` — `frontend-next` tidak punya folder `node_modules/.bin` sendiri, jadi binary diambil dari root workspace.
- **Test service (bukan controller):** panggil service langsung (`createCashAdvance(...)`), **bukan** handler Express. `asyncHandler` mengembalikan `void` dan meneruskan error ke `next`, jadi `await expect(handler(...)).rejects.toThrow()` selalu gagal meski implementasinya benar.
- **Mock Prisma wajib `vi.hoisted()`** — factory `vi.mock` dievaluasi sebelum deklarasi biasa, sehingga referring `findUnique` langsung ledak "Cannot access before initialization".

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris dipin satu test di plan ini.

1. **Klien ditagih ganda** — DBM dicairkan tapi termin pertama tetap penuh → total termin + DBM melebihi nilai kontrak. → Task 5 (test `billedSoFar` menyertakan DBM `CAIR`).
2. **DBM disetujui tapi belum dicairkan ikut mengurangi termin** → uang muka yang belum keluar memotong tagihan, klien ditagih kurang. → Task 5 (test: DBM `APPROVED_INTERNAL` **tidak** memotong termin).
3. **Nominal DBM dari klien dipercaya** — percent 10 tapi amount dikirim 1 miliar → nilai kontrak tidak berlaku. → Task 3 (test: `amount` dihitung server dari `Rab.subtotal`).
4. **Total DBM melebihi nilai kontrak** — dua DBM masing-masing 60% pada proyek yang sama → total 120% dan termin jadi negatif. → Task 3 (test: approval kedua ditolak dengan pesan menyebut DBM).
5. **Nilai kontrak RAB berubah setelah DBM terbit** → nominal DBM ikut berubah diam-diam. → Task 3 (test: `contractValue` dibekukan, `amount` tidak berubah saat RAB diedit).

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/prisma/schema.prisma` | Model `CashAdvance`, enum `CashAdvanceStatus`, relasi `Rab.cashAdvances` + `User.cashAdvancesRequested/Reviewed`. |
| `backend/prisma/migrations/20261205090000_add_cash_advance/migration.sql` | **Baru.** SQL idempoten: enum + tabel + index + FK. |
| `backend/src/services/cashAdvance/calc.ts` | **Baru.** Helper murni: `computeAdvanceAmount`, `contractValueOf`, `advanceLimitError`, `disbursedAdvanceTotal`. Tanpa I/O. |
| `backend/src/services/cashAdvance.service.ts` | **Baru.** CRUD + transisi status + nomor dokumen + snapshot `contractValue`. |
| `backend/src/validators/cashAdvance.validator.ts` | **Baru.** Skema Zod: create, update, review, disburse. |
| `backend/src/controllers/cashAdvance.controller.ts` | **Baru.** Handler HTTP + `recordAudit`. |
| `backend/src/routes/cashAdvance.routes.ts` | **Baru.** Route `/api/cash-advances/*`. |
| `backend/src/routes/index.ts` | **Modify.** Registrasi `cashAdvanceRoutes` (baris setelah `router.use("/submissions", ...)`). |
| `backend/src/services/documentNumber.service.ts` | **Modify.** Tambah seri `DBM: { code: "DBM", withOrg: false }`. |
| `backend/src/services/billing.service.ts` | **Modify.** `billedSoFar` menyertakan total DBM `CAIR` per RAB. |
| `backend/tests/cashAdvance/calc.test.ts` | **Baru.** Test helper murni (tanpa DB). |
| `backend/tests/cashAdvance.service.test.ts` | **Baru.** Test service dengan Prisma di-mock (tanpa DB). |
| `backend/tests/cashAdvance.billing.test.ts` | **Baru.** Test integrasi DBM ↔ termin (Prisma di-mock). |
| `backend/tests/cashAdvance.schema.test.ts` | **Baru.** Test skema nyata di DB (pola `tests/projectMonitor/schema.test.ts`). |
| `backend/tests/cashAdvance.routes.test.ts` | **Baru.** Test rute: endpoint terdaftar & route statis di atas route ber-parameter. |
| `frontend-next/src/lib/cashAdvance.ts` | **Baru.** Tipe murni + label status + tone badge. |
| `frontend-next/src/lib/cashAdvanceApi.ts` | **Baru.** Server-only client (`adminFetch`). |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/page.tsx` | **Baru.** Halaman global: daftar DBM lintas proyek + saringan status. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` | **Baru.** Komponen klien: tabel + aksi alur. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx` | **Baru.** Formulir buat/sunting (persen, catatan). |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` | **Baru.** Server action (`"use server"`). |
| `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx` | **Baru.** Tab per proyek. |
| `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/CashAdvanceProjectBoard.tsx` | **Baru.** Varian papan untuk satu proyek (reuse `CashAdvanceBoard`). |
| `frontend-next/src/components/admin/ProjectTabs.tsx` | **Modify.** Tambah tab `cash-advances`. |
| `frontend-next/src/components/admin/navRegistry.ts` | **Modify.** Tambah item menu "Cash Advance (DBM)" di grup Proyek. |
| `frontend-next/src/components/admin/cashAdvanceNav.test.ts` | **Baru.** Test menu & tab Cash Advance terdaftar. |

---

### Task 1: Skema Basis Data `CashAdvance`

**Files:**
- Modify: `backend/prisma/schema.prisma` (model `CashAdvance` + enum `CashAdvanceStatus`; relasi `Rab.cashAdvances`, `User.cashAdvancesRequested`, `User.cashAdvancesReviewed`)
- Create: `backend/prisma/migrations/20261205090000_add_cash_advance/migration.sql`
- Test: `backend/tests/cashAdvance.schema.test.ts`

**Interfaces:**
- Consumes: model `Rab` (id, subtotal), model `User` (id) yang sudah ada di `backend/prisma/schema.prisma`.
- Produces:
  - Prisma model `CashAdvance` dengan field: `id String @id @default(cuid())`, `number String @unique`, `rabId String`, `percent Decimal @db.Decimal(5, 2)`, `amount Decimal @db.Decimal(18, 2)`, `contractValue Decimal @db.Decimal(18, 2)`, `requestDate DateTime`, `disbursedAt DateTime?`, `transferRef String?`, `status CashAdvanceStatus @default(DRAFT)`, `notes String?`, `requestedById String`, `reviewedById String?`, `reviewedAt DateTime?`, `reviewNote String?`, `submittedAt DateTime?`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`; relasi `rab Rab @relation(fields: [rabId], references: [id], onDelete: Cascade)`, `requestedBy User @relation("CashAdvanceRequester", ...)`, `reviewedBy User? @relation("CashAdvanceReviewer", ...)`; `@@index([rabId])`, `@@index([status])`.
  - Prisma enum `CashAdvanceStatus { DRAFT SUBMITTED APPROVED_INTERNAL REJECTED CANCELLED CAIR }`.

- [ ] **Step 1: Tulis test yang gagal — skema CashAdvance tersedia**

Buat `backend/tests/cashAdvance.schema.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("skema cash advance", () => {
  it("model CashAdvance tersedia", async () => {
    const count = await prisma.cashAdvance.count();
    expect(typeof count).toBe("number");
  });

  it("tabel cash_advances dan enum status sesuai brief", async () => {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'cash_advances'`;
    expect(tables.map((t) => t.table_name)).toEqual(["cash_advances"]);

    const enumValues = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'CashAdvanceStatus'
      ORDER BY enumsortorder`;
    expect(enumValues.map((e) => e.enumlabel)).toEqual([
      "DRAFT", "SUBMITTED", "APPROVED_INTERNAL", "REJECTED", "CANCELLED", "CAIR",
    ]);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/cashAdvance.schema.test.ts`
Expected: FAIL — `Property 'cashAdvance' does not exist on type 'PrismaClient'` (model belum ada di schema).

- [ ] **Step 3: Tambahkan model & enum ke `backend/prisma/schema.prisma`**

Tambahkan enum `CashAdvanceStatus` di dekat enum `SubmissionStatus` (sekitar baris 3243), dan model `CashAdvance` setelah model `ProjectSubmissionItem`.

Model `Rab` gaining baris relasi (tambahkan di dalam `model Rab`):

```prisma
  cashAdvances  CashAdvance[]
```

Model `User` gaining dua baris relasi (di dalam `model User`):

```prisma
  cashAdvancesRequested CashAdvance[] @relation("CashAdvanceRequester")
  cashAdvancesReviewed  CashAdvance[] @relation("CashAdvanceReviewer")
```

- [ ] **Step 4: Buat migration SQL idempoten**

Buat `backend/prisma/migrations/20261205090000_add_cash_advance/migration.sql` dengan pola yang sama seperti `20261126120000_add_research_sources`: enum via `DO $$ BEGIN CREATE TYPE ... EXCEPTION WHEN duplicate_object THEN NULL; END $$;`, tabel via `CREATE TABLE IF NOT EXISTS "cash_advances" (...)` dengan kolom `id TEXT NOT NULL` (PK), `percent NUMERIC(5,2) NOT NULL`, `amount NUMERIC(18,2) NOT NULL`, `contractValue NUMERIC(18,2) NOT NULL`, `status "CashAdvanceStatus" NOT NULL DEFAULT 'DRAFT'`, FK `"CashAdvance_rabId_fkey" ... ON DELETE CASCADE ON UPDATE CASCADE`, FK ke `"User"` untuk `requestedById` (wajib, `ON DELETE RESTRICT`) dan `reviewedById` (nullable, `ON DELETE SET NULL`), index `CREATE INDEX IF NOT EXISTS "cash_advances_rabId_idx"` dan `"cash_advances_status_idx"`, unique `"cash_advances_number_key"`.

- [ ] **Step 5: Terapkan migration & generate client**

Run: `cd backend && npx prisma migrate deploy && npx prisma generate`
Expected: `Applied migration ... add_cash_advance` lalu `Generated Prisma Client`.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/cashAdvance.schema.test.ts`
Expected: PASS (2 test).

- [ ] **Step 7: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261205090000_add_cash_advance backend/tests/cashAdvance.schema.test.ts
git commit -m "feat(cash-advance): tambah model CashAdvance dan enum status"
```

---

### Task 2: Helper Perhitungan Murni (Tanpa I/O)

**Files:**
- Create: `backend/src/services/cashAdvance/calc.ts`
- Test: `backend/tests/cashAdvance/calc.test.ts`

**Interfaces:**
- Consumes: `Prisma.Decimal` dari `@prisma/client`; helper `money`, `percentOf`, `toDecimal` dari `@/utils/money`.
- Produces:
  - `contractValueOf(rab: { subtotal: DecimalLike }): Prisma.Decimal` — nilai kontrak = `Rab.subtotal`, dibulatkan uang.
  - `computeAdvanceAmount(contractValue: DecimalLike, percent: DecimalLike): Prisma.Decimal` — `contractValue × percent ÷ 100`, bulat 2 desimal, setengah ke atas.
  - `advanceLimitError(limit: DecimalLike, requested: DecimalLike): string` — kalimat galat Bahasa Indonesia yang menyebut sisa batas dan DBM. Menerima `DecimalLike` (Decimal / string / number) supaya bisa dipanggil langsung dari nilai aggregate Prisma tanpa konversi manual.
  - `disbursedAdvanceTotal(rows: Array<{ amount: DecimalLike }>): Prisma.Decimal` — jumlah nominal DBM dari baris yang sudah dicairkan (dipanggil hanya dengan baris berstatus `CAIR`).

- [ ] **Step 1: Tulis test yang gagal — perhitungan murni**

Buat `backend/tests/cashAdvance/calc.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  advanceLimitError,
  computeAdvanceAmount,
  contractValueOf,
  disbursedAdvanceTotal,
} from "@/services/cashAdvance/calc";

describe("computeAdvanceAmount", () => {
  it("menghitung 10% dari nilai kontrak sebelum PPN", () => {
    expect(computeAdvanceAmount("100000000", "10").toString()).toBe("10000000");
  });

  it("membulatkan ke 2 desimal, setengah ke atas", () => {
    expect(computeAdvanceAmount("1000", "3.33").toString()).toBe("33.3");
    expect(computeAdvanceAmount("1000", "0.005").toString()).toBe("0.05");
  });

  it("nol persen menghasilkan nominal nol", () => {
    expect(computeAdvanceAmount("5000000", "0").toString()).toBe("0");
  });
});

describe("contractValueOf", () => {
  it("memakai subtotal RAB, bukan total setelah PPN", () => {
    expect(contractValueOf({ subtotal: "88000000" }).toString()).toBe("88000000");
  });
});

describe("advanceLimitError", () => {
  it("menyebut sisa batas dan nominal yang diminta", () => {
    const pesan = advanceLimitError("5000000", "8000000");
    expect(pesan).toContain("DBM");
    expect(pesan).toContain("5.000.000");
    expect(pesan).toContain("8.000.000");
  });
});

describe("disbursedAdvanceTotal", () => {
  it("menjumlahkan nominal baris yang diberikan", () => {
    expect(disbursedAdvanceTotal([{ amount: "1000000" }, { amount: "2500000" }]).toString()).toBe("3500000");
  });

  it("nol bila tidak ada baris", () => {
    expect(disbursedAdvanceTotal([]).toString()).toBe("0");
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/cashAdvance/calc.test.ts`
Expected: FAIL — module `@/services/cashAdvance/calc` tidak ditemukan.

- [ ] **Step 3: Implementasikan `backend/src/services/cashAdvance/calc.ts`**

Berkas ini **murni** — tanpa import `prisma`, tanpa I/O. Isi:

- `contractValueOf(rab)` → `money(toDecimal(rab.subtotal))`.
- Semua fungsi menerima `DecimalLike` (alias dari `@/utils/money`: `Prisma.Decimal | string | number`) — nilai aggregate Prisma sering datang sebagai `Decimal | null`, jadi konversi harus tolerate|null.
- `computeAdvanceAmount(contractValue, percent)` → `money(toDecimal(contractValue).mul(toDecimal(percent)).div(100))`.
- `advanceLimitError(limit, requested)` → kalimat: `Total DBM pada proyek ini melebihi sisa batas. Sisa batas Rp X, DBM yang diminta Rp Y.` (angka diformat `id-ID` tanpa desimal, pakai `Intl.NumberFormat("id-ID")`; Masukan dikonversi dulu dengan `toDecimal`).
- `disbursedAdvanceTotal(rows)` → jumlah `toDecimal(row.amount)` dengan `money`.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/cashAdvance/calc.test.ts`
Expected: PASS (semua test).

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/cashAdvance/calc.ts backend/tests/cashAdvance/calc.test.ts
git commit -m "feat(cash-advance): tambah helper perhitungan DBM"
```

---

### Task 3: Service `CashAdvance` (Alur & Nomor Dokumen)

**Files:**
- Create: `backend/src/validators/cashAdvance.validator.ts`
- Create: `backend/src/services/cashAdvance.service.ts`
- Modify: `backend/src/services/documentNumber.service.ts` (tambah seri `DBM`)
- Test: `backend/tests/cashAdvance.service.test.ts`

**Interfaces:**
- Consumes: `computeAdvanceAmount`, `contractValueOf`, `advanceLimitError`, `disbursedAdvanceTotal` dari Task 2; `allocateDocumentNumber` dari `backend/src/services/documentNumber.service.ts`; `prisma` dari `@/lib/prisma`; `ApiError` dari `@/utils/ApiError`; `parsePagination`/`buildMeta` dari `@/utils/pagination`; `money`, `toDecimal` dari `@/utils/money`; `isoDate`, `parseDateOnly` dari `@/utils/date`.
- Produces:
  - `backend/src/validators/cashAdvance.validator.ts`:
    - `cashAdvanceSchema` — `{ rabId: string.min(1), percent: number.min(0).max(100), requestDate: string "YYYY-MM-DD", notes: string.max(2000).optional().nullable() }`. **Tidak ada field `amount`.**
    - `cashAdvanceUpdateSchema` — `{ percent, requestDate, notes }` (tanpa `rabId`).
    - `cashAdvanceReviewSchema` — `{ decision: "APPROVED" | "REJECTED", note: string.max(2000).optional().nullable() }`.
    - `cashAdvanceDisburseSchema` — `{ disbursedAt: string "YYYY-MM-DD", transferRef: string.min(1).max(120) }`.
  - `backend/src/services/cashAdvance.service.ts`:
    - `listCashAdvances(query: { page?, pageSize?, rabId?, status?, search? })` → `{ items: CashAdvance[], meta }`.
    - `getCashAdvance(id: string)` → `CashAdvance`.
    - `createCashAdvance(input: CashAdvanceInput, userId: string)` → `CashAdvance`.
    - `updateCashAdvance(id: string, input: CashAdvanceUpdateInput)` → `CashAdvance`.
    - `submitCashAdvance(id: string)` → `CashAdvance`.
    - `reviewCashAdvance(id: string, input: CashAdvanceReviewInput, userId: string)` → `CashAdvance`.
    - `disburseCashAdvance(id: string, input: CashAdvanceDisburseInput)` → `CashAdvance`.
    - `cancelCashAdvance(id: string)` → `CashAdvance`.
    - `deleteCashAdvance(id: string)` → `void`.
    - Tipe `CashAdvance` = hasil `serialize` (field `id`, `number`, `rabId`, `rab`, `percent`, `amount`, `contractValue`, `requestDate`, `disbursedAt`, `transferRef`, `status`, `notes`, `requestedByName`, `reviewedByName`, `reviewedAt`, `reviewNote`, `submittedAt`, `createdAt`).

- [ ] **Step 1: Tulis test yang gagal — alur DBM**

Buat `backend/tests/cashAdvance.service.test.ts`. Prisma di-mock (pola `tests/accountRegistry/service.test.ts`):

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rabFindUnique: vi.fn(),
  cashAdvanceFindMany: vi.fn(),
  cashAdvanceCount: vi.fn(),
  cashAdvanceFindUnique: vi.fn(),
  cashAdvanceCreate: vi.fn(),
  cashAdvanceUpdate: vi.fn(),
  cashAdvanceDelete: vi.fn(),
  cashAdvanceAggregate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rab: { findUnique: mocks.rabFindUnique },
    cashAdvance: {
      findMany: mocks.cashAdvanceFindMany,
      count: mocks.cashAdvanceCount,
      findUnique: mocks.cashAdvanceFindUnique,
      create: mocks.cashAdvanceCreate,
      update: mocks.cashAdvanceUpdate,
      delete: mocks.cashAdvanceDelete,
      aggregate: mocks.cashAdvanceAggregate,
    },
  },
}));

// Penomoran dokumen memakai pencatat `DocumentCounter` lewat $queryRaw —
// di-mock supaya test tidak menyentuh database.
vi.mock("@/services/documentNumber.service", () => ({
  allocateDocumentNumber: vi.fn(async () => "DBM/001/XII/2026"),
}));

import {
  createCashAdvance,
  reviewCashAdvance,
  submitCashAdvance,
  updateCashAdvance,
} from "@/services/cashAdvance.service";
import { ApiError } from "@/utils/ApiError";
```

Tambahkan baris RAB dummy: `mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" })`.

Default mock agregat (total DBM yang sudah reserving) — dipasang di `beforeEach` supaya setiap test punya keadaan awal yang jelas:

```ts
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" });
  mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });
});
```

Test yang wajib ada:

```ts
describe("createCashAdvance", () => {

  it("menghitung amount dari nilai kontrak, bukan dari klien", async () => {
    mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await createCashAdvance({ rabId: "rab-1", percent: 10, requestDate: "2026-12-05" }, "user-1");

    const data = mocks.cashAdvanceCreate.mock.calls[0][0].data;
    expect(String(data.amount)).toBe("10000000");
    expect(String(data.contractValue)).toBe("100000000");
  });

  it("menolak DBM yang melebihi sisa batas DBM pada proyek", async () => {
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "90000000" } });

    await expect(
      createCashAdvance({ rabId: "rab-1", percent: 20, requestDate: "2026-12-05" }, "user-1"),
    ).rejects.toThrow(ApiError);
  });
});

describe("updateCashAdvance", () => {
  it("menolak perubahan setelah DBM disetujui atasan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });

    await expect(
      updateCashAdvance("ca-1", { percent: 15, requestDate: "2026-12-05" }),
    ).rejects.toThrow(/tidak dapat diubah/i);
  });

  it("membekukan contractValue sehingga nominal tidak ikut berubah", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "DRAFT", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await updateCashAdvance("ca-1", { percent: 15, requestDate: "2026-12-05" });

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    // Nominal dihitung ulang dari nilai kontrak yang DIBEKU, bukan dari RAB sekarang.
    expect(String(data.amount)).toBe("15000000");
    // Nilai kontrak beku tidak ditulis ulang saat menyunting — ia tetap seperti saat DBM dibuat.
    expect(data.contractValue).toBeUndefined();
  });
});

describe("reviewCashAdvance", () => {
  it("menolak DBM yang membuat total melebihi nilai kontrak", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", percent: "10" });
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "95000000" } });

    await expect(
      reviewCashAdvance("ca-1", { decision: "APPROVED" }, "admin-1"),
    ).rejects.toThrow(/DBM/);
  });

  it("menyetujui dan mencatat pemeriksa", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", percent: "10" });
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: { id: "admin-1", name: "Direksi" },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await reviewCashAdvance("ca-1", { decision: "APPROVED", note: "setuju" }, "admin-1");

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("APPROVED_INTERNAL");
    expect(data.reviewedById).toBe("admin-1");
  });
});

describe("submitCashAdvance", () => {
  it("menolak submit dari status yang tidak mengizinkan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });

    await expect(submitCashAdvance("ca-1")).rejects.toThrow(ApiError);
  });
});
```

> Catatan: `mocks.cashAdvanceCreate` dipanggil service lewat `prisma.cashAdvance.create({ data, include })` — mock harus mengembalikan objek yang **lengkap untuk `serialize`**: sertakan `rab`, `requestedBy`, dan `reviewedBy` (boleh `null`), selain seluruh field `data`. Contoh:
>
> ```ts
> mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
>   id: "ca-1",
>   ...data,
>   rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
>   requestedBy: { id: "user-1", name: "Site Engineer" },
>   reviewedBy: null,
>   createdAt: new Date(),
>   updatedAt: new Date(),
> }));
> ```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/cashAdvance.service.test.ts`
Expected: FAIL — module `@/services/cashAdvance.service` tidak ditemukan.

- [ ] **Step 3: Tulis validator**

Buat `backend/src/validators/cashAdvance.validator.ts`:

- `dateOnly` — salin pola dari `backend/src/validators/projectDoc.validator.ts` (`regex /^\d{4}-\d{2}-\d{2}$/` + refine yang membandingkan `new Date(v+"T00:00:00Z").toISOString().slice(0,10) === v`).
- `cashAdvanceSchema` = `z.object({ rabId: z.string().min(1), percent: z.number().min(0).max(100), requestDate: dateOnly, notes: z.string().max(2000).optional().nullable() })`.
- `cashAdvanceUpdateSchema` = `z.object({ percent: z.number().min(0).max(100), requestDate: dateOnly, notes: z.string().max(2000).optional().nullable() })`.
- `cashAdvanceReviewSchema` = `z.object({ decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().max(2000).optional().nullable() })`.
- `cashAdvanceDisburseSchema` = `z.object({ disbursedAt: dateOnly, transferRef: z.string().min(1).max(120) })`.

Tipe turunan: `CashAdvanceInput`, `CashAdvanceUpdateInput`, `CashAdvanceReviewInput`, `CashAdvanceDisburseInput` (`z.infer`).

- [ ] **Step 4: Tambah seri dokumen `DBM`**

Di `backend/src/services/documentNumber.service.ts`, tambahkan ke `DOCUMENT_SERIES`:

```ts
  /// Deklarasi cash advance / uang muka.
  DBM: { code: "DBM", withOrg: false },
```

- [ ] **Step 5: Implementasikan service**

Buat `backend/src/services/cashAdvance.service.ts` dengan struktur berikut (pola `backend/src/services/submission.service.ts`):

- `const include = { requestedBy: { select: { id: true, name: true } }, reviewedBy: { select: { id: true, name: true } }, rab: { select: { id: true, number: true, title: true, clientName: true } } } as const;`
- `const ALLOWED_TRANSITIONS: Record<CashAdvanceStatus, CashAdvanceStatus[]>` =
  `{ DRAFT: ["SUBMITTED", "CANCELLED"], SUBMITTED: ["APPROVED_INTERNAL", "REJECTED", "DRAFT", "CANCELLED"], APPROVED_INTERNAL: ["CAIR", "CANCELLED"], REJECTED: ["DRAFT", "CANCELLED"], CANCELLED: [], CAIR: [] }`.
- `assertTransition(from, to)` → `ApiError.badRequest(...)` bila tidak diizinkan.
- `serialize(row)` → objek dengan `percent: toDecimal(row.percent).toString()`, `amount: money(row.amount).toString()`, `contractValue: money(row.contractValue).toString()`, `requestDate: isoDate(startOfUtcDay(row.requestDate))`, `disbursedAt: isoDate(...)` bila ada, `submittedAt`/`reviewedAt` sebagai `.toISOString()`.
- `createCashAdvance(input, userId)`:
  1. `const rab = await prisma.rab.findUnique({ where: { id: input.rabId }, select: { id: true, subtotal: true } })`; bila tidak ada → `ApiError.notFound("Proyek/RAB tidak ditemukan")`.
  2. `const contractValue = contractValueOf(rab)`.
  3. `const amount = computeAdvanceAmount(contractValue, input.percent)`.
  4. Batas: `const reserved = await prisma.cashAdvance.aggregate({ where: { rabId: input.rabId, status: { in: ["APPROVED_INTERNAL", "CAIR"] } }, _sum: { amount: true } })`; `const used = money(toDecimal(reserved._sum.amount ?? 0))`; bila `used.plus(amount).greaterThan(contractValue)` → `ApiError.badRequest(advanceLimitError(contractValue.minus(used), amount))`.
  5. Nomor: `const number = await allocateDocumentNumber("DBM")` (pemanggilannya memakai pencatat `DocumentCounter`, jadi nomor tetap rapat walau ada dua orang menyimpan bersamaan).
  6. `prisma.cashAdvance.create({ data: { number, rabId, percent: toDecimal(input.percent), amount, contractValue, requestDate: parseDateOnly(input.requestDate), notes: input.notes ?? null, requestedById: userId }, include })`.
- `updateCashAdvance(id, input)`:
  1. Ambil existing dengan `select: { id: true, status: true, number: true, amount: true, contractValue: true }`; bila tidak ada → notFound.
  2. Bila status bukan `DRAFT`/`REJECTED` → `ApiError.badRequest("DBM yang sudah diperiksa tidak dapat diubah — batalkan lalu buat DBM baru bila perlu")`.
  3. `contractValue` **diambil dari existing** (dibekukan), bukan dihitung ulang: `const contractValue = money(toDecimal(existing.contractValue))`; `const amount = computeAdvanceAmount(contractValue, input.percent)`.
  4. Bila status `REJECTED`, kembalikan ke `DRAFT` dan kosongkan `reviewedById`/`reviewedAt`/`reviewNote`.
  5. Update `{ percent, amount, requestDate, notes }` — **jangan** menulis `contractValue` (tetap beku).
- `submitCashAdvance(id)` → ambil existing (`select: { id: true, status: true }`), `assertTransition(existing.status, "SUBMITTED")`, update `{ status: "SUBMITTED", submittedAt: new Date() }`.
- `reviewCashAdvance(id, input, userId)`:
  1. Ambil existing dengan `select: { id: true, rabId: true, status: true, number: true, amount: true, contractValue: true, percent: true }`; bila tidak ada → notFound.
  2. `next = input.decision === "APPROVED" ? "APPROVED_INTERNAL" : "REJECTED"`; `assertTransition(existing.status, next)`.
  3. Bila `next === "APPROVED_INTERNAL"`, hitung ulang batas: agregat `where: { rabId: existing.rabId, status: { in: ["APPROVED_INTERNAL", "CAIR"] }, id: { not: id } }` → `used.plus(existing.amount)` ≤ `existing.contractValue` — bila tidak, `ApiError.badRequest(advanceLimitError(sisa, amount))`.
  4. Update `{ status: next, reviewedById: userId, reviewedAt: new Date(), reviewNote: input.note ?? null }`.
- `disburseCashAdvance(id, input)` → `assertTransition(status, "CAIR")`, update `{ status: "CAIR", disbursedAt: parseDateOnly(input.disbursedAt), transferRef: input.transferRef.trim() }`.
- `cancelCashAdvance(id)` → ambil existing (`select: { id: true, status: true }`), `assertTransition(existing.status, "CANCELLED")`, update `{ status: "CANCELLED" }`.
- `deleteCashAdvance(id)` → ambil existing (`select: { id: true, status: true }`); hanya boleh bila status `DRAFT`; selain itu `ApiError.badRequest("DBM yang sudah dikirim tidak dapat dihapus — batalkan saja agar jejaknya tetap ada")`.
- `listCashAdvances(query)` → `where` dari `rabId`/`status`/`search` (cari di `number`), `orderBy: { createdAt: "desc" }`, `skip/take` dari `parsePagination`, `buildMeta`.
- `getCashAdvance(id)` → `ApiError.notFound("DBM tidak ditemukan")` bila tak ada.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/cashAdvance.service.test.ts`
Expected: PASS (semua test).

- [ ] **Step 7: Jalankan typecheck backend**

Run: `npm run typecheck --workspace backend`
Expected: PASS tanpa error.

- [ ] **Step 8: Commit**

```bash
git add backend/src/services/cashAdvance.service.ts backend/src/services/cashAdvance/calc.ts backend/src/validators/cashAdvance.validator.ts backend/src/services/documentNumber.service.ts backend/tests/cashAdvance.service.test.ts
git commit -m "feat(cash-advance): tambah service dan validator DBM"
```

---

### Task 4: Controller, Route, dan Audit

**Files:**
- Create: `backend/src/controllers/cashAdvance.controller.ts`
- Create: `backend/src/routes/cashAdvance.routes.ts`
- Modify: `backend/src/routes/index.ts`
- Test: `backend/tests/cashAdvance.routes.test.ts`

**Interfaces:**
- Consumes: seluruh service dari Task 3; validator dari Task 3; `recordAudit` dari `@/services/auditLog.service`; `requireAuth`, `requireRole` dari `@/middleware/auth`; `writeLimiter` dari `@/middleware/rateLimiters`; `asyncHandler` dari `@/utils/asyncHandler`.
- Produces: endpoint `/api/cash-advances` dengan handler bernama `list`, `detail`, `create`, `update`, `remove`, `submit`, `review`, `disburse`, `cancel`.

- [ ] **Step 1: Tulis test yang gagal — rute terpasang**

Buat `backend/tests/cashAdvance.routes.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROUTES_PATH = join(__dirname, "../src/routes/cashAdvance.routes.ts");
const INDEX_PATH = join(__dirname, "../src/routes/index.ts");

describe("rute cash advance", () => {
  it("file rute ada dan mendaftarkan endpoint alur", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.post("/:id/submit"');
    expect(isi).toContain('router.post("/:id/review"');
    expect(isi).toContain('router.post("/:id/disburse"');
    expect(isi).toContain('router.post("/:id/cancel"');
  });

  it("rute statis didaftarkan sebelum rute ber-parameter", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    const posisiParameter = isi.indexOf('router.get("/:id"');
    const posisiList = isi.indexOf('router.get("/"');
    expect(posisiList).toBeGreaterThanOrEqual(0);
    expect(posisiParameter).toBeGreaterThan(posisiList);
  });

  it("didaftarkan di router utama", () => {
    const isi = readFileSync(INDEX_PATH, "utf8");
    expect(isi).toContain('router.use("/cash-advances", cashAdvanceRoutes)');
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/cashAdvance.routes.test.ts`
Expected: FAIL — berkas `src/routes/cashAdvance.routes.ts` tidak ada.

- [ ] **Step 3: Implementasikan controller**

Buat `backend/src/controllers/cashAdvance.controller.ts` (pola `backend/src/controllers/projectDoc.controller.ts`):

- `list` → `const { items, meta } = await cashAdvanceService.listCashAdvances(req.query as Record<string, string>); res.json({ success: true, data: items, meta });`
- `detail` → `res.json({ success: true, data: await cashAdvanceService.getCashAdvance(req.params.id) });`
- `create` → parse `cashAdvanceSchema.parse(req.body)`, panggil service dengan `req.user!.sub`, lalu `recordAudit({ userId: req.user!.sub, action: "CREATE", entity: "CashAdvance", entityId: data.id, meta: { number: data.number, amount: data.amount } })`, balas `res.status(201).json({ success: true, data })`.
- `update` → parse `cashAdvanceUpdateSchema.parse(req.body)`, service, `recordAudit` action `"UPDATE"`.
- `remove` → `await cashAdvanceService.deleteCashAdvance(req.params.id)`, `recordAudit` action `"DELETE"`, balas `res.json({ success: true, data: null })`.
- `submit` / `review` / `disburse` / `cancel` → parse body sesuai validator (`review` pakai `cashAdvanceReviewSchema`, `disburse` pakai `cashAdvanceDisburseSchema`), panggil service, `recordAudit` action `"UPDATE"` dengan `meta: { number: data.number, status: data.status }`.

Semua handler dibungkus `asyncHandler`.

- [ ] **Step 4: Implementasikan route**

Buat `backend/src/routes/cashAdvance.routes.ts`:

```ts
import { Router } from "express";
import * as cashAdvance from "@/controllers/cashAdvance.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

router.get("/", cashAdvance.list);
router.get("/:id", cashAdvance.detail);

router.post("/", writeLimiter, cashAdvance.create);
router.put("/:id", writeLimiter, cashAdvance.update);
router.post("/:id/submit", writeLimiter, cashAdvance.submit);
router.post("/:id/review", writeLimiter, requireRole("ADMIN"), cashAdvance.review);
router.post("/:id/disburse", writeLimiter, requireRole("ADMIN"), cashAdvance.disburse);
router.post("/:id/cancel", writeLimiter, cashAdvance.cancel);
router.delete("/:id", writeLimiter, cashAdvance.remove);

export default router;
```

- [ ] **Step 5: Daftarkan di router utama**

Di `backend/src/routes/index.ts`: tambahkan import `import cashAdvanceRoutes from "@/routes/cashAdvance.routes";` (di blok import yang sama dengan `submissionRoutes`) dan baris `router.use("/cash-advances", cashAdvanceRoutes);` tepat **setelah** `router.use("/submissions", submissionRoutes);`.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/cashAdvance.routes.test.ts`
Expected: PASS (3 test).

- [ ] **Step 7: Jalankan typecheck backend**

Run: `npm run typecheck --workspace backend`
Expected: PASS tanpa error.

- [ ] **Step 8: Commit**

```bash
git add backend/src/controllers/cashAdvance.controller.ts backend/src/routes/cashAdvance.routes.ts backend/src/routes/index.ts backend/tests/cashAdvance.routes.test.ts
git commit -m "feat(cash-advance): tambah endpoint dan audit DBM"
```

---

### Task 5: Pemotongan DBM dari Termin (Integrasi Akuntansi)

**Files:**
- Modify: `backend/src/services/billing.service.ts` (fungsi `billedSoFar`)
- Test: `backend/tests/cashAdvance.billing.test.ts`

**Interfaces:**
- Consumes: `disbursedAdvanceTotal` dari Task 2; `prisma.cashAdvance.findMany` dari `@/lib/prisma`.
- Produces: `billedSoFar(rabId, excludeId?)` di `backend/src/services/billing.service.ts` mengembalikan total **termin yang sudah ditagih + DBM yang sudah dicairkan (`CAIR`)**. Fungsi ini dipakai `previewBilling` dan `createBilling`.

- [ ] **Step 1: Tulis test yang gagal — DBM memotong termin**

Buat `backend/tests/cashAdvance.billing.test.ts`. Prisma di-mock:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  progressBillingFindMany: vi.fn(),
  cashAdvanceFindMany: vi.fn(),
  rabFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    progressBilling: { findMany: mocks.progressBillingFindMany },
    cashAdvance: { findMany: mocks.cashAdvanceFindMany },
    rab: { findUnique: mocks.rabFindUnique },
  },
}));

import { previewBilling } from "@/services/billing.service";
```

`computeProgressValue` membaca RAB beserta section-nya; mock berikut membuat subtotal 0 sehingga
`previousValue` yang diuji benar-benar hanya berasal dari termin + DBM:

```ts
const RAB_KOSONG = {
  id: "rab-1",
  number: "RAB/001/2026",
  title: "Proyek uji",
  sections: [],
};
```

Test yang wajib ada:

```ts
describe("pemotongan DBM dari termin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rabFindUnique.mockResolvedValue(RAB_KOSONG);
    mocks.progressBillingFindMany.mockResolvedValue([]);
    mocks.cashAdvanceFindMany.mockResolvedValue([]);
  });

  it("DBM berstatus CAIR mengurangi nilai termin", async () => {
    mocks.cashAdvanceFindMany.mockResolvedValue([{ amount: "10000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("10000000");
  });

  it("DBM berstatus APPROVED_INTERNAL tidak memotong termin", async () => {
    mocks.cashAdvanceFindMany.mockResolvedValue([]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("0");
  });

  it("hanya DBM CAIR yang diambil dari database", async () => {
    await previewBilling("rab-1", "2026-12-31", 5, 11);

    const where = mocks.cashAdvanceFindMany.mock.calls[0][0].where;
    expect(where.rabId).toBe("rab-1");
    expect(where.status).toBe("CAIR");
  });

  it("termin yang sudah ditagih dan DBM dicairkan dijumlahkan", async () => {
    mocks.progressBillingFindMany.mockResolvedValue([{ currentValue: "25000000" }]);
    mocks.cashAdvanceFindMany.mockResolvedValue([{ amount: "10000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("35000000");
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/cashAdvance.billing.test.ts`
Expected: FAIL — `previousValue` masih `0` untuk DBM `CAIR` (perilaku lama), atau mock `cashAdvance` belum dipakai.

- [ ] **Step 3: Ubah `billedSoFar` di `backend/src/services/billing.service.ts`**

Ganti definisi `billedSoFar` menjadi:

```ts
/**
 * Yang sudah ditagih pada termin sebelumnya — pembatalan tidak ikut dihitung —
 * ditambah DBM yang sudah dicairkan.
 *
 * Uang muka yang benar-benar keluar (status `CAIR`) diperlakukan sebagai
 * "sudah ditagih" supaya termin pertama otomatis berkurang sebesar DBM.
 * DBM yang baru disetujui atasan belum pernah diterima kontraktor, jadi
 * memotong termin darinya berarti menagih klien kurang dari yang seharusnya.
 */
async function billedSoFar(rabId: string, excludeId?: string) {
  const previous = await prisma.progressBilling.findMany({
    where: {
      rabId,
      status: { not: "CANCELLED" },
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { currentValue: true },
  });

  const advances = await prisma.cashAdvance.findMany({
    where: { rabId, status: "CAIR" },
    select: { amount: true },
  });

  return previous
    .reduce<Prisma.Decimal>((acc, p) => acc.plus(toDecimal(p.currentValue)), new Prisma.Decimal(0))
    .plus(disbursedAdvanceTotal(advances));
}
```

Tambahkan import di bagian atas file: `import { disbursedAdvanceTotal } from "@/services/cashAdvance/calc";`.

> Catatan: `previousValue` pada `ProgressBilling` yang sudah terbit **tidak** diubah. Yang dipotong hanya termin yang terbit setelah DBM dicairkan — inilah yang membuat DBM "memotong termin pertama" tanpa merusak riwayat tagihan yang sudah dikirim ke klien.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/cashAdvance.billing.test.ts`
Expected: PASS (3 test).

- [ ] **Step 5: Jalankan test suite backend yang berdekatan**

Run: `cd backend && npx vitest run tests/cashAdvance tests/cashAdvance.service.test.ts tests/cashAdvance.routes.test.ts tests/cashAdvance.schema.test.ts`
Expected: PASS semua.

- [ ] **Step 6: Jalankan typecheck backend**

Run: `npm run typecheck --workspace backend`
Expected: PASS tanpa error.

- [ ] **Step 7: Commit**

```bash
git add backend/src/services/billing.service.ts backend/tests/cashAdvance.billing.test.ts
git commit -m "feat(cash-advance): potong DBM dicairkan dari nilai termin"
```

---

### Task 6: Lapisan Data Frontend (Tipe Murni + API Server)

**Files:**
- Create: `frontend-next/src/lib/cashAdvance.ts`
- Create: `frontend-next/src/lib/cashAdvanceApi.ts`
- Test: `frontend-next/src/lib/cashAdvance.test.ts`

**Interfaces:**
- Consumes: `adminFetch` dari `@/lib/adminApi` (server-only); pola `frontend-next/src/lib/projectDocs.ts` (tipe murni tanpa `server-only`).
- Produces:
  - `frontend-next/src/lib/cashAdvance.ts` (tipe murni, aman diimpor Client Component):
    - `type CashAdvanceStatus = "DRAFT" | "SUBMITTED" | "APPROVED_INTERNAL" | "REJECTED" | "CANCELLED" | "CAIR"`.
    - `CASH_ADVANCE_STATUS_LABEL: Record<CashAdvanceStatus, string>` — `DRAFT: "Draf"`, `SUBMITTED: "Menunggu atasan"`, `APPROVED_INTERNAL: "Disetujui atasan"`, `REJECTED: "Ditolak"`, `CANCELLED: "Dibatalkan"`, `CAIR: "Dicairkan"`.
    - `CASH_ADVANCE_STATUS_TONE: Record<CashAdvanceStatus, Tone>` — `DRAFT: "neutral"`, `SUBMITTED: "warning"`, `APPROVED_INTERNAL: "info"`, `CAIR: "success"`, `REJECTED: "danger"`, `CANCELLED: "neutral"`. `Tone` diimpor dari `@/lib/projectDocs` (type `"neutral" | "success" | "warning" | "danger" | "info"`) — berkas itu tipe murni, jadi aman diimpor Client Component.
    - `interface CashAdvance` — `{ id: string; number: string; rabId: string; rab: { id: string; number: string; title: string; clientName: string | null }; percent: string; amount: string; contractValue: string; requestDate: string; disbursedAt: string | null; transferRef: string | null; status: CashAdvanceStatus; notes: string | null; requestedByName: string; reviewedByName: string | null; reviewedAt: string | null; reviewNote: string | null; submittedAt: string | null; createdAt: string }`.
    - **Semua angka uang dan persen datang sebagai string** (Prisma Decimal) supaya presisi tidak hilang saat di-JSON-kan — sama seperti `Submission` di `src/lib/projectDocs.ts`.
  - `frontend-next/src/lib/cashAdvanceApi.ts` (server-only):
    - `getCashAdvances(params: { page?, rabId?, status?, search? })` → `{ data: CashAdvance[]; meta: PaginatedMeta }`.
    - `getCashAdvanceById(id: string)` → `CashAdvance`.

- [ ] **Step 1: Tulis test yang gagal — label status lengkap**

Buat `frontend-next/src/lib/cashAdvance.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  CASH_ADVANCE_STATUS_LABEL,
  CASH_ADVANCE_STATUS_TONE,
  type CashAdvanceStatus,
} from "./cashAdvance";

const SEMUA_STATUS: CashAdvanceStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
];

describe("label status DBM", () => {
  it("setiap status punya label dan tone", () => {
    for (const status of SEMUA_STATUS) {
      expect(CASH_ADVANCE_STATUS_LABEL[status]).toBeTruthy();
      expect(CASH_ADVANCE_STATUS_TONE[status]).toBeTruthy();
    }
  });

  it("DBM yang dicairkan ditandai sukses", () => {
    expect(CASH_ADVANCE_STATUS_TONE.CAIR).toBe("success");
    expect(CASH_ADVANCE_STATUS_LABEL.CAIR).toBe("Dicairkan");
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/lib/cashAdvance.test.ts`
Expected: FAIL — modul `./cashAdvance` tidak ditemukan.

- [ ] **Step 3: Buat berkas tipe murni**

Buat `frontend-next/src/lib/cashAdvance.ts` berisi type + label + tone di atas. **Jangan** tambahkan `import "server-only"` — berkas ini diimpor Client Component.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/lib/cashAdvance.test.ts`
Expected: PASS (2 test).

- [ ] **Step 5: Buat client API server**

Buat `frontend-next/src/lib/cashAdvanceApi.ts`:

```ts
import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type { CashAdvance } from "@/lib/cashAdvance";
import type { PaginatedMeta } from "@/lib/api";

export async function getCashAdvances(params: {
  page?: number;
  rabId?: string;
  status?: string;
  search?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "15",
    ...(params.rabId ? { rabId: params.rabId } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  return adminFetch<{ data: CashAdvance[]; meta: PaginatedMeta }>(`/cash-advances?${qs.toString()}`);
}

export async function getCashAdvanceById(id: string) {
  const res = await adminFetch<{ data: CashAdvance }>(`/cash-advances/${id}`);
  return res.data;
}
```

- [ ] **Step 6: Jalankan lint & typecheck frontend**

Run: `npm run lint --workspace frontend-next`
Expected: PASS tanpa error.

Run: `cd frontend-next && npx tsc --noEmit -p tsconfig.json`
Expected: PASS tanpa error.

- [ ] **Step 7: Commit**

```bash
git add frontend-next/src/lib/cashAdvance.ts frontend-next/src/lib/cashAdvanceApi.ts frontend-next/src/lib/cashAdvance.test.ts
git commit -m "feat(cash-advance): tambah tipe dan client API DBM"
```

---

### Task 7: Server Action & Papan DBM (Komponen Klien)

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts`
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx`
- Test: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.test.tsx`

**Interfaces:**
- Consumes: `adminFetch`, `AdminApiError` dari `@/lib/adminApi`; tipe dari `@/lib/cashAdvance`; komponen `Badge`, `btn`, `EmptyState`, `Panel`, `Td`, `Th`, `TableWrap`, `Toolbar`, `Tr`, `inputClass`, `selectClass`, `textareaClass` dari `@/components/admin/ui`; `ConfirmDialog`, `useConfirm` dari `@/components/admin/ConfirmDialog`; `formatDate`, `formatRupiah` dari `@/lib/format`.
- Produces:
  - `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` (semua `export async function`):
    - `createCashAdvanceAction(payload: { rabId: string; percent: number; requestDate: string; notes: string | null })` → `{ ok: boolean; message?: string }`.
    - `updateCashAdvanceAction(id: string, payload: { percent: number; requestDate: string; notes: string | null })` → `Result`.
    - `submitCashAdvanceAction(id: string)` → `Result`.
    - `reviewCashAdvanceAction(id: string, decision: "APPROVED" | "REJECTED", note: string | null)` → `Result`.
    - `disburseCashAdvanceAction(id: string, payload: { disbursedAt: string; transferRef: string })` → `Result`.
    - `cancelCashAdvanceAction(id: string)` → `Result`.
    - `deleteCashAdvanceAction(id: string)` → `Result`.
  - `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx`:
    - `export function CashAdvanceForm({ rabId, contractValue, advance, onClose }: { rabId: string; contractValue?: string; advance?: CashAdvance | null; onClose: () => void })`.
    - `contractValue` dipakai untuk **pratinjau nominal** (`nilai kontrak × persen ÷ 100`) — nilai ini hanya untuk tampilan; server tetap menghitung ulang nominalnya sendiri.
  - `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx`:
    - `export function CashAdvanceBoard({ advances, rabId, contractValue, canDecide, showProjectColumn }: { advances: CashAdvance[]; rabId?: string; contractValue?: string; canDecide: boolean; showProjectColumn?: boolean })`.
    - `contractValue` diteruskan ke `CashAdvanceForm` supaya pratinjau nominal tampil di papan per-proyek (halaman global tidak mengetahui nilai kontrak tiap proyek tanpa permintaan tambahan).

- [ ] **Step 1: Tulis test yang gagal — papan menampilkan aksi sesuai status**

Buat `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashAdvanceBoard } from "./CashAdvanceBoard";
import type { CashAdvance } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  submitCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  reviewCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  disburseCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  cancelCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  deleteCashAdvanceAction: vi.fn(async () => ({ ok: true })),
}));

function advance(status: CashAdvance["status"]): CashAdvance {
  return {
    id: "ca-1",
    number: "DBM/001/XII/2026",
    rabId: "rab-1",
    rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
    percent: "10",
    amount: "10000000",
    contractValue: "100000000",
    requestDate: "2026-12-05",
    disbursedAt: null,
    transferRef: null,
    status,
    notes: null,
    requestedByName: "Site Engineer",
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: "2026-12-05T00:00:00.000Z",
  };
}

describe("CashAdvanceBoard", () => {
  it("menampilkan tombol cair untuk admin saat DBM disetujui", () => {
    render(<CashAdvanceBoard advances={[advance("APPROVED_INTERNAL")]} canDecide showProjectColumn />);
    expect(screen.getByRole("button", { name: /cairkan/i })).toBeInTheDocument();
  });

  it("menyembunyikan aksi pencairan bila pengguna bukan admin", () => {
    render(<CashAdvanceBoard advances={[advance("APPROVED_INTERNAL")]} canDecide={false} showProjectColumn />);
    expect(screen.queryByRole("button", { name: /cairkan/i })).toBeNull();
  });

  it("menampilkan kolom proyek pada papan global", () => {
    render(<CashAdvanceBoard advances={[advance("DRAFT")]} canDecide showProjectColumn />);
    expect(screen.getByText("RAB/001/2026")).toBeInTheDocument();
  });

  it("menyembunyikan kolom proyek pada papan per-proyek", () => {
    render(<CashAdvanceBoard advances={[advance("DRAFT")]} rabId="rab-1" canDecide />);
    expect(screen.queryByText("RAB/001/2026")).toBeNull();
  });
});
```

> Nama tombol "Cairkan" ditulis `Cairkan DBM`; regex `/cairkan/i` tetap cocok.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.test.tsx"`
Expected: FAIL — modul `./CashAdvanceBoard` tidak ditemukan.

- [ ] **Step 3: Tulis server action**

Buat `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` dengan header `"use server";` di baris pertama.

Pola wajib (sama seperti `frontend-next/src/app/admin/(dashboard)/rab/[id]/documents/actions.ts`):

- `type Result = { ok: boolean; message?: string };`
- `function fail(err: unknown, fallback: string): Result` → `{ ok: false, message: err instanceof AdminApiError ? err.message : fallback }`.
- Semua action memanggil `adminFetch` lalu `revalidatePath("/admin/cash-advances")` dan `revalidatePath(`/admin/rab/${rabId}/cash-advances`)` bila `rabId` tersedia. Karena `rabId` tidak selalu ada di response action, ambil `rabId` dari `data.rabId` pada response create/update, dan dari `data.rabId` pada response submit/review/disburse/cancel.
- `createCashAdvanceAction` → `adminFetch("/cash-advances", { method: "POST", body: JSON.stringify(payload) })`.
- `updateCashAdvanceAction(id, payload)` → `adminFetch(`/cash-advances/${id}`, { method: "PUT", ... })`.
- `submitCashAdvanceAction(id)` → `POST /cash-advances/${id}/submit`.
- `reviewCashAdvanceAction(id, decision, note)` → `POST /cash-advances/${id}/review` body `{ decision, note }`.
- `disburseCashAdvanceAction(id, payload)` → `POST /cash-advances/${id}/disburse` body `{ disbursedAt, transferRef }`.
- `cancelCashAdvanceAction(id)` → `POST /cash-advances/${id}/cancel`.
- `deleteCashAdvanceAction(id)` → `DELETE /cash-advances/${id}`.

- [ ] **Step 4: Tulis `CashAdvanceForm`**

Buat `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx` — komponen `"use client"`:

- State: `percent` (string, default `"10"`), `requestDate` (default `todayIso()` dari `@/lib/format`), `notes` (string), `error`, `isPending` (`useTransition`).
- Field persen: `input` `type="number"` `min={0}` `max={100}` `step="0.01"`; label "Persen dari nilai kontrak".
- Field tanggal: `input` `type="date"`; label "Tanggal pengajuan".
- Field catatan: `textarea`; label "Catatan".
- Pratinjau nominal: tampilkan `Nominal: Rp {formatRupiah(Number(contractValue) * Number(percent) / 100)}` bila `contractValue` diberikan lewat prop opsional `contractValue?: string` dan `percent` valid. Bila prop tidak ada, jangan tampilkan pratinjau (halaman global tidak mengetahui nilai kontrak per proyek tanpa permintaan tambahan).
- Tombol simpan memanggil `createCashAdvanceAction` atau `updateCashAdvanceAction` sesuai ada/tidaknya `advance`, lalu `onClose()` bila sukses.
- Galat ditampilkan di dalam formulir (bukan alert), memakai pesan dari server.

- [ ] **Step 5: Tulis `CashAdvanceBoard`**

Buat `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` — komponen `"use client"`:

- Kolom tabel: Nomor, Proyek (hanya bila `showProjectColumn`), Persen, Nominal, Tanggal pengajuan, Pencairan, Status, Aksi.
- Kolom "Proyek" menampilkan `rab.number` + `rab.title`; kolom ini **tidak** dirender bila `showProjectColumn` false.
- Kolom "Pencairan" menampilkan `formatDate(disbursedAt)` bila ada, plus `transferRef`; bila belum dicairkan tampilkan "—".
- Kolom "Aksi" berisi tombol sesuai status:
  - `DRAFT` → "Kirim" (`submitCashAdvanceAction`) dan "Sunting" (buka form).
  - `SUBMITTED` → bila `canDecide`: "Setujui" & "Tolak" (`reviewCashAdvanceAction`); bila bukan: "Batalkan".
  - `APPROVED_INTERNAL` → bila `canDecide`: "Cairkan DBM"; selain itu "Batalkan".
  - `CAIR` → tanpa aksi (dokumen final).
  - `REJECTED` → "Sunting" (kembali ke draf).
  - `CANCELLED` → tanpa aksi.
- Aksi yang merusak memakai `ConfirmDialog` + `useConfirm(isPending)` (pola `SubmissionBoard`).
- Tombol "Buat DBM" tampil bila prop `rabId` diberikan (papan per-proyek) — pada papan global, pembuatan DBM dilakukan lewat halaman proyek.
- Error dari action ditampilkan sebagai baris pesan di bawah tabel.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.test.tsx"`
Expected: PASS (4 test).

- [ ] **Step 7: Jalankan lint & typecheck frontend**

Run: `npm run lint --workspace frontend-next`
Expected: PASS.

Run: `cd frontend-next && npx tsc --noEmit -p tsconfig.json`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add "frontend-next/src/app/admin/(dashboard)/cash-advances"
git commit -m "feat(cash-advance): tambah papan, form, dan server action DBM"
```

---

### Task 8: Halaman Global, Tab Proyek, dan Menu

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/page.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/CashAdvanceProjectBoard.tsx`
- Modify: `frontend-next/src/components/admin/ProjectTabs.tsx`
- Modify: `frontend-next/src/components/admin/navRegistry.ts`

**Interfaces:**
- Consumes: `getCashAdvances` dari `@/lib/cashAdvanceApi`; `requireAdminRole` dari `@/lib/adminApi`; `getRabById` dari `@/lib/adminResources`; `ProjectHeader` dari `@/components/admin/ProjectHeader`; `CashAdvanceBoard` dari Task 7; `Badge`, `btn`, `EmptyState`, `PageHeader`, `Panel`, `Td`, `Th`, `TableWrap`, `Toolbar`, `Tr` dari `@/components/admin/ui`.
- Produces: rute Next.js `/admin/cash-advances` dan `/admin/rab/[id]/cash-advances`; item menu baru; tab baru.

- [ ] **Step 1: Tulis test yang gagal — menu & tab terdaftar**

Buat `frontend-next/src/components/admin/cashAdvanceNav.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Frontend Next.js = ESM, jadi `__dirname` tidak ada — path diambil dari URL modul ini.
const NAV_PATH = fileURLToPath(new URL("./navRegistry.ts", import.meta.url));
const TABS_PATH = fileURLToPath(new URL("./ProjectTabs.tsx", import.meta.url));

describe("navigasi cash advance", () => {
  it("menu Cash Advance ada di grup Proyek", () => {
    const isi = readFileSync(NAV_PATH, "utf8");
    expect(isi).toContain('href: "/admin/cash-advances"');
    expect(isi).toContain('label: "Cash Advance (DBM)"');
  });

  it("tab Cash Advance ada di navigasi proyek", () => {
    const isi = readFileSync(TABS_PATH, "utf8");
    expect(isi).toContain('segment: "cash-advances"');
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/components/admin/cashAdvanceNav.test.ts`
Expected: FAIL — menu & tab belum ada.

- [ ] **Step 3: Tambah item menu**

Di `frontend-next/src/components/admin/navRegistry.ts`, tambahkan import ikon `Banknote` dari `lucide-react` (ikon sudah tersedia di `lucide-react@0.451.0`), lalu di grup `Proyek` — **setelah** item "Pengajuan" — tambahkan:

```ts
      {
        href: "/admin/cash-advances",
        label: "Cash Advance (DBM)",
        icon: Banknote,
        keywords: "cash advance dbm uang muka muka advance termin",
      },
```

- [ ] **Step 4: Tambah tab proyek**

Di `frontend-next/src/components/admin/ProjectTabs.tsx`, tambahkan import ikon `Banknote` dan tambahkan entri tab setelah baris `{ segment: "submissions", label: "Pengajuan", icon: Send, group: "Pengajuan" },`:

```ts
  { segment: "cash-advances", label: "Cash Advance", icon: Banknote, group: "Pengajuan" },
```

- [ ] **Step 5: Buat halaman global**

Buat `frontend-next/src/app/admin/(dashboard)/cash-advances/page.tsx` — Server Component, pola `frontend-next/src/app/admin/(dashboard)/submissions/page.tsx`:

- `await requireAdminRole("ADMIN", "EDITOR")`.
- `searchParams: Promise<{ status?: string; page?: string }>`.
- `const { data, meta } = await getCashAdvances({ page: Number(query.page) || 1, ...(status ? { status } : {}) })`.
- `STATUS_FILTERS` — `[{ value: "", label: "Semua" }, { value: "SUBMITTED", label: "Menunggu atasan" }, { value: "APPROVED_INTERNAL", label: "Disetujui atasan" }, { value: "CAIR", label: "Dicairkan" }, { value: "REJECTED", label: "Ditolak" }]`; tiap filter adalah `Link` ke `/admin/cash-advances?status=...`.
- Tabel kolom: Nomor, Proyek, Persen, Nominal, Tanggal pengajuan, Pencairan, Status.
- `PageHeader` dengan `eyebrow="Dokumen Proyek"`, `title="Cash Advance (DBM)"`, description menjelaskan bahwa DBM dipotong otomatis dari termin pertama setelah dicairkan.
- Bila `data.length === 0` → `EmptyState` dengan `icon={<Banknote size={20} />}`.
- `canDecide` = `session.role === "ADMIN"`.

- [ ] **Step 6: Buat halaman per-proyek**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx` — Server Component, pola `frontend-next/src/app/admin/(dashboard)/rab/[id]/submissions/page.tsx`:

- `const session = await requireAdminRole("ADMIN", "EDITOR")`; `const { id } = await params`.
- Ambil `rab` via `getRabById(id)` dan daftar DBM via `getCashAdvances({ rabId: id, page: 1 })`; bila `AdminApiError` dengan status 404 → `notFound()`.
- Render `<ProjectHeader rab={rab} title="Cash Advance (DBM)" description="Deklarasi uang muka proyek — beserta persetujuan atasan dan pencairannya." />`.
- Render `<CashAdvanceProjectBoard rabId={id} contractValue={rab.subtotal} advances={data} canDecide={session.role === "ADMIN"} />` — `rab.subtotal` adalah nilai kontrak (sebelum PPN) yang jadi dasar persentase DBM.

- [ ] **Step 7: Buat `CashAdvanceProjectBoard`**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/CashAdvanceProjectBoard.tsx` — komponen `"use client"` yang membungkus `CashAdvanceBoard`:

```tsx
"use client";

import { CashAdvanceBoard } from "../../../cash-advances/CashAdvanceBoard";
import type { CashAdvance } from "@/lib/cashAdvance";

export function CashAdvanceProjectBoard({
  rabId,
  contractValue,
  advances,
  canDecide,
}: {
  rabId: string;
  contractValue: string;
  advances: CashAdvance[];
  canDecide: boolean;
}) {
  return (
    <CashAdvanceBoard
      advances={advances}
      rabId={rabId}
      contractValue={contractValue}
      canDecide={canDecide}
    />
  );
}
```

> Jalur relatif di atas dihitung dari `src/app/admin/(dashboard)/rab/[id]/cash-advances/` ke `src/app/admin/(dashboard)/cash-advances/`: naik 3 tingkat (`cash-advances` → `[id]` → `rab` → `(dashboard)`) lalu masuk `cash-advances`. Verifikasi-path relatif yang salah akan gagal di build — jalankan `npm run build --workspace frontend-next` pada Task 9 untuk memastikan.

- [ ] **Step 8: Jalankan test, pastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/components/admin/cashAdvanceNav.test.ts`
Expected: PASS (2 test).

- [ ] **Step 9: Jalankan lint & typecheck frontend**

Run: `npm run lint --workspace frontend-next`
Expected: PASS.

Run: `cd frontend-next && npx tsc --noEmit -p tsconfig.json`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add "frontend-next/src/app/admin/(dashboard)/cash-advances" "frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances" frontend-next/src/components/admin/ProjectTabs.tsx frontend-next/src/components/admin/navRegistry.ts frontend-next/src/components/admin/cashAdvanceNav.test.ts
git commit -m "feat(cash-advance): tambah halaman global, tab proyek, dan menu"
```

---

### Task 9: Verifikasi Akhir (Build, Typecheck, Uji Manual)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-05-deklarasi-cash-advance-dbm-design.md` (bila ada penyesuaian hasil verifikasi)

**Interfaces:**
- Consumes: seluruh hasil Task 1–8.
- Produces: bukti bahwa backend dan frontend bisa dibangun, diuji, dan dipakai.

- [ ] **Step 1: Jalankan seluruh test backend modul DBM**

Run: `cd backend && npx vitest run tests/cashAdvance tests/cashAdvance.service.test.ts tests/cashAdvance.routes.test.ts tests/cashAdvance.billing.test.ts tests/cashAdvance.schema.test.ts`
Expected: PASS semua.

- [ ] **Step 2: Jalankan typecheck backend**

Run: `npm run typecheck --workspace backend`
Expected: PASS.

- [ ] **Step 3: Bangun backend**

Run: `npm run build --workspace backend`
Expected: `tsc` selesai tanpa error.

> Penting: bila build gagal dengan `EPERM` pada `query_engine-windows.dll.node`,빌qd backend yang sedang berjalan memiliki file itu — hentikan proses backend lebih dulu, lalu ulangi build.

- [ ] **Step 4: Bangun frontend**

1. Catat BUILD_ID sebelum: `cat frontend-next/.next/BUILD_ID`.
2. Pastikan dev server port 5001 **mati** (`netstat -ano | grep :5001 | grep LISTENING` → `MSYS_NO_PATHCONV=1 taskkill /PID <pid> /T /F`) — `next build` menimpa seluruh `.next` dan akan menyendat dev server.
3. Run: `cd frontend-next && npx next build`
4. Catat BUILD_ID sesudah — **harus berbeda**.

> Penting: jangan jalankan build Next.js paralel dengan build lain — dua proses `next build` pada repo yang sama saling mengunci `.next`. Jalankan satu per satu, dan hapus log build dari repo setelah dipakai.

- [ ] **Step 5: Jalankan lint frontend**

Run: `npm run lint --workspace frontend-next`
Expected: PASS.

- [ ] **Step 6: Uji manual alur DBM di browser**

1. Jalankan backend (`npm run dev:backend`) dan frontend (`npm run dev:web`).
2. Login admin, buka tab **Cash Advance (DBM)** pada menu Proyek.
3. Buka satu proyek → tab **Cash Advance** → buat DBM 10% dengan catatan.
4. Pastikan nominal yang tampil = 10% dari nilai kontrak RAB (bukan 10% dari nilai setelah PPN).
5. Klik "Kirim" → status jadi "Menunggu atasan".
6. Klik "Setujui" → status jadi "Disetujui atasan"; tombol "Cairkan DBM" muncul.
7. Klik "Cairkan DBM" → isi tanggal pencairan + nomor referensi transfer → status jadi "Dicairkan".
8. Buka tab **Termin** proyek tersebut → buat termin pertama; pastikan nilai termin berkurang sebesar DBM yang dicairkan.
9. Pastikan DBM yang hanya "Disetujui atasan" (belum dicairkan) **tidak** mengurangi termin.
10. Coba buat DBM kedua yang totalnya melebihi nilai kontrak → pastikan server menolak dengan pesan yang menyebut DBM.

- [ ] **Step 7: Catat penyesuaian di spec (bila ada)**

Bila langkah 6 atau 8 menunjukkan perilaku yang berbeda dari spec, perbarui spec dengan perilaku yang benar dan jelaskan alasannya di komentar migration/service terkait.

- [ ] **Step 8: Commit (bila ada perubahan)**

```bash
git add -A
git commit -m "docs(cash-advance): catat hasil verifikasi modul DBM"
```

---

## Ringkasan Liputan Spec

| Bagian spec | Task |
|---|---|
| §2 Keputusan terkunci | Task 3, 7, 8 |
| §3 Model data | Task 1 |
| §4 Perhitungan | Task 2, 3, 5 |
| §5 Alur | Task 3, 7 |
| §6 Antarmuka (backend + frontend) | Task 4, 6, 7, 8 |
| §7 Non-goal (tanpa kwitansi otomatis, tanpa multi-termin, tanpa multi-mata uang) | Tidak ada task yang membuat fitur ini — hanya **potongan pada termin yang terbit setelah DBM dicairkan** (Task 5) |
| §8 Risiko | Task 2, 3, 5 (Review Focus 1–5) |

---

## Catatan Eksekutor

- **Urutan tugas penting:** Task 5 bergantung pada Task 2 (helper `disbursedAdvanceTotal`) dan Task 1 (tabel `cash_advances` harus sudah ada di DB — query `prisma.cashAdvance.findMany` akan gagal bila migrasi belum diterapkan). Task 7 bergantung pada Task 6 (tipe frontend). Task 8 bergantung pada Task 7.
- **Jangan percaya angka dari klien.** `amount` dan `contractValue` selalu berasal dari server (`computeAdvanceAmount` + `Rab.subtotal`), dan `contractValue` dibekukan sejak DBM dibuat.
- **Semua pesan galat dalam Bahasa Indonesia** dan menyebut DBM agar admin tahu dokumen mana yang bermasalah.
- **Transisi status dijaga di satu tempat** (`ALLOWED_TRANSITIONS` + `assertTransition`) — jangan menambah transisi di controller atau di route.
