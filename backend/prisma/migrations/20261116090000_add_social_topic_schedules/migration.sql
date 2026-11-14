-- Migration: jadwal scraping topik media sosial otomatis.
--
-- LATAR BELAKANG
-- Modul "Riset Topik" (`/admin/social-topics`) hanya bisa mencari topik
-- secara manual. Admin harus menekan tombol "Cari Topik" setiap kali ingin
-- memantauConstruction di media sosial. Jadwal scraping harga (`ScrapeSchedule`)
-- sudah menyelesaikan masalah serupa untuk harga daerah — fitur ini
-- menerapkan pola yang sama pada topik.
--
-- YANG DIBUAT
-- 1. `SocialTopicSchedule` — konfigurasi jadwal (kata kunci, sumber riset,
--    ekspresi cron, zona waktu). Menyimpan status eksekusi terakhir supaya UI
--    bisa menampilkan kesehatan jadwal tanpa menjalankan apa pun.
-- 2. `SocialTopicScheduleRun` — log tiap eksekusi (berhasil/gagal, jumlah
--    topik, pesan error). Tanpa log ini, user tak bisa melihat alasan sebuah
--    jadwal gagal.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Tabel jadwal
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "SocialTopicSchedule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "keyword" TEXT NOT NULL,
    "sources" JSONB NOT NULL,
    "limitPerSource" INTEGER NOT NULL DEFAULT 10,
    "cronExpression" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "saveTopics" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastMessage" TEXT,
    "lastTopicCount" INTEGER,
    "nextRunAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialTopicSchedule_pkey" PRIMARY KEY ("id")
);

-- ------------------------------------------------------------------
-- 2) Tabel log eksekusi
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "SocialTopicScheduleRun" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT,
    "status" TEXT NOT NULL,
    "topicCount" INTEGER,
    "savedCount" INTEGER,
    "message" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SocialTopicScheduleRun_pkey" PRIMARY KEY ("id")
);

-- ------------------------------------------------------------------
-- 3) Index
-- ------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS "SocialTopicSchedule_isActive_idx" ON "SocialTopicSchedule"("isActive");
CREATE INDEX IF NOT EXISTS "SocialTopicSchedule_nextRunAt_idx" ON "SocialTopicSchedule"("nextRunAt");
CREATE INDEX IF NOT EXISTS "SocialTopicSchedule_keyword_idx" ON "SocialTopicSchedule"("keyword");

CREATE INDEX IF NOT EXISTS "SocialTopicScheduleRun_scheduleId_idx" ON "SocialTopicScheduleRun"("scheduleId");
CREATE INDEX IF NOT EXISTS "SocialTopicScheduleRun_startedAt_idx" ON "SocialTopicScheduleRun"("startedAt");

-- ------------------------------------------------------------------
-- 4) Foreign key
--
-- ON DELETE SET NULL supaya riwayat eksekusi tetap ada walau jadwalnya sudah
-- dihapus — admin tetap bisa melihat "kenapa topik tak pernah berubah"
-- lewat log.
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "SocialTopicScheduleRun"
        ADD CONSTRAINT "SocialTopicScheduleRun_scheduleId_fkey"
        FOREIGN KEY ("scheduleId") REFERENCES "SocialTopicSchedule"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
