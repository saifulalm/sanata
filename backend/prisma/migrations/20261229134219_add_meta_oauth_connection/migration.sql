-- AlterTable
ALTER TABLE "SocialOauthState" ADD COLUMN     "attachedAt" TIMESTAMP(3),
ADD COLUMN     "connectionId" TEXT,
ADD COLUMN     "payload" JSONB;
