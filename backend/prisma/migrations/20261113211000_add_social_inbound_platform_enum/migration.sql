-- Menambah kanal TELEGRAM pada tabel event inbound.
--
-- `SocialPlatform` hanya punya INSTAGRAM/THREADS/FACEBOOK karena itu untuk
-- akun media sosial yang punya profil & postingan. Event inbound juga bisa
-- datang dari bot Telegram, jadi butuh enum sendiri.
--
-- Catatan urutan: CREATE TYPE harus DULU sebelum kolom yang memakainya
-- diubah, kalau tidak PostgreSQL gagal dengan
-- "type SocialInboundPlatform does not exist".

-- CreateEnum
CREATE TYPE "SocialInboundPlatform" AS ENUM ('INSTAGRAM', 'THREADS', 'FACEBOOK', 'TELEGRAM');

-- AlterTable
ALTER TABLE "SocialInboundEvent"
ALTER COLUMN "platform" TYPE "SocialInboundPlatform" USING "platform"::text::"SocialInboundPlatform";
