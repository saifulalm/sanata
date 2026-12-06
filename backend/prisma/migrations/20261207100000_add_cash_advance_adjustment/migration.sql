-- Migration: dokumen penyesuaian uang muka (koreksi nominal DBM).
--
-- LATAR BELAKANG
-- DBM (uang muka) punya alur lengkap: pengajuan, persetujuan atasan,
-- pencairan, dan pemotongan otomatis dari termin. Yang belum ada adalah cara
-- mengoreksi uang muka yang ternyata salah — misalnya transfer keluar hanya 8%
-- padahal yang dideklarasikan 10%, atau klien mengembalikan sebagian uang
-- muka.
--
-- Selama tak ada jalur koreksi, nilai `advanceOffset` yang membebani setiap
-- termin berikutnya salah tanpa batas waktu: salah Rp 2 juta pada proyek Rp
-- 500 juta akan muncul di setiap termin yang terbit sampai proyek selesai.
--
-- Migration ini menambah dokumen penyesuaian: nilai uang muka yang sebenarnya
-- dibayarkan berbeda dari yang dideklarasikan, dicatat sebagai dokumen sendiri
-- dengan jejak persetujuan penuh. DBM induknya tidak pernah dimutasi.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.
-- Tabel lama tidak dihapus dan data yang sudah ada tidak dipindahkan.

-- ------------------------------------------------------------------
-- 1) Enum arah koreksi
-- ------------------------------------------------------------------
-- Arah disimpan sebagai field terpisah, bukan tanda di angka: kolom `amount`
-- selalu positif supaya laporan "total penyesuaian" tak kehilangan arahnya.

DO $$ BEGIN
    CREATE TYPE "AdjustmentDirection" AS ENUM ('TAMBAH', 'KURANG');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 2) Enum status penyesuaian
-- ------------------------------------------------------------------
-- Alurnya meniru DBM: DRAFT → SUBMITTED → APPROVED_INTERNAL →
-- REJECTED / CANCELLED, lalu CAIR saat uangnya benar-benar bergerak.

DO $$ BEGIN
    CREATE TYPE "CashAdvanceAdjustmentStatus" AS ENUM (
        'DRAFT', 'SUBMITTED', 'APPROVED_INTERNAL', 'REJECTED', 'CANCELLED', 'CAIR'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 3) Tabel penyesuaian
-- ------------------------------------------------------------------
-- Nama tabel memakai huruf underscore seperti model DBM lain
-- ("cash_advances", "cash_advance_items"), dan Prisma dipaksa agrees lewat
-- @@map("cash_advance_adjustments") pada model.

CREATE TABLE IF NOT EXISTS "cash_advance_adjustments" (
    "id"            TEXT NOT NULL,
    "number"        TEXT NOT NULL,
    "cashAdvanceId" TEXT NOT NULL,
    "rabId"         TEXT NOT NULL,
    "direction"     "AdjustmentDirection" NOT NULL,
    "amount"        DECIMAL(18,2) NOT NULL,
    "reason"        TEXT NOT NULL,
    "status"        "CashAdvanceAdjustmentStatus" NOT NULL DEFAULT 'DRAFT',
    "requestDate"   TIMESTAMP(3) NOT NULL,
    "disbursedAt"   TIMESTAMP(3),
    "transferRef"   TEXT,
    "notes"         TEXT,
    "requestedById" TEXT NOT NULL,
    "reviewedById"  TEXT,
    "reviewedAt"    TIMESTAMP(3),
    "reviewNote"    TEXT,
    "submittedAt"   TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_advance_adjustments_pkey" PRIMARY KEY ("id")
);

-- ------------------------------------------------------------------
-- 4) Index
-- ------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS "cash_advance_adjustments_number_key"
    ON "cash_advance_adjustments"("number");

CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_cashAdvanceId_idx"
    ON "cash_advance_adjustments"("cashAdvanceId");

CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_rabId_idx"
    ON "cash_advance_adjustments"("rabId");

CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_status_idx"
    ON "cash_advance_adjustments"("status");

-- ------------------------------------------------------------------
-- 5) Foreign key
-- ------------------------------------------------------------------
-- Dokumen penyesuaian ikut hilang bersama DBM induknya (yang ikut hilang
-- bersama proyeknya).
--
-- Nama tabel DBM di database adalah "cash_advances" (model CashAdvance
-- memakai `@@map`), bukan "CashAdvance" — FK harus menunjuk nama tabel
-- yang benar-benar ada.

DO $$ BEGIN
    ALTER TABLE "cash_advance_adjustments"
        ADD CONSTRAINT "CashAdvanceAdjustment_cashAdvanceId_fkey"
        FOREIGN KEY ("cashAdvanceId") REFERENCES "cash_advances"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advance_adjustments"
        ADD CONSTRAINT "CashAdvanceAdjustment_rabId_fkey"
        FOREIGN KEY ("rabId") REFERENCES "Rab"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advance_adjustments"
        ADD CONSTRAINT "CashAdvanceAdjustment_requestedById_fkey"
        FOREIGN KEY ("requestedById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "cash_advance_adjustments"
        ADD CONSTRAINT "CashAdvanceAdjustment_reviewedById_fkey"
        FOREIGN KEY ("reviewedById") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
