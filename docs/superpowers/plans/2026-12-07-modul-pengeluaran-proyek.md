# Modul Pengeluaran Proyek — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah modul "Pengeluaran" per proyek: satu lembar catatan pengeluaran (RAB) berisi banyak baris dengan kolom nama kebutuhan, uraian penggunaan, volume, satuan, harga satuan, total (dihitung server), dan keterangan — beserta rekap total per kategori di layar.

**Architecture:** Dua tabel baru (`expenses`, `expense_items`) yang terikat satu RAB lewat FK `rabId` unik — satu lembar per proyek. Service layer menghitung `total` baris selalu dari `quantity × unitPrice` (angka dari klien tak pernah dipercaya) dan menyusun rekap per kategori. Endpoint per-proyek di router `/rab` (`/:id/expenses`), tab baru "Pengeluaran" di `ProjectTabs`, dan papan admin dengan editor baris inline.

**Tech Stack:** Node.js 18+, Express 4, TypeScript strict (backend CommonJS), Prisma 5 + PostgreSQL, Zod, Next.js 16 + React 19 + Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-modul-pengeluaran-proyek-design.md`

## Global Constraints

- Skema backend ada di `backend/prisma/schema.prisma`; tabel DB memakai nama PostgreScript lowercase untuk model baru: `expenses`, `expense_items`.
- Angka uang dan bilangan volume **selalu string** di API/frontend (`Prisma.Decimal.toString()`). `Decimal.toString()` membuang nol di belakang koma: `"100000"`, bukan `"100000.00"`. Format tampilan diurus frontend lewat `formatRupiah`/`formatNumber` dari `@/lib/format`.
- Total baris **selalu dihitung server**. Skema validasi **tidak punya field `total`** — field itu tak pernah dikirim peramban, dan `expenseItemSchema` tak memuat `total` sama sekali.
- Uang dibulatkan 2 desimal, setengah ke atas, memakai `money()` dari `backend/src/utils/money.ts` (`ROUND_HALF_UP`).
- Role yang boleh menulis: `ADMIN` dan `EDITOR`. Route memakai `requireAuth` + `requireRole("ADMIN", "EDITOR")`; mutasi memakai `writeLimiter`.
- Setiap mutasi memanggil `recordAudit` dari `@/services/auditLog.service` (`entity: "Expense"` / `"ExpenseItem"`).
- Migration SQL **idempoten**: `CREATE TABLE IF NOT EXISTS`, `DO $$ ... EXCEPTION WHEN duplicate_object THEN null; END $$` untuk constraint dan enum.
- Nama constraint FK **harus persis** seperti yang dihasilkan Prisma (pola `<namaTabel>_<kolom>_fkey`), bukan pola lama `<NamaModel>_<kolom>_fkey`. Prisma memvalidasi nama constraint saat `migrate diff`; untuk tabel yang di-`@@map`, nama yang benar adalah `expenses_rabId_fkey`, `expenses_createdById_fkey`, `expense_items_expenseId_fkey`.
- Komentar kode dan penjelasan logika bisnis dalam **Bahasa Indonesia**.
- Test backend: `cd backend && npm test -- <path>`. Test frontend: `cd frontend-next && ../node_modules/.bin/vitest run <path>`.
- Build Next.js **tidak boleh dijalankan paralel** (satu per satu, `BUILD_ID` harus berubah).

## Review Focus

Lima kondisi berikut paling mungkin menggigit pengguna nyata dan masing-masing dipin oleh test di task yang memiliki kodenya:

1. **Jumlah pecah (mis. 1,5 Gln) menghasilkan total yang salah** karena pembulatan per-baris vs per-lembar. → Task 2 (helper `expenseLineTotal`).
2. **Total dari klien dipercaya** — keamanan uang. Klien boleh mengirim `total` dan angka itu tak boleh menentukan besaran uang tercatat. → Task 3 (service mengabaikan `total`).
3. **Baris milik lembar lain bisa disunting/dihapus lewat ID** — integritas data. → Task 3 (service memverifikasi kepemilikan baris).
4. **Baris yatim setelah lembar dihapus** — data tidak konsisten. → Task 1 (cascade diuji dengan PrismaClient nyata).
5. **Kategori tak dikenal lolos** — rekap per kategori salah diam-diam. → Task 2 (validator menolak nilai di luar enum).

---

### Task 1: Skema Basis Data `Expense` & `ExpenseItem`

**Files:**
- Modify: `backend/prisma/schema.prisma` (tambah `enum ExpenseCategory`, `model Expense`, `model ExpenseItem`, relasi di `Rab` dan `User`)
- Create: `backend/prisma/migrations/20261207200000_add_expense/migration.sql`
- Test: `backend/tests/expense.schema.test.ts`

**Interfaces:**
- Consumes: tidak ada (task pertama).
- Produces:
  - Enum Prisma `ExpenseCategory` = `MATERIAL | TENAGA | TRANSPORTASI | PERALATAN | LAINNYA`.
  - Model `Expense`: `id`, `rabId` (unik), `title`, `notes`, `createdById`, `createdAt`, `updatedAt`; relasi `rab Rab`, `createdBy User?`, `items ExpenseItem[]`; tabel `expenses`.
  - Model `ExpenseItem`: `id`, `expenseId`, `order`, `itemName`, `usage`, `quantity` (Decimal 15,3), `unit`, `unitPrice` (Decimal 18,2), `total` (Decimal 18,2), `category` (ExpenseCategory), `note`, `createdAt`, `updatedAt`; relasi `expense Expense`; tabel `expense_items`.
  - Relasi baru di `Rab`: `expense Expense?` (satu lembar per proyek, karena `rabId` unik).
  - Relasi baru di `User`: `expensesCreated Expense[]`.

- [x] **Step 1: Tulis test skema yang gagal**

Buat `backend/tests/expense.schema.test.ts`. Pakai `PrismaClient` nyata (pola `backend/tests/cashAdvance.schema.test.ts` — bukan mock), karena yang diuji adalah skema DB sungguhan.

```ts
import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("skema pengeluaran", () => {
  it("model Expense dan ExpenseItem tersedia", async () => {
    const lembar = await prisma.expense.count();
    const baris = await prisma.expenseItem.count();
    expect(typeof lembar).toBe("number");
    expect(typeof baris).toBe("number");
  });

  it("tabel expenses dan expense_items serta enum kategori sesuai brief", async () => {
    const tabel = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('expenses', 'expense_items')`;
    expect(tabel.map((t) => t.table_name).sort()).toEqual(["expense_items", "expenses"]);

    const kategori = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'ExpenseCategory'
      ORDER BY enumsortorder`;
    expect(kategori.map((k) => k.enumlabel)).toEqual([
      "MATERIAL", "TENAGA", "TRANSPORTASI", "PERALATAN", "LAINNYA",
    ]);
  });

  it("satu lembar per proyek dan baris ikut hilang bersama lembarnya", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const lembar = await prisma.expense.create({
      data: { rabId: rab.id, title: "Pengeluaran Uji" },
    });
    await prisma.expenseItem.create({
      data: {
        expenseId: lembar.id,
        order: 1,
        itemName: "Pembelian material",
        quantity: 2,
        unit: "Pcs",
        unitPrice: 50000,
        total: 100000,
        category: "MATERIAL",
      },
    });

    await prisma.expense.delete({ where: { id: lembar.id } });

    const sisa = await prisma.expenseItem.count({ where: { expenseId: lembar.id } });
    expect(sisa).toBe(0);
  });

  it("menolak lembar kedua untuk proyek yang sama", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const ada = await prisma.expense.findUnique({ where: { rabId: rab.id } });
    if (ada) return; // proyek ini sudah punya lembar dari pengujian lain

    await prisma.expense.create({ data: { rabId: rab.id, title: "Lembar Pertama" } });
    await expect(
      prisma.expense.create({ data: { rabId: rab.id, title: "Lembar Kedua" } })
    ).rejects.toThrow();
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd backend && npm test -- tests/expense.schema.test.ts`
Expected: FAIL — `prisma.expense` undefined (model belum ada di skema).

- [x] **Step 3: Tambahkan model ke `backend/prisma/schema.prisma`**

Tambahkan enum ini di dekat enum lain (mis. setelah `enum CashAdvanceStatus`):

```prisma
/// Kategori pengeluaran lapangan.
///
/// Pengelompokan tetap (bukan teks bebas) supaya rekap per kategori bisa
/// dijawab tanpa menebak apa yang diketik pengawas di kolom keterangan.
enum ExpenseCategory {
  MATERIAL
  TENAGA
  TRANSPORTASI
  PERALATAN
  LAINNYA
}
```

Tambahkan dua model berikut (letakkan dekat `CashAdvanceItem`, setelah `model CashAdvanceAdjustment`):

```prisma
/// Lembar catatan pengeluaran satu proyek.
///
/// Satu proyek punya paling banyak satu lembar (`rabId` unik). Baris
/// pengeluarannya disimpan terpisah supaya bisa difilter per kategori dan
/// ikut dihitung dalam rekap.
model Expense {
  id          String   @id @default(cuid())
  rabId       String   @unique
  title       String
  notes       String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  createdById String?
  rab         Rab      @relation(fields: [rabId], references: [id], onDelete: Cascade)
  createdBy   User?    @relation(fields: [createdById], references: [id], onDelete: SetNull)
  items       ExpenseItem[]

  @@index([createdById])
  @@map("expenses")
}

/// Satu baris tabel pengeluaran — mengikuti kolom dokumen acuan lapangan.
model ExpenseItem {
  id        String          @id @default(cuid())
  expenseId String
  order     Int             @default(0)
  /// Nama kebutuhan — mis. "Pembelian material".
  itemName  String
  /// Uraian penggunaan — penjelasan fungsi atau tujuan pengeluaran.
  usage     String?
  quantity  Decimal         @db.Decimal(15, 3)
  unit      String
  unitPrice Decimal         @db.Decimal(18, 2)
  /// Total biaya. Selalu dihitung server dari jumlah × harga satuan.
  total     Decimal         @db.Decimal(18, 2)
  category  ExpenseCategory
  note      String?
  createdAt DateTime        @default(now())
  updatedAt DateTime        @updatedAt
  expense   Expense         @relation(fields: [expenseId], references: [id], onDelete: Cascade)

  @@index([expenseId])
  @@map("expense_items")
}
```

Tambahkan relasi di `model Rab` (di dekat relasi `cashAdvances`):

```prisma
  /// Lembar catatan pengeluaran proyek ini.
  expense    Expense?
```

Tambahkan relasi di `model User` (di dekat `cashAdvancesReviewed`):

```prisma
  /// Lembar pengeluaran yang dibuat user ini.
  expensesCreated Expense[]
```

- [x] **Step 4: Buat migration SQL idempoten**

Buat `backend/prisma/migrations/20261207200000_add_expense/migration.sql`. **Nama constraint FK harus persis** `expenses_rabId_fkey`, `expenses_createdById_fkey`, `expense_items_expenseId_fkey` — nama itu yang dihasilkan Prisma untuk tabel yang di-`@@map`, dan Prisma akan sleepless soal perbedaan nama saat memvalidasi skema.

```sql
-- Migration: modul pengeluaran proyek.
--
-- LATAR BELAKANG
-- Pengawas lapangan mencatat pengeluaran nyata (pembelian material,
-- transportasi, konsumsi pekerja) dalam tabel manual. Modul Cash Advance
-- punya kolom yang mirip, tapi maknanya berbeda: itu rincian ration uang
-- muka, yaitu baris yang sudah didanai dari DBM — bukan catatan belanja
-- lapangan yang belum tentu berasal dari uang muka.
--
-- Karena itu modul ini berdiri sendiri: satu lembar catatan per proyek,
-- berisi banyak baris. Baris disimpan sebagai baris terpisah (bukan JSON)
-- supaya bisa difilter per kategori dan ikut dihitung dalam rekap.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.
-- Tabel lama tidak dihapus dan data yang sudah ada tidak dipindahkan.

-- ------------------------------------------------------------------
-- 1) Enum kategori pengeluaran
-- ------------------------------------------------------------------

DO $$ BEGIN
    CREATE TYPE "ExpenseCategory" AS ENUM (
        'MATERIAL',
        'TENAGA',
        'TRANSPORTASI',
        'PERALATAN',
        'LAINNYA'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 2) Tabel expenses — lembar catatan satu proyek
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "expenses" (
    "id"          TEXT NOT NULL,
    "rabId"       TEXT NOT NULL,
    "title"       TEXT NOT NULL,
    "notes"       TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- `updatedAt` dikelola Prisma (@updatedAt), jadi DB tidak perlu DEFAULT.
DO $$ BEGIN
    ALTER TABLE "expenses" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 3) Tabel expense_items — baris pengeluaran
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "expense_items" (
    "id"        TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "order"     INTEGER NOT NULL DEFAULT 0,
    "itemName"  TEXT NOT NULL,
    "usage"     TEXT,
    "quantity"  NUMERIC(15, 3) NOT NULL,
    "unit"      TEXT NOT NULL,
    "unitPrice" NUMERIC(18, 2) NOT NULL,
    "total"     NUMERIC(18, 2) NOT NULL,
    "category"  "ExpenseCategory" NOT NULL,
    "note"      TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_items_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    ALTER TABLE "expense_items" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 4) Index
-- ------------------------------------------------------------------

-- Satu lembar per proyek: proyek tidak bisa punya dua lembar pengeluaran.
CREATE UNIQUE INDEX IF NOT EXISTS "expenses_rabId_key"
    ON "expenses"("rabId");

CREATE INDEX IF NOT EXISTS "expenses_createdById_idx"
    ON "expenses"("createdById");

CREATE INDEX IF NOT EXISTS "expense_items_expenseId_idx"
    ON "expense_items"("expenseId");

-- ------------------------------------------------------------------
-- 5) Foreign key
-- ------------------------------------------------------------------

-- Lembar ikut hilang bersama proyeknya.
DO $$ BEGIN
    ALTER TABLE "expenses"
        ADD CONSTRAINT "expenses_rabId_fkey"
        FOREIGN KEY ("rabId") REFERENCES "Rab"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Baris ikut hilang bersama lembarnya.
DO $$ BEGIN
    ALTER TABLE "expense_items"
        ADD CONSTRAINT "expense_items_expenseId_fkey"
        FOREIGN KEY ("expenseId") REFERENCES "expenses"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Pemohon boleh dihapus tanpa ikut menghapus catatan pengeluarannya.
DO $$ BEGIN
    ALTER TABLE "expenses"
        ADD CONSTRAINT "expenses_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
```

- [x] **Step 5: Terapkan migration dan regenerate Prisma client**

```bash
cd backend
npx prisma migrate deploy
npx prisma generate
```

Expected: `20261207200000_add_expense` tercantum sudah terpasang; `prisma generate` selesai tanpa galat.

- [x] **Step 6: Jalankan test — harus hijau**

Run: `cd backend && npm test -- tests/expense.schema.test.ts`
Expected: PASS (4 test).

- [x] **Step 7: Pastikan tak ada drift skema**

```bash
cd backend
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script
```

Expected: output **tidak** memuat `expenses` atau `expense_items` (hanya drift lama yang sudah ada sebelumnya — `cash_advance_*` FK rename — yang boleh muncul; jangan ikut memperbaikinya di task ini).

- [x] **Step 8: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261207200000_add_expense backend/tests/expense.schema.test.ts
git commit -m "feat(expense): tambah skema lembar dan baris pengeluaran proyek"
```

---

### Task 2: Validator & Helper Perhitungan Baris

**Files:**
- Create: `backend/src/validators/expense.validator.ts`
- Create: `backend/src/services/expense/calc.ts`
- Test: `backend/tests/expense.validator.test.ts`
- Test: `backend/tests/expense.calc.test.ts`

**Interfaces:**
- Consumes: enum Prisma `ExpenseCategory` dari Task 1.
- Produces:
  - `backend/src/validators/expense.validator.ts`:
    - `export const EXPENSE_CATEGORIES = ["MATERIAL", "TENAGA", "TRANSPORTASI", "PERALATAN", "LAINNYA"] as const`
    - `export type ExpenseCategoryInput = (typeof EXPENSE_CATEGORIES)[number]`
    - `export const expenseItemSchema` — `z.object(...).strict()` dengan field: `itemName` (string, 1..200), `usage` (string ≤ 400, opsional/null), `quantity` (number ≥ 0, maks. 3 desimal), `unit` (string 1..20), `unitPrice` (number ≥ 0), `category` (enum di atas), `note` (string ≤ 500, opsional/null). **Tanpa field `total` dan `.strict()`** — payload yang menyisipkan field tak dikenal ditolak.
    - `export const expenseDocumentSchema` — `z.object(...).strict()` dengan field: `title` (string 1..120), `notes` (string ≤ 2000, opsional/null).
    - `export type ExpenseItemInput = z.infer<typeof expenseItemSchema>`
    - `export type ExpenseDocumentInput = z.infer<typeof expenseDocumentSchema>`
  - `backend/src/services/expense/calc.ts`:
    - `export function expenseLineTotal(quantity: DecimalLike, unitPrice: DecimalLike): Prisma.Decimal` — `quantity × unitPrice`, dibulatkan `money()` (2 desimal, ROUND_HALF_UP).
    - `export function expenseCategoryTotals(items: Array<{ category: string; total: Prisma.Decimal }>): Record<string, { itemCount: number; amount: string }>` — jumlah per kategori; `amount` berupa string hasil `Decimal.toString()`.

**Dasar keputusan:** Helper dihitung ulang dari `quantity × unitPrice`, bukan `quantity × unitPrice` lalu dijumlah. Untuk `1,5 × 3333,33` hasilnya `5000` (bukan `4999,995`), dan pembulatan dilakukan per baris — yang persis sama dengan yang dilihat pengawas di kolom "Total" pada tabel acuan. Jumlahkan per baris, bukan pembulatkan sekali di akhir.

- [x] **Step 1: Tulis test validator yang gagal**

Buat `backend/tests/expense.validator.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { expenseDocumentSchema, expenseItemSchema } from "@/validators/expense.validator";

describe("validasi pengeluaran", () => {
  it("menerima baris lengkap dengan kolom tabel acuan", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "Pembelian material",
      usage: "Semen untuk pondasi",
      quantity: 2,
      unit: "Pcs",
      unitPrice: 50000,
      category: "MATERIAL",
      note: "Gudang proyek",
    });
    expect(hasil.success).toBe(true);
  });

  it("menolak kategori di luar daftar", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "Transportasi",
      quantity: 1,
      unit: "Kali",
      unitPrice: 100000,
      category: "TRANSPORTAS",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak jumlah negatif dan jumlah lebih dari 3 desimal", () => {
    const negatif = expenseItemSchema.safeParse({
      itemName: "x", quantity: -1, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(negatif.success).toBe(false);

    const desimal = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1.2345, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(desimal.success).toBe(false);
  });

  it("menolak nama kebutuhan dan satuan kosong", () => {
    const namaKosong = expenseItemSchema.safeParse({
      itemName: "", quantity: 1, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(namaKosong.success).toBe(false);

    const satuanKosong = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1, unit: "", unitPrice: 1, category: "LAINNYA",
    });
    expect(satuanKosong.success).toBe(false);
  });

  it("tidak menerima field total dari klien", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1, unit: "Pcs", unitPrice: 1,
      category: "LAINNYA", total: 999999,
    });
    // Field `total` tak dikenal: payload yang menyisipkannya harus ditolak,
    // supaya angka total dari klien tak pernah ikut ke hitungan server.
    expect(hasil.success).toBe(false);
  });

  it("menerima lembar dengan judul dan catatan opsional", () => {
    const hasil = expenseDocumentSchema.safeParse({ title: "Pengeluaran Proyek", notes: null });
    expect(hasil.success).toBe(true);
  });
});
```

- [x] **Step 2: Jalankan test validator — harus gagal**

Run: `cd backend && npm test -- tests/expense.validator.test.ts`
Expected: FAIL — modul `@/validators/expense.validator` tidak ditemukan.

- [x] **Step 3: Implementasikan validator**

Buat `backend/src/validators/expense.validator.ts`:

```ts
import { z } from "zod";

/**
 * Validasi lembar & baris pengeluaran proyek.
 *
 * Catatan penting: skema baris **tidak** punya field `total` yang dipercaya.
 * Total baris selalu dihitung server dari jumlah × harga satuan, sebab angka
 * yang datang dari klien tidak boleh menentukan besaran uang tercatat. Field
 * `total` sengaja tak ada di skema — jadi payload yang menyisipkannya
 * ditolak, bukan diam-diam diabaikan.
 *
 * `.strict()` dipakai justru karena itu: tanpa itu, Zod membuang field tak
 * dikenal secara diam-diam, sehingga `total` kiriman klien lolos tanpa
 * pernah terlihat dan pemakai tak tahu kalau server mengabaikannya.
 */

/** Kategori pengeluaran yang sah — sama dengan enum backend `ExpenseCategory`. */
export const EXPENSE_CATEGORIES = [
  "MATERIAL",
  "TENAGA",
  "TRANSPORTASI",
  "PERALATAN",
  "LAINNYA",
] as const;

export type ExpenseCategoryInput = (typeof EXPENSE_CATEGORIES)[number];

/**
 * Jumlah — boleh pecah (mis. 1,5 Gln).
 *
 * Batas 3 desimal mengikuti presisi kolom `quantity` di basis data.
 */
const quantity = z
  .number()
  .min(0, "Jumlah tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Jumlah harus berupa angka")
  .refine((v) => Math.round(v * 1000) === v * 1000, "Jumlah maksimal 3 angka desimal");

/** Harga satuan rupiah. */
const unitPrice = z
  .number()
  .min(0, "Harga satuan tidak boleh negatif")
  .refine((v) => Number.isFinite(v), "Harga satuan harus berupa angka");

/** Satu baris tabel pengeluaran. */
export const expenseItemSchema = z
  .object({
    itemName: z.string().trim().min(1, "Nama kebutuhan wajib diisi").max(200),
    usage: z.string().trim().max(400).optional().nullable(),
    quantity,
    unit: z.string().trim().min(1, "Satuan wajib diisi").max(20),
    unitPrice,
    category: z.enum(EXPENSE_CATEGORIES),
    note: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

/** Metadata lembar catatan pengeluaran. */
export const expenseDocumentSchema = z
  .object({
    title: z.string().trim().min(1, "Judul lembar wajib diisi").max(120),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .strict();

export type ExpenseItemInput = z.infer<typeof expenseItemSchema>;
export type ExpenseDocumentInput = z.infer<typeof expenseDocumentSchema>;
```

- [x] **Step 4: Tulis test helper perhitungan yang gagal**

Buat `backend/tests/expense.calc.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { expenseCategoryTotals, expenseLineTotal } from "@/services/expense/calc";

describe("perhitungan pengeluaran", () => {
  it("menghitung total baris dari jumlah dikali harga satuan", () => {
    expect(expenseLineTotal(2, 50000).toString()).toBe("100000");
  });

  it("membulatkan jumlah pecah ke rupiah terdekat", () => {
    // 1,5 x 3.333,33 = 4.999,995 -> 5.000
    expect(expenseLineTotal(1.5, 3333.33).toString()).toBe("5000");
    // 3 x 3.333,33 = 9.999,99
    expect(expenseLineTotal(3, 3333.33).toString()).toBe("9999.99");
  });

  it("menghasilkan nol untuk jumlah nol", () => {
    expect(expenseLineTotal(0, 50000).toString()).toBe("0");
  });

  it("mengelompokkan jumlah per kategori dan menghitung jumlah barisnya", () => {
    const rekap = expenseCategoryTotals([
      { category: "MATERIAL", total: expenseLineTotal(2, 50000) },
      { category: "MATERIAL", total: expenseLineTotal(1, 100000) },
      { category: "TRANSPORTASI", total: expenseLineTotal(1, 25000) },
    ]);

    expect(rekap.MATERIAL.itemCount).toBe(2);
    expect(rekap.MATERIAL.amount).toBe("200000");
    expect(rekap.TRANSPORTASI.itemCount).toBe(1);
    expect(rekap.TRANSPORTASI.amount).toBe("25000");
    expect(Object.keys(rekap).sort()).toEqual(["MATERIAL", "TRANSPORTASI"]);
  });

  it("menghasilkan rekap kosong bila tak ada baris", () => {
    expect(expenseCategoryTotals([])).toEqual({});
  });
});
```

- [x] **Step 5: Jalankan test helper — harus gagal**

Run: `cd backend && npm test -- tests/expense.calc.test.ts`
Expected: FAIL — modul `@/services/expense/calc` tidak ditemukan.

- [x] **Step 6: Implementasikan helper perhitungan**

Buat `backend/src/services/expense/calc.ts`:

```ts
import { Prisma } from "@prisma/client";
import { money, toDecimal, type DecimalLike } from "@/utils/money";

/**
 * Perhitungan baris dan rekap pengeluaran.
 *
 * Dipisah dari service supaya aturannya bisa diuji tanpa menyentuh database:
 * pembulatan uang dan pengelompokan kategori adalah dua tempat yang paling
 * mudah salah diam-diam, dan keduanya murni.
 */

/**
 * Total satu baris = jumlah × harga satuan, dibulatkan ke rupiah.
 *
 * Pembulatan dilakukan per baris, bukan sekali di akhir. Itu yang persis
 * sama dengan kolom "Total" pada tabel acuan lapangan: pengawas menjumlah
 * angka-angka yang sudah bulat, bukan hasil kali yang masih pecahan.
 */
export function expenseLineTotal(quantity: DecimalLike, unitPrice: DecimalLike): Prisma.Decimal {
  return money(toDecimal(quantity).mul(toDecimal(unitPrice)));
}

/**
 * Jumlah per kategori.
 *
 * Hanya kategori yang punya baris yang muncul di hasil — kategori kosong
 * tak berguna ditampilkan dan bikin rekap makin ramai.
 */
export function expenseCategoryTotals(
  items: Array<{ category: string; total: Prisma.Decimal }>
): Record<string, { itemCount: number; amount: string }> {
  const rekap: Record<string, { itemCount: number; amount: Prisma.Decimal }> = {};

  for (const item of items) {
    const baris = rekap[item.category] ?? { itemCount: 0, amount: new Prisma.Decimal(0) };
    baris.itemCount += 1;
    baris.amount = baris.amount.plus(item.total);
    rekap[item.category] = baris;
  }

  return Object.fromEntries(
    Object.entries(rekap).map(([kategori, nilai]) => [
      kategori,
      { itemCount: nilai.itemCount, amount: nilai.amount.toString() },
    ])
  );
}
```

- [x] **Step 7: Jalankan kedua test — harus hijau**

Run: `cd backend && npm test -- tests/expense.validator.test.ts tests/expense.calc.test.ts`
Expected: PASS (6 + 5 test).

- [x] **Step 8: Commit**

```bash
git add backend/src/validators/expense.validator.ts backend/src/services/expense/calc.ts backend/tests/expense.validator.test.ts backend/tests/expense.calc.test.ts
git commit -m "feat(expense): tambah validator dan helper perhitungan baris pengeluaran"
```

---

### Task 3: Service Pengeluaran

**Files:**
- Create: `backend/src/services/expense.service.ts`
- Test: `backend/tests/expense.service.test.ts`

**Interfaces:**
- Consumes:
  - `expenseItemSchema` / `expenseDocumentSchema` dan tipe `ExpenseItemInput` / `ExpenseDocumentInput` dari Task 2.
  - `expenseLineTotal`, `expenseCategoryTotals` dari `backend/src/services/expense/calc.ts` (Task 2).
  - `money`, `toDecimal` dari `backend/src/utils/money.ts`.
  - `ApiError` dari `backend/src/utils/ApiError`.
  - `prisma` dari `backend/src/lib/prisma`.
- Produces (semua fungsi di `backend/src/services/expense.service.ts`):
  - `export type ExpenseItemRow = { id: string; order: number; itemName: string; usage: string | null; quantity: string; unit: string; unitPrice: string; total: string; category: string; note: string | null }`
  - `export type ExpenseDocument = { id: string; rabId: string; title: string; notes: string | null; createdByName: string | null; items: ExpenseItemRow[] }` — `items` selalu ada (array kosong untuk lembar tanpa baris).
  - `export type ExpenseSummary = { totalAmount: string; totalItems: number; byCategory: Record<string, { itemCount: number; amount: string }> }`
  - `export async function listExpense(rabId: string, query?: { category?: string }): Promise<{ rab: { id: string; number: string; title: string; clientName: string | null }; expense: ExpenseDocument | null; summary: ExpenseSummary }>`
  - `export async function createExpense(rabId: string, input: ExpenseDocumentInput, userId: string): Promise<ExpenseDocument>`
  - `export async function updateExpense(expenseId: string, input: ExpenseDocumentInput): Promise<ExpenseDocument>`
  - `export async function deleteExpense(expenseId: string): Promise<void>`
  - `export async function createExpenseItem(expenseId: string, input: ExpenseItemInput): Promise<ExpenseItemRow>`
  - `export async function updateExpenseItem(expenseId: string, itemId: string, input: ExpenseItemInput): Promise<ExpenseItemRow>`
  - `export async function deleteExpenseItem(expenseId: string, itemId: string): Promise<void>`

**Dasar keputusan (Review Focus #2 dan #3):**
- `total` baris **selalu** dihitung service dari `quantity × unitPrice` lewat `expenseLineTotal`. Kolom `total` di DB tak pernah diisi dari payload.
- Setiap operasi baris **memverifikasi kepemilikan**: baris yang di-update/di-hapus harus `expenseId`-nya sama dengan lembar yang diminta. Kalau tidak, `ApiError.notFound` — bukan diam-diam_updates baris milik lembar lain.
- Baris baru mendapat `order` = jumlah baris yang ada + 1, supaya urutan tampil stabil dan sesuai kolom "No." di tabel acuan.

- [x] **Step 1: Tulis test service yang gagal**

Buat `backend/tests/expense.service.test.ts`. Prisma di-mock penuh (pola `backend/tests/cashAdvanceItem.service.test.ts`).

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

/**
 * Test service pengeluaran proyek.
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - total baris selalu dihitung server dari jumlah × harga satuan, bukan dari
 *   nilai yang dikirim klien;
 * - baris hanya bisa disunting/dihapus lewat lembar induknya yang benar;
 * - rekap per kategori menjumlah baris yang benar.
 */

const mocks = vi.hoisted(() => {
  const rabFindUnique = vi.fn();
  const rabFindFirst = vi.fn();
  const expenseFindUnique = vi.fn();
  const expenseFindFirst = vi.fn();
  const expenseCreate = vi.fn();
  const expenseUpdate = vi.fn();
  const expenseDelete = vi.fn();
  const itemFindMany = vi.fn();
  const itemFindUnique = vi.fn();
  const itemCreate = vi.fn();
  const itemUpdate = vi.fn();
  const itemDelete = vi.fn();
  const itemCount = vi.fn();

  const prismaMock = {
    rab: { findUnique: rabFindUnique, findFirst: rabFindFirst },
    expense: {
      findUnique: expenseFindUnique,
      findFirst: expenseFindFirst,
      create: expenseCreate,
      update: expenseUpdate,
      delete: expenseDelete,
    },
    expenseItem: {
      findMany: itemFindMany,
      findUnique: itemFindUnique,
      create: itemCreate,
      update: itemUpdate,
      delete: itemDelete,
      count: itemCount,
    },
    $transaction: vi.fn(),
  };

  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prismaMock)
  );

  return {
    rabFindUnique, rabFindFirst,
    expenseFindUnique, expenseFindFirst, expenseCreate, expenseUpdate, expenseDelete,
    itemFindMany, itemFindUnique, itemCreate, itemUpdate, itemDelete, itemCount,
    prismaMock,
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prismaMock }));

import {
  createExpenseItem,
  deleteExpenseItem,
  listExpense,
  updateExpenseItem,
} from "@/services/expense.service";

/**
 * Baris item di database.
 *
 * Kolom numeriknya memakai `Prisma.Decimal` sungguhan, bukan object tiruan
 * dengan `toString` — service menjumlahkan `total` dengan `.plus()`, jadi
 * tiruan yang cuma punya `toString` akan membuat test gagal dengan galat
 * yang menyesatkan.
 */
function barisDb(perubahan: Record<string, unknown> = {}) {
  return {
    id: "item-1",
    expenseId: "exp-1",
    order: 1,
    itemName: "Pembelian material",
    usage: "Semen pondasi",
    quantity: new Prisma.Decimal("2"),
    unit: "Pcs",
    unitPrice: new Prisma.Decimal("50000"),
    total: new Prisma.Decimal("100000"),
    category: "MATERIAL",
    note: null,
    ...perubahan,
  };
}

describe("service pengeluaran", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.itemFindMany.mockResolvedValue([]);
  });

  it("menghitung total baris dari jumlah dan harga satuan, bukan dari nilai kiriman", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdBy: null,
    });
    mocks.itemCreate.mockResolvedValue(barisDb());
    mocks.itemCount.mockResolvedValue(0);

    await createExpenseItem("exp-1", {
      itemName: "Pembelian material",
      usage: null,
      quantity: 2,
      unit: "Pcs",
      unitPrice: 50000,
      category: "MATERIAL",
      note: null,
    });

    const data = mocks.itemCreate.mock.calls[0][0].data;
    expect(data.total.toString()).toBe("100000");
    // Baris baru placed di urutan terakhir.
    expect(data.order).toBe(1);
  });

  it("menolak menyunting baris milik lembar lain", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindUnique.mockResolvedValue(barisDb({ expenseId: "exp-LAIN" }));

    await expect(
      updateExpenseItem("exp-1", "item-1", {
        itemName: "x", usage: null, quantity: 1, unit: "Pcs", unitPrice: 1,
        category: "LAINNYA", note: null,
      })
    ).rejects.toThrow(/tidak ditemukan|tidak milik/i);
  });

  it("menolak menghapus baris milik lembar lain", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindUnique.mockResolvedValue(barisDb({ expenseId: "exp-LAIN" }));

    await expect(deleteExpenseItem("exp-1", "item-1")).rejects.toThrow(/tidak ditemukan|tidak milik/i);
    expect(mocks.itemDelete).not.toHaveBeenCalled();
  });

  it("menyusun rekap per kategori dari baris yang tampil", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: "Klien X",
    });
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdBy: { id: "u-1", name: "Pengawas" },
    });
    mocks.itemFindMany.mockResolvedValue([
      barisDb({ id: "i1" }),
      barisDb({ id: "i2", category: "TRANSPORTASI", total: new Prisma.Decimal("25000") }),
    ]);

    const hasil = await listExpense("rab-1");

    expect(hasil.summary.totalAmount).toBe("125000");
    expect(hasil.summary.totalItems).toBe(2);
    expect(hasil.summary.byCategory.MATERIAL.amount).toBe("100000");
    expect(hasil.summary.byCategory.MATERIAL.itemCount).toBe(1);
    expect(hasil.summary.byCategory.TRANSPORTASI.amount).toBe("25000");
    expect(hasil.expense?.createdByName).toBe("Pengawas");
  });

  it("memfilter baris per kategori dan menjumlah hanya yang tampil", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null,
    });
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindMany.mockResolvedValue([barisDb({ id: "i1" })]);

    const hasil = await listExpense("rab-1", { category: "MATERIAL" });

    expect(mocks.itemFindMany.mock.calls[0][0].where.category).toBe("MATERIAL");
    expect(hasil.summary.totalAmount).toBe("100000");
  });

  it("mengembalikan expense null dan rekap kosong bila proyek belum punya lembar", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null,
    });
    mocks.expenseFindUnique.mockResolvedValue(null);

    const hasil = await listExpense("rab-1");

    expect(hasil.expense).toBeNull();
    expect(hasil.summary.totalAmount).toBe("0");
    expect(hasil.summary.totalItems).toBe(0);
    expect(hasil.summary.byCategory).toEqual({});
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd backend && npm test -- tests/expense.service.test.ts`
Expected: FAIL — modul `@/services/expense.service` tidak ditemukan.

- [x] **Step 3: Implementasikan service**

Buat `backend/src/services/expense.service.ts`:

```ts
import { Prisma, type ExpenseCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, toDecimal } from "@/utils/money";
import { expenseCategoryTotals, expenseLineTotal } from "@/services/expense/calc";
import type { ExpenseDocumentInput, ExpenseItemInput } from "@/validators/expense.validator";

/**
 * Pengeluaran proyek — lembar catatan belanja lapangan.
 *
 * Yang paling dijaga di berkas ini: besaran uang tak pernah datang dari
 * klien. Total baris selalu dihitung dari jumlah × harga satuan, dan baris
 * hanya bisa diubah lewat lembar induknya yang benar — jadi ID baris milik
 * lembar lain tak bisa dipakai untuk menyunting catatan proyek ini.
 */

const include = {
  createdBy: { select: { id: true, name: true } },
} as const;

type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof include }>;
type ExpenseItemRowDb = Prisma.ExpenseItemGetPayload<Record<string, never>>;

/** Serialisasi satu baris — semua angka jadi string. */
function serializeItem(row: ExpenseItemRowDb) {
  return {
    id: row.id,
    order: row.order,
    itemName: row.itemName,
    usage: row.usage,
    quantity: row.quantity.toString(),
    unit: row.unit,
    unitPrice: row.unitPrice.toString(),
    total: row.total.toString(),
    category: row.category,
    note: row.note,
  };
}

/**
 * Serialisasi lembar.
 *
 * Baris-barisnya dimuat terpisah (bukan lewat `include`) supaya filter
 * kategori bisa diteruskan ke kueri, bukan disaring di memori setelah
 * semua baris terbaca.
 */
function serialize(row: ExpenseRow, items: ExpenseItemRowDb[] = []) {
  return {
    id: row.id,
    rabId: row.rabId,
    title: row.title,
    notes: row.notes,
    createdByName: row.createdBy?.name ?? null,
    items: items.map(serializeItem),
  };
}

export type ExpenseItemRow = ReturnType<typeof serializeItem>;
export type ExpenseDocument = ReturnType<typeof serialize>;

/** Ambil lembar milik proyek; null bila belum ada lembar. */
async function findLembar(rabId: string): Promise<ExpenseRow | null> {
  return prisma.expense.findUnique({
    where: { rabId },
    include,
  });
}

/**
 * Pastikan baris benar-benar milik lembar yang diminta.
 *
 * Tanpa pemeriksaan ini, ID baris dari lembar lain bisa dipakai untuk
 * menyunting catatan proyek ini — dan ID baris itu bisa bocor lewat URL.
 */
async function findItem(expenseId: string, itemId: string): Promise<ExpenseItemRowDb> {
  const item = await prisma.expenseItem.findUnique({ where: { id: itemId } });
  if (!item || item.expenseId !== expenseId) {
    throw ApiError.notFound("Baris pengeluaran tidak ditemukan pada lembar ini");
  }
  return item;
}

export async function listExpense(rabId: string, query: { category?: string } = {}) {
  const rab = await prisma.rab.findUnique({
    where: { id: rabId },
    select: { id: true, number: true, title: true, clientName: true },
  });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const lembar = await findLembar(rabId);

  // Tanpa lembar, proyek belum punya catatan pengeluaran sama sekali.
  if (!lembar) {
    return {
      rab,
      expense: null,
      summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
    };
  }

  // Baris dimuat terpisah supaya filter kategori diteruskan ke kueri.
  const baris = await prisma.expenseItem.findMany({
    where: {
      expenseId: lembar.id,
      ...(query.category ? { category: query.category as ExpenseCategory } : {}),
    },
    orderBy: { order: "asc" },
  });

  const totalAmount = baris.reduce(
    (acc, item) => acc.plus(item.total),
    new Prisma.Decimal(0)
  );

  return {
    rab,
    expense: serialize(lembar, baris),
    summary: {
      totalAmount: money(totalAmount).toString(),
      totalItems: baris.length,
      byCategory: expenseCategoryTotals(
        baris.map((item) => ({ category: item.category, total: item.total }))
      ),
    },
  };
}

export async function createExpense(
  rabId: string,
  input: ExpenseDocumentInput,
  userId: string
): Promise<ExpenseDocument> {
  const rab = await prisma.rab.findUnique({ where: { id: rabId }, select: { id: true } });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const ada = await prisma.expense.findUnique({ where: { rabId } });
  if (ada) {
    throw ApiError.conflict("Proyek ini sudah punya lembar pengeluaran");
  }

  const lembar = await prisma.expense.create({
    data: {
      rabId,
      title: input.title,
      notes: input.notes ?? null,
      createdById: userId,
    },
    include,
  });

  return serialize(lembar, []);
}

export async function updateExpense(
  expenseId: string,
  input: ExpenseDocumentInput
): Promise<ExpenseDocument> {
  const ada = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!ada) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  const lembar = await prisma.expense.update({
    where: { id: expenseId },
    data: { title: input.title, notes: input.notes ?? null },
    include,
  });

  const items = await prisma.expenseItem.findMany({
    where: { expenseId: lembar.id },
    orderBy: { order: "asc" },
  });

  return serialize(lembar, items);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const ada = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!ada) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  // Baris ikut terhapus lewat cascade di basis data.
  await prisma.expense.delete({ where: { id: expenseId } });
}

export async function createExpenseItem(
  expenseId: string,
  input: ExpenseItemInput
): Promise<ExpenseItemRow> {
  const lembar = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!lembar) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  const jumlah = await prisma.expenseItem.count({ where: { expenseId } });

  const item = await prisma.expenseItem.create({
    data: {
      expenseId,
      order: jumlah + 1,
      itemName: input.itemName,
      usage: input.usage ?? null,
      quantity: toDecimal(input.quantity),
      unit: input.unit,
      unitPrice: money(input.unitPrice),
      // Total SELALU dihitung server — angka kiriman klien tak pernah dipakai.
      total: expenseLineTotal(input.quantity, input.unitPrice),
      category: input.category as ExpenseCategory,
      note: input.note ?? null,
    },
  });

  return serializeItem(item);
}

export async function updateExpenseItem(
  expenseId: string,
  itemId: string,
  input: ExpenseItemInput
): Promise<ExpenseItemRow> {
  await findItem(expenseId, itemId);

  const item = await prisma.expenseItem.update({
    where: { id: itemId },
    data: {
      itemName: input.itemName,
      usage: input.usage ?? null,
      quantity: toDecimal(input.quantity),
      unit: input.unit,
      unitPrice: money(input.unitPrice),
      total: expenseLineTotal(input.quantity, input.unitPrice),
      category: input.category as ExpenseCategory,
      note: input.note ?? null,
    },
  });

  return serializeItem(item);
}

export async function deleteExpenseItem(expenseId: string, itemId: string): Promise<void> {
  await findItem(expenseId, itemId);
  await prisma.expenseItem.delete({ where: { id: itemId } });
}
```

- [x] **Step 4: Jalankan test — harus hijau**

Run: `cd backend && npm test -- tests/expense.service.test.ts`
Expected: PASS (6 test).

- [x] **Step 5: Typecheck backend**

```bash
npm run typecheck --workspace backend
```

Expected: tanpa galat TypeScript.

- [x] **Step 6: Commit**

```bash
git add backend/src/services/expense.service.ts backend/tests/expense.service.test.ts
git commit -m "feat(expense): tambah service lembar dan baris pengeluaran"
```

---

### Task 4: Controller & Rute Pengeluaran

**Files:**
- Create: `backend/src/controllers/expense.controller.ts`
- Modify: `backend/src/routes/rab.routes.ts` (daftarkan rute pengeluaran)
- Test: `backend/tests/expense.routes.test.ts`

**Interfaces:**
- Consumes: seluruh fungsi service dari `backend/src/services/expense.service.ts` (Task 3); `expenseItemSchema` / `expenseDocumentSchema` dari Task 2; `recordAudit` dari `@/services/auditLog.service`; `asyncHandler` dari `@/utils/asyncHandler`.
- Produces (handler di `backend/src/controllers/expense.controller.ts`):
  - `export const listExpense` — GET `/rab/:rabId/expenses` → `{ success: true, data: { rab, expense, summary } }`
  - `export const createExpense` — POST `/rab/:rabId/expenses` → 201 `{ success: true, data: ExpenseDocument }`
  - `export const updateExpense` — PUT `/rab/:rabId/expenses/:expenseId` → `{ success: true, data: ExpenseDocument }`
  - `export const removeExpense` — DELETE `/rab/:rabId/expenses/:expenseId` → `{ success: true, data: { id } }`
  - `export const createExpenseItem` — POST `/rab/:rabId/expenses/:expenseId/items` → 201 `{ success: true, data: ExpenseItemRow }`
  - `export const updateExpenseItem` — PUT `/rab/:rabId/expenses/:expenseId/items/:itemId` → `{ success: true, data: ExpenseItemRow }`
  - `export const removeExpenseItem` — DELETE `/rab/:rabId/expenses/:expenseId/items/:itemId` → `{ success: true, data: { id } }`

**Dasar keputusan:** Rute diletakkan di router `/rab` yang sudah ada (bukan router baru), karena seluruh aksesnya per-proyek — sama seperti logbook dan pengajuan. Path-nya `/:id/expenses`, jadi `req.params.id` adalah `rabId` dan `req.params.expenseId` adalah lembar.

- [x] **Step 1: Tulis test rute yang gagal**

Buat `backend/tests/expense.routes.test.ts`. Pola dua lapis seperti `backend/tests/cashAdvance.routes.test.ts`: pemeriksaan tekstual berkas rute + pemeriksaan perilaku controller.

```ts
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Test rute pengeluaran proyek.
 *
 * Dua lapis pemeriksaan:
 * 1. Pemeriksaan tekstual berkas rute — memastikan endpoint terdaftar dan
 *    urutannya benar (rute statis sebelum rute ber-parameter).
 * 2. Pemeriksaan PERILAKU — controller dipanggil langsung dengan req/res
 *    tiruan, dan handler HTTP sungguhan dijalankan lewat server express.
 */

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(async () => undefined),
  listExpense: vi.fn(async () => ({
    rab: { id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null },
    expense: null,
    summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
  })),
  createExpense: vi.fn(async () => ({ id: "exp-1", title: "Pengeluaran Proyek" })),
  updateExpense: vi.fn(async () => ({ id: "exp-1", title: "Pengeluaran Proyek" })),
  deleteExpense: vi.fn(async () => undefined),
  createExpenseItem: vi.fn(async () => ({ id: "item-1", total: "100000" })),
  updateExpenseItem: vi.fn(async () => ({ id: "item-1", total: "100000" })),
  deleteExpenseItem: vi.fn(async () => undefined),
}));

vi.mock("@/services/auditLog.service", () => ({ recordAudit: mocks.recordAudit }));

vi.mock("@/services/expense.service", () => ({
  listExpense: mocks.listExpense,
  createExpense: mocks.createExpense,
  updateExpense: mocks.updateExpense,
  deleteExpense: mocks.deleteExpense,
  createExpenseItem: mocks.createExpenseItem,
  updateExpenseItem: mocks.updateExpenseItem,
  deleteExpenseItem: mocks.deleteExpenseItem,
}));

vi.mock("@/middleware/auth", async (importOriginal) => {
  const asli = await importOriginal<typeof import("@/middleware/auth")>();
  return {
    ...asli,
    requireAuth: (req: any, res: any, next: any) => {
      const mentah = req.headers["x-test-user"];
      if (!mentah) return asli.requireAuth(req, res, next);
      req.user = JSON.parse(String(mentah));
      next();
    },
  };
});

import * as controller from "@/controllers/expense.controller";

const ROUTES_PATH = join(__dirname, "../src/routes/rab.routes.ts");

describe("rute pengeluaran", () => {
  it("mendaftarkan endpoint lembar dan baris pengeluaran", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.get("/:id/expenses"');
    expect(isi).toContain('router.post("/:id/expenses"');
    expect(isi).toContain('router.put("/:id/expenses/:expenseId"');
    expect(isi).toContain('router.delete("/:id/expenses/:expenseId"');
    expect(isi).toContain('router.post("/:id/expenses/:expenseId/items"');
    expect(isi).toContain('router.put("/:id/expenses/:expenseId/items/:itemId"');
    expect(isi).toContain('router.delete("/:id/expenses/:expenseId/items/:itemId"');
  });
});

/** Request tiruan dengan payload pengguna. */
function reqTiruan(params: Record<string, string>, body: unknown = {}, query: Record<string, string> = {}) {
  return {
    params,
    query,
    body,
    user: { sub: "u-1", role: "ADMIN", name: "Admin" },
  } as any;
}

/** Response tiruan yang mencatat status dan JSON yang dikirim. */
function resTiruan() {
  const terkirim: any = { statusKode: 0, body: undefined };
  const res: any = {
    status(kode: number) {
      terkirim.statusKode = kode;
      return res;
    },
    json(payload: unknown) {
      terkirim.body = payload;
      return res;
    },
  };
  return { res, terkirim };
}

describe("perilaku controller pengeluaran", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengembalikan lembar dan rekap saat daftar pengeluaran diminta", async () => {
    const { res, terkirim } = resTiruan();
    await controller.listExpense(reqTiruan({ id: "rab-1" }), res, () => undefined);

    expect(mocks.listExpense).toHaveBeenCalledWith("rab-1", {});
    expect(terkirim.statusKode).toBe(200);
    expect(terkirim.body.success).toBe(true);
    expect(terkirim.body.data.summary).toBeDefined();
  });

  it("meneruskan filter kategori ke service", async () => {
    const { res } = resTiruan();
    await controller.listExpense(
      reqTiruan({ id: "rab-1" }, {}, { category: "MATERIAL" }),
      res,
      () => undefined
    );

    expect(mocks.listExpense).toHaveBeenCalledWith("rab-1", { category: "MATERIAL" });
  });

  it("menolak baris dengan kategori tak dikenal sebelum menyentuh service", async () => {
    const { res, terkirim } = resTiruan();
    await expect(
      controller.createExpenseItem(
        reqTiruan({ id: "rab-1", expenseId: "exp-1" }, {
          itemName: "x", quantity: 1, unit: "Pcs", unitPrice: 1, category: "NGARANG",
        }),
        res,
        () => undefined
      )
    ).rejects.toThrow();

    expect(mocks.createExpenseItem).not.toHaveBeenCalled();
  });

  it("mencatat audit saat baris pengeluaran dibuat", async () => {
    const { res } = resTiruan();
    await controller.createExpenseItem(
      reqTiruan({ id: "rab-1", expenseId: "exp-1" }, {
        itemName: "Pembelian material", quantity: 2, unit: "Pcs",
        unitPrice: 50000, category: "MATERIAL",
      }),
      res,
      () => undefined
    );

    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "CREATE", entity: "ExpenseItem" })
    );
  });

  it("mencatat audit saat lembar pengeluaran dihapus", async () => {
    const { res } = resTiruan();
    await controller.removeExpense(
      reqTiruan({ id: "rab-1", expenseId: "exp-1" }),
      res,
      () => undefined
    );

    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DELETE", entity: "Expense" })
    );
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd backend && npm test -- tests/expense.routes.test.ts`
Expected: FAIL — modul `@/controllers/expense.controller` tidak ditemukan.

- [x] **Step 3: Implementasikan controller**

Buat `backend/src/controllers/expense.controller.ts`:

```ts
import { Request, Response } from "express";
import * as expenseService from "@/services/expense.service";
import { recordAudit } from "@/services/auditLog.service";
import { asyncHandler } from "@/utils/asyncHandler";
import { expenseDocumentSchema, expenseItemSchema } from "@/validators/expense.validator";

/**
 * Controller pengeluaran proyek.
 *
 * Setiap mutasi mencatat audit — catatan pengeluaran adalah angka uang yang
 * jadi bahan pertanggungjawaban, jadi jejaknya harus bisa ditelusuri siapa
 * yang menambah, mengubah, dan menghapusnya.
 */

export const listExpense = asyncHandler(async (req: Request, res: Response) => {
  const data = await expenseService.listExpense(req.params.id, {
    ...(req.query.category ? { category: String(req.query.category) } : {}),
  });
  res.json({ success: true, data });
});

export const createExpense = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseDocumentSchema.parse(req.body);
  const data = await expenseService.createExpense(req.params.id, input, req.user!.sub);
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "Expense",
    entityId: data.id,
    meta: { rabId: req.params.id, title: data.title },
  });
  res.status(201).json({ success: true, data });
});

export const updateExpense = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseDocumentSchema.parse(req.body);
  const data = await expenseService.updateExpense(req.params.expenseId, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "Expense",
    entityId: data.id,
    meta: { rabId: req.params.id },
  });
  res.json({ success: true, data });
});

export const removeExpense = asyncHandler(async (req: Request, res: Response) => {
  await expenseService.deleteExpense(req.params.expenseId);
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "Expense",
    entityId: req.params.expenseId,
    meta: { rabId: req.params.id },
  });
  res.json({ success: true, data: { id: req.params.expenseId } });
});

export const createExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseItemSchema.parse(req.body);
  const data = await expenseService.createExpenseItem(req.params.expenseId, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ExpenseItem",
    entityId: data.id,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId, category: data.category },
  });
  res.status(201).json({ success: true, data });
});

export const updateExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseItemSchema.parse(req.body);
  const data = await expenseService.updateExpenseItem(
    req.params.expenseId,
    req.params.itemId,
    input
  );
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ExpenseItem",
    entityId: data.id,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId, category: data.category },
  });
  res.json({ success: true, data });
});

export const removeExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  await expenseService.deleteExpenseItem(req.params.expenseId, req.params.itemId);
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ExpenseItem",
    entityId: req.params.itemId,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId },
  });
  res.json({ success: true, data: { id: req.params.itemId } });
});
```

- [x] **Step 4: Daftarkan rute di `backend/src/routes/rab.routes.ts`**

Tambahkan import di bagian atas berkas:

```ts
import * as expenseController from "@/controllers/expense.controller";
```

Tambahkan blok rute ini **setelah** blok logbook dan **sebelum** blok `router.post("/")` di bagian bawah berkas:

```ts
// Pengeluaran proyek — lembar catatan belanja lapangan.
//
// Rute ini diletakkan di router /rab karena seluruh aksesnya per-proyek,
// sama seperti logbook dan pengajuan. Baris pengeluaran tidak punya alur
// persetujuan: pengawas mencatat, dan total langsung tersimpan.
router.get("/:id/expenses", expenseController.listExpense);
router.post("/:id/expenses", writeLimiter, expenseController.createExpense);
router.put("/:id/expenses/:expenseId", writeLimiter, expenseController.updateExpense);
router.delete("/:id/expenses/:expenseId", writeLimiter, expenseController.removeExpense);
router.post("/:id/expenses/:expenseId/items", writeLimiter, expenseController.createExpenseItem);
router.put("/:id/expenses/:expenseId/items/:itemId", writeLimiter, expenseController.updateExpenseItem);
router.delete("/:id/expenses/:expenseId/items/:itemId", writeLimiter, expenseController.removeExpenseItem);
```

> Catatan urutan: semua rute di sini punya segmen `expenses` sebagai segmen kedua setelah `/:id`, jadi tak akan tertangkap oleh rute ber-parameter lain. Rute `/:id/expenses` dan `/:id/expenses/:expenseId` terdaftar sebelum `/:id/items/...` sehingga tak ada tumpang tindih.

- [x] **Step 5: Jalankan test — harus hijau**

Run: `cd backend && npm test -- tests/expense.routes.test.ts`
Expected: PASS (6 test).

- [x] **Step 6: Typecheck backend**

```bash
npm run typecheck --workspace backend
```

Expected: tanpa galat TypeScript.

- [x] **Step 7: Commit**

```bash
git add backend/src/controllers/expense.controller.ts backend/src/routes/rab.routes.ts backend/tests/expense.routes.test.ts
git commit -m "feat(expense): tambah controller dan rute pengeluaran proyek"
```

---

### Task 5: Tipe Frontend & Pengambil Data

**Files:**
- Create: `frontend-next/src/lib/expense.ts`
- Modify: `frontend-next/src/lib/adminResources.ts` (tambah `getExpense`)
- Test: `frontend-next/src/lib/expense.test.ts`

**Interfaces:**
- Consumes: bentuk respons API dari Task 4.
- Produces:
  - `frontend-next/src/lib/expense.ts` (modul **tanpa** `import "server-only"`, karena dipakai Client Component):
    - `export const EXPENSE_CATEGORIES = ["MATERIAL", "TENAGA", "TRANSPORTASI", "PERALATAN", "LAINNYA"] as const`
    - `export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]`
    - `export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string>` — `MATERIAL: "Material"`, `TENAGA: "Tenaga Kerja"`, `TRANSPORTASI: "Transportasi"`, `PERALATAN: "Peralatan"`, `LAINNYA: "Lainnya"`.
    - `export function isExpenseCategory(value: unknown): value is ExpenseCategory`
    - `export interface ExpenseItem { id: string; order: number; itemName: string; usage: string | null; quantity: string; unit: string; unitPrice: string; total: string; category: ExpenseCategory; note: string | null }` — semua angka **string**.
    - `export interface ExpenseDocument { id: string; rabId: string; title: string; notes: string | null; createdByName: string | null; items: ExpenseItem[] }`
    - `export interface ExpenseSummary { totalAmount: string; totalItems: number; byCategory: Partial<Record<ExpenseCategory, { itemCount: number; amount: string }>> }`
    - `export interface ExpenseBoardData { rab: { id: string; number: string; title: string; clientName: string | null }; expense: ExpenseDocument | null; summary: ExpenseSummary }`
  - `frontend-next/src/lib/adminResources.ts`:
    - `export async function getExpense(rabId: string, params: { category?: string } = {}): Promise<ExpenseBoardData>` — memanggil `adminFetch<{ data: ExpenseBoardData }>` ke `/rab/${rabId}/expenses`.

**Dasar keputusan:** Modul `expense.ts` sengaja terpisah dari `adminResources.ts` yang ditandai `server-only` — komponen klien butuh label & bentuk datanya untuk merender formulir, dan mengimpornya dari modul pengambil data akan menyeret token admin ke bundel peramban. Pola yang sama sudah dipakai `projectDocs.ts` dan `cashAdvance.ts`.

- [x] **Step 1: Tulis test tipe yang gagal**

Buat `frontend-next/src/lib/expense.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
} from "./expense";

describe("kategori pengeluaran", () => {
  it("memiliki lima kategori sesuai brief", () => {
    expect([...EXPENSE_CATEGORIES]).toEqual([
      "MATERIAL", "TENAGA", "TRANSPORTASI", "PERALATAN", "LAINNYA",
    ]);
  });

  it("memberi label Indonesia untuk setiap kategori", () => {
    for (const kategori of EXPENSE_CATEGORIES) {
      expect(EXPENSE_CATEGORY_LABEL[kategori]).toBeTruthy();
    }
    expect(EXPENSE_CATEGORY_LABEL.MATERIAL).toBe("Material");
    expect(EXPENSE_CATEGORY_LABEL.TENAGA).toBe("Tenaga Kerja");
  });

  it("mengenali kategori yang sah dan menolak yang lain", () => {
    expect(isExpenseCategory("MATERIAL")).toBe(true);
    expect(isExpenseCategory("TRANSPORTAS")).toBe(false);
    expect(isExpenseCategory(undefined)).toBe(false);
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/lib/expense.test.ts`
Expected: FAIL — modul `./expense` tidak ditemukan.

- [x] **Step 3: Implementasikan modul tipe**

Buat `frontend-next/src/lib/expense.ts`:

```ts
/**
 * Tipe dan label untuk modul pengeluaran proyek.
 *
 * Sengaja terpisah dari `adminResources.ts`, yang ditandai `server-only`:
 * komponen klien butuh label dan bentuk datanya untuk merender formulir, dan
 * mengimpornya dari modul pengambil data akan menyeret token admin ke bundel
 * peramban. Pola yang sama sudah dipakai `projectDocs.ts` dan `cashAdvance.ts`.
 *
 * Catatan presisi: semua angka uang dan volume datang dari backend dalam
 * bentuk STRING (hasil `Prisma.Decimal.toString()`), bukan `number`.
 * `toString()` membuang nol di belakang koma, jadi bentuk string yang tiba di
 * frontend tak seragam jumlah desimalnya — format tampilan diurus lewat
 * `formatRupiah` / `formatNumber` dari `@/lib/format`.
 */

/** Kategori pengeluaran yang sah — sama dengan enum backend `ExpenseCategory`. */
export const EXPENSE_CATEGORIES = [
  "MATERIAL",
  "TENAGA",
  "TRANSPORTASI",
  "PERALATAN",
  "LAINNYA",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  MATERIAL: "Material",
  TENAGA: "Tenaga Kerja",
  TRANSPORTASI: "Transportasi",
  PERALATAN: "Peralatan",
  LAINNYA: "Lainnya",
};

/**
 * Pemeriksa apakah sebuah nilai adalah kategori pengeluaran yang sah.
 *
 * Nilai kategori bisa datang dari luar (misalnya query URL pada halaman),
 * sehingga sebelum dipakai sebagai filter harus diperiksa lebih dulu. Tanpa
 * ini, filter yang salah ketik akan diabaikan backend dan pemakai justru
 * mengira hasilnya sudah terfilter.
 */
export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === "string" &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  );
}

export interface ExpenseItem {
  id: string;
  order: number;
  itemName: string;
  usage: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: string;
  category: ExpenseCategory;
  note: string | null;
}

export interface ExpenseDocument {
  id: string;
  rabId: string;
  title: string;
  notes: string | null;
  createdByName: string | null;
  items: ExpenseItem[];
}

export interface ExpenseSummary {
  totalAmount: string;
  totalItems: number;
  byCategory: Partial<Record<ExpenseCategory, { itemCount: number; amount: string }>>;
}

export interface ExpenseBoardData {
  rab: { id: string; number: string; title: string; clientName: string | null };
  expense: ExpenseDocument | null;
  summary: ExpenseSummary;
}
```

- [x] **Step 4: Tambahkan pengambil data**

Di `frontend-next/src/lib/adminResources.ts`, tambahkan import tipe di blok import yang sudah ada:

```ts
import type { ExpenseBoardData } from "@/lib/expense";
```

Tambahkan fungsi ini di dekat bagian dokumen proyek (setelah `getLogbook`):

```ts
export async function getExpense(rabId: string, params: { category?: string } = {}) {
  const qs = new URLSearchParams({
    ...(params.category ? { category: params.category } : {}),
  });
  const res = await adminFetch<{ data: ExpenseBoardData }>(`/rab/${rabId}/expenses?${qs.toString()}`);
  return res.data;
}
```

- [x] **Step 5: Jalankan test — harus hijau**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/lib/expense.test.ts`
Expected: PASS (3 test).

- [x] **Step 6: Commit**

```bash
git add frontend-next/src/lib/expense.ts frontend-next/src/lib/adminResources.ts frontend-next/src/lib/expense.test.ts
git commit -m "feat(expense): tambah tipe frontend dan pengambil data pengeluaran"
```

---

### Task 6: Server Action Pengeluaran

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.ts`
- Test: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.test.ts`

**Interfaces:**
- Consumes: tipe dari `frontend-next/src/lib/expense.ts` (Task 5); `adminFetch` + `AdminApiError` dari `@/lib/adminApi`; `revalidatePath` dari `next/cache`.
- Produces (semua di `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.ts`):
  - `export interface ExpenseItemPayload { itemName: string; usage: string | null; quantity: number; unit: string; unitPrice: number; category: ExpenseCategory; note: string | null }` — **tanpa field `total`**.
  - `export interface ExpenseDocumentPayload { title: string; notes: string | null }`
  - `export async function createExpenseAction(rabId: string, payload: ExpenseDocumentPayload): Promise<Result>`
  - `export async function updateExpenseAction(rabId: string, expenseId: string, payload: ExpenseDocumentPayload): Promise<Result>`
  - `export async function deleteExpenseAction(rabId: string, expenseId: string): Promise<Result>`
  - `export async function createExpenseItemAction(rabId: string, expenseId: string, payload: ExpenseItemPayload): Promise<Result & { item?: ExpenseItem }>`
  - `export async function updateExpenseItemAction(rabId: string, expenseId: string, itemId: string, payload: ExpenseItemPayload): Promise<Result & { item?: ExpenseItem }>`
  - `export async function deleteExpenseItemAction(rabId: string, expenseId: string, itemId: string): Promise<Result>`
  - `Result` = `{ ok: boolean; message?: string }` (tipe lokal, tak diekspor).

**Dasar keputusan:** Aksi mengembalikan `Result` alih-alih melempar — pemakai yang mengetik angka lalu mendapat penolakan shouldn’t kehilangan seluruh isian formulir. Pola ini sudah dipakai `documents/actions.ts` dan `cash-advances/actions.ts`.

- [x] **Step 1: Tulis test aksi yang gagal**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.test.ts`. Pola dari `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test server action pengeluaran proyek.
 *
 * Modul `actions.ts` memakai `next/cache` (revalidatePath) yang tidak
 * tersedia di lingkungan test tanpa konteks Next.js, jadi di-mock di sini.
 */

const adminFetchMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/adminApi", () => ({
  adminFetch: adminFetchMock,
  AdminApiError: class AdminApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

import {
  createExpenseAction,
  createExpenseItemAction,
  deleteExpenseItemAction,
  updateExpenseItemAction,
} from "./actions";

/** Isi satu baris pengeluaran yang sah. */
const PAYLOAD_ITEM = {
  itemName: "Pembelian material",
  usage: "Semen pondasi",
  quantity: 2,
  unit: "Pcs",
  unitPrice: 50000,
  category: "MATERIAL" as const,
  note: "Gudang proyek",
};

describe("server action pengeluaran", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "item-1" } });
  });

  it("menambah baris lewat POST ke segmen items dan tanpa mengirim total", async () => {
    const hasil = await createExpenseItemAction("rab-1", "exp-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items");
    expect(init.method).toBe("POST");
    // Total tidak pernah datang dari peramban — backend yang menghitungnya.
    expect(JSON.parse(init.body as string)).not.toHaveProperty("total");
  });

  it("menyunting baris lewat PUT ke segmen item", async () => {
    const hasil = await updateExpenseItemAction("rab-1", "exp-1", "item-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items/item-1");
    expect(init.method).toBe("PUT");
  });

  it("menghapus baris lewat DELETE", async () => {
    const hasil = await deleteExpenseItemAction("rab-1", "exp-1", "item-1");

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items/item-1");
    expect(init.method).toBe("DELETE");
  });

  it("membuat lembar lewat POST ke segmen expenses", async () => {
    const hasil = await createExpenseAction("rab-1", {
      title: "Pengeluaran Proyek",
      notes: null,
    });

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses");
    expect(init.method).toBe("POST");
  });

  it("mensegarkan halaman pengeluaran proyek setelah baris berubah", async () => {
    await createExpenseItemAction("rab-1", "exp-1", PAYLOAD_ITEM);

    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/rab/rab-1/expenses");
  });

  it("mensearkan pesan galat backend saat aksi ditolak", async () => {
    adminFetchMock.mockRejectedValue(new Error("Proyek ini sudah punya lembar pengeluaran"));

    const hasil = await createExpenseAction("rab-1", { title: "Pengeluaran", notes: null });

    expect(hasil.ok).toBe(false);
    expect(hasil.message).toContain("Gagal");
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/actions.test.ts'`
Expected: FAIL — modul `./actions` tidak ditemukan.

- [x] **Step 3: Implementasikan server action**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type { ExpenseCategory, ExpenseItem } from "@/lib/expense";

/**
 * Server action untuk modul pengeluaran proyek.
 *
 * Semuanya mengembalikan `Result` alih-alih melempar: numeric yang ditolak
 * karena salah ketik tidak boleh membuat pemakai kehilangan seluruh isian
 * yang sudah diketik.
 */
type Result = { ok: boolean; message?: string };

function fail(err: unknown, fallback: string): Result {
  return { ok: false, message: err instanceof AdminApiError ? err.message : fallback };
}

/**
 * Segarkan halaman pengeluaran proyek.
 *
 * Angka total, jumlah baris, dan rekap per kategori saling terkait — satu
 * perubahan baris mengubah ketiganya, jadi semuanya disegarkan bersama.
 */
function revalidateExpense(rabId: string) {
  revalidatePath(`/admin/rab/${rabId}/expenses`);
}

/** Isi satu baris tabel pengeluaran. */
export interface ExpenseItemPayload {
  itemName: string;
  usage: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  category: ExpenseCategory;
  note: string | null;
}

/** Isi lembar catatan pengeluaran. */
export interface ExpenseDocumentPayload {
  title: string;
  notes: string | null;
}

export async function createExpenseAction(
  rabId: string,
  payload: ExpenseDocumentPayload
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal membuat lembar pengeluaran");
  }
}

export async function updateExpenseAction(
  rabId: string,
  expenseId: string,
  payload: ExpenseDocumentPayload
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan lembar pengeluaran");
  }
}

export async function deleteExpenseAction(rabId: string, expenseId: string): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}`, { method: "DELETE" });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus lembar pengeluaran");
  }
}

export async function createExpenseItemAction(
  rabId: string,
  expenseId: string,
  payload: ExpenseItemPayload
): Promise<Result & { item?: ExpenseItem }> {
  try {
    const res = await adminFetch<{ data: ExpenseItem }>(
      `/rab/${rabId}/expenses/${expenseId}/items`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    revalidateExpense(rabId);
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan baris pengeluaran");
  }
}

export async function updateExpenseItemAction(
  rabId: string,
  expenseId: string,
  itemId: string,
  payload: ExpenseItemPayload
): Promise<Result & { item?: ExpenseItem }> {
  try {
    const res = await adminFetch<{ data: ExpenseItem }>(
      `/rab/${rabId}/expenses/${expenseId}/items/${itemId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
    revalidateExpense(rabId);
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan baris pengeluaran");
  }
}

export async function deleteExpenseItemAction(
  rabId: string,
  expenseId: string,
  itemId: string
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}/items/${itemId}`, {
      method: "DELETE",
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus baris pengeluaran");
  }
}
```

- [x] **Step 4: Jalankan test — harus hijau**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/actions.test.ts'`
Expected: PASS (6 test).

- [x] **Step 5: Commit**

```bash
git add 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.ts' 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/actions.test.ts'
git commit -m "feat(expense): tambah server action pengeluaran proyek"
```

---

### Task 7: Editor Baris Pengeluaran & Tabel dengan Baris Total

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.tsx`
- Test: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.test.tsx`

**Interfaces:**
- Consumes:
  - tipe `ExpenseItem`, `ExpenseCategory`, `EXPENSE_CATEGORIES`, `EXPENSE_CATEGORY_LABEL` dari `frontend-next/src/lib/expense.ts` (Task 5).
  - `ExpenseItemPayload` dan aksi dari `./actions` (Task 6).
  - `formatRupiah`, `formatNumber` dari `@/lib/format`.
  - `btn`, `inputClass`, `selectClass`, `textareaClass`, `Panel`, `Toolbar`, `EmptyState`, `Badge`, `TableWrap`, `Th`, `Td`, `Tr` dari `@/components/admin/ui`.
- Produces:
  - `export function ExpenseItemEditor({ rabId, expenseId, items, onChanged }: { rabId: string; expenseId: string; items: ExpenseItem[]; onChanged: () => void }): JSX.Element`

**Dasar keputusan:**
- Baris yang tampil disimpan di **state lokal** (`barisTersimpan`), disinkronkan dari props hanya bila daftar id dari server benar-benar berubah. Alasannya: `router.refresh()` tak pernah menyuntikkan data terbaru ke state client, jadi tanpa state lokal baris yang baru disimpan akan hilang dari layar.
- Kolom **Total** di kaki tabel menjumlah seluruh baris yang tampil (setelah filter), dihitung dari `item.total` yang dikirim server — bukan dari hasil kali di peramban. Pratinjau per-baris saat menyunting hanya bantuan baca; yang tersimpan dihitung server.
- Baris "Total" memakai `<tfoot>` agar jelas berbeda dari baris data.

- [x] **Step 1: Tulis test komponen yang gagal**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExpenseItemEditor } from "./ExpenseItemEditor";
import type { ExpenseItem } from "@/lib/expense";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
const createMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ ok: boolean; item?: ExpenseItem }> => ({ ok: true }))
);
const updateMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ ok: boolean; item?: ExpenseItem }> => ({ ok: true }))
);
const deleteMock = vi.hoisted(() => vi.fn(async () => ({ ok: true })));

vi.mock("./actions", () => ({
  createExpenseItemAction: createMock,
  updateExpenseItemAction: updateMock,
  deleteExpenseItemAction: deleteMock,
}));

/** Satu baris pengeluaran uji. */
function item(perubahan: Partial<ExpenseItem> = {}): ExpenseItem {
  return {
    id: "item-1",
    order: 1,
    itemName: "Pembelian material",
    usage: "Semen pondasi",
    quantity: "2",
    unit: "Pcs",
    unitPrice: "50000",
    total: "100000",
    category: "MATERIAL",
    note: null,
    ...perubahan,
  };
}

describe("ExpenseItemEditor", () => {
  it("menampilkan baris pengeluaran yang sudah ada", () => {
    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[item()]} onChanged={() => undefined} />
    );
    expect(screen.getByText("Pembelian material")).toBeInTheDocument();
    expect(screen.getByText("Semen pondasi")).toBeInTheDocument();
    expect(screen.getByText("Material")).toBeInTheDocument();
  });

  it("menampilkan baris Total di kaki tabel dengan jumlah seluruh baris", () => {
    render(
      <ExpenseItemEditor
        rabId="rab-1"
        expenseId="exp-1"
        items={[item(), item({ id: "item-2", order: 2, itemName: "Transportasi", total: "25000" })]}
        onChanged={() => undefined}
      />
    );
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("125.000")).toBeInTheDocument();
  });

  it("menampilkan EMPTY state saat belum ada baris", () => {
    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[]} onChanged={() => undefined} />
    );
    expect(screen.getByText(/Belum ada baris pengeluaran/i)).toBeInTheDocument();
  });

  it("membuka formulir baris baru dan mengirim payload tanpa total", async () => {
    const user = userEvent.setup();
    createMock.mockResolvedValue({
      ok: true,
      item: item({ id: "item-baru", itemName: "Konsumsi pekerja" }),
    });

    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[]} onChanged={() => undefined} />
    );

    await user.click(screen.getByRole("button", { name: /Tambah baris/i }));

    await user.type(screen.getByLabelText(/Nama kebutuhan/i), "Konsumsi pekerja");
    await user.type(screen.getByLabelText(/Volume/i), "5");
    await user.type(screen.getByLabelText(/Satuan/i), "Orang");
    await user.type(screen.getByLabelText(/Harga satuan/i), "25000");

    await user.click(screen.getByRole("button", { name: /^Simpan$/i }));

    expect(createMock).toHaveBeenCalledTimes(1);
    const [, , , payload] = createMock.mock.calls[0];
    expect(payload.itemName).toBe("Konsumsi pekerja");
    expect(payload.quantity).toBe(5);
    expect(payload.unit).toBe("Orang");
    expect(payload.unitPrice).toBe(25000);
    // Total tak pernah dikirim peramban — server yang menghitungnya.
    expect(payload).not.toHaveProperty("total");
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.test.tsx'`
Expected: FAIL — modul `./ExpenseItemEditor` tidak ditemukan.

- [x] **Step 3: Implementasikan editor baris**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.tsx`:

```tsx
"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  type ExpenseCategory,
  type ExpenseItem,
} from "@/lib/expense";
import { formatNumber, formatRupiah } from "@/lib/format";
import { btn, inputClass, Panel, selectClass } from "@/components/admin/ui";
import {
  createExpenseItemAction,
  deleteExpenseItemAction,
  updateExpenseItemAction,
  type ExpenseItemPayload,
} from "./actions";

/**
 * Editor baris tabel pengeluaran.
 *
 * Kolomnya meniru dokumen lapangan: nama kebutuhan, uraian penggunaan,
 * volume, satuan, harga satuan, total, dan keterangan.
 *
 * Pratinjau total dihitung di peramban hanya sebagai bantuan baca — total
 * yang tersimpan dihitung ulang oleh server dari jumlah × harga satuan, jadi
 * nilai di layar tak pernah menjadi sumber kebenaran.
 */

/** Bentuk baris yang sedang disunting di layar. */
interface BarisForm {
  id: string | null;
  itemName: string;
  usage: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  category: ExpenseCategory;
  note: string;
}

/** Baris kosong untuk baris baru. */
function barisKosong(): BarisForm {
  return {
    id: null,
    itemName: "",
    usage: "",
    quantity: "1",
    unit: "",
    unitPrice: "",
    category: "MATERIAL",
    note: "",
  };
}

/** Ubah baris tersimpan menjadi bentuk formulir. */
function keForm(item: ExpenseItem): BarisForm {
  return {
    id: item.id,
    itemName: item.itemName,
    usage: item.usage ?? "",
    quantity: item.quantity,
    unit: item.unit,
    unitPrice: item.unitPrice,
    category: item.category,
    note: item.note ?? "",
  };
}

/** Ubah bentuk formulir menjadi payload backend. */
function kePayload(form: BarisForm): ExpenseItemPayload {
  const jumlah = Number(form.quantity);
  const harga = Number(form.unitPrice);

  return {
    itemName: form.itemName.trim(),
    usage: form.usage.trim() || null,
    quantity: Number.isFinite(jumlah) ? jumlah : 0,
    unit: form.unit.trim(),
    unitPrice: Number.isFinite(harga) ? harga : 0,
    category: form.category,
    note: form.note.trim() || null,
  };
}

/** Hitung total baris untuk pratinjau di layar. */
function hitungTotal(form: BarisForm): number {
  const jumlah = Number(form.quantity);
  const harga = Number(form.unitPrice);
  if (!Number.isFinite(jumlah) || !Number.isFinite(harga)) return 0;
  return jumlah * harga;
}

export function ExpenseItemEditor({
  rabId,
  expenseId,
  items,
  onChanged,
}: {
  rabId: string;
  /** Id lembar induk baris-baris ini. */
  expenseId: string;
  /** Baris yang sudah tersimpan. */
  items: ExpenseItem[];
  /** Dipanggil setelah baris tersimpan atau dihapus. */
  onChanged: () => void;
}) {
  const [baris, setBaris] = useState<BarisForm | null>(null);
  const [hapusId, setHapusId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  /*
   * Baris yang tampil disimpan di state lokal, bukan langsung dari props.
   *
   * Alasannya: `router.refresh()` tak pernah menyuntikkan objek terbaru ke
   * state client — props `items` masih berisi data lama sampai halaman
   * di-navigasi ulang. Tanpa state lokal, baris yang baru disimpan akan
   * hilang dari layar padahal sudah ada di database.
   */
  const [barisTersimpan, setBarisTersimpan] = useState<ExpenseItem[]>(items);

  /*
   * State lokal diselaraskan kembali hanya bila daftar baris dari server
   * benar-benar berubah. Menyelaraskan pada setiap render akan menimpa baris
   * yang baru saja ditambahkan lewat peramban.
   */
  const tandaServer = useRef(items.map((item) => item.id).join(","));
  useEffect(() => {
    const tandaSekarang = items.map((item) => item.id).join(",");
    if (tandaSekarang === tandaServer.current) return;
    tandaServer.current = tandaSekarang;
    setBarisTersimpan(items);
  }, [items]);

  /** Total seluruh baris yang tampil — dasar baris "Total" di kaki tabel. */
  const totalKeseluruhan = useMemo(
    () => barisTersimpan.reduce((acc, item) => acc + (Number(item.total) || 0), 0),
    [barisTersimpan]
  );

  const ubah = (perubahan: Partial<BarisForm>) => {
    setBaris((saatIni) => (saatIni ? { ...saatIni, ...perubahan } : saatIni));
  };

  const simpan = () => {
    if (!baris) return;
    setError("");

    if (!baris.itemName.trim()) {
      setError("Nama kebutuhan wajib diisi");
      return;
    }
    if (!baris.unit.trim()) {
      setError("Satuan wajib diisi");
      return;
    }

    const payload = kePayload(baris);
    startTransition(async () => {
      const hasil = baris.id
        ? await updateExpenseItemAction(rabId, expenseId, baris.id, payload)
        : await createExpenseItemAction(rabId, expenseId, payload);

      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menyimpan baris pengeluaran");
        return;
      }

      // Baris tersimpan dipakai dari server (termasuk total hasil hitungan
      // server). Kalau server tak mengirimkannya, baris disusun ulang dari
      // formulir supaya tabel tetap sinkron.
      const tersimpan = hasil.item;
      if (tersimpan) {
        setBarisTersimpan((sebelumnya) =>
          baris.id
            ? sebelumnya.map((item) => (item.id === baris.id ? tersimpan : item))
            : [...sebelumnya, tersimpan]
        );
      }
      setBaris(null);
      onChanged();
    });
  };

  const hapus = (itemId: string) => {
    startTransition(async () => {
      const hasil = await deleteExpenseItemAction(rabId, expenseId, itemId);
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menghapus baris pengeluaran");
        return;
      }
      setBarisTersimpan((sebelumnya) => sebelumnya.filter((item) => item.id !== itemId));
      setHapusId(null);
      onChanged();
    });
  };

  return (
    <Panel
      title="Rincian pengeluaran"
      description="Baris pengeluaran lapangan. Total tiap baris dihitung server dari jumlah dikali harga satuan."
      actions={
        !baris ? (
          <button type="button" className={btn("primary", "sm")} onClick={() => setBaris(barisKosong())}>
            <Plus size={13} /> Tambah baris
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {error}
          </p>
        )}

        {barisTersimpan.length === 0 && !baris ? (
          <p className="text-sm text-charcoal-400">
            Belum ada baris pengeluaran. Tambahkan pembelian material, transportasi, atau konsumsi pekerja.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.12em] text-charcoal-500">
                  <th className="px-2 py-2">No</th>
                  <th className="px-2 py-2">Nama kebutuhan</th>
                  <th className="px-2 py-2">Uraian penggunaan</th>
                  <th className="px-2 py-2">Volume</th>
                  <th className="px-2 py-2">Satuan</th>
                  <th className="px-2 py-2">Harga satuan</th>
                  <th className="px-2 py-2">Kategori</th>
                  <th className="px-2 py-2">Keterangan</th>
                  <th className="px-2 py-2 text-right">Total</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {barisTersimpan.map((item, index) => (
                  <tr key={item.id} className="border-t border-white/[0.06]">
                    <td className="px-2 py-2 text-charcoal-500">{index + 1}</td>
                    <td className="px-2 py-2 text-white">{item.itemName}</td>
                    <td className="px-2 py-2 text-charcoal-400">{item.usage ?? "—"}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {formatNumber(item.quantity)} {item.unit}
                    </td>
                    <td className="px-2 py-2 text-charcoal-300">{formatRupiah(item.unitPrice)}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {EXPENSE_CATEGORY_LABEL[item.category]}
                    </td>
                    <td className="px-2 py-2 text-charcoal-400">{item.note ?? "—"}</td>
                    <td className="px-2 py-2 text-right font-semibold text-white">
                      {formatRupiah(item.total)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {hapusId === item.id ? (
                        <span className="inline-flex items-center gap-1 text-xs">
                          <span className="text-charcoal-400">Hapus baris ini?</span>
                          <button type="button" className={btn("danger", "sm")} onClick={() => hapus(item.id)}>
                            Ya
                          </button>
                          <button type="button" className={btn("ghost", "sm")} onClick={() => setHapusId(null)}>
                            Batal
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            className={btn("ghost", "sm")}
                            onClick={() => {
                              setBaris(keForm(item));
                              setError("");
                            }}
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            className={btn("ghost", "sm")}
                            onClick={() => setHapusId(item.id)}
                            aria-label={`Hapus ${item.itemName}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              {barisTersimpan.length > 0 && (
                <tfoot>
                  <tr className="border-t border-white/15 bg-white/[0.04]">
                    <td className="px-2 py-3" colSpan={8}>
                      <span className="text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-400">
                        Total
                      </span>
                    </td>
                    <td className="px-2 py-3 text-right text-base font-bold text-white">
                      {formatRupiah(totalKeseluruhan)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Formulir baris baru / baris yang disunting. */}
        {baris && (
          <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="exp-item-name" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Nama kebutuhan
                </label>
                <input
                  id="exp-item-name"
                  value={baris.itemName}
                  onChange={(e) => ubah({ itemName: e.target.value })}
                  className={inputClass}
                  placeholder="Pembelian material"
                />
              </div>
              <div>
                <label htmlFor="exp-quantity" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Volume
                </label>
                <input
                  id="exp-quantity"
                  value={baris.quantity}
                  onChange={(e) => ubah({ quantity: e.target.value })}
                  className={inputClass}
                  placeholder="2"
                />
              </div>
              <div>
                <label htmlFor="exp-unit" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Satuan
                </label>
                <input
                  id="exp-unit"
                  value={baris.unit}
                  onChange={(e) => ubah({ unit: e.target.value })}
                  className={inputClass}
                  placeholder="Pcs"
                />
              </div>
              <div>
                <label htmlFor="exp-unit-price" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Harga satuan
                </label>
                <input
                  id="exp-unit-price"
                  value={baris.unitPrice}
                  onChange={(e) => ubah({ unitPrice: e.target.value })}
                  className={inputClass}
                  placeholder="50000"
                />
              </div>
              <div>
                <label htmlFor="exp-category" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Kategori
                </label>
                <select
                  id="exp-category"
                  value={baris.category}
                  onChange={(e) => ubah({ category: e.target.value as ExpenseCategory })}
                  className={selectClass}
                >
                  {EXPENSE_CATEGORIES.map((kategori) => (
                    <option key={kategori} value={kategori}>
                      {EXPENSE_CATEGORY_LABEL[kategori]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="exp-usage" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Uraian penggunaan
                </label>
                <input
                  id="exp-usage"
                  value={baris.usage}
                  onChange={(e) => ubah({ usage: e.target.value })}
                  className={inputClass}
                  placeholder="Penjelasan fungsi atau tujuan pengeluaran"
                />
              </div>
              <div>
                <label htmlFor="exp-note" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Keterangan
                </label>
                <input
                  id="exp-note"
                  value={baris.note}
                  onChange={(e) => ubah({ note: e.target.value })}
                  className={inputClass}
                  placeholder="Tujuan penggunaan atau lokasi pekerjaan"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-white/[0.07] pt-3">
              <span className="text-sm text-charcoal-400">
                Pratinjau total:{" "}
                <span className="font-semibold text-white">
                  {formatRupiah(hitungTotal(baris))}
                </span>
              </span>
              <span className="ml-auto inline-flex gap-2">
                <button type="button" className={btn("secondary", "sm")} onClick={() => setBaris(null)}>
                  Batal
                </button>
                <button type="button" className={btn("primary", "sm")} disabled={isPending} onClick={simpan}>
                  Simpan
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
```

- [x] **Step 4: Jalankan test — harus hijau**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.test.tsx'`
Expected: PASS (4 test).

Bila test "membuka formulir baris baru" gagal karena `getByLabelText(/Volume/i)` menemukan lebih dari satu elemen, perjelas dengan label unik — `Volume/Qty`.

- [x] **Step 5: Lint**

```bash
cd frontend-next && npm run lint
```

Expected: tanpa galat ESLint.

- [x] **Step 6: Commit**

```bash
git add 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.tsx' 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseItemEditor.test.tsx'
git commit -m "feat(expense): tambah editor baris pengeluaran dengan baris total di kaki tabel"
```

---

### Task 8: Papan Pengeluaran, Halaman Proyek & Tab Navigasi

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/page.tsx`
- Modify: `frontend-next/src/components/admin/ProjectTabs.tsx` (tambah tab "Pengeluaran")
- Test: `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.test.tsx`
- Test: `frontend-next/src/components/admin/expenseNav.test.ts`

**Interfaces:**
- Consumes:
  - `ExpenseBoardData`, `ExpenseCategory`, `EXPENSE_CATEGORIES`, `EXPENSE_CATEGORY_LABEL` dari `frontend-next/src/lib/expense.ts` (Task 5).
  - `getExpense` dari `@/lib/adminResources` (Task 5).
  - `ExpenseItemEditor` dari `./ExpenseItemEditor` (Task 7).
  - `createExpenseAction`, `updateExpenseAction`, `deleteExpenseAction` dari `./actions` (Task 6).
  - `ProjectHeader` dari `@/components/admin/ProjectHeader`; `StatCard` dari `@/components/admin/StatCard`; `btn`, `inputClass`, `Panel`, `Toolbar`, `TableWrap`, `Th`, `Td`, `Tr` dari `@/components/admin/ui`; `ConfirmDialog`, `useConfirm` dari `@/components/admin/ConfirmDialog`; `formatRupiah` dari `@/lib/format`; `HandCoins` dari `lucide-react`.
- Produces:
  - `export function ExpenseBoard({ rabId, data }: { rabId: string; data: ExpenseBoardData }): JSX.Element`
  - Halaman `/admin/rab/[rabId]/expenses`.
  - Tab baru di `ProjectTabs`: segment `expenses`, label "Pengeluaran", grup "Pelaporan".

**Dasar keputusan:**
- **Filter kategori** dikirim ke server lewat `searchParams`, bukan disaring di peramban. Alasannya: rekap total dan per kategori dihitung server, jadi filter di peramban akan membuat angka rekap tak cocok dengan isi tabel.
- Baris rekap per kategori memakai tabel kecil di bawah tabel utama.
- `ExpenseBoard` me-render editor, jadi harus `"use client"`.

- [x] **Step 1: Tulis test papan yang gagal**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExpenseBoard } from "./ExpenseBoard";
import type { ExpenseBoardData } from "@/lib/expense";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createExpenseAction: vi.fn(async () => ({ ok: true })),
  updateExpenseAction: vi.fn(async () => ({ ok: true })),
  deleteExpenseAction: vi.fn(async () => ({ ok: true })),
  createExpenseItemAction: vi.fn(async () => ({ ok: true })),
  updateExpenseItemAction: vi.fn(async () => ({ ok: true })),
  deleteExpenseItemAction: vi.fn(async () => ({ ok: true })),
}));

/** Data papan uji. */
function data(perubahan: Partial<ExpenseBoardData> = {}): ExpenseBoardData {
  return {
    rab: { id: "rab-1", number: "001/2026", title: "Proyek A", clientName: "Klien X" },
    expense: {
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdByName: "Pengawas",
      items: [
        {
          id: "item-1",
          order: 1,
          itemName: "Pembelian material",
          usage: "Semen pondasi",
          quantity: "2",
          unit: "Pcs",
          unitPrice: "50000",
          total: "100000",
          category: "MATERIAL",
          note: null,
        },
      ],
    },
    summary: {
      totalAmount: "100000",
      totalItems: 1,
      byCategory: { MATERIAL: { itemCount: 1, amount: "100000" } },
    },
    ...perubahan,
  };
}

describe("ExpenseBoard", () => {
  it("menampilkan total pengeluaran dan jumlah baris", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} />);
    expect(screen.getByText("Total Pengeluaran")).toBeInTheDocument();
    expect(screen.getByText("Jumlah Baris")).toBeInTheDocument();
    expect(screen.getByText("100.000")).toBeInTheDocument();
  });

  it("menampilkan rekap per kategori", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} />);
    expect(screen.getByText("Rekap per kategori")).toBeInTheDocument();
    expect(screen.getAllByText("Material").length).toBeGreaterThan(0);
  });

  it("menandai kategori aktif pada kontrol filter", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} activeCategory="MATERIAL" />);
    const filter = screen.getByLabelText("Filter kategori") as HTMLSelectElement;
    expect(filter.value).toBe("MATERIAL");
  });

  it("menampilkan ajakan membuat lembar saat proyek belum punya lembar", () => {
    render(
      <ExpenseBoard
        rabId="rab-1"
        data={data({
          expense: null,
          summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
        })}
      />
    );
    expect(screen.getByText(/Belum ada lembar pengeluaran/i)).toBeInTheDocument();
  });
});
```

- [x] **Step 2: Jalankan test — harus gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.test.tsx'`
Expected: FAIL — modul `./ExpenseBoard` tidak ditemukan.

- [x] **Step 3: Implementasikan papan**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandCoins, ListTree, Plus } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  type ExpenseCategory,
  type ExpenseBoardData,
} from "@/lib/expense";
import { formatRupiah } from "@/lib/format";
import { btn, EmptyState, Panel, selectClass, TableWrap, Th, Td, Toolbar, Tr } from "@/components/admin/ui";
import { StatCard } from "@/components/admin/StatCard";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { createExpenseAction, deleteExpenseAction } from "./actions";
import { ExpenseItemEditor } from "./ExpenseItemEditor";

/**
 * Papan catatan pengeluaran satu proyek.
 *
 * Yang ditampilkan sudah difilter server, jadi angka rekap dan isi tabel
 * selalu cocok — baris "Total" menjumlah baris yang benar-benar tampil,
 * bukan seluruh proyek.
 */
export function ExpenseBoard({
  rabId,
  data,
  activeCategory,
}: {
  rabId: string;
  data: ExpenseBoardData;
  /** Kategori yang sedang difilter, dari query URL. */
  activeCategory?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);

  const expense = data.expense;
  const items = expense?.items ?? [];

  const buatLembar = () => {
    setError("");
    startTransition(async () => {
      const hasil = await createExpenseAction(rabId, {
        title: "Pengeluaran Proyek",
        notes: null,
      });
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal membuat lembar pengeluaran");
        return;
      }
      router.refresh();
    });
  };

  const gantiFilter = (kategori: ExpenseCategory | "ALL") => {
    const query = kategori === "ALL" ? "" : `?category=${kategori}`;
    router.push(`/admin/rab/${rabId}/expenses${query}`);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label="Total Pengeluaran"
          value={formatRupiah(data.summary.totalAmount)}
          icon={<HandCoins size={18} />}
        />
        <StatCard
          label="Jumlah Baris"
          value={data.summary.totalItems}
          icon={<ListTree size={18} />}
          hint="Jumlah baris pengeluaran yang tercatat"
        />
      </div>

      {error && (
        <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
          {error}
        </p>
      )}

      {!expense ? (
        <Panel title="Pengeluaran proyek">
          <EmptyState
            icon={<HandCoins size={20} />}
            title="Belum ada lembar pengeluaran"
            description="Buat lembar catatan pengeluaran proyek ini, lalu isi baris pembelian material, transportasi, atau konsumsi pekerja."
          />
          <div className="flex justify-center">
            <button type="button" className={btn("primary", "sm")} disabled={isPending} onClick={buatLembar}>
              <Plus size={13} /> Buat lembar pengeluaran
            </button>
          </div>
        </Panel>
      ) : (
        <>
          <Toolbar>
            <span className="text-xs text-charcoal-400">
              Filter kategori
            </span>
            <select
              value={activeCategory ?? "ALL"}
              onChange={(e) => gantiFilter(e.target.value as ExpenseCategory | "ALL")}
              className={`${selectClass} w-56 py-1.5 text-xs`}
              aria-label="Filter kategori"
            >
              <option value="ALL">Semua kategori</option>
              {EXPENSE_CATEGORIES.map((kategori) => (
                <option key={kategori} value={kategori}>
                  {EXPENSE_CATEGORY_LABEL[kategori]}
                </option>
              ))}
            </select>
            <span className="ml-auto" />
            <button
              type="button"
              disabled={isPending}
              className={btn("danger", "sm")}
              onClick={() =>
                ask({
                  title: "Hapus lembar pengeluaran ini?",
                  description:
                    "Seluruh baris pengeluaran proyek ini ikut terhapus dan tidak bisa dikembalikan.",
                  onConfirm: () =>
                    startTransition(async () => {
                      const hasil = await deleteExpenseAction(rabId, expense.id);
                      if (!hasil.ok) {
                        setError(hasil.message ?? "Gagal menghapus lembar pengeluaran");
                        return;
                      }
                      router.refresh();
                    }),
                })
              }
            >
              Hapus lembar
            </button>
          </Toolbar>

          <ExpenseItemEditor
            rabId={rabId}
            expenseId={expense.id}
            items={items}
            onChanged={() => router.refresh()}
          />

          <Panel title="Rekap per kategori" description="Pecahan total pengeluaran menurut kategori biaya.">
            <TableWrap>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <Th>Kategori</Th>
                    <Th className="text-right">Jumlah Baris</Th>
                    <Th className="text-right">Jumlah</Th>
                  </tr>
                </thead>
                <tbody>
                  {EXPENSE_CATEGORIES.filter((kategori) => data.summary.byCategory[kategori]).map(
                    (kategori) => {
                      const baris = data.summary.byCategory[kategori]!;
                      return (
                        <Tr key={kategori}>
                          <Td>{EXPENSE_CATEGORY_LABEL[kategori]}</Td>
                          <Td className="text-right">{baris.itemCount}</Td>
                          <Td className="text-right font-semibold text-white">
                            {formatRupiah(baris.amount)}
                          </Td>
                        </Tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        </>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
```

> Catatan: `select` filter di atas dikendalikan dari `activeCategory` (yang dibaca dari query URL) dan `onChange`-nya memanggil `router.push` — filter dibaca dari URL (`searchParams`), bukan dari state peramban. Ini yang membuat rekap server dan isi tabel selalu sinkron: kalau filter disaring di peramban, rekap yang dihitung server untuk seluruh proyek akan tak cocok dengan isi tabel.

- [x] **Step 4: Jalankan test — harus hijau**

Run: `cd frontend-next && ../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.test.tsx'`
Expected: PASS (3 test).

- [x] **Step 5: Buat halaman proyek**

Buat `frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/page.tsx`:

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminRole, AdminApiError } from "@/lib/adminApi";
import { getExpense } from "@/lib/adminResources";
import { ProjectHeader } from "@/components/admin/ProjectHeader";
import { ExpenseBoard } from "./ExpenseBoard";

export const metadata: Metadata = { title: "Pengeluaran Proyek" };

/**
 * Catatan pengeluaran satu proyek.
 *
 * Halaman ini memuat satu lembar catatan yang berisi banyak baris — sama
 * seperti lembar manual yang diisi pengawas di lapangan. Baris "Total" di
 * kaki tabel dan rekap per kategori dihitung server, jadi angka yang tampil
 * selalu sama dengan yang tersimpan.
 */
export default async function ProjectExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const { id } = await params;
  const query = await searchParams;

  let data: Awaited<ReturnType<typeof getExpense>>;
  try {
    data = await getExpense(id, {
      ...(query.category ? { category: query.category } : {}),
    });
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="space-y-6">
      <ProjectHeader
        rab={{
          id: data.rab.id,
          number: data.rab.number,
          title: data.rab.title,
          clientName: data.rab.clientName,
        }}
        title="Pengeluaran"
        description="Catatan belanja lapangan — pembelian material, transportasi, konsumsi pekerja, dan biaya lain yang dikeluarkan di proyek ini."
      />
      <ExpenseBoard rabId={id} data={data} activeCategory={query.category} />
    </div>
  );
}
```

- [x] **Step 6: Tambahkan tab navigasi**

Di `frontend-next/src/components/admin/ProjectTabs.tsx`:

Tambahkan `HandCoins` ke blok import lucide-react (di antara `FileStack` dan `Inbox`):

```ts
  HandCoins,
```

Tambahkan entri tab di kelompok "Pelaporan", **setelah** `logbook`:

```ts
  { segment: "expenses", label: "Pengeluaran", icon: HandCoins, group: "Pelaporan" },
```

- [x] **Step 7: Tulis test navigasi yang gagal lalu harus hijau**

Buat `frontend-next/src/components/admin/expenseNav.test.ts` (pola `cashAdvanceNav.test.ts` — membaca `ProjectTabs.tsx` sebagai teks karena larik `TABS` tak diekspor):

```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const TABS_PATH = join(process.cwd(), "src/components/admin/ProjectTabs.tsx");

/** Daftar segment tab proyek dibaca dari sumber `ProjectTabs.tsx`. */
function readProjectTabSegments(): string[] {
  const isi = readFileSync(TABS_PATH, "utf8");
  return [...isi.matchAll(/segment:\s*"([^"]*)"/g)].map((m) => m[1]);
}

describe("navigasi pengeluaran", () => {
  it("tab Pengeluaran ada di navigasi proyek", () => {
    const segments = readProjectTabSegments();
    expect(segments).toContain("expenses");
  });

  it("tab Pengeluaran berada setelah tab Logbook", () => {
    const segments = readProjectTabSegments();

    const posisiLogbook = segments.indexOf("logbook");
    const posisiExpenses = segments.indexOf("expenses");

    expect(posisiLogbook).toBeGreaterThanOrEqual(0);
    expect(posisiExpenses).toBeGreaterThanOrEqual(0);
    expect(posisiExpenses).toBeGreaterThan(posisiLogbook);
  });
});
```

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/components/admin/expenseNav.test.ts`
Expected: PASS (2 test).

- [x] **Step 8: Lint + typecheck frontend**

```bash
cd frontend-next && npm run lint && npx tsc --noEmit
```

Expected: tanpa galat ESLint maupun TypeScript.

- [x] **Step 9: Build Next.js**

```bash
cd frontend-next && npx next build
```

Expected: build sukses dan `.next/BUILD_ID` berubah. **Jangan jalankan build paralel.**

- [x] **Step 10: Commit**

```bash
git add 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.tsx' 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/ExpenseBoard.test.tsx' 'frontend-next/src/app/admin/(dashboard)/rab/[id]/expenses/page.tsx' frontend-next/src/components/admin/ProjectTabs.tsx frontend-next/src/components/admin/expenseNav.test.ts
git commit -m "feat(expense): tambah papan pengeluaran, halaman proyek, dan tab navigasi"
```

---

### Task 9: Verifikasi Menyeluruh & Uji Manual Alur Pengeluaran

**Files:**
- Verify: seluruh berkas yang disentuh Task 1–8.

**Interfaces:**
- Consumes: seluruh hasil Task 1–8.
- Produces: tidak ada kode baru — plan ini menutup dengan bukti bahwa alur utuh bekerja.

- [x] **Step 1: Jalankan seluruh test backend**

```bash
cd backend && npm test
```

Expected: semua test hijau, tak ada test yang gagal. Bila ada test lama yang gagal, bandingkan dengan baseline (`git stash`) sebelum menyalahkan perubahan ini.

- [x] **Step 2: Jalankan test frontend modul pengeluaran**

```bash
cd frontend-next
../node_modules/.bin/vitest run src/lib/expense.test.ts
../node_modules/.bin/vitest run 'src/app/admin/(dashboard)/rab/[id]/expenses'
../node_modules/.bin/vitest run src/components/admin/expenseNav.test.ts
```

Expected: semua hijau.

- [x] **Step 3: Lint + typecheck seluruh repo**

```bash
npm run lint
npm run typecheck --workspace backend
cd frontend-next && npx tsc --noEmit
```

Expected: tanpa galat.

- [x] **Step 4: Pastikan tak ada drift skema baru**

```bash
cd backend
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script
```

Expected: output tak memuat `expenses`/`expense_items`. Drift lama `cash_advance_*` FK rename boleh tetap muncul — bukan bagian dari task ini.

- [x] **Step 5: Jalankan backend dan uji alur lewat HTTP**

```bash
cd backend && npm run dev
```

Lalu, di terminal lain (backend berjalan di port 5000):

```bash
# Token admin — ambil dari login
curl -s -X POST http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"<EMAIL_ADMIN>","password":"<PASSWORD_ADMIN>"}'
```

Dengan token yang didapat, uruti pemanggilan ini:

```bash
TOKEN="<TOKEN>"

# 1) Buat lembar pengeluaran untuk satu RAB yang ada
curl -s -X POST http://localhost:5000/api/rab/<RAB_ID>/expenses \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Pengeluaran Proyek","notes":null}'

# 2) Tambahkan baris — perhatikan TIDAK ada field total
curl -s -X POST http://localhost:5000/api/rab/<RAB_ID>/expenses/<EXPENSE_ID>/items \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"itemName":"Pembelian material","usage":"Semen pondasi","quantity":2,"unit":"Pcs","unitPrice":50000,"category":"MATERIAL","note":"Gudang proyek"}'

# 3) Tambahkan baris jumlah pecah — total harus 5000
curl -s -X POST http://localhost:5000/api/rab/<RAB_ID>/expenses/<EXPENSE_ID>/items \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"itemName":"Semen","usage":null,"quantity":1.5,"unit":"Gln","unitPrice":3333.33,"category":"MATERIAL","note":null}'

# 4) Payload dengan field total harus DITOLAK (422)
curl -s -X POST http://localhost:5000/api/rab/<RAB_ID>/expenses/<EXPENSE_ID>/items \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"itemName":"Uji total","quantity":1,"unit":"Pcs","unitPrice":1000,"category":"LAINNYA","total":999999}'

# 5) Daftar + rekap
curl -s "http://localhost:5000/api/rab/<RAB_ID>/expenses" -H "Authorization: Bearer $TOKEN"

# 6) Filter kategori
curl -s "http://localhost:5000/api/rab/<RAB_ID>/expenses?category=MATERIAL" -H "Authorization: Bearer $TOKEN"
```

Expected:
- Langkah 2 → respons 201, `data.total` = `"100000"`.
- Langkah 3 → respons 201, `data.total` = `"5000"` (1,5 × 3333,33 dibulatkan ke rupiah).
- Langkah 4 → respons **422** dengan pesan validasi (field `total` tak dikenal).
- Langkah 5 → `summary.totalAmount` = `"105000"`, `summary.totalItems` = `2`, `summary.byCategory.MATERIAL.amount` = `"105000"`.
- Langkah 6 → `summary.totalItems` = `2` (semua baris memang MATERIAL).

- [x] **Step 6: Uji manual di peramban**

Buka `http://localhost:5001/admin/rab/<RAB_ID>/expenses` setelah `npm run dev` di `frontend-next`.

Periksa:
1. Tab "Pengeluaran" muncul di deret tab proyek, setelah "Logbook".
2. Halaman menampilkan "Total Pengeluaran" dan "Jumlah Baris" dengan angka yang cocok dengan rekap server.
3. Tabel menampilkan kolom No, Nama kebutuhan, Uraian penggunaan, Volume, Satuan, Harga satuan, Kategori, Keterangan, Total.
4. Baris **Total** ada di kaki tabel dan nilainya = jumlah seluruh baris.
5. Menambah baris lewat form: pratinjau total muncul, dan setelah disimpan baris langsung tampil tanpa refresh manual.
6. Baris **Total** ikut bertambah setelah baris baru disimpan.
7. Filter kategori mengubah isi tabel **dan** angka rekap (bukan hanya tabel).
8. Hapus baris: konfirmasi muncul, baris hilang, Total ikut turun.

Bila halaman tak menampilkan apa-apa: **`document.visibilityState` harus `"visible"`** — tab admin tak pernah hidrasi saat tab browser tak terlihat. Pastikan tab aktif.

- [x] **Step 7: Pastikan alur kerja tetap utuh**

```bash
npm run lint
npm run typecheck --workspace backend
cd frontend-next && npx next build
```

Expected: tanpa galat; `.next/BUILD_ID` berubah.

- [x] **Step 8: Commit**

```bash
git add -A
git commit -m "test(expense): verifikasi menyeluruh modul pengeluaran proyek"
```

Bila tak ada berkas yang berubah setelah verifikasi, lewati commit ini.

---

## Catatan Eksekusi (untuk executor)

- Plan ini membangun **modul baru** yang berdiri sendiri. Ia **tidak** menyentuh `CashAdvanceItem` — rincian ration uang muka dan catatan pengeluaran lapangan punya makna berbeda, dan menggabungkannya akan membuat "pengeluaran tanpa DBM" mustahil dicatat.
- **Tidak ada PDF, tidak ada alur persetujuan, tidak ada halaman lintas proyek.** Ketiganya adalah keputusan yang sudah diambil bersama pemakai; jangan menambahkannya tanpa diminta.
- **Tidak ada foreign key ke `CashAdvance`.** Bila kelak dibutuhkan structured link ke DBM, itu perubahan terpisah dengan migrasi sendiri.
- Migrasi memakai nama constraint FK pola baru (`expenses_rabId_fkey`). Repo punya **drift lama** pada nama constraint `cash_advance_items`/`cash_advance_adjustments` — **jangan** ikut memperbaikinya di sini; itu perubahan terpisah yang akan menyentuh migration yang sudah jadi.
- Satu lembar pengeluaran per proyek: `expenses.rabId` unik. Buat lembar kedua untuk proyek yang sama harus ditolak dengan 409.
- `total` baris **tidak pernah** datang dari peramban. Validator memakai `.strict()` supaya payload yang menyisipkan `total` ditolak, bukan diabaikan diam-diam.
- Build Next.js **tak boleh paralel** — satu per satu, dan periksa `.next/BUILD_ID` berubah.
- Test backend yang menyentuh database memakai PrismaClient sungguhan (bukan mock) dan bergantung pada DB lokal yang sudah terisi. Bila DB lokal kosong, test skema yang butuh `rab` akan dilewati (`if (!rab) return;`) — itu perilaku yang disengaja.
