-- Topik/berita hasil riset lintas sumber + notifikasi admin.
--
-- Dua tabel baru:
-- 1. SocialTopic — hasil pencarian topik (hashtag IG, Threads, Google News RSS, web).
-- 2. AdminNotification — notifikasi untuk staf internal admin panel.
--
-- Keduanya terpisah dari SocialPost / ClientNotification karena relasi dan
-- semantiknya berbeda (lihat komentar pada schema.prisma).

-- Enum sumber topik. Harus dibuat sebelum tabel yang memakainya.
CREATE TYPE "SocialTopicSource" AS ENUM (
    'INSTAGRAM',
    'THREADS',
    'FACEBOOK',
    'GOOGLE_NEWS',
    'WEB'
);

CREATE TABLE "SocialTopic" (
    "id" TEXT NOT NULL,
    "platform" "SocialTopicSource" NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "author" TEXT,
    "keyword" TEXT,
    "relevance" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialTopic_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SocialTopic_platform_url_key" ON "SocialTopic"("platform", "url");
CREATE INDEX "SocialTopic_platform_createdAt_idx" ON "SocialTopic"("platform", "createdAt");
CREATE INDEX "SocialTopic_keyword_idx" ON "SocialTopic"("keyword");
CREATE INDEX "SocialTopic_relevance_idx" ON "SocialTopic"("relevance");

CREATE TABLE "AdminNotification" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "actionLabel" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "entity" TEXT,
    "entityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminNotification_isRead_createdAt_idx" ON "AdminNotification"("isRead", "createdAt");
CREATE INDEX "AdminNotification_type_idx" ON "AdminNotification"("type");
CREATE INDEX "AdminNotification_entity_entityId_idx" ON "AdminNotification"("entity", "entityId");
