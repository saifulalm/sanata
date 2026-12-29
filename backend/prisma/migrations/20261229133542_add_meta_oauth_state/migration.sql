/*
  Meta OAuth (Facebook Login) — tabel state sekali-pakai.

  CATATAN PENTING — kenapa migrasi ini cleaned-up, bukan hasil `migrate dev`
  mentah:

  `prisma migrate dev` membandingkan DB dev dengan riwayat migrasi, lalu
  menulis SELURUH perbedaan yang ditemukan — termasuk drift historis yang
  sama sekali tak ada hubungannya dengan tabel ini. Pada saat file aslinya
  dibuat, drift itu menghasilkan:

    - DROP INDEX untuk dua index yang tak pernah ada di DB ini maupun di DB
      produksi (`scraped_lead_profiles_sourcePostId_idx` dan
      `social_automation_accounts_socialAccountId_idx`) sehingga produksi gagal dengan
      `ERROR: index ... does not exist` (SQLSTATE 42704);
    - ALTER COLUMN "updatedAt" DROP DEFAULT untuk sebelas tabel;
    - RENAME CONSTRAINT untuk tiga foreign key yang sudah bernama
      lowercase.

  Semua itu bukan bagian dari fitur ini. Kalau dibiarkan, migrasi ini
  menjadi bom waktu:ia hanya berhasil di mesin yang kebetulan punya drift
  yang sama.

  Isi file ini sekarang HANYA perubahan yang benar-benar dibutuhkan fitur
  Meta OAuth, dan setiap statement ditulis idempotent (`IF NOT EXISTS` /
  `IF EXISTS`) supaya aman dijalankan ulang di database yang sebagian
  terpasang.

  Kolom `attachedAt`, `connectionId`, dan `payload` ditambahkan di migrasi
  berikutnya (`20261229134219_add_meta_oauth_connection`).
*/

-- CreateTable
CREATE TABLE IF NOT EXISTS "SocialOauthState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "SocialOauthState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SocialOauthState_provider_createdAt_idx" ON "SocialOauthState"("provider", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SocialOauthState_userId_idx" ON "SocialOauthState"("userId");
