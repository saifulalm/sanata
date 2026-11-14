-- Migration: add price item link & price history for harga referensi.
--
-- Dua perubahan struktural:
-- 1. `HargaReferensi.priceItemId` menautkan baris harga daerah ke master
--    harga satuan (PriceItem) supaya harga per-daerah bisa dipakai perhitungan
--    AHSP, bukan hanya berdiri sendiri sebagai master data.
-- 2. Tabel `HargaHistory` menyimpan jejak perubahan harga (nilai lama ->
--    baru) supaya tren harga bisa digali. Tanpa ini, import Excel berikutnya
--    menimpa harga lama tanpa jejak.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- CreateTable
CREATE TABLE IF NOT EXISTS "HargaHistory" (
    "id" TEXT NOT NULL,
    "hargaReferensiId" TEXT,
    "itemName" TEXT NOT NULL,
    "itemCode" TEXT,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(15,2) NOT NULL,
    "previousPrice" DECIMAL(15,2),
    "regionId" TEXT NOT NULL,
    "regionCode" TEXT NOT NULL,
    "regionName" TEXT NOT NULL,
    "source" TEXT,
    "changeType" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedById" TEXT,
    "catatan" TEXT,

    CONSTRAINT "HargaHistory_pkey" PRIMARY KEY ("id")
);

-- AlterTable: tambah kolom FK ke PriceItem
DO $$ BEGIN
    ALTER TABLE "HargaReferensi" ADD COLUMN "priceItemId" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HargaHistory_itemName_idx" ON "HargaHistory"("itemName");
CREATE INDEX IF NOT EXISTS "HargaHistory_regionId_idx" ON "HargaHistory"("regionId");
CREATE INDEX IF NOT EXISTS "HargaHistory_changedAt_idx" ON "HargaHistory"("changedAt");
CREATE INDEX IF NOT EXISTS "HargaHistory_hargaReferensiId_idx" ON "HargaHistory"("hargaReferensiId");
CREATE INDEX IF NOT EXISTS "HargaReferensi_priceItemId_idx" ON "HargaReferensi"("priceItemId");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "HargaReferensi"
        ADD CONSTRAINT "HargaReferensi_priceItemId_fkey"
        FOREIGN KEY ("priceItemId") REFERENCES "PriceItem"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "HargaHistory"
        ADD CONSTRAINT "HargaHistory_hargaReferensiId_fkey"
        FOREIGN KEY ("hargaReferensiId") REFERENCES "HargaReferensi"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
