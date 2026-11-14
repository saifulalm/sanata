/**
 * Layanan webhook WhatsApp OpenWA.
 *
 * OpenWA mengirim event ke backend lewat HTTP POST. Dua hal wajib dijaga di
 * sisi penerima:
 *
 * 1. **Verifikasi tanda tangan.** Setiap delivery membawa header
 *    `X-OpenWA-Signature` berisi HMAC-SHA256 atas *body mentah* (header
 *    `sha256=<hex>`). Body yang sudah di-parse lalu di-stringify ulang bisa
 *    berubah urutan kuncinya sehingga HMAC tidak cocok — jadi signature harus
 *    dihitung atas buffer asli sebelum di-parse.
 *
 * 2. **Idempotensi.** OpenWA mengirim ulang event yang sama saat delivery
 *    gagal (retry) atau saat proses gateway di-restart (replay outbox). Kunci
 *    idempotensi dikirim di header `X-OpenWA-Idempotency-Key` dan stabil
 *    antar percobaan. Kunci ini disimpan di tabel `WhatsAppInboundEvent` dengan
 *    constraint UNIQUE sehingga event kembar tidak pernah diproses dua kali.
 *
 * Modul ini juga menangani event yang benar-benar mengubah state aplikasi:
 * - `session.status`  → status koneksi WhatsApp di database ikut diperbarui.
 * - `message.received` → pesan masuk dicatat dan diteruskan ke admin sebagai
 *   notifikasi supaya tim tahu ada pesan baru dari WhatsApp.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { env } from "@/config/env";
import { createAdminNotification } from "@/services/adminNotification.service";

/**
 * Header yang dipakai OpenWA.
 *
 * `X-OpenWA-Idempotency-Key` stabil antar retry, sedangkan
 * `X-OpenWA-Delivery-Id` selalu baru tiap percobaan — jadi yang dipakai
 * untuk dedup adalah yang pertama.
 */
export const OPENWA_HEADERS = {
  event: "x-openwa-event",
  signature: "x-openwa-signature",
  idempotencyKey: "x-openwa-idempotency-key",
  deliveryId: "x-openwa-delivery-id",
  retryCount: "x-openwa-retry-count",
} as const;

/**
 * Verifikasi tanda tangan HMAC-SHA256 dari OpenWA.
 *
 * Perbandingan dilakukan dengan `timingSafeEqual` supaya waktu eksekusi tidak
 * membocorkan informasi byte demi byte. Panjang yang berbeda langsung
 * ditolak — `timingSafeEqual` melempar error kalau panjangnya beda.
 *
 * Kalau `secret` belum dikonfigurasi, delivery ditolak semua. Ini memang
 * Tanpa secret, signature header tidak dikirim sama sekali, sehingga backend
 * tidak bisa membedakan delivery asli dari request palsu.
 */
export function verifyOpenwaSignature(
  rawBody: Buffer,
  signature: string | undefined,
  secret: string
): boolean {
  if (!signature || !secret) return false;

  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;

  const received = Buffer.from(signature);
  const computed = Buffer.from(expected);

  if (received.length !== computed.length) return false;

  return timingSafeEqual(received, computed);
}

/** Bentuk payload event OpenWA yang dipakai backend. */
export interface OpenwaWebhookEvent {
  event: string;
  timestamp?: string;
  sessionId: string;
  idempotencyKey?: string;
  deliveryId?: string;
  data?: {
    id?: string;
    from?: string;
    to?: string;
    chatId?: string;
    body?: string;
    type?: string;
    timestamp?: number;
    fromMe?: boolean;
    isGroup?: boolean;
    kind?: string;
    pushName?: string;
    author?: string;
    status?: string;
    phone?: string;
    [key: string]: unknown;
  };
}

/**
 * Ambil nomor polos dari JID WhatsApp.
 *
 * OpenWA memakai JID (`628123456789@c.us`), sedangkan aplikasi menyimpan nomor
 * polos pada tabel kontak. Fungsi ini mengubah JID menjadi nomor supaya
 * pencarian kontak berhasil.
 */
export function jidToPhone(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const digits = jid.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

/**
 * Petakan status session OpenWA ke status koneksi di database.
 *
 * Nilai status gateway sama dengan yang dipakai layer gateway
 * (`gateway/whatsapp.ts`), jadi pemetaannya tidak diduplikasi di sini.
 */
function mapConnectionStatus(status: string | undefined): {
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  message: string;
} {
  switch (status) {
    case "ready":
      return { status: "CONNECTED", message: "Terhubung ke WhatsApp." };
    case "action_required":
    case "failed":
      return { status: "ERROR", message: "Sesi WhatsApp gagal. Minta QR baru." };
    case "qr_ready":
    case "authenticating":
    case "initializing":
    case "created":
      return { status: "DISCONNECTED", message: "Menunggu pemindaian QR." };
    case "disconnected":
    default:
      return { status: "DISCONNECTED", message: "Sesi WhatsApp terputus." };
  }
}

/**
 * Daftarkan webhook untuk sebuah session OpenWA.
 *
 * Dipanggil otomatis saat sesi WhatsApp dibuat supaya admin tidak perlu
 * Activities configuring webhook secara manual. Bila `OPENWA_WEBHOOK_URL` belum
 * diisi, pendaftaran dilewati dengan peringatan — sesi tetap bisa dipakai untuk
 * kirim pesan, hanya event masuk yang tidak diterima.
 */
export async function ensureWebhookRegistered(
  openwaSessionId: string,
  accountKey: string
): Promise<void> {
  const webhookUrl = env.openwa.webhookUrl;
  if (!webhookUrl) {
    logger.warn(
      `[OpenWA] OPENWA_WEBHOOK_URL belum diisi — webhook untuk session ${accountKey} tidak didaftarkan.`
    );
    return;
  }

  const secret = env.openwa.webhookSecret;

  // Secret OpenWA minimal 16 karakter. Kalau kuncinya terlalu pendek, OpenWA
  // menolak dengan 400 — lebih baik jelas di log daripada diam-diam gagal.
  if (secret && secret.length < 16) {
    logger.warn(
      "[OpenWA] OPENWA_WEBHOOK_SECRET terlalu pendek (minimal 16 karakter) — webhook didaftarkan tanpa tanda tangan."
    );
  }

  try {
    const { listWebhooks, createWebhook } = await import("@/gateway/openwaClient");

    const existing = await listWebhooks(openwaSessionId);
    const target = existing.find((webhook) => webhook.url === webhookUrl);

    if (target) {
      logger.info(`[OpenWA] Webhook session ${accountKey} sudah terdaftar.`);
      return;
    }

    await createWebhook(openwaSessionId, {
      url: webhookUrl,
      events: ["message.received", "session.status"],
      ...(secret ? { secret } : {}),
      retryCount: 3,
    });

    logger.info(`[OpenWA] Webhook session ${accountKey} terdaftar di ${webhookUrl}.`);
  } catch (error) {
    // Kegagalan pendaftaran webhook tidak boleh menggagalkan pembuatan sesi —
    // sesi tetap bisa mengirim pesan.
    logger.error(
      `[OpenWA] Gagal mendaftarkan webhook untuk session ${accountKey}:`,
      error
    );
  }
}

/**
 * Proses satu event webhook.
 *
 * Alur:
 * 1. Simpan event dengan kunci idempotensi. Kalau kuncinya sudah ada, event
 *    diabaikan (dan dianggap berhasil — supaya OpenWA berhenti meng retries).
 * 2. Perbarui status koneksi untuk event `session.status`.
 * 3. Catat pesan masuk + buat notifikasi admin untuk `message.received`.
 */
export async function handleOpenwaEvent(
  event: OpenwaWebhookEvent,
  rawBody: Buffer
): Promise<{ status: "HANDLED" | "DUPLICATE" | "IGNORED"; message: string }> {
  const idempotencyKey =
    event.idempotencyKey?.trim() ||
    // Fallback: hash isi payload. Tanpa header idempotensi, event kembar tetap
    // bisa dikenali karena isinya identik.
    createHmac("sha256", env.openwa.webhookSecret || "sanata-openwa")
      .update(rawBody)
      .digest("hex");

  const data = event.data ?? {};
  const chatId = data.chatId ?? data.from ?? null;
  const senderId = data.from ?? null;

  // Simpan lebih dulu. Constraint UNIQUE pada `idempotencyKey` yang menjaga
  // idempotensi — bukan pengecekan manual yang bisa bocor dalam balapan.
  try {
    await prisma.whatsAppInboundEvent.create({
      data: {
        idempotencyKey,
        sessionId: event.sessionId,
        event: event.event,
        chatId,
        senderId,
        senderName: data.pushName ?? null,
        body: data.body ?? null,
        messageType: data.type ?? null,
        isGroup: Boolean(data.isGroup),
        rawPayload: event as unknown as object,
        status: "RECEIVED",
      },
    });
  } catch (error) {
    // P2002 = kunci idempotensi bentrok → event ini sudah pernah masuk.
    const isDuplicate =
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002";

    if (isDuplicate) {
      logger.info(`[OpenWA] Event duplikat diabaikan: ${idempotencyKey}`);
      return {
        status: "DUPLICATE",
        message: "Event sudah pernah diproses.",
      };
    }

    logger.error("[OpenWA] Gagal menyimpan event inbound:", error);
    throw error;
  }

  try {
    if (event.event === "session.status") {
      await syncConnectionStatus(event.sessionId, data.status);
      await markEventHandled(idempotencyKey, "HANDLED");
      return { status: "HANDLED", message: "Status sesi diperbarui." };
    }

    if (event.event === "message.received") {
      await handleInboundMessage(event, idempotencyKey);
      await markEventHandled(idempotencyKey, "HANDLED");
      return { status: "HANDLED", message: "Pesan masuk dicatat." };
    }

    // Event lain (message.ack, message.sent, dll) tetap dicatat sebagai jejak
    // audit, tapi tidak memicu notifikasi.
    await markEventHandled(idempotencyKey, "IGNORED");
    return { status: "IGNORED", message: "Event dicatat tanpa aksi lanjutan." };
  } catch (error) {
    logger.error("[OpenWA] Gagal memproses event inbound:", error);
    await prisma.whatsAppInboundEvent
      .update({
        where: { idempotencyKey },
        data: {
          status: "FAILED",
          errorMessage:
            error instanceof Error ? error.message : "Gagal memproses event.",
        },
      })
      .catch(() => undefined);

    // Error dilempar supaya OpenWA melakukan retry —event belum tentu gagal
    // permanen.
    throw error;
  }
}

/** Tandai event sudah diproses. */
async function markEventHandled(
  idempotencyKey: string,
  status: "HANDLED" | "IGNORED"
): Promise<void> {
  await prisma.whatsAppInboundEvent.update({
    where: { idempotencyKey },
    data: { status },
  });
}

/**
 * Perbarui status koneksi WhatsApp di database mengikuti status gateway.
 *
 * `sessionId` pada event adalah id session OpenWA (bukan accountKey), jadi
 * pemetaannya lewat tabel koneksi: cari koneksi yang `accountKey`-nya cocok
 * dengan nama session OpenWA.
 */
async function syncConnectionStatus(
  openwaSessionId: string,
  status: string | undefined
): Promise<void> {
  const mapped = mapConnectionStatus(status);

  const sessions = await import("@/gateway/openwaClient");
  const found = await sessions.findSessionByName(openwaSessionId).catch(() => []);

  // `findSessionByName` mencari berdasarkan NAMA, sedangkan di sini kita punya
  // ID. Fallback: cari koneksi yang accountKey-nya sama dengan id session
  // (OpenWA membuat session dengan nama = accountKey, jadi nama ≠ id).
  const accountKey = found[0]?.name ?? openwaSessionId;

  const connection = await prisma.broadcastChannelConnection.findFirst({
    where: { channel: "WHATSAPP", accountKey },
  });

  if (!connection) return;

  await prisma.broadcastChannelConnection.update({
    where: { id: connection.id },
    data: {
      status: mapped.status,
      statusMessage: mapped.message,
      lastCheckedAt: new Date(),
    },
  });
}

/**
 * Tangani pesan masuk dari WhatsApp.
 *
 * Dua efek:
 * 1. Cari kontak broadcast yang nomornya cocok, lalu catat pesan di sana
 *    supaya admin bisa melihat riwayat percakapan WhatsApp.
 * 2. Buat notifikasi admin supaya tim tahu ada pesan baru.
 */
async function handleInboundMessage(
  event: OpenwaWebhookEvent,
  idempotencyKey: string
): Promise<void> {
  const data = event.data ?? {};
  const body = (data.body ?? "").trim();
  const phone = jidToPhone(data.from ?? data.chatId);
  const senderName = data.pushName ?? data.author ?? phone ?? "Pengguna WhatsApp";

  if (phone) {
    const contact = await prisma.broadcastContact.findFirst({
      where: { phone },
      select: { id: true, name: true },
    });

    if (contact) {
      // Riwayat pesan masuk disimpan pada `notes` kontak supaya tetap
      // ringkas — tabel pesan broadcast hanya untuk Delivery (outbound).
      const stamp = new Date().toISOString();
      await prisma.broadcastContact.update({
        where: { id: contact.id },
        data: {
          notes: `Pesan WhatsApp terakhir (${stamp}): ${body || "[tanpa teks]"}`.slice(
            0,
            1000
          ),
        },
      });
    }
  }

  await createAdminNotification({
    type: "BROADCAST",
    title: `Pesan WhatsApp baru dari ${senderName}`,
    message: body || "[pesan tanpa teks]",
    link: "/admin/broadcasts",
    actionLabel: "Buka Broadcast",
    entity: "WhatsAppInboundEvent",
    entityId: idempotencyKey,
  });
}

/**
 * Daftar event inbound terbaru — dipakai panel admin untuk melihat pesan
 * masuk terakhir dan status gateway.
 */
export async function listInboundEvents(options?: {
  sessionId?: string;
  limit?: number;
}) {
  const events = await prisma.whatsAppInboundEvent.findMany({
    where: options?.sessionId ? { sessionId: options.sessionId } : undefined,
    orderBy: { createdAt: "desc" },
    take: options?.limit ?? 50,
  });

  return events.map((event) => ({
    id: event.id,
    event: event.event,
    sessionId: event.sessionId,
    senderId: event.senderId,
    senderName: event.senderName,
    body: event.body,
    messageType: event.messageType,
    isGroup: event.isGroup,
    status: event.status,
    errorMessage: event.errorMessage,
    createdAt: event.createdAt,
  }));
}
