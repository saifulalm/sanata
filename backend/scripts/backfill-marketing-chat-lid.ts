/**
 * Pemulihan pesan WhatsApp yang sebelumnya hilang.
 *
 * MASALAH
 * -------
 * Pesan inbound dengan identitas LID (`<lid>@lid`) pernah DIBUANG diam-diam
 * oleh modul chat lama: digit LID dianggap nomor telepon, tidak cocok dengan
 * kontak mana pun, lalu pesannya tidak pernah masuk thread. Jejak payload
 * aslinya masih ada di tabel `WhatsAppInboundEvent`, jadi pesannya masih
 * bisa dipulihkan.
 *
 * CARA KERJA
 * ---------
 * Event `message.received` yang payload-nya valid diproses ulang lewat
 * `recordInboundMessage()` — jalur yang sama dengan webhook — sehingga
 * thread, kontak, dan pesan dibuat persis seperti bila webhook-nya
 * diterima sejak awal.
 *
 * KEAMANAN
 * ---------
 * - Hanya event `message.received` yang diproses ulang.
 * - Hanya event yang pengirimnya LID (`@lid`) yang diproses. Versi lama
 *   memproses SEMUA event `message.received` — termasuk pesan non-LID yang
 *   normalnya sudah diproses webhook, sehingga pesan lama diproses ulang
 *   dan `unreadCount` naik palsu.
 * - Event yang sudah punya pesan di database dilewati (dicek lewat
 *   `waMessageId` yang unik). Bila payload tidak punya `data.id`, sidik
 *   jari payload dihitung sendiri dan dipakai sebagai `waMessageId` —
 *   tanpa ini skrip membuat pesan kembar setiap kali dijalankan.
 * - Event yang bermasalah (bukan JSON, tanpa pengirim) dilewati dengan
 *   pesan log, bukan membuat skrip gagal.
 *
 * Jalankan: `npx tsx scripts/backfill-marketing-chat-lid.ts`
 */

import { createHash } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { logger } from "../src/lib/logger";

interface RawInboundData {
  id?: string;
  from?: string;
  chatId?: string;
  body?: string;
  type?: string;
  pushName?: string;
  contact?: { name?: string | null; pushName?: string | null } | null;
  isGroup?: boolean;
  isLidSender?: boolean;
}

/** Ambil nama pengirim dari payload mentah. */
function senderNameOf(data: RawInboundData): string | null {
  const candidates = [data.contact?.pushName, data.contact?.name, data.pushName];
  for (const candidate of candidates) {
    const value = typeof candidate === "string" ? candidate.trim() : "";
    if (value) return value;
  }
  return null;
}

/**
 * Sidik jari payload untuk event yang tidak punya `data.id`.
 *
 * Event lama dari gateway kadang tidak menyertakan id pesan native. Tanpa
 * sidik jari, pesan tidak punya `waMessageId` sehingga pengecekan
 * duplikat gagal dan skrip membuat pesan kembar tiap kali dijalankan.
 * Hash payload membuat id yang stabil untuk payload yang sama.
 */
function payloadFingerprint(raw: unknown): string {
  return `backfill-${createHash("sha256")
    .update(JSON.stringify(raw ?? null))
    .digest("hex")
    .slice(0, 32)}`;
}

async function main() {
  const events = await prisma.whatsAppInboundEvent.findMany({
    where: { event: "message.received" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      sessionId: true,
      senderId: true,
      body: true,
      rawPayload: true,
      status: true,
      createdAt: true,
    },
  });

  console.log(`Event message.received ditemukan: ${events.length}`);

  let restored = 0;
  let skipped = 0;
  let failed = 0;

  // Import dinamis supaya modul tidak membuat siklus import saat dimuat.
  const { recordInboundMessage } = await import("@/services/marketingChat.service");

  for (const event of events) {
    const raw = event.rawPayload as { data?: RawInboundData } | null;
    const data = raw?.data;

    if (!data || typeof data !== "object") {
      skipped += 1;
      continue;
    }

    // Pesan grup bukan percakapan 1-1 marketing.
    if (data.isGroup) {
      skipped += 1;
      continue;
    }

    const chatId = data.chatId ?? data.from ?? null;
    if (!chatId) {
      skipped += 1;
      continue;
    }

    // Hanya proses event yang pengirimnya LID. Event non-LID (chat `@c.us`)
    // sudah diproses webhook saat itu, sehingga memprosesnya lagi membuat
    // pesan kembar dan menaikkan `unreadCount` palsu.
    const isLidEvent =
      chatId.endsWith("@lid") ||
      (data.from ?? "").endsWith("@lid") ||
      data.isLidSender === true;
    if (!isLidEvent) {
      skipped += 1;
      continue;
    }

    // Sudah pernah dipulihkan? (id pesan gateway unik di database)
    //
    // Event tanpa `data.id` tidak punya id gateway, jadi sidik jari payload
    // dipakai sebagai pengganti — tanpa itu pesan dibuat ulang tiap kali
    // skrip dijalankan.
    const messageId = data.id ?? payloadFingerprint(event.rawPayload);
    const existing = await prisma.marketingChatMessage.findFirst({
      where: { waMessageId: messageId },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }

    try {
      const result = await recordInboundMessage({
        phone: null,
        body: data.body ?? event.body ?? "",
        senderName: senderNameOf(data),
        messageType: data.type ?? null,
        externalId: messageId,
        sessionId: event.sessionId,
        chatId,
      });

      if (result.threadId) {
        restored += 1;
        console.log(
          `  + dipulihkan: "${(data.body ?? "").slice(0, 50)}" -> thread ${result.threadId}`
        );
      } else {
        skipped += 1;
      }
    } catch (error) {
      failed += 1;
      logger.warn(
        `[backfill] Gagal memulihkan event ${event.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  console.log(
    `\nSelesai: ${restored} dipulihkan, ${skipped} dilewati, ${failed} gagal.`
  );

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
