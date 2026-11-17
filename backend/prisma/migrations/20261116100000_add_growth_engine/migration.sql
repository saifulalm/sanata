-- Growth Engine: Social Trend Scraper + Lead Profiler + Omnichannel Broadcast
--
-- CATATAN URUTAN: semua CREATE TYPE (enum) harus dieksekusi SEBELUM
-- CREATE TABLE yang memakainya. Kalau dibalik, PostgreSQL gagal dengan
-- `ERROR: type "X" does not exist`.

-- ============================================================================
-- ENUM
-- ============================================================================

-- Platform yang dipakai Growth Engine (scraping + broadcast).
CREATE TYPE "GrowthEnginePlatform" AS ENUM ('THREADS', 'FACEBOOK', 'INSTAGRAM', 'WHATSAPP');

-- Cara kredensial akun Growth Engine diperoleh.
CREATE TYPE "SocialAutomationAuthType" AS ENUM ('OFFICIAL_API', 'PRIVATE_COOKIE', 'WA_SESSION');

-- Status koneksi sebuah akun Growth Engine.
CREATE TYPE "SocialAutomationAccountStatus" AS ENUM ('ACTIVE', 'RATE_LIMITED', 'CHECKPOINT', 'EXPIRED');

-- Sumber data profil prospek.
CREATE TYPE "LeadProfileSourceType" AS ENUM ('POST_AUTHOR', 'COMMENTER');

-- Klasifikasi minat prospek.
CREATE TYPE "LeadIntentLabel" AS ENUM ('HOT_LEAD', 'ASKING_INFO', 'GENERAL_DISCUSSION');

-- Status tindak lanjut prospek.
CREATE TYPE "LeadFollowupStatus" AS ENUM ('PENDING', 'WA_SENT', 'SOCIAL_REPLIED', 'CONVERTED', 'SKIPPED');

-- Kanal broadcast Growth Engine.
CREATE TYPE "OmnichannelChannel" AS ENUM ('WHATSAPP', 'THREADS', 'FACEBOOK_PAGE', 'FACEBOOK_GROUP', 'INSTAGRAM');

-- Jenis kampanye Growth Engine.
CREATE TYPE "OmnichannelCampaignType" AS ENUM ('SEO_SYNDICATION', 'WA_PROMO_BLAST', 'LEAD_FOLLOWUP', 'ALL_IN_ONE');

-- Status lifecycle kampanye.
CREATE TYPE "OmnichannelCampaignStatus" AS ENUM ('DRAFT', 'QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED');

-- Status satu baris log broadcast.
CREATE TYPE "OmnichannelLogStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- ============================================================================
-- TABEL
-- ============================================================================

-- Akun Growth Engine — kredensial terenkripsi AES-256-GCM.
CREATE TABLE "social_automation_accounts" (
    "id" TEXT NOT NULL,
    "platform" "GrowthEnginePlatform" NOT NULL,
    "username" TEXT NOT NULL,
    "label" TEXT,
    "authType" "SocialAutomationAuthType" NOT NULL,
    "status" "SocialAutomationAccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "credentialsEncrypted" TEXT,
    "statusMessage" TEXT,
    "waSessionKey" TEXT,
    "socialAccountId" TEXT,
    "cooldownUntil" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "social_automation_accounts_pkey" PRIMARY KEY ("id")
);

-- Post trending hasil scraping Social Radar.
CREATE TABLE "scraped_social_trends" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "keywordQuery" TEXT NOT NULL,
    "postExternalId" TEXT NOT NULL,
    "postUrl" TEXT NOT NULL,
    "authorUsername" TEXT,
    "authorProfileUrl" TEXT,
    "contentText" TEXT,
    "mediaUrls" JSONB,
    "likesCount" INTEGER NOT NULL DEFAULT 0,
    "commentsCount" INTEGER NOT NULL DEFAULT 0,
    "sharesCount" INTEGER NOT NULL DEFAULT 0,
    "trendVelocityScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "postAgeHours" DOUBLE PRECISION,
    "rawPayload" JSONB,
    "scrapedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scraped_social_trends_pkey" PRIMARY KEY ("id")
);

-- Profil prospek hasil scraping (bahan follow-up).
CREATE TABLE "scraped_lead_profiles" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "fullName" TEXT,
    "profileUrl" TEXT,
    "bioText" TEXT,
    "externalUrl" TEXT,
    "followersCount" INTEGER NOT NULL DEFAULT 0,
    "extractedWhatsapp" TEXT,
    "extractedEmail" TEXT,
    "sourcePostId" TEXT,
    "sourceType" "LeadProfileSourceType" NOT NULL DEFAULT 'POST_AUTHOR',
    "contextSnippet" TEXT,
    "intentLabel" "LeadIntentLabel" NOT NULL DEFAULT 'GENERAL_DISCUSSION',
    "followupStatus" "LeadFollowupStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "lastCampaignId" TEXT,
    "lastContactedAt" TIMESTAMP(3),
    "scrapedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scraped_lead_profiles_pkey" PRIMARY KEY ("id")
);

-- Kampanye omnichannel.
CREATE TABLE "omnichannel_campaigns" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "campaignType" "OmnichannelCampaignType" NOT NULL,
    "status" "OmnichannelCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "channels" JSONB NOT NULL,
    "targetSeoUrl" TEXT,
    "anchorKeyword" TEXT,
    "messageTemplate" TEXT NOT NULL,
    "firstCommentLinkMode" BOOLEAN NOT NULL DEFAULT false,
    "firstCommentDelayMinSec" INTEGER NOT NULL DEFAULT 15,
    "firstCommentDelayMaxSec" INTEGER NOT NULL DEFAULT 45,
    "waDelayMinSec" INTEGER NOT NULL DEFAULT 25,
    "waDelayMaxSec" INTEGER NOT NULL DEFAULT 90,
    "humanPresenceEnabled" BOOLEAN NOT NULL DEFAULT true,
    "humanPresenceMinSec" INTEGER NOT NULL DEFAULT 3,
    "humanPresenceMaxSec" INTEGER NOT NULL DEFAULT 7,
    "mediaUrl" TEXT,
    "audienceFilter" JSONB,
    "totalTargets" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "omnichannel_campaigns_pkey" PRIMARY KEY ("id")
);

-- Log per-target eksekusi kampanye.
CREATE TABLE "omnichannel_broadcast_logs" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "channel" "OmnichannelChannel" NOT NULL,
    "target" TEXT NOT NULL,
    "targetLabel" TEXT,
    "status" "OmnichannelLogStatus" NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "postUrl" TEXT,
    "commentUrl" TEXT,
    "errorMessage" TEXT,
    "renderedMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "omnichannel_broadcast_logs_pkey" PRIMARY KEY ("id")
);

-- ============================================================================
-- INDEX & FOREIGN KEY
-- ============================================================================

CREATE UNIQUE INDEX "social_automation_accounts_platform_username_key" ON "social_automation_accounts"("platform", "username");
CREATE INDEX "social_automation_accounts_platform_status_idx" ON "social_automation_accounts"("platform", "status");
CREATE INDEX "social_automation_accounts_socialAccountId_idx" ON "social_automation_accounts"("socialAccountId");

CREATE UNIQUE INDEX "scraped_social_trends_platform_postExternalId_key" ON "scraped_social_trends"("platform", "postExternalId");
CREATE INDEX "scraped_social_trends_platform_scrapedAt_idx" ON "scraped_social_trends"("platform", "scrapedAt");
CREATE INDEX "scraped_social_trends_keywordQuery_idx" ON "scraped_social_trends"("keywordQuery");
CREATE INDEX "scraped_social_trends_trendVelocityScore_idx" ON "scraped_social_trends"("trendVelocityScore");

CREATE UNIQUE INDEX "scraped_lead_profiles_platform_username_key" ON "scraped_lead_profiles"("platform", "username");
CREATE INDEX "scraped_lead_profiles_platform_intentLabel_idx" ON "scraped_lead_profiles"("platform", "intentLabel");
CREATE INDEX "scraped_lead_profiles_followupStatus_idx" ON "scraped_lead_profiles"("followupStatus");
CREATE INDEX "scraped_lead_profiles_extractedWhatsapp_idx" ON "scraped_lead_profiles"("extractedWhatsapp");
CREATE INDEX "scraped_lead_profiles_sourcePostId_idx" ON "scraped_lead_profiles"("sourcePostId");

CREATE INDEX "omnichannel_campaigns_status_createdAt_idx" ON "omnichannel_campaigns"("status", "createdAt");
CREATE INDEX "omnichannel_campaigns_campaignType_idx" ON "omnichannel_campaigns"("campaignType");

CREATE INDEX "omnichannel_broadcast_logs_campaignId_status_idx" ON "omnichannel_broadcast_logs"("campaignId", "status");
CREATE INDEX "omnichannel_broadcast_logs_channel_status_idx" ON "omnichannel_broadcast_logs"("channel", "status");

ALTER TABLE "social_automation_accounts"
    ADD CONSTRAINT "social_automation_accounts_socialAccountId_fkey"
    FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "scraped_lead_profiles"
    ADD CONSTRAINT "scraped_lead_profiles_sourcePostId_fkey"
    FOREIGN KEY ("sourcePostId") REFERENCES "scraped_social_trends"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "omnichannel_broadcast_logs"
    ADD CONSTRAINT "omnichannel_broadcast_logs_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "omnichannel_campaigns"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
