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
import {
  CREDENTIAL_SLOTS,
  resolveCredential,
} from "@/services/credentialResolver.service";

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
    /** Metadata kontak pengirim — tempat nama push sebenarnya berada. */
    contact?: { name?: string | null; pushName?: string | null } | null;
    /** True bila pengirim hanya dikenal lewat LID (privacy id). */
    isLidSender?: boolean;
    [key: string]: unknown;
  };
}

/**
 * Ambil nomor polos dari JID WhatsApp.
 *
 * OpenWA memakai JID (`628123456789@c.us`), sedangkan aplikasi menyimpan nomor
 * polos pada tabel kontak. Fungsi ini mengubah JID menjadi nomor supaya
 * pencarian kontak berhasil.
 *
 * CATATAN: untuk identitas LID (`230528410251287@lid`) digitnya BUKAN nomor
 * telepon. Fungsi ini hanya dipakai untuk pencocokan kontak broadcast —
 * jalur percakapan marketing memakai `waIdentity.service.ts` yang benar-benar
 * memetakan LID lewat gateway.
 */
export function jidToPhone(jid: string | null | undefined): string | null {
  if (!jid) return null;
  if (jid.includes("@lid")) return null;
  const digits = jid.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

/**
 * Ambil nama tampilan pengirim dari payload webhook.
 *
 * OpenWA menaruh nama push di `data.contact.pushName` (bukan di
 * `data.pushName` — field itu hanya ada pada payload lama). Versi lama
 * membaca `data.pushName` sehingga nama pengirim selalu kosong dan kontak
 * otomatis terlihat sebagai "Pengguna WhatsApp".
 */
export function extractSenderName(data: {
  pushName?: string | null;
  contact?: { name?: string | null; pushName?: string | null } | null;
}): string | null {
  const candidates = [
    data.contact?.pushName,
    data.contact?.name,
    data.pushName,
  ];

  for (const candidate of candidates) {
    const value = typeof candidate === "string" ? candidate.trim() : "";
    if (value) return value;
  }

  return null;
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

  // Secret dibaca lewat resolver kredensial terpusat: kredensial panel
  // (slot `openwa.webhook_secret`) lebih diutamakan daripada variabel
  // environment `OPENWA_WEBHOOK_SECRET`.
  const secret = await resolveCredential(CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET);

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
  // Kunci idempotensi fallback memakai secret yang SAMA dengan yang dipakai
  // verifikasi tanda tangan. Secret diambil lewat resolver terpusat supaya
  // kredensial yang diisi di panel admin dan yang ada di environment
  // menghasilkan hash yang sama — kalau tidak, event kembar dari gateway
  // yang sama bisa terduplikasi saat admin memindahkan secret ke panel.
  const webhookSecret =
    (await resolveCredential(CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET)) ??
    "sanata-openwa";

  const idempotencyKey =
    event.idempotencyKey?.trim() ||
    // Fallback: hash isi payload. Tanpa header idempotensi, event kembar tetap
    // bisa dikenali karena isinya identik.
    createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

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
        senderName: extractSenderName(data),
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
 * Petakan id session OpenWA (UUID) menjadi nama session.
 *
 * `event.sessionId` pada webhook berisi UUID session, sedangkan `accountKey`
 * koneksi di database berisi NAMA session. Tanpa pemetaan ini, status
 * perangkat tidak pernah tersinkron dan admin hanya melihat status basi
 * sampai ia menekan tombol polling manual.
 *
 * Bila gateway tidak lagi Somali session (sudah dihapus), nama tidak bisa
 * dipetakan — fungsi mengembalikan null dan status DB tidak berubah.
 */
async function resolveAccountKeyBySessionId(
  openwaSessionId: string
): Promise<string | null> {
  const sessions = await import("@/gateway/openwaClient");

  // Jalur utama: daftar semua session lalu cari yang id-nya cocok.
  const all = await sessions.listOpenwaSessions().catch(() => []);
  const matched = all.find((session) => session.id === openwaSessionId);
  if (matched?.name) return matched.name;

  // Fallback: mungkin sessionId sebenarnya sudah berupa nama session.
  const byName = await sessions.findSessionByName(openwaSessionId).catch(() => []);
  if (byName[0]?.name) return byName[0].name;

  return null;
}

/**
 * Perbarui status koneksi WhatsApp di database mengikuti status gateway.
 *
 * `sessionId` pada event adalah id session OpenWA (UUID), sedangkan
 * `accountKey` koneksi berisi nama session. Keduanya dipetakan lewat
 * `resolveAccountKeyBySessionId()`.
 */
async function syncConnectionStatus(
  openwaSessionId: string,
  status: string | undefined
): Promise<void> {
  const mapped = mapConnectionStatus(status);

  const accountKey = await resolveAccountKeyBySessionId(openwaSessionId);
  if (!accountKey) {
    logger.warn(
      `[OpenWA] Status sesi "${openwaSessionId}" tidak bisa dipetakan ke koneksi manapun.`
    );
    return;
  }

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
 * Tiga efek:
 * 1. Catat pesan di percakapan Marketing (thread + pesan) bila nomornya
 *    cocok dengan kontak marketing — ini yang membuat panel admin bisa
 *    membalas chat secara realtime.
 * 2. Cari kontak broadcast yang nomornya cocok, lalu catat pesan di sana
 *    supaya admin bisa melihat riwayat percakapan WhatsApp.
 * 3. Buat notifikasi admin supaya tim tahu ada pesan baru.
 */
async function handleInboundMessage(
  event: OpenwaWebhookEvent,
  idempotencyKey: string
): Promise<void> {
  const data = event.data ?? {};
  const body = (data.body ?? "").trim();

  // Chat JID pengirim — inilah alamat percakapan yang sebenarnya. Untuk
  // identitas LID, digitnya BUKAN nomor telepon, jadi JID wajib diteruskan
  // apa adanya ke layer chat.
  const chatId = data.chatId ?? data.from ?? null;

  // Nomor polos hanya dipakai untuk pencocokan kontak BROADCAST (jalur lama).
  const phone = jidToPhone(data.from ?? data.chatId);
  const senderName = extractSenderName(data) ?? phone ?? "Pengguna WhatsApp";

  // Percakapan marketing: nomor dicocokkan longgar (digit terakhir 10),
  // jadi pesan dari kontak yang nomornya berbeda format tetap ditemukan.
  //
  // Import dipakai secara dinamik (dynamic import) karena ada lingkaran
  // import: openwaWebhook → marketingChat → broadcast → whatsapp.service →
  // gateway → openwaWebhook. Import statis bikin salah satu modul bernilai
  // `undefined` saat dimuat, dan siklus itu akan berulang tiap modul
  // diimpor ulang.
  const { recordInboundMessage } = await import("@/services/marketingChat.service");
  const chat = await recordInboundMessage({
    phone,
    body,
    senderName,
    messageType: data.type ?? null,
    externalId: data.id ?? null,
    // Session & chat JID dibutuhkan untuk memetakan LID ke nomor telepon
    // dan untuk menentukan alamat tujuan balasan.
    sessionId: event.sessionId,
    chatId,
  });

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
    // Kalau pesannya masuk ke percakapan marketing, arahkan admin ke sana
    // supaya bisa langsung membalas — bukan ke halaman broadcast.
    link: chat.threadId ? "/admin/marketing/chat" : "/admin/broadcasts",
    actionLabel: chat.threadId ? "Buka Percakapan" : "Buka Broadcast",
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
