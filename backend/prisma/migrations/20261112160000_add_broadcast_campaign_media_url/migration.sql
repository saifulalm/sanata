-- Menambah kolom `mediaUrl` pada tabel `BroadcastCampaign`.
--
-- Kanal Instagram opensource (`instagram-private-api`) hanya bisa memublikasikan
-- foto —ibbUKARNYA tidak bisa mengirim teks kosong. VolumeCampaign pun butuh
-- media supaya admin bisa melampirkan gambar pada kampanye WhatsApp/Threads.
--
-- Kolom ini nullable: kampanye kanal teks (email, Telegram, Facebook) tetap
-- boleh dibuat tanpa media.
--
-- Idempoten: bila kolom sudah ada, statement diabaikan.

ALTER TABLE "BroadcastCampaign" ADD COLUMN IF NOT EXISTS "mediaUrl" TEXT;
