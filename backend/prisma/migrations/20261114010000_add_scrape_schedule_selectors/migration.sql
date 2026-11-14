-- Migration: tambah selector harga per jadwal scraping.
--
-- Marketplace besar (Tokopedia, Shopee, Blibli) merender halaman di sisi
-- klien dengan class hasil obfuscation (mis. "css-1kcfkyw") yang berubah
-- sewaktu-waktu. Tanpa selector eksplisit, jadwal untuk sumber seperti itu
-- tidak akan pernah berhasil mengekstrak harga.
--
-- Kolom ini memungkinkan user menentukan CSS selector harga per jadwal.

-- AlterTable
DO $$ BEGIN
    ALTER TABLE "ScrapeSchedule" ADD COLUMN "priceSelector" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
    ALTER TABLE "ScrapeSchedule" ADD COLUMN "unitSelector" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
