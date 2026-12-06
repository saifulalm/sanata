-- Migration: rincian item ration pada dokumen DBM.
--
-- LATAR BELAKANG
-- Dokumen DBM yang dipakai lapangan memuat daftar item ration: apa saja
-- yang dibiayai dari uang muka itu, berapa banyak, berapa harganya, dan
-- nota mana yang jadi buktinya. Tanpa rincian itu, yang tercatat di sistem
-- cuma persentase dan nominal — padahal dipakai lapangan sebagai bukti
-- pengeluaran kas di lapangan.
--
-- Rincian disimpan sebagai baris terpisah (bukan kolom JSON) supaya item
-- bisa difilter, diurutkan, dan ikut dilaporkan per item.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.
-- Tabel lama tidak dihapus/dipindahkan datanya.

-- ------------------------------------------------------------------
-- 1) Tabel cash_advance_items
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "cash_advance_items" (
    "id"             TEXT NOT NULL,
    "cashAdvanceId"  TEXT NOT NULL,
    "order"          INTEGER NOT NULL DEFAULT 0,
    "itemDate"       TIMESTAMP(3),
    "description"    TEXT NOT NULL,
    "post"           TEXT,
    "category"       TEXT,
    "quantity"       NUMERIC(15, 3) NOT NULL,
    "unit"           TEXT NOT NULL,
    "unitPrice"      NUMERIC(18, 2) NOT NULL,
    "total"          NUMERIC(18, 2) NOT NULL,
    "allocation"     TEXT,
    "accommodation"  TEXT,
    "otherAmount"    NUMERIC(18, 2),
    "itemStatus"     TEXT,
    "evidence"       TEXT,
    "note"           TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_advance_items_pkey" PRIMARY KEY ("id")
);

-- `updatedAt` dikelola Prisma (@updatedAt), jadi DB tidak perlu DEFAULT.
DO $$ BEGIN
    ALTER TABLE "cash_advance_items" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 2) Index
-- ------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS "cash_advance_items_cashAdvanceId_idx"
    ON "cash_advance_items"("cashAdvanceId");

-- ------------------------------------------------------------------
-- 3) Foreign key
-- ------------------------------------------------------------------

-- Item ikut hilang bersama DBM induknya (yang ikut hilang bersama proyeknya).
DO $$ BEGIN
    ALTER TABLE "cash_advance_items"
        ADD CONSTRAINT "CashAdvanceItem_cashAdvanceId_fkey"
        FOREIGN KEY ("cashAdvanceId") REFERENCES "cash_advances"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 4) Field baru pada cash_advances
-- ------------------------------------------------------------------
-- Nomor PDF (001/DBM/SNT-RSP-PP) terpisah dari nomor internal sistem
-- (DBM/001/XII/2026) — keduanya ditampilkan pada dokumen cetak.

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "documentNumber" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "rmDate" TIMESTAMP(3);
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "invoiceDueDate" TIMESTAMP(3);
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "signerName" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "signerTitle" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "approverName" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "approverTitle" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "directorName" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "directorTitle" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "signPlace" TEXT;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "signatureDate" TIMESTAMP(3);
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Nomor PDF boleh kosong pada sebagian besar DBM, tapi bila diisi harus unik:
-- dua dokumen dengan nomor sama membuat arsip_fields unenforceable.
CREATE UNIQUE INDEX IF NOT EXISTS "cash_advances_documentNumber_key"
    ON "cash_advances"("documentNumber");
