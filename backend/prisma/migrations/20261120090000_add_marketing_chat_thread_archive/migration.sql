-- Arsipkan percakapan WhatsApp (soft delete).
--
-- MASALAH
-- ------
-- Admin menghapus percakapan dari panel, tapi baris thread tetap tampil.
-- Penyebabnya dua lapis:
--   1. tidak ada endpoint hapus thread sama sekali — `DELETE
--      /admin/marketing/chat/threads/:id` balas 404;
--   2. kontak yang dihapus dari menu Kontak hanya di-nonaktifkan
--      (status = INACTIVE), sedangkan daftar percakapan tidak memfilter
--      status kontak — jadi thread tetap tampil.
--
-- SOLUSI
-- ------
-- Thread diberi penanda `archivedAt`. Penghapusan bersifat soft delete:
-- baris dan riwayatnya tetap ada di database (bisa dipulihkan atau
-- ditelusuri), tapi thread disembunyikan dari daftar panel, ringkasan
-- chat, dan lencana sidebar.
--
-- Kolom ini dipakai bersama oleh dua pemicu arsip:
--   1. admin menghapus thread secara langsung dari panel percakapan;
--   2. admin menonaktifkan kontak pada menu Kontak Marketing.

ALTER TABLE "MarketingChatThread"
  ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);

-- Pencarian thread aktif — dipakai daftar panel dan ringkasan chat.
CREATE INDEX IF NOT EXISTS "MarketingChatThread_archivedAt_idx"
    ON "MarketingChatThread" ("archivedAt");
