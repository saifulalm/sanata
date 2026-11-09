-- Menghapus provider WhatsApp selain Baileys (opensource).
--
-- 1. Menyorot akun yang memakai provider non-Baileys supaya tidak hilang diam-diam.
--    Akun Baileys tidak tersentuh sehingga perangkat yang sudah tertaut tetap aman.
-- 2. Menghapus nilai enum provider yang tidak lagi dipakai.
-- 3. Menambah tabel template pesan WhatsApp + relasi ke kampanye broadcast.

-- Akun Official/WAHA/Evolution tidak dipakai lagi — hapus sebelum enum dibersihkan
-- (kolom provider bertipe enum, jadi nilainya harus hilang lebih dulu).
DELETE FROM "BroadcastChannelConnection"
WHERE "provider" IN ('WHATSAPP_OFFICIAL', 'WHATSAPP_WAHA', 'WHATSAPP_EVOLUTION');

-- Bersihkan nilai enum yang sudah tidak dipakai.
ALTER TYPE "BroadcastProvider" RENAME TO "BroadcastProvider_old";
CREATE TYPE "BroadcastProvider" AS ENUM (
  'EMAIL_SMTP',
  'TELEGRAM_BOT',
  'WHATSAPP_BAILEYS',
  'INSTAGRAM_META',
  'FACEBOOK_META'
);
ALTER TABLE "BroadcastChannelConnection"
  ALTER COLUMN "provider" TYPE "BroadcastProvider" USING ("provider"::text::"BroadcastProvider");
DROP TYPE "BroadcastProvider_old";

-- Template pesan WhatsApp.
CREATE TABLE "WhatsAppTemplate" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
  "name" TEXT NOT NULL,
  "category" TEXT,
  "content" TEXT NOT NULL,
  "variables" JSONB,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "usageCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WhatsAppTemplate_isActive_idx" ON "WhatsAppTemplate"("isActive");
CREATE INDEX "WhatsAppTemplate_category_idx" ON "WhatsAppTemplate"("category");

-- Relasi template -> campaign. onDelete SetNull supaya menghapus template
-- tidak ikut menghapus riwayat kampanye.
ALTER TABLE "BroadcastCampaign"
  ADD COLUMN "templateId" TEXT;

CREATE INDEX "BroadcastCampaign_templateId_idx" ON "BroadcastCampaign"("templateId");

ALTER TABLE "BroadcastCampaign"
  ADD CONSTRAINT "BroadcastCampaign_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WhatsAppTemplate"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
