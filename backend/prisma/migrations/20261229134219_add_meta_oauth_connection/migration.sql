/*
  Meta OAuth — pelengkapan tabel SocialOauthState.

  Menambah tiga kolom yang dibutuhkan alur "pilih Halaman":

    - connectionId  → koneksi pengirim tujuan, supaya token bisa ditempel
                      otomatis kalau login dimulai dari satu koneksi dan
                      hanya ada satu Halaman;
    - payload       → hasil OAuth (token + daftar halaman). Disimpan di
                      database, BUKAN di URL browser, supaya token tak bocor
                      lewat history, referer, atau log akses;
    - attachedAt    → penanda hasil OAuth yang sudah dipakai, supaya satu
                      hasil login tak bisa dipakai untuk beberapa koneksi.

  `ADD COLUMN IF NOT EXISTS` dipakai supaya migrasi ini aman dijalankan
  ulang di database yang kolomnya sudah terpasang (mis. setelah recovery
  manual).
*/

-- AlterTable
ALTER TABLE "SocialOauthState" ADD COLUMN IF NOT EXISTS "attachedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "connectionId" TEXT,
ADD COLUMN IF NOT EXISTS "payload" JSONB;
