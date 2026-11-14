-- Migration: jadwal scraping otomatis untuk referensi harga.
--
-- Dua tabel baru:
-- 1. `ScrapeSchedule` — konfigurasi scraping terjadwal (sumber, item, daerah,
--    ekspresi cron). Menyimpan status eksekusi terakhir supaya UI bisa
--    menampilkan kesehatan jadwal tanpa perlu menjalankan apa pun.
-- 2. `ScrapeRun` — log tiap eksekusi jadwal (berhasil/gagal, harga, pesan
--    error). Tanpa log ini, user tidak bisa melihat alasan sebuah jadwal gagal.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- CreateTable
CREATE TABLE IF NOT EXISTS "ScrapeSchedule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sourceKey" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "itemCode" TEXT,
    "regionId" TEXT NOT NULL,
    "url" TEXT,
    "cronExpression" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastMessage" TEXT,
    "lastPrice" DECIMAL(15,2),
    "nextRunAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScrapeSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ScrapeRun" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT,
    "status" TEXT NOT NULL,
    "price" DECIMAL(15,2),
    "unit" TEXT,
    "sourceUrl" TEXT,
    "message" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ScrapeRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScrapeSchedule_isActive_idx" ON "ScrapeSchedule"("isActive");
CREATE INDEX IF NOT EXISTS "ScrapeSchedule_regionId_idx" ON "ScrapeSchedule"("regionId");
CREATE INDEX IF NOT EXISTS "ScrapeSchedule_nextRunAt_idx" ON "ScrapeSchedule"("nextRunAt");
CREATE INDEX IF NOT EXISTS "ScrapeRun_scheduleId_idx" ON "ScrapeRun"("scheduleId");
CREATE INDEX IF NOT EXISTS "ScrapeRun_startedAt_idx" ON "ScrapeRun"("startedAt");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "ScrapeSchedule"
        ADD CONSTRAINT "ScrapeSchedule_regionId_fkey"
        FOREIGN KEY ("regionId") REFERENCES "Region"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "ScrapeRun"
        ADD CONSTRAINT "ScrapeRun_scheduleId_fkey"
        FOREIGN KEY ("scheduleId") REFERENCES "ScrapeSchedule"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
