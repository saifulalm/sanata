-- Enum penyedia kredensial API.
CREATE TYPE "ApiCredentialProvider" AS ENUM ('AI', 'WHATSAPP_GATEWAY', 'EMAIL', 'OTHER');

-- Tabel kredensial API terenkripsi.
-- Dipisah dari SiteSetting karena nilai SiteSetting ikut terkirim ke endpoint publik.
CREATE TABLE "ApiCredential" (
    "id" TEXT NOT NULL,
    "provider" "ApiCredentialProvider" NOT NULL,
    "label" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "baseUrl" TEXT,
    "model" TEXT,
    "notes" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiCredential_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ApiCredential_provider_idx" ON "ApiCredential"("provider");
CREATE INDEX "ApiCredential_isEnabled_idx" ON "ApiCredential"("isEnabled");
