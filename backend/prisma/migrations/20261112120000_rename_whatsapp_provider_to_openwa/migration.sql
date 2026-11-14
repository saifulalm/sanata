-- Ganti nama enum provider WhatsApp.
--
-- Generasi lama menjalankan socket Baileys di dalam proses backend. Sekarang
-- WhatsApp ditangani gateway OpenWA (self-hosted, REST API + webhook), jadi
-- nama enumnya harus ikut berubah supaya tidak ada lagi jalur WhatsApp lama
-- yang tersisa di data.
--
-- `ALTER TYPE ... RENAME VALUE` dipakai karena Prisma tidak punya operasi
-- rename nilai enum — dan rename (bukan drop+create) menjaga baris data yang
-- sudah ada tetap terhubung ke provider yang sama.
ALTER TYPE "BroadcastProvider" RENAME VALUE 'WHATSAPP_BAILEYS' TO 'WHATSAPP_OPENWA';

-- Komentar enum tidak disimpan di database, jadi tidak ada perubahan lain.
