-- Menambah kolom `label` pada tabel `SocialAccount`.
--
-- Catatan internal admin sebelumnya tidak punya kolom sendiri, sehingga service
-- menulisnya ke `statusMessage` (kolom keterangan status sesi). Akibatnya catatan
-- menimpa pesan status dan hilang saat akun diedit. Sekarang kedua data
-- dipisahkan.
--
-- Idempoten: bila kolom sudah ada, statement diabaikan.

ALTER TABLE "SocialAccount" ADD COLUMN IF NOT EXISTS "label" TEXT;
