-- Migration: tambah daerah acuan harga pada RAB + tautkan harga referensi
-- ke master harga satuan.
--
-- Master harga satuan (`PriceItem`) hanya menyimpan satu harga (acuan JKT).
-- Untuk proyek di luar daerah itu, harga bahan harus diambil dari
-- `HargaReferensi` per daerah. Kolom `Rab.regionId` menentukan daerah mana
-- yang dipakai saat menghitung AHSP, RAB, dan rekap kebutuhan bahan.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ---------------------------------------------------------------------------
-- 1) Daerah acuan pada RAB
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "Rab" ADD COLUMN "regionId" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Rab_regionId_idx" ON "Rab"("regionId");

DO $$ BEGIN
    ALTER TABLE "Rab"
        ADD CONSTRAINT "Rab_regionId_fkey"
        FOREIGN KEY ("regionId") REFERENCES "Region"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 2) Koreksi satuan harga semen
-- ---------------------------------------------------------------------------
--
-- Data contoh harga semen tersimpan 10x terlalu besar (15.000/kg) sementara
-- master harga satuan memakai 1.600/kg. Sekali baris ini tertaut ke master,
-- angka 15.000 akan menggantikan harga master pada perhitungan AHSP daerah
-- JKT dan membuat estimasi jauh meleset. Nilainya dikoreksi ke satuan/kg
-- yang konsisten dengan master.

UPDATE "HargaReferensi"
SET "price" = "price" / 10
WHERE "itemName" = 'Semen Portland'
  AND "unit" = 'kg'
  AND "price" > 10000;

-- ---------------------------------------------------------------------------
-- 3) Backfill tautan harga referensi -> master harga satuan
-- ---------------------------------------------------------------------------
--
-- Resolver harga (`resolveEffectivePrices`) memprioritaskan baris yang punya
-- `priceItemId`. Tanpa tautan, harga daerah tidak pernah dipakai perhitungan
-- AHSP sehingga fitur "harga daerah" jadi tak berfungsi.
--
-- Kode item pada data contoh referensi ("SEM001") tidak sama dengan kode
-- master ("M.01"), dan sebagian nama berbeda ("Kayu Klas II" vs "Kayu
-- bekisting"). Jadi pemetaannya dilakukan lewat tabel eksplisit supaya
-- tidak ada tebakan fuzzy yang bisa salah tautan.
--
-- Pemetaan:
--   SEM001  -> M.01 Semen Portland
--   PAS001  -> M.03 Pasir beton
--   BESI010 -> M.07 Besi beton polos
--   KAY001  -> M.08 Kayu bekisting
--   BATU001 -> M.05 Batu belah 15/20 cm
--
-- Nama & kode item ikut diseragamkan ke master supaya baris yang sama tidak
-- terduplikasi saat import berikutnya (kunci unik: itemName + regionId + source).

UPDATE "HargaReferensi" hr
SET "itemName" = m."name",
    "itemCode" = m."code",
    "priceItemId" = m."id"
FROM "PriceItem" m
WHERE m."code" = CASE hr."itemCode"
        WHEN 'SEM001'  THEN 'M.01'
        WHEN 'PAS001'  THEN 'M.03'
        WHEN 'BESI010' THEN 'M.07'
        WHEN 'KAY001'  THEN 'M.08'
        WHEN 'BATU001' THEN 'M.05'
        ELSE NULL
    END;

-- Sisanya: baris tanpa pemetaan eksplisit dicocokkan dari nama item persis
-- (case-insensitive). Ini aman karena nama master unik.
UPDATE "HargaReferensi" hr
SET "priceItemId" = m."id"
FROM "PriceItem" m
WHERE hr."priceItemId" IS NULL
  AND lower(m."name") = lower(hr."itemName");
