-- Tabel & relasi untuk media sosial opensource (Instagram / Threads / Facebook).

-- AlterTable
ALTER TABLE "BroadcastCampaign" ADD COLUMN "socialAccountId" TEXT;

-- AlterTable
ALTER TABLE "BroadcastChannelConnection" ADD COLUMN "socialAccountId" TEXT;

-- AlterTable
ALTER TABLE "BroadcastContact" ADD COLUMN "threadsHandle" TEXT;

-- CreateTable
CREATE TABLE "SocialAccount" (
    "id" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "username" TEXT NOT NULL,
    "externalUserId" TEXT,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "credentials" TEXT,
    "sessionState" TEXT,
    "sessionStatus" "SocialSessionStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "statusMessage" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authorHandle" TEXT,
    "authorName" TEXT,
    "caption" TEXT,
    "mediaUrl" TEXT,
    "thumbnailUrl" TEXT,
    "likeCount" INTEGER,
    "commentCount" INTEGER,
    "repostCount" INTEGER,
    "viewCount" INTEGER,
    "postedAt" TIMESTAMP(3),
    "raw" JSONB,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "accountId" TEXT,

    CONSTRAINT "SocialPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialAccount_platform_sessionStatus_idx" ON "SocialAccount"("platform", "sessionStatus");

-- CreateIndex
CREATE INDEX "SocialAccount_isEnabled_idx" ON "SocialAccount"("isEnabled");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAccount_platform_username_key" ON "SocialAccount"("platform", "username");

-- CreateIndex
CREATE INDEX "SocialPost_platform_publishedAt_idx" ON "SocialPost"("platform", "publishedAt");

-- CreateIndex
CREATE INDEX "SocialPost_accountId_idx" ON "SocialPost"("accountId");

-- CreateIndex
CREATE INDEX "SocialPost_authorHandle_idx" ON "SocialPost"("authorHandle");

-- CreateIndex
CREATE UNIQUE INDEX "SocialPost_platform_externalId_key" ON "SocialPost"("platform", "externalId");

-- CreateIndex
CREATE INDEX "BroadcastChannelConnection_socialAccountId_idx" ON "BroadcastChannelConnection"("socialAccountId");

-- AddForeignKey
ALTER TABLE "BroadcastChannelConnection" ADD CONSTRAINT "BroadcastChannelConnection_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastCampaign" ADD CONSTRAINT "BroadcastCampaign_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
