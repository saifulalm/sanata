-- Percakapan WhatsApp untuk modul Marketing + perbaikan field kontak.
--
-- CATATAN URUTAN: semua CREATE TYPE harus dieksekusi SEBELUM CREATE TABLE
-- yang memakainya. Kalau dibalik, PostgreSQL gagal dengan
-- `ERROR: type "X" does not exist`.
--
-- Kolom `notes` (TEXT) sengaja memakai tipe TEXT, bukan VARCHAR — catatan
-- kontak bisa panjang dan Prisma menandainya dengan `@db.Text`.

-- ============================================================================
-- KOLOM BARU PADA MarketingContact
-- ============================================================================

-- Field ini sudah diterima validator API (`company`, `position`, `notes`)
-- tetapi tidak pernah punya kolom di database, jadi nilainya selalu hilang
-- begitu disimpan. Sekarang disimpan sungguhan.
ALTER TABLE "MarketingContact" ADD COLUMN IF NOT EXISTS "companyName" TEXT;
ALTER TABLE "MarketingContact" ADD COLUMN IF NOT EXISTS "position" TEXT;
ALTER TABLE "MarketingContact" ADD COLUMN IF NOT EXISTS "notes" TEXT;

-- Penanda aktivitas chat: dipakai untuk mengurutkan thread dan menampilkan
-- lencana pesan belum dibaca di panel admin.
ALTER TABLE "MarketingContact" ADD COLUMN IF NOT EXISTS "lastChatAt" TIMESTAMP(3);
ALTER TABLE "MarketingContact" ADD COLUMN IF NOT EXISTS "unreadChatCount" INTEGER NOT NULL DEFAULT 0;

-- ============================================================================
-- TABEL PERCAKAPAN
-- ============================================================================

-- Satu thread per (kontak + kanal). Nomor disimpan terpisah dari kontak
-- supaya percakapan tetap berjalan untuk kontak yang hanya punya nomor dan
-- supaya perubahan nomor pada kontak tidak merusak riwayat percakapan.
CREATE TABLE IF NOT EXISTS "MarketingChatThread" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "channel" "MarketingCampaignType" NOT NULL,
    "phone" TEXT NOT NULL,
    "lastMessagePreview" TEXT,
    "lastMessageAt" TIMESTAMP(3),
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingChatThread_pkey" PRIMARY KEY ("id")
);

-- Satu thread WhatsApp per kontak. Without ini, satu kontak bisa punya
-- beberapa thread dan pesan masuk jadi ambigu.
CREATE UNIQUE INDEX IF NOT EXISTS "MarketingChatThread_contactId_channel_key"
    ON "MarketingChatThread" ("contactId", "channel");

-- Pencarian thread berdasarkan nomor (untuk pemetaan pesan masuk OpenWA).
CREATE INDEX IF NOT EXISTS "MarketingChatThread_phone_idx"
    ON "MarketingChatThread" ("phone");

-- Mengurutkan daftar thread: yang terakhir aktif di atas.
CREATE INDEX IF NOT EXISTS "MarketingChatThread_lastMessageAt_idx"
    ON "MarketingChatThread" ("lastMessageAt");

-- Satu pesan dalam percakapan.
CREATE TABLE IF NOT EXISTS "MarketingChatMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "messageType" TEXT NOT NULL DEFAULT 'text',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingChatMessage_pkey" PRIMARY KEY ("id")
);

-- Riwayat pesan dibaca per thread, diurutkan waktu.
CREATE INDEX IF NOT EXISTS "MarketingChatMessage_threadId_createdAt_idx"
    ON "MarketingChatMessage" ("threadId", "createdAt");

-- Pesan yang gagal dikirim bisa dicari ulang untuk dikirim ulang manual.
CREATE INDEX IF NOT EXISTS "MarketingChatMessage_status_idx"
    ON "MarketingChatMessage" ("status");

-- Relasi thread → kontak. Cascade: kontak dihapus, percakapan ikut hilang.
ALTER TABLE "MarketingChatThread"
    ADD CONSTRAINT "MarketingChatThread_contactId_fkey"
    FOREIGN KEY ("contactId") REFERENCES "MarketingContact" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Relasi pesan → thread.
ALTER TABLE "MarketingChatMessage"
    ADD CONSTRAINT "MarketingChatMessage_threadId_fkey"
    FOREIGN KEY ("threadId") REFERENCES "MarketingChatThread" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- INDEX PENDUKUNG
-- ============================================================================

-- Mengurutkan kontak berdasarkan aktivitas chat terakhir.
CREATE INDEX IF NOT EXISTS "MarketingContact_lastChatAt_idx"
    ON "MarketingContact" ("lastChatAt");
