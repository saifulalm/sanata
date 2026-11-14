/**
 * Layanan event inbound kanal media sosial (selain WhatsApp).
 *
 * WhatsApp punya jalurnya sendiri (`openwaWebhook.service.ts`) karena eventnya
 * datang dari gateway OpenWA dengan kontrak HMAC khusus. Modul ini menangani
 * kanal yang Params-nya berbeda:
 *
 * | Kanal     | Verifikasi                                   | Sumber idempotensi     |
 * |-----------|----------------------------------------------|------------------------|
 * | Meta      | `X-Hub-Signature-256` (HMAC-SHA256 app secret)| `message.mid`         |
 * | Telegram  | header `X-Telegram-Bot-Api-Secret-Token`      | `update_id`           |
 *
 * Prinsip yang dipegang:
 * 1. **Verifikasi sebelum diproses.** Tanpa app secret / secret token yang
 *    cocok, delivery ditolak 401. Menerima payload tanpa verifikasi berarti
 *    siapa pun bisa menyuntikkan pesan palsu ke panel admin.
 * 2. **Idempotensi lewat constraint UNIQUE**, bukan pengecekan manual —
 *    sama seperti WhatsApp. Delivery kembar dijawab 200 supaya platform
 *    berhenti mengulang, tapi isinya tidak diproses dua kali.
 * 3. **Bentuk data diseragamkan** supaya panel admin bisa menampilkan satu
 *    daftar "pesan masuk" untuk semua kanal.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { env } from "@/config/env";
import { createAdminNotification } from "@/services/adminNotification.service";
import type { SocialInboundPlatform } from "@prisma/client";

/** Header yang dipakai masing-masing platform. */
export const SOCIAL_WEBHOOK_HEADERS = {
  metaSignature: "x-hub-signature-256",
  telegramSecret: "x-telegram-bot-api-secret-token",
} as const;

/**
 * Verifikasi tanda tangan Meta `X-Hub-Signature-256`.
 *
 * Meta mengirim `sha256=<hex>` di mana hex = HMAC-SHA256(app secret, body
 * mentah). Perbandingan memakai `timingSafeEqual` supaya tidak bocor
 * informasi byte demi byte.
 */
export function verifyMetaSignature(
  rawBody: Buffer,
  signature: string | undefined,
  appSecret: string
): boolean {
  if (!signature || !appSecret) return false;

  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;

  const received = Buffer.from(signature);
  const computed = Buffer.from(expected);
  if (received.length !== computed.length) return false;

  return timingSafeEqual(received, computed);
}

/**
 * Verifikasi secret token Telegram.
 *
 * Telegram mengirim secret token apa adanya di header
 * `X-Telegram-Bot-Api-Secret-Token`. Yang kita lakukan adalah perbandingan
 * string konstan waktu — bukan HMAC, tapi tetap harus aman terhadap timing attack.
 */
export function verifyTelegramSecret(
  received: string | undefined,
  expected: string
): boolean {
  if (!received || !expected) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

/** Bentuk payload inbound yang sudah dinormalisasi. */
export interface NormalizedInboundEvent {
  platform: SocialInboundPlatform;
  idempotencyKey: string;
  senderId: string | null;
  senderName: string | null;
  chatId: string | null;
  body: string | null;
  messageType: string | null;
  raw: unknown;
}

/**
 * Ambil teks pesan dari berbagai kemungkinan struktur payload Meta.
 *
 * Meta Messenger punya beberapa varian: pesan teks biasa, pesan dengan
 * lampiran, dan "quick reply". Semuanya dikembalikan sebagai teks yang
 * bisa dibaca manusia.
 */
function extractMetaText(messages: Array<Record<string, unknown>>): {
  text: string | null;
  type: string | null;
} {
  for (const message of messages) {
    const text = message.text;
    if (typeof text === "string" && text.trim()) {
      return { text: text.trim(), type: "text" };
    }

    const quickReply = message.quick_reply as { payload?: string } | undefined;
    if (quickReply?.payload) {
      return { text: quickReply.payload, type: "quick_reply" };
    }

    // Lampiran: ambil judul/deskripsi yang tersedia.
    const attachments = message.attachments as
      | Array<Record<string, unknown>>
      | undefined;
    if (Array.isArray(attachments) && attachments.length > 0) {
      const first = attachments[0];
      const payload = first.payload as
        | Record<string, Record<string, unknown> | undefined>
        | undefined;
      const title = payload?.title ?? payload?.url ?? first.title;
      return {
        text: typeof title === "string" ? title : "[lampiran]",
        type: "attachment",
      };
    }
  }

  return { text: null, type: null };
}

/**
 * Normalisasi payload Meta menjadi bentuk yang seragam.
 *
 * Bentuk payload Meta yang sebenarnya:
 * ```
 * {
 *   "object": "page",
 *   "entry": [{
 *     "id": "<page-id>",
 *     "messaging": [{
 *       "sender": { "id": "<psid>" },
 *       "recipient": { "id": "<page-id>" },
 *       "timestamp": 1700000000,
 *       "message": { "mid": "m_xxx", "text": "Halo" }
 *     }]
 *   }]
 * }
 * ```
 *
 * `messages[].mid` dipakai sebagai idempotensi — Meta menjamin id itu unik
 * per pesan, jadi delivery kembar (Meta mengirim ulang saat balasan server
 * lambat) menghasilkan kunci yang sama.
 *
 * Flatten `entry[].messaging[]` lebih dulu supaya event dari beberapa
 * halaman dalam satu payload tetap tercatat terpisah.
 */
export function normalizeMetaPayload(payload: unknown): NormalizedInboundEvent[] {
  if (!payload || typeof payload !== "object") return [];

  const root = payload as Record<string, unknown>;
  const events: NormalizedInboundEvent[] = [];

  // Bentuk 1 (resmi): entry[].messaging[]
  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const entryRecord = entry as Record<string, unknown>;
    const messaging = Array.isArray(entryRecord.messaging) ? entryRecord.messaging : [];

    for (const item of messaging) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;

      const sender = record.sender as { id?: string } | undefined;
      const message = record.message as Record<string, unknown> | undefined;
      if (!message) continue;

      const mid = typeof message.mid === "string" ? message.mid : null;
      if (!mid) continue;

      const { text, type } = extractMetaText([message]);

      events.push({
        platform: "FACEBOOK",
        idempotencyKey: `meta:${mid}`,
        senderId: sender?.id ?? null,
        senderName: null,
        chatId: sender?.id ?? null,
        body: text,
        messageType: type,
        raw: message,
      });
    }
  }

  // Bentuk 2 (ringkas / uji): messages[] di level teratas.
  const flatMessages = Array.isArray(root.messages) ? root.messages : [];
  if (events.length === 0 && flatMessages.length > 0) {
    const sender = root.sender as { id?: string } | undefined;

    for (const message of flatMessages) {
      if (!message || typeof message !== "object") continue;
      const record = message as Record<string, unknown>;

      const mid = typeof record.mid === "string" ? record.mid : null;
      if (!mid) continue;

      const { text, type } = extractMetaText([record]);

      events.push({
        platform: "FACEBOOK",
        idempotencyKey: `meta:${mid}`,
        senderId: sender?.id ?? null,
        senderName: null,
        chatId: sender?.id ?? null,
        body: text,
        messageType: type,
        raw: record,
      });
    }
  }

  // Event `postback` (tombol yang diklik di pesan lama) tidak punya `mid`,
  // tapi tetap punya pengenal sendiri dari payload + pengirim.
  const postbacks = Array.isArray(root.postback) ? root.postback : [];
  for (const postback of postbacks) {
    if (!postback || typeof postback !== "object") continue;
    const record = postback as Record<string, unknown>;
    const sender = root.sender as { id?: string } | undefined;
    const title = record.title;
    const payloadText = record.payload;
    const key = `${sender?.id ?? "unknown"}:${String(payloadText ?? title ?? "postback")}`;

    events.push({
      platform: "FACEBOOK",
      idempotencyKey: `meta:postback:${key}`,
      senderId: sender?.id ?? null,
      senderName: null,
      chatId: sender?.id ?? null,
      body:
        typeof title === "string"
          ? title
          : typeof payloadText === "string"
            ? payloadText
            : null,
      messageType: "postback",
      raw: record,
    });
  }

  return events;
}

/**
 * Normalisasi payload Telegram menjadi bentuk yang seragam.
 *
 * Telegram mengirim satu `update` per request. `update_id` adalah penanda
 * idempotensi yang dijamin Telegram.
 */
export function normalizeTelegramPayload(payload: unknown): NormalizedInboundEvent[] {
  if (!payload || typeof payload !== "object") return [];

  const root = payload as Record<string, unknown>;
  const updateId = root.update_id;

  const message = root.message as Record<string, unknown> | undefined;
  const edited = root.edited_message as Record<string, unknown> | undefined;
  const channelPost = root.channel_post as Record<string, unknown> | undefined;

  const source = message ?? edited ?? channelPost;
  if (!source) return [];

  const chat = source.chat as { id?: number; title?: string; type?: string } | undefined;
  const from = source.from as { id?: number; first_name?: string; last_name?: string } | undefined;

  const text = typeof source.text === "string" ? source.text : null;
  const caption = typeof source.caption === "string" ? source.caption : null;

  const senderName =
    from?.first_name && from?.last_name
      ? `${from.first_name} ${from.last_name}`
      : (from?.first_name ?? chat?.title ?? null);

  const messageType = text
    ? "text"
    : source.photo
      ? "photo"
      : source.video
        ? "video"
        : source.voice || source.audio
          ? "audio"
          : source.document
            ? "document"
            : source.sticker
              ? "sticker"
              : "unknown";

  // Kalau `update_id` tidak ada, tidak ada kunci idempotensi yang bisa
  // diandalkan — payload ditolak supaya tidak menghasilkan duplikat.
  if (typeof updateId !== "number") return [];

  return [
    {
      platform: "TELEGRAM",
      idempotencyKey: `telegram:${updateId}`,
      senderId: from?.id ? String(from.id) : null,
      senderName,
      chatId: chat?.id ? String(chat.id) : null,
      body: text ?? caption,
      messageType,
      raw: source,
    },
  ];
}

/**
 * Simpan event inbound secara idempoten.
 *
 * Event kembar dikenali lewat error Prisma `P2002` (constraint UNIQUE pada
 * `idempotencyKey`) lalu dijawab `DUPLICATE` — supaya platform berhenti
 * mengulang delivery.
 */
export async function recordInboundEvent(
  event: NormalizedInboundEvent
): Promise<{ status: "HANDLED" | "DUPLICATE"; eventId: string }> {
  try {
    const created = await prisma.socialInboundEvent.create({
      data: {
        platform: event.platform,
        idempotencyKey: event.idempotencyKey,
        senderId: event.senderId,
        senderName: event.senderName,
        chatId: event.chatId,
        body: event.body,
        messageType: event.messageType,
        rawPayload: event.raw as object,
        status: "RECEIVED",
      },
      select: { id: true },
    });

    await createAdminNotification({
      type: "BROADCAST",
      title: `Pesan ${labelPlatform(event.platform)} baru dari ${event.senderName ?? event.senderId ?? "pengguna"}`,
      message: event.body || "[pesan tanpa teks]",
      link: "/admin/social-media",
      actionLabel: "Buka Media Sosial",
      entity: "SocialInboundEvent",
      entityId: event.idempotencyKey,
    });

    await prisma.socialInboundEvent.update({
      where: { id: created.id },
      data: { status: "HANDLED" },
    });

    return { status: "HANDLED", eventId: created.id };
  } catch (error) {
    const isDuplicate =
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002";

    if (isDuplicate) {
      logger.info(`[Social] Event duplikat diabaikan: ${event.idempotencyKey}`);
      return { status: "DUPLICATE", eventId: "" };
    }

    logger.error("[Social] Gagal menyimpan event inbound:", error);
    throw error;
  }
}

/** Label kanal untuk ditampilkan di panel admin. */
export function labelPlatform(platform: SocialInboundPlatform): string {
  switch (platform) {
    case "FACEBOOK":
      return "Messenger";
    case "INSTAGRAM":
      return "Instagram";
    case "THREADS":
      return "Threads";
    case "TELEGRAM":
      return "Telegram";
    default:
      return platform;
  }
}

/**
 * Daftar event inbound terbaru — untuk panel admin.
 */
export async function listInboundEvents(options?: {
  platform?: SocialInboundPlatform;
  limit?: number;
}) {
  const events = await prisma.socialInboundEvent.findMany({
    where: options?.platform ? { platform: options.platform } : undefined,
    orderBy: { createdAt: "desc" },
    take: options?.limit ?? 50,
  });

  return events.map((event) => ({
    id: event.id,
    platform: event.platform,
    platformLabel: labelPlatform(event.platform),
    senderId: event.senderId,
    senderName: event.senderName,
    chatId: event.chatId,
    body: event.body,
    messageType: event.messageType,
    status: event.status,
    errorMessage: event.errorMessage,
    createdAt: event.createdAt,
  }));
}
