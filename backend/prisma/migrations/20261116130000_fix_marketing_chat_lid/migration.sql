-- Perbaikan percakapan WhatsApp: dukungan identitas LID.
--
-- MASALAH
-- ------
-- WhatsApp modern tidak lagi mengirim nomor telepon sebagai identitas
-- pengirim. Pesan masuk datang dengan JID privacy id (LID), misalnya
-- `230528410251287@lid`. Backend lama memangkas "@lid" lalu menganggap
-- digitnya sebagai nomor telepon, sehingga:
--   1. nomor palsu (230528410251287) tidak cocok dengan kontak mana pun,
--   2. pesan masuk DIBUANG diam-diam — tidak ada thread, tidak ada
--      notifikasi yang menunjuk ke panel chat,
--   3. admin hanya melihat data demo hasil seed.
--
-- SOLUSI
-- ------
-- Thread kini menyimpan `waChatId` — alamat chat WhatsApp yang sebenarnya.
-- Ini target yang dipakai gateway saat mengirim balasan, dan tetap valid
-- walau nomor telepon tidak diketahui atau berubah.
--
-- Kolom `phone` dijadikan nullable karena LID belum tentu bisa dipetakan
-- ke nomor (pemetaan tergantung contacts store gateway yang bisa kosong).

-- Alamat chat WhatsApp (JID) — `<nomor>@c.us` atau `<lid>@lid`.
ALTER TABLE "MarketingChatThread"
  ADD COLUMN IF NOT EXISTS "waChatId" TEXT;

-- Nomor telepon menjadi nullable: thread dengan identitas LID murni tidak
-- punya nomor telepon yang bisa dipercaya.
ALTER TABLE "MarketingChatThread"
  ALTER COLUMN "phone" DROP NOT NULL;

-- Pencarian thread berdasarkan chat JID (untuk pemetaan pesan masuk).
CREATE INDEX IF NOT EXISTS "MarketingChatThread_waChatId_idx"
    ON "MarketingChatThread" ("waChatId");

-- Backfill: thread lama belum punya chat JID. Isi dengan nomor yang sudah
-- ada supaya data lama tetap punya target kirim yang valid.
UPDATE "MarketingChatThread"
SET "waChatId" = "phone" || '@c.us'
WHERE "waChatId" IS NULL AND "phone" IS NOT NULL AND "phone" <> '';

-- Backfill juga untuk thread yang belum punya nomor sama sekali — pakai
-- JID dari kolom thread (sudah ada di data lama).
UPDATE "MarketingChatThread"
SET "waChatId" = "phone"
WHERE "waChatId" IS NULL AND "phone" IS NOT NULL;

-- Id pesan eksternal dari gateway, dipakai untuk mencegah duplikasi pesan
-- inbound ketika webhook dikirim ulang dengan isi identik tapi kunci
-- idempotensi berbeda.
ALTER TABLE "MarketingChatMessage"
  ADD COLUMN IF NOT EXISTS "waMessageId" TEXT;

-- Satu pesan gateway = satu baris. Index unik parsial (hanya untuk nilai
-- non-null) supaya pesan yang sama tidak pernah masuk dua kali.
CREATE UNIQUE INDEX IF NOT EXISTS "MarketingChatMessage_waMessageId_key"
    ON "MarketingChatMessage" ("waMessageId")
    WHERE "waMessageId" IS NOT NULL;
