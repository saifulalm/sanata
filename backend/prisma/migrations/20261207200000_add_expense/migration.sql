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
