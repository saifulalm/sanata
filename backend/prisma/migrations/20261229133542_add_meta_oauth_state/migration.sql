-- DropIndex
DROP INDEX "scraped_lead_profiles_sourcePostId_idx";

-- DropIndex
DROP INDEX "social_automation_accounts_socialAccountId_idx";

-- AlterTable
ALTER TABLE "MarketingChatThread" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ResearchSource" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ScrapeSchedule" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "SocialTopicSchedule" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "WhatsAppInboundEvent" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "omnichannel_broadcast_logs" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "omnichannel_campaigns" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "project_signals" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "project_watches" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "scraped_lead_profiles" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "scraped_social_trends" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "social_automation_accounts" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "SocialOauthState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "SocialOauthState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialOauthState_provider_createdAt_idx" ON "SocialOauthState"("provider", "createdAt");

-- CreateIndex
CREATE INDEX "SocialOauthState_userId_idx" ON "SocialOauthState"("userId");

-- CreateIndex
CREATE INDEX "WhatsAppInboundEvent_status_idx" ON "WhatsAppInboundEvent"("status");

-- RenameForeignKey
ALTER TABLE "cash_advance_adjustments" RENAME CONSTRAINT "CashAdvanceAdjustment_cashAdvanceId_fkey" TO "cash_advance_adjustments_cashAdvanceId_fkey";

-- RenameForeignKey
ALTER TABLE "cash_advance_adjustments" RENAME CONSTRAINT "CashAdvanceAdjustment_rabId_fkey" TO "cash_advance_adjustments_rabId_fkey";

-- RenameForeignKey
ALTER TABLE "cash_advance_adjustments" RENAME CONSTRAINT "CashAdvanceAdjustment_requestedById_fkey" TO "cash_advance_adjustments_requestedById_fkey";

-- RenameForeignKey
ALTER TABLE "cash_advance_adjustments" RENAME CONSTRAINT "CashAdvanceAdjustment_reviewedById_fkey" TO "cash_advance_adjustments_reviewedById_fkey";

-- RenameForeignKey
ALTER TABLE "cash_advance_items" RENAME CONSTRAINT "CashAdvanceItem_cashAdvanceId_fkey" TO "cash_advance_items_cashAdvanceId_fkey";
