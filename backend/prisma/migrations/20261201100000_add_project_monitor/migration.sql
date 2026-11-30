-- Migration: pantauan proyek konstruksi (ProjectWatch + ProjectSignal).
--
-- LATAR BELAKANG
-- Modul Social Radar menyimpan "tren viral", bukan "orang yang sedang
-- membangun". Kebutuhan admin berbeda: siapa yang sedang punya proyek
-- rumah, di mana, dan apa perannya (pemilik/kontraktor/material).
--
-- Tabel ini menyimpan DUA hal yang dipisah:
--   - project_watches  : konfigurasi pantauan (kata kunci + akun IG).
--   - project_signals  : bukti per orang yang terdeteksi.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Tabel project_watches
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "project_watches" (
    "id"                TEXT NOT NULL,
    "name"              TEXT NOT NULL,
    "keyword"           TEXT NOT NULL,
    "tags"              JSONB NOT NULL DEFAULT '[]',
    "instagramHandles"  JSONB NOT NULL DEFAULT '[]',
    "isActive"          BOOLEAN NOT NULL DEFAULT true,
    "cronExpression"    TEXT NOT NULL DEFAULT '17 6 * * *',
    "timezone"          TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "lastRunAt"         TIMESTAMP(3),
    "lastStatus"        TEXT,
    "lastMessage"       TEXT,
    "lastSignalCount"   INTEGER,
    "nextRunAt"         TIMESTAMP(3),
    "createdById"       TEXT,
    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_watches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "project_watches_isActive_nextRunAt_idx" ON "project_watches"("isActive", "nextRunAt");

-- ------------------------------------------------------------------
-- 2) Tabel project_signals
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "project_signals" (
    "id"              TEXT NOT NULL,
    "watchId"         TEXT,
    "platform"        TEXT NOT NULL,
    "username"        TEXT NOT NULL,
    "displayName"     TEXT,
    "profileUrl"      TEXT,
    "evidenceText"    TEXT NOT NULL,
    "evidenceChannel" TEXT NOT NULL,
    "evidenceUrl"     TEXT,
    "publishedAt"     TIMESTAMP(3),
    "role"            TEXT NOT NULL,
    "intentScore"     INTEGER NOT NULL DEFAULT 0,
    "intentLabel"     TEXT NOT NULL DEFAULT 'GENERAL_DISCUSSION',
    "locationText"    TEXT,
    "whatsapp"        TEXT,
    "email"           TEXT,
    "notes"           TEXT,
    "leadProfileId"   TEXT,
    "lastSeenAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_signals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_signals_platform_username_evidenceUrl_key"
    ON "project_signals"("platform", "username", "evidenceUrl");
CREATE INDEX IF NOT EXISTS "project_signals_platform_intentScore_idx" ON "project_signals"("platform", "intentScore");
CREATE INDEX IF NOT EXISTS "project_signals_watchId_idx" ON "project_signals"("watchId");
CREATE INDEX IF NOT EXISTS "project_signals_leadProfileId_idx" ON "project_signals"("leadProfileId");

-- ------------------------------------------------------------------
-- 3) FK project_signals -> project_watches (SetNull)
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "project_signals"
        ADD CONSTRAINT "project_signals_watchId_fkey"
        FOREIGN KEY ("watchId") REFERENCES "project_watches"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------
-- 4) Kolom baru pada scraped_lead_profiles
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "roleLabel" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "projectSignalId" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "watchId" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "locationText" TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "scraped_lead_profiles" ADD COLUMN "lastSignalSeenAt" TIMESTAMP(3);
EXCEPTION WHEN duplicate_column THEN null;
END $$;
