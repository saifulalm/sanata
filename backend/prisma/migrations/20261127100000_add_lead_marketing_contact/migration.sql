-- Migration: FK prospek hasil riset ke kontak marketing.
--
-- LATAR BELAKANG
-- Modul Riset Konstruksi menemukan penulis yang armed: nomor WhatsApp dan
-- email. Supaya daftar prospek itu bisa dipakai tim marketing, tiap lead
-- harus bisa ditelusuri ke kontak marketing yang mewakili orang tersebut.
--
-- FK ini BUKAN @unique: satu orang bisa muncul di beberapa artikel,
-- sehingga satu kontak dapat mewakili banyak lead. Idempotensi handoff
-- dijamin logika service (cari kontak by suffix-10 dulu, baru buat).
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles"
        ADD COLUMN IF NOT EXISTS "marketingContactId" TEXT;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles"
        ADD CONSTRAINT "scraped_lead_profiles_marketingContactId_fkey"
        FOREIGN KEY ("marketingContactId") REFERENCES "MarketingContact"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE INDEX "scraped_lead_profiles_marketingContactId_idx"
        ON "scraped_lead_profiles"("marketingContactId");
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
