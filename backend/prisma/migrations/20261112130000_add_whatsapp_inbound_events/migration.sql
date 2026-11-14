-- Log event inbound dari gateway WhatsApp OpenWA.
--
-- Webhook OpenWA mengirim ulang event yang sama saat gagal (retry) maupun saat
-- proses diedatakan di tengah jalan. Karena itu `idempotencyKey` disimpan
-- sebagai UNIQUE: baris yang sama tidak boleh masuk dua kali.
--
-- Tabel ini juga jadi jejak audit — admin bisa melihat pesan masuk terakhir
-- beserta status sesi gateway tanpa membuka dashboard OpenWA.
CREATE TABLE "WhatsAppInboundEvent" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "chatId" TEXT,
    "senderId" TEXT,
    "senderName" TEXT,
    "body" TEXT,
    "messageType" TEXT,
    "isGroup" BOOLEAN NOT NULL DEFAULT false,
    "rawPayload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppInboundEvent_pkey" PRIMARY KEY ("id")
);

-- Idempotensi: satu event OpenWA hanya boleh tercatat sekali.
CREATE UNIQUE INDEX "WhatsAppInboundEvent_idempotencyKey_key"
    ON "WhatsAppInboundEvent"("idempotencyKey");

-- Pencarian event terakhir per sesi.
CREATE INDEX "WhatsAppInboundEvent_sessionId_createdAt_idx"
    ON "WhatsAppInboundEvent"("sessionId", "createdAt");

-- Pencarian pesan masuk per pengirim (untuk pemetaan ke kontak/klien).
CREATE INDEX "WhatsAppInboundEvent_senderId_idx"
    ON "WhatsAppInboundEvent"("senderId");
