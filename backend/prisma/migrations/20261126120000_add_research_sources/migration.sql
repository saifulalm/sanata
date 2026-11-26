-- Migration: sumber terkonfigurasi untuk riset topik konstruksi.
--
-- LATAR BELAKANG
-- Modul Riset Topik yang ada hanya bisa mencari lewat tiga sumber keyword
-- (Instagram, Threads, Google News). Untuk Construction Sanata dibutuhkan
-- sumber yang benar-benar berisi post Constructor dan bangunan:
-- channel Telegram, channel YouTube, tag Mastodon, feed RSS situs
-- konstruksi, dan Bing News RSS.
--
-- Tabel ini menyimpan KONFIGURASI sumber (bukan hasil riset), sehingga
-- admin bisa menambah channel/feed tanpa deploy kode baru.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Enum
-- ------------------------------------------------------------------

DO $$ BEGIN
    CREATE TYPE "ResearchSourceKind" AS ENUM (
        'TELEGRAM_CHANNEL',
        'RSS_FEED',
        'YOUTUBE_CHANNEL',
        'MASTODON_TAG',
        'BING_NEWS'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "ResearchSourceStatus" AS ENUM (
        'OK',
        'GAGAL_SUNYI',
        'DIBLOKIR_ROBOTS',
        'TIDAK_DITEMUKAN',
        'ERROR'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ------------------------------------------------------------------
-- 2) Tabel sumber
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "ResearchSource" (
    "id" TEXT NOT NULL,
    "kind" "ResearchSourceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastItemCount" INTEGER,
    "lastMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ResearchSource_kind_identifier_key"
    ON "ResearchSource"("kind", "identifier");

CREATE INDEX IF NOT EXISTS "ResearchSource_kind_isEnabled_idx"
    ON "ResearchSource"("kind", "isEnabled");
