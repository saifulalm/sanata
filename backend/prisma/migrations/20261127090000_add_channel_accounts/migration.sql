-- Migration: registry akun terpadu (ChannelAccount).
--
-- LATAR BELAKANG
-- Satu akun kanal bisa tercatat di beberapa tabel legacy: `SocialAccount`
-- (akun publish), `SocialAutomationAccount` (akun scraping), dan
-- `BroadcastChannelConnection` (akun pengiriman). Admin tak punya satu
-- tempat untuk melihat "akun ini sehat atau tidak" — kondisi seperti
-- "publish sehat tapi cookie scraping expired" tak pernah terlihat.
--
-- Registry ini ADDITIVE: tabel lama utuh, datanya tak dipindah, dan
-- pembatalan cukup dengan urutan berikut (FK harus dilepas lebih dulu
-- sebelum tabel induknya di-drop, kalau tidak PostgreSQL menolak):
--   ALTER TABLE "BroadcastChannelConnection"
--     DROP CONSTRAINT IF EXISTS "BroadcastChannelConnection_channelAccountId_fkey";
--   DROP TABLE IF EXISTS "channel_accounts";
--   DROP TYPE IF EXISTS "ChannelPlatform";
--   DROP TYPE IF EXISTS "ChannelAccountStatus";
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    CREATE TYPE "ChannelPlatform" AS ENUM (
        'INSTAGRAM',
        'THREADS',
        'FACEBOOK',
        'WHATSAPP',
        'TELEGRAM',
        'EMAIL'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "ChannelAccountStatus" AS ENUM (
        'ACTIVE',
        'DEGRADED',
        'DISCONNECTED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "channel_accounts" (
    "id" TEXT NOT NULL,
    "platform" "ChannelPlatform" NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT,
    "label" TEXT,
    "status" "ChannelAccountStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "socialAccountId" TEXT,
    "automationAccountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "channel_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_platform_username_key"
    ON "channel_accounts"("platform", "username");
CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_socialAccountId_key"
    ON "channel_accounts"("socialAccountId");
CREATE UNIQUE INDEX IF NOT EXISTS "channel_accounts_automationAccountId_key"
    ON "channel_accounts"("automationAccountId");
CREATE INDEX IF NOT EXISTS "channel_accounts_platform_status_idx"
    ON "channel_accounts"("platform", "status");

-- FK ke tabel legacy: nullable + ON DELETE SET NULL supaya menghapus baris
-- legacy tak menghapus registry, dan sebaliknya.
DO $$ BEGIN
    ALTER TABLE "channel_accounts"
        ADD CONSTRAINT "channel_accounts_socialAccountId_fkey"
        FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "channel_accounts"
        ADD CONSTRAINT "channel_accounts_automationAccountId_fkey"
        FOREIGN KEY ("automationAccountId") REFERENCES "social_automation_accounts"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Kolom FK sisi-many pada koneksi broadcast: satu akun registry bisa dipakai
-- di beberapa koneksi, jadi kolomnya nullable tanpa UNIQUE.
ALTER TABLE "BroadcastChannelConnection"
    ADD COLUMN IF NOT EXISTS "channelAccountId" TEXT;

DO $$ BEGIN
    ALTER TABLE "BroadcastChannelConnection"
        ADD CONSTRAINT "BroadcastChannelConnection_channelAccountId_fkey"
        FOREIGN KEY ("channelAccountId") REFERENCES "channel_accounts"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- `CREATE INDEX IF NOT EXISTS` dipakai (bukan blok DO $$ EXCEPTION) karena
-- duplikasi index raise SQLSTATE 42P07 (duplicate_table), bukan duplicate_object.
CREATE INDEX IF NOT EXISTS "BroadcastChannelConnection_channelAccountId_idx"
    ON "BroadcastChannelConnection"("channelAccountId");
