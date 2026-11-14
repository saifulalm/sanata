-- Menautkan master Harga Satuan ke master daerah (`Region`).
--
-- LATAR BELAKANG
-- Kolom `PriceItem.region` sebelumnya berupa teks bebas. Semua 18 baris seed
-- berisi "Jabodetabek" — nilai yang TIDAK ada di master `Region` (yang berisi
-- kode kota seperti "JKT"). Akibatnya:
--   - daerah acuan master harga satuan tak bisa divalidasi,
--   - tak bisa difilter di UI,
--   - tak bisa dipakai sebagai provenance harga.
--
-- PERUBAHAN
--   1. Tambah kolom `regionId` (FK ke `Region`, ON DELETE SET NULL).
--   2. Backfill: "Jabodetabek" -> daerah "JKT" (Jakarta), karena seed harga
--      satuan memang acuan Jabodetabek. Baris tanpa mapping dibiarkan NULL
--      (harga master bersifat umum).
--   3. Kolom teks `region` dipertahankan sebagai salinan kode daerah supaya
--      pembaca lama (laporan, ekspor, seed lama) tetap berfungsi.

-- 1) Tambah kolom FK.
ALTER TABLE "PriceItem" ADD COLUMN "regionId" TEXT;

-- 2) Backfill dari teks lama ke master daerah.
--    "Jabodetabek" dipetakan ke JKT (Jakarta) karena seluruh harga satuan
--    seed memakai acuan Jabodetabek.
UPDATE "PriceItem" p
SET "regionId" = r."id"
FROM "Region" r
WHERE p."region" IS NOT NULL
  AND (
    UPPER(p."region") = UPPER(r."code")
    OR UPPER(p."region") = UPPER(r."name")
    OR (UPPER(p."region") = 'JABODETABEK' AND r."code" = 'JKT')
  );

-- 3) Sinkronkan kolom teks salinan dengan kode daerah yang sudah terhubung.
UPDATE "PriceItem" p
SET "region" = r."code"
FROM "Region" r
WHERE p."regionId" = r."id";

-- 4) Foreign key + index.
ALTER TABLE "PriceItem"
  ADD CONSTRAINT "PriceItem_regionId_fkey"
  FOREIGN KEY ("regionId") REFERENCES "Region"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "PriceItem_regionId_idx" ON "PriceItem"("regionId");
