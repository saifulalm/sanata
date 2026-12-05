-- Migration: deklarasi cash advance (uang muka) per proyek.
--
-- LATAR BELAKANG
-- Uang muka adalah bagian dari nilai kontrak yang dibayarkan di muka agar
-- kontraktor bisa mulai bekerja. Dokumen ini hidup di bawah satu proyek
-- (Rab) dan punya alur persetujuan sendiri: draft -> diajukan -> disetujui
-- internal -> dicairkan (CAIR), dengan cabang ditolak atau dibatalkan.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.
-- Tabel lama tidak dihapus/dipindahkan datanya.

-- ------------------------------------------------------------------
-- 1) Enum status
-- ------------------------------------------------------------------

DO $$ BEGIN
    CREATE TYPE "CashAdvanceStatus" AS ENUM (
        'DRAFT',
        'SUBMITTED',
        'APPROVED_INTERNAL',
        'REJECTED',
        'CANCELLED',
        'CAIR'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ------------------------------------------------------------------
-- 2) Tabel cash_advances
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "cash_advances" (
    "id"             TEXT NOT NULL,
    "number"         TEXT NOT NULL,
    "rabId"          TEXT NOT NULL,
    "percent"        NUMERIC(5, 2) NOT NULL,
    "amount"         NUMERIC(18, 2) NOT NULL,
    "contractValue"  NUMERIC(18, 2) NOT NULL,
    "requestDate"    TIMESTAMP(3) NOT NULL,
    "disbursedAt"    TIMESTAMP(3),
    "transferRef"    TEXT,
    "status"         "CashAdvanceStatus" NOT NULL DEFAULT 'DRAFT',
    "notes"          TEXT,
    "requestedById"  TEXT NOT NULL,
    "reviewedById"   TEXT,
    "reviewedAt"     TIMESTAMP(3),
    "reviewNote"     TEXT,
    "submittedAt"    TIMESTAMP(3),
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_advances_pkey" PRIMARY KEY ("id")
);

-- `updatedAt` dikelola Prisma (@updatedAt), jadi DB tidak perlu DEFAULT.
-- Kolom ini mungkin sudah ada dengan DEFAULT bila tabel pernah dibuat
-- versi lama, jadi samakan dengan aman.
DO $$ BEGIN
    ALTER TABLE "cash_advances" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 3) Index & unique
-- ------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS "cash_advances_number_key"
    ON "cash_advances"("number");
CREATE INDEX IF NOT EXISTS "cash_advances_rabId_idx"
    ON "cash_advances"("rabId");
CREATE INDEX IF NOT EXISTS "cash_advances_status_idx"
    ON "cash_advances"("status");

-- ------------------------------------------------------------------
-- 4) Foreign key
-- ------------------------------------------------------------------

-- Dokumen ikut hilang bersama proyeknya (sama seperti ProjectSubmission).
DO $$ BEGIN
    ALTER TABLE "cash_advances"
        ADD CONSTRAINT "CashAdvance_rabId_fkey"
        FOREIGN KEY ("rabId") REFERENCES "Rab"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Pengaju wajib ada dan tidak boleh dihapus selama ada dokumen.
DO $$ BEGIN
    ALTER TABLE "cash_advances"
        ADD CONSTRAINT "CashAdvance_requestedById_fkey"
        FOREIGN KEY ("requestedById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Reviewer boleh dihapus; riwayat keputusan tetap tersimpan.
DO $$ BEGIN
    ALTER TABLE "cash_advances"
        ADD CONSTRAINT "CashAdvance_reviewedById_fkey"
        FOREIGN KEY ("reviewedById") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
