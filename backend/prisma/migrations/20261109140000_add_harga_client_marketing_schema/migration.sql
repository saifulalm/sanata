-- Migration: add harga referensi, client portal & marketing schema.
--
-- Objek di bawah ini sudah ada di live DB (dibuat via `prisma db push`),
-- tapi belum punya migration. Script ini idempoten supaya aman untuk
-- DB baru maupun DB yang sudah terisi.
-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "SourceType" AS ENUM ('MANUAL', 'EXCEL_IMPORT', 'SCRAPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "ClientAccessStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'REVOKED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "MarketingCampaignType" AS ENUM ('WHATSAPP', 'INSTAGRAM', 'EMAIL', 'OFFER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "MarketingCampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'PAUSED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "MarketingContactStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BOUNCE', 'UNSUBSCRIBED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "CampaignRecipientStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'FAILED', 'CLICKED', 'CONVERTED', 'UNSUBSCRIBED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "OfferStatus" AS ENUM ('DRAFT', 'ACTIVE', 'EXPIRED', 'PAUSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_SERVICE', 'BUNDLE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- CreateTable
CREATE TABLE IF NOT EXISTS "Region" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "province" TEXT,
    "island" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "HargaSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "baseUrl" TEXT,
    "selectors" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastScrapedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HargaSource_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "HargaReferensi" (
    "id" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "itemCode" TEXT,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(15,2) NOT NULL,
    "source" TEXT,
    "sourceUrl" TEXT,
    "scrapedAt" TIMESTAMP(3),
    "regionId" TEXT NOT NULL,
    "hargaSourceId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HargaReferensi_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "Client" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "companyName" TEXT,
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "preferredLanguage" TEXT DEFAULT 'id',
    "notifyProgress" BOOLEAN NOT NULL DEFAULT true,
    "notifyDocuments" BOOLEAN NOT NULL DEFAULT true,
    "notifyMessages" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "ClientRefreshToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientRefreshToken_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "ClientPasswordResetToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientPasswordResetToken_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "ClientProjectAccess" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "rabId" TEXT NOT NULL,
    "status" "ClientAccessStatus" NOT NULL DEFAULT 'PENDING',
    "accessLevel" TEXT NOT NULL DEFAULT 'VIEW',
    "canViewProgress" BOOLEAN NOT NULL DEFAULT true,
    "canViewDailyReports" BOOLEAN NOT NULL DEFAULT true,
    "canViewPhotos" BOOLEAN NOT NULL DEFAULT true,
    "canViewQC" BOOLEAN NOT NULL DEFAULT true,
    "canViewDocuments" BOOLEAN NOT NULL DEFAULT true,
    "canViewFinancials" BOOLEAN NOT NULL DEFAULT false,
    "grantedById" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientProjectAccess_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "ClientNotification" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "rabId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientNotification_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "MarketingContact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "instagramHandle" TEXT,
    "telegramChatId" TEXT,
    "source" TEXT,
    "tags" JSONB,
    "leadScore" INTEGER NOT NULL DEFAULT 0,
    "status" "MarketingContactStatus" NOT NULL DEFAULT 'ACTIVE',
    "preferredChannel" "MarketingCampaignType",
    "consentMarketing" BOOLEAN NOT NULL DEFAULT false,
    "consentDate" TIMESTAMP(3),
    "lastContactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "inquiryId" TEXT,

    CONSTRAINT "MarketingContact_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "MarketingTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MarketingCampaignType" NOT NULL,
    "subject" TEXT,
    "content" TEXT NOT NULL,
    "variables" JSONB,
    "category" TEXT,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingTemplate_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "MarketingCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MarketingCampaignType" NOT NULL,
    "status" "MarketingCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "targetAudience" JSONB,
    "content" TEXT,
    "subject" TEXT,
    "media" JSONB,
    "templateId" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "statsSent" INTEGER NOT NULL DEFAULT 0,
    "statsDelivered" INTEGER NOT NULL DEFAULT 0,
    "statsFailed" INTEGER NOT NULL DEFAULT 0,
    "statsClicked" INTEGER NOT NULL DEFAULT 0,
    "statsConverted" INTEGER NOT NULL DEFAULT 0,
    "statsUnsubscribed" INTEGER NOT NULL DEFAULT 0,
    "budget" DECIMAL(12,2),
    "costSpent" DECIMAL(12,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingCampaign_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "CampaignRecipient" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "status" "CampaignRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "error" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "clickUrl" TEXT,
    "personalData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignRecipient_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "BroadcastList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "contactIds" JSONB NOT NULL,
    "contactCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BroadcastList_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "Offer" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "imageUrl" TEXT,
    "media" JSONB,
    "discountType" "DiscountType" NOT NULL,
    "discountValue" DECIMAL(12,2) NOT NULL,
    "minimumOrder" DECIMAL(12,2),
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "terms" TEXT,
    "targetAudience" JSONB,
    "offerCode" TEXT,
    "usageLimit" INTEGER,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "status" "OfferStatus" NOT NULL DEFAULT 'DRAFT',
    "projectId" TEXT,
    "projectName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE IF NOT EXISTS "_BroadcastListToMarketingCampaign" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);


-- AlterTable
ALTER TABLE "Conversation" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updatedAt" DROP DEFAULT,
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMP(3);


-- AlterTable
ALTER TABLE "Message" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "readAtClient" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "readAtPM" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updatedAt" DROP DEFAULT,
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "deletedAt" SET DATA TYPE TIMESTAMP(3);


-- AlterTable
ALTER TABLE "PriceItem" ADD COLUMN IF NOT EXISTS "lastUpdated" TIMESTAMP(3);
ALTER TABLE "PriceItem" ADD COLUMN IF NOT EXISTS "updateSource" TEXT;


-- DropIndex
DROP INDEX IF EXISTS "Message_convId_createdAt_idx";


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Region_code_key" ON "Region"("code");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Region_isActive_idx" ON "Region"("isActive");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "HargaSource_sourceType_idx" ON "HargaSource"("sourceType");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "HargaReferensi_regionId_idx" ON "HargaReferensi"("regionId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "HargaReferensi_itemName_idx" ON "HargaReferensi"("itemName");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "HargaReferensi_source_idx" ON "HargaReferensi"("source");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HargaReferensi_itemName_regionId_source_key" ON "HargaReferensi"("itemName", "regionId", "source");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Client_email_key" ON "Client"("email");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Client_email_idx" ON "Client"("email");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Client_isActive_idx" ON "Client"("isActive");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ClientRefreshToken_tokenHash_key" ON "ClientRefreshToken"("tokenHash");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientRefreshToken_clientId_idx" ON "ClientRefreshToken"("clientId");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ClientPasswordResetToken_token_key" ON "ClientPasswordResetToken"("token");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ClientPasswordResetToken_tokenHash_key" ON "ClientPasswordResetToken"("tokenHash");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientPasswordResetToken_clientId_idx" ON "ClientPasswordResetToken"("clientId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientPasswordResetToken_tokenHash_idx" ON "ClientPasswordResetToken"("tokenHash");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientProjectAccess_rabId_idx" ON "ClientProjectAccess"("rabId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientProjectAccess_status_idx" ON "ClientProjectAccess"("status");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ClientProjectAccess_clientId_rabId_key" ON "ClientProjectAccess"("clientId", "rabId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientNotification_clientId_isRead_idx" ON "ClientNotification"("clientId", "isRead");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClientNotification_createdAt_idx" ON "ClientNotification"("createdAt");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "MarketingContact_inquiryId_key" ON "MarketingContact"("inquiryId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingContact_email_idx" ON "MarketingContact"("email");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingContact_phone_idx" ON "MarketingContact"("phone");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingContact_status_idx" ON "MarketingContact"("status");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingContact_source_idx" ON "MarketingContact"("source");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingContact_leadScore_idx" ON "MarketingContact"("leadScore");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingTemplate_type_idx" ON "MarketingTemplate"("type");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingTemplate_category_idx" ON "MarketingTemplate"("category");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingTemplate_isActive_idx" ON "MarketingTemplate"("isActive");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingCampaign_type_idx" ON "MarketingCampaign"("type");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingCampaign_status_idx" ON "MarketingCampaign"("status");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "MarketingCampaign_scheduledAt_idx" ON "MarketingCampaign"("scheduledAt");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "CampaignRecipient_campaignId_status_idx" ON "CampaignRecipient"("campaignId", "status");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "CampaignRecipient_contactId_idx" ON "CampaignRecipient"("contactId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "CampaignRecipient_status_idx" ON "CampaignRecipient"("status");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CampaignRecipient_campaignId_contactId_key" ON "CampaignRecipient"("campaignId", "contactId");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "BroadcastList_name_idx" ON "BroadcastList"("name");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Offer_offerCode_key" ON "Offer"("offerCode");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Offer_status_idx" ON "Offer"("status");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Offer_validUntil_idx" ON "Offer"("validUntil");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Offer_offerCode_idx" ON "Offer"("offerCode");


-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "_BroadcastListToMarketingCampaign_AB_unique" ON "_BroadcastListToMarketingCampaign"("A", "B");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "_BroadcastListToMarketingCampaign_B_index" ON "_BroadcastListToMarketingCampaign"("B");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "Message_convId_createdAt_idx" ON "Message"("convId", "createdAt");


-- CreateIndex
CREATE INDEX IF NOT EXISTS "PriceItem_region_idx" ON "PriceItem"("region");


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'HargaReferensi_hargaSourceId_fkey'
    ) THEN
        ALTER TABLE "HargaReferensi" ADD CONSTRAINT "HargaReferensi_hargaSourceId_fkey"
            FOREIGN KEY ("hargaSourceId") REFERENCES "HargaSource" ("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'HargaReferensi_regionId_fkey'
    ) THEN
        ALTER TABLE "HargaReferensi" ADD CONSTRAINT "HargaReferensi_regionId_fkey"
            FOREIGN KEY ("regionId") REFERENCES "Region" ("id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ClientRefreshToken_clientId_fkey'
    ) THEN
        ALTER TABLE "ClientRefreshToken" ADD CONSTRAINT "ClientRefreshToken_clientId_fkey"
            FOREIGN KEY ("clientId") REFERENCES "Client" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ClientPasswordResetToken_clientId_fkey'
    ) THEN
        ALTER TABLE "ClientPasswordResetToken" ADD CONSTRAINT "ClientPasswordResetToken_clientId_fkey"
            FOREIGN KEY ("clientId") REFERENCES "Client" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ClientProjectAccess_clientId_fkey'
    ) THEN
        ALTER TABLE "ClientProjectAccess" ADD CONSTRAINT "ClientProjectAccess_clientId_fkey"
            FOREIGN KEY ("clientId") REFERENCES "Client" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ClientProjectAccess_rabId_fkey'
    ) THEN
        ALTER TABLE "ClientProjectAccess" ADD CONSTRAINT "ClientProjectAccess_rabId_fkey"
            FOREIGN KEY ("rabId") REFERENCES "Rab" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ClientNotification_clientId_fkey'
    ) THEN
        ALTER TABLE "ClientNotification" ADD CONSTRAINT "ClientNotification_clientId_fkey"
            FOREIGN KEY ("clientId") REFERENCES "Client" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'MarketingContact_inquiryId_fkey'
    ) THEN
        ALTER TABLE "MarketingContact" ADD CONSTRAINT "MarketingContact_inquiryId_fkey"
            FOREIGN KEY ("inquiryId") REFERENCES "Inquiry" ("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'MarketingCampaign_templateId_fkey'
    ) THEN
        ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_templateId_fkey"
            FOREIGN KEY ("templateId") REFERENCES "MarketingTemplate" ("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'CampaignRecipient_campaignId_fkey'
    ) THEN
        ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_campaignId_fkey"
            FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'CampaignRecipient_contactId_fkey'
    ) THEN
        ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_contactId_fkey"
            FOREIGN KEY ("contactId") REFERENCES "MarketingContact" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = '_BroadcastListToMarketingCampaign_A_fkey'
    ) THEN
        ALTER TABLE "_BroadcastListToMarketingCampaign" ADD CONSTRAINT "_BroadcastListToMarketingCampaign_A_fkey"
            FOREIGN KEY ("A") REFERENCES "BroadcastList" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;


-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = '_BroadcastListToMarketingCampaign_B_fkey'
    ) THEN
        ALTER TABLE "_BroadcastListToMarketingCampaign" ADD CONSTRAINT "_BroadcastListToMarketingCampaign_B_fkey"
            FOREIGN KEY ("B") REFERENCES "MarketingCampaign" ("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
