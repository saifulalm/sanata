-- Menyelaraskan modul Marketing dengan kanal media sosial yang sudah ada.
--
-- 1. Enum kanal kampanye ditambah supaya Marketing bisa memakai koneksi yang
--    sama dengan modul Broadcast: Facebook (Messenger), Telegram, Threads.
-- 2. Status kampanye ditambah PARTIAL & FAILED — keduanya sudah dipakai UI
--    ("Sebagian" / "Gagal") tapi belum ada di enum, sehingga filter status
--    tersebut berakhir dengan error Prisma.
-- 3. `MarketingCampaign.connectionId` — admin bisa memilih akun pengirim
--    tertentu (mis. akun Instagram Sanata) untuk satu kampanye.
-- 4. `Offer.type`, `Offer.ctaText`, `Offer.ctaUrl` — jenis promo, label dan
--    tujuan tombol ajakan bertindak sempat ada di validator/UI tapi tidak pernah
--    disimpan, sehingga data hilang diam-diam.
-- 5. `MarketingContact.threadsHandle` & `facebookPageScopedId` — handle kanal
--    Threads/Messenger supaya kontak bisa dijangkau lewat kanal tersebut.

-- ============== Enum kanal & status kampanye ==============

ALTER TYPE "MarketingCampaignType" ADD VALUE IF NOT EXISTS 'FACEBOOK';
ALTER TYPE "MarketingCampaignType" ADD VALUE IF NOT EXISTS 'TELEGRAM';
ALTER TYPE "MarketingCampaignType" ADD VALUE IF NOT EXISTS 'THREADS';

ALTER TYPE "MarketingCampaignStatus" ADD VALUE IF NOT EXISTS 'PARTIAL';
ALTER TYPE "MarketingCampaignStatus" ADD VALUE IF NOT EXISTS 'FAILED';

-- ============== Enum jenis penawaran ==============

CREATE TYPE "OfferType" AS ENUM ('DISCOUNT', 'PROMO', 'BUNDLE', 'FREE_TRIAL', 'SPECIAL_PRICE');

-- ============== Koneksi akun pengirim pada kampanye ==============

ALTER TABLE "MarketingCampaign" ADD COLUMN "connectionId" TEXT;

CREATE INDEX "MarketingCampaign_connectionId_idx" ON "MarketingCampaign"("connectionId");

ALTER TABLE "MarketingCampaign"
  ADD CONSTRAINT "MarketingCampaign_connectionId_fkey"
  FOREIGN KEY ("connectionId") REFERENCES "BroadcastChannelConnection"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ============== Penawaran: jenis, tombol ajakan bertindak ==============

ALTER TABLE "Offer" ADD COLUMN "type" "OfferType" NOT NULL DEFAULT 'DISCOUNT';
ALTER TABLE "Offer" ADD COLUMN "ctaText" TEXT;
ALTER TABLE "Offer" ADD COLUMN "ctaUrl" TEXT;

CREATE INDEX "Offer_type_idx" ON "Offer"("type");

-- ============== Kontak: handle kanal media sosial tambahan ==============

ALTER TABLE "MarketingContact" ADD COLUMN "threadsHandle" TEXT;
ALTER TABLE "MarketingContact" ADD COLUMN "facebookPageScopedId" TEXT;
