-- Migration: Add Conversation System (WhatsApp-style 2-way chat)
-- Created: 2026-10-04
-- Models: Conversation, Message

-- ============================================================
-- CONVERSATION per proyek (1 conversation per RAB)
-- ============================================================
CREATE TABLE "Conversation" (
    "id"         TEXT        NOT NULL DEFAULT gen_random_uuid()::text,
    "rabId"      TEXT        NOT NULL,
    "title"      TEXT        NOT NULL DEFAULT '',
    "status"     TEXT        NOT NULL DEFAULT 'ACTIVE',
    "unreadClientCount" INTEGER NOT NULL DEFAULT 0,
    "unreadPMCount"    INTEGER NOT NULL DEFAULT 0,
    "pmUserId"   TEXT,
    "pmUserName" TEXT,
    "createdAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Conversation_rabId_key" UNIQUE ("rabId"),
    CONSTRAINT "Conversation_rabId_fkey" FOREIGN KEY ("rabId")
        REFERENCES "Rab"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Conversation_rabId_idx" ON "Conversation"("rabId");
CREATE INDEX "Conversation_status_idx" ON "Conversation"("status");

-- ============================================================
-- MESSAGE individual dalam conversation
-- ============================================================
CREATE TABLE "Message" (
    "id"         TEXT        NOT NULL DEFAULT gen_random_uuid()::text,
    "convId"     TEXT        NOT NULL,
    "senderId"   TEXT        NOT NULL,
    "senderType" TEXT        NOT NULL,  -- "CLIENT" | "PROJECT_MANAGER" | "ADMIN"
    "senderName" TEXT        NOT NULL,
    "senderAvatar" TEXT,
    "content"    TEXT        NOT NULL,
    "messageType" TEXT       NOT NULL DEFAULT 'TEXT',  -- TEXT | IMAGE | FILE | SYSTEM
    "attachments" JSONB,
    "isReadClient" BOOLEAN   NOT NULL DEFAULT false,
    "isReadPM"   BOOLEAN    NOT NULL DEFAULT false,
    "readAtClient" TIMESTAMPTZ,
    "readAtPM"   TIMESTAMPTZ,
    "createdAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "replyToId"  TEXT,
    "isDeleted"  BOOLEAN     NOT NULL DEFAULT false,
    "deletedAt"  TIMESTAMPTZ,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Message_convId_fkey" FOREIGN KEY ("convId")
        REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_replyToId_fkey" FOREIGN KEY ("replyToId")
        REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "Message_convId_createdAt_idx" ON "Message"("convId", "createdAt" DESC);
CREATE INDEX "Message_senderId_idx" ON "Message"("senderId");
CREATE INDEX "Message_convId_senderType_idx" ON "Message"("convId", "senderType");
CREATE INDEX "Message_replyToId_idx" ON "Message"("replyToId");

-- ============================================================
-- Tambahkan conversation untuk semua RAB yang sudah ada
-- ============================================================
INSERT INTO "Conversation" ("id", "rabId", "title", "status", "createdAt", "updatedAt")
SELECT
    gen_random_uuid()::text,
    "id",
    COALESCE("title", ''),
    'ACTIVE',
    NOW(),
    NOW()
FROM "Rab"
WHERE NOT EXISTS (
    SELECT 1 FROM "Conversation" WHERE "Conversation"."rabId" = "Rab"."id"
);
