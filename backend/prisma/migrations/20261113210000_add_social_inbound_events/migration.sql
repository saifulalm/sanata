-- Tabel jejak event inbound untuk seluruh kanal media sosial
-- (Instagram / Facebook / Threads / Telegram).
--
-- WhatsApp tidak termasuk di sini karena sudah memakai `WhatsAppInboundEvent`
-- dengan kontrak HMAC gateway OpenWA yang berbeda.
--
-- Catatan urutan: enum `SocialPlatform` sudah ada di database (dipakai
-- `SocialAccount` dan `SocialPost`), jadi tidak perlu CREATE TYPE.

-- CreateTable
CREATE TABLE "SocialInboundEvent" (
    "id" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "senderId" TEXT,
    "senderName" TEXT,
    "chatId" TEXT,
    "body" TEXT,
    "messageType" TEXT,
    "rawPayload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialInboundEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SocialInboundEvent_idempotencyKey_key" ON "SocialInboundEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SocialInboundEvent_platform_createdAt_idx" ON "SocialInboundEvent"("platform", "createdAt");

-- CreateIndex
CREATE INDEX "SocialInboundEvent_senderId_idx" ON "SocialInboundEvent"("senderId");

-- CreateIndex
CREATE INDEX "SocialInboundEvent_status_idx" ON "SocialInboundEvent"("status");
