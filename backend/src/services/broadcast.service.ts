import {
  BroadcastCampaignStatus,
  BroadcastChannel,
  BroadcastConnectionStatus,
  BroadcastDeliveryStatus,
  BroadcastProvider,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { logger } from "@/lib/logger";
import { isMailEnabled, sendMail, verifyMailConnection } from "@/lib/mailer";
import { env } from "@/config/env";
import * as whatsappService from "@/services/whatsapp.service";
import * as socialService from "@/services/social.service";
import { decryptJson, decryptSecret } from "@/lib/secretCrypto";
import { renderTemplate } from "@/services/whatsappTemplate.service";
import type {
  BroadcastCampaignInput,
  BroadcastCampaignUpdateInput,
  BroadcastConnectionCreateInput,
  BroadcastConnectionUpdateInput,
  BroadcastContactInput,
  BroadcastContactUpdateInput,
} from "@/validators/broadcast.validator";

type JsonRecord = Record<string, unknown>;

/**
 * Bentuk kampanye minimal yang dibutuhkan saat mengirim pesan.
 * Diekspor supaya modul Marketing bisa memakai `sendThroughConnection`.
 */
export type SendableCampaign = {
  title: string;
  subject: string | null;
  message: string;
  /**
   * URL gambar yang dilampirkan pada pengiriman (opsional).
   *
   * - Instagram opensource: WAJIB ada — modul itu hanya bisa mengunggah foto.
   * - Threads opensource : opsional — teks saja sudah valid.
   * - WhatsApp OpenWA    : opsional — dikirim sebagai gambar + caption.
   */
  mediaUrl?: string | null;
  /**
   * Daftar handle yang disebut di(post (tanpa "@") untuk kanal media sosial
   * opensource. Dismention sekali di awal post, bukan per penerima.
   */
  socialMentions?: string[];
};

type DeliveryAttempt = {
  contactId: string | null;
  recipient: string;
  status: BroadcastDeliveryStatus;
  externalId?: string;
  errorMessage?: string;
  sentAt?: Date;
  connectionId?: string | null;
};

type ContactCandidate = {
  contactId: string;
  recipient: string;
  /** Nama kontak — dipakai untuk mengisi placeholder template seperti {{nama}}. */
  name: string;
};

/**
 * Bentuk koneksi yang bisa dipakai untuk mengirim pesan.
 * Diekspor supaya modul Marketing bisa memakai `sendThroughConnection`.
 */
export type ConnectionPoolItem = {
  id: string;
  channel: BroadcastChannel;
  provider: BroadcastProvider;
  accountKey: string;
  label: string;
  senderIdentity: string | null;
  isPrimary: boolean;
  priority: number;
  weight: number;
  dailyLimit: number | null;
  hourlyLimit: number | null;
  config: JsonRecord;
  lastUsedAt: Date | null;
  /** Akun media sosial opensource yang ditautkan ke koneksi ini. */
  socialAccountId?: string | null;
};

type PlannedSend = {
  contactId: string;
  recipient: string;
  preferredConnectionId: string;
  fallbackConnectionIds: string[];
};

type GatewayRequestCandidate = {
  url: string;
  init?: RequestInit;
};

type BroadcastConnectionSessionState =
  | "CONNECTED"
  | "QR_READY"
  | "PAIRING"
  | "DISCONNECTED"
  | "ERROR"
  | "UNKNOWN";

type BroadcastConnectionSession = whatsappService.WhatsappSession;

const MAX_CONTACTS = 500;

/**
 * QR WhatsApp berumur pendek (rotasi otomatis oleh OpenWA). Nilai ini hanya panduan
 * hitung mundur di UI — sumber kebenaran tetap status dari gateway.
 */
const QR_TTL_SECONDS = 45;

/**
 * Peta provider ke channel.
 *
 * WhatsApp hanya punya satu provider: `WHATSAPP_OPENWA`. Semua pengiriman
 * WhatsApp berjalan lewat gateway OpenWA (self-hosted) yang dipasangkan dengan
 * QR atau kode 8 karakter.
 */
const PROVIDER_CHANNEL_MAP: Record<BroadcastProvider, BroadcastChannel> = {
  EMAIL_SMTP: BroadcastChannel.EMAIL,
  TELEGRAM_BOT: BroadcastChannel.TELEGRAM,
  WHATSAPP_OPENWA: BroadcastChannel.WHATSAPP,
  INSTAGRAM_META: BroadcastChannel.INSTAGRAM,
  INSTAGRAM_PRIVATE_API: BroadcastChannel.INSTAGRAM,
  THREADS_API: BroadcastChannel.THREADS,
  FACEBOOK_META: BroadcastChannel.FACEBOOK,
};

function asConfig(value: Prisma.JsonValue | null | undefined): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Membersihkan nomor telepon menjadi format internasional WhatsApp.
 *
 * Nomor dari form inquiry publik sering ditulis lokal (`0812…`) atau dengan
 * tanda plus/spasi (`+62 812…`). Tanpa normalisasi ini, gateway OpenWA
 * menerima chatId yang salah dan pesan tidak sampai.
 *
 * Aturan:
 * - `0…`  → `62…` (format lokal Indonesia)
 * - `62…` → dipakai apa adanya
 * - `8…` dengan panjang <= 10 → `62…` (penulisan lokal tanpa nol depan)
 * - Selain itu, digitnya dipakai apa adanya (mis. nomor negara lain)
 */
function cleanPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return `62${digits}`;
  return digits;
}

function normalizeTags(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeConnectionConfig(config: BroadcastConnectionCreateInput["config"] | BroadcastConnectionUpdateInput["config"]) {
  return config !== undefined ? (config as Prisma.InputJsonValue) : undefined;
}

function assertProviderMatchesChannel(channel: BroadcastChannel, provider: BroadcastProvider) {
  if (PROVIDER_CHANNEL_MAP[provider] !== channel) {
    throw ApiError.badRequest("Provider tidak cocok dengan channel yang dipilih.");
  }
}

function getRecipient(
  contact: {
    email: string | null;
    phone: string | null;
    telegramChatId: string | null;
    instagramHandle: string | null;
    threadsHandle: string | null;
    facebookPageScopedId: string | null;
  },
  channel: BroadcastChannel
) {
  switch (channel) {
    case "EMAIL":
      return cleanString(contact.email);
    case "TELEGRAM":
      return cleanString(contact.telegramChatId);
    case "WHATSAPP":
      return cleanPhone(contact.phone);
    case "INSTAGRAM":
      return cleanString(contact.instagramHandle);
    case "THREADS":
      return cleanString(contact.threadsHandle);
    case "FACEBOOK":
      return cleanString(contact.facebookPageScopedId);
  }
}

async function readJsonOrText(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/**
 * Permintaan HTTP JSON dengan timeout.
 *
 * Dipakai hanya untuk kanal non-WhatsApp (Telegram, Meta). WhatsApp punya
 * jalur sendiri lewat gateway OpenWA (lihat `services/whatsapp.service.ts`).
 */
async function requestJson(url: string, init: RequestInit = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const payload = await readJsonOrText(response);
    if (!response.ok) {
      const detail =
        payload && typeof payload === "object"
          ? JSON.stringify(payload).slice(0, 300)
          : String(payload ?? response.statusText).slice(0, 300);
      throw new Error(detail || `HTTP ${response.status}`);
    }
    return payload;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Request timeout");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function runInBatches<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
) {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function next() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, () => next())
  );

  return results;
}

async function testTelegram(config: JsonRecord) {
  const botToken = cleanString(config.botToken);
  if (!botToken) throw new Error("botToken Telegram belum diisi.");
  const result = await requestJson(`https://api.telegram.org/bot${botToken}/getMe`);
  const username = cleanString(((result as JsonRecord).result as JsonRecord | undefined)?.username);
  return username ? `Bot Telegram @${username} siap digunakan.` : "Bot Telegram siap digunakan.";
}

/**
 * Test koneksi WhatsApp lewat gateway OpenWA.
 *
 * Cukup memastikan socket-nya hidup dan bisa dijangkau — tidak ada lagi
 * layanan eksternal yang perlu dijawab.
 */
async function testOpenwaGateway(sessionKey: string) {
  const session = await whatsappService.readSession(sessionKey);
  if (!session) {
    throw new Error(
      "Belum ada sesi WhatsApp di gateway untuk akun ini. Mulai sesi lalu pindai QR."
    );
  }
  if (session.state === "CONNECTED") {
    return `Perangkat WhatsApp ${session.phoneNumber ?? ""} tersambung dan siap mengirim.`.trim();
  }
  if (session.state === "QR_READY") {
    return "QR siap dipindai dari aplikasi WhatsApp.";
  }
  if (session.state === "PAIRING") {
    return "Menunggu kode pairing 8 karakter di WhatsApp.";
  }
  throw new Error(
    session.message ?? "Belum ada sesi WhatsApp aktif. Mulai sesi lalu pindai QR."
  );
}

async function testMetaConnection(config: JsonRecord, channel: "INSTAGRAM" | "FACEBOOK") {
  const accessToken = cleanString(config.accessToken);
  const pageId = cleanString(config.pageId);
  const apiVersion = cleanString(config.apiVersion) ?? "v21.0";
  if (!accessToken || !pageId) {
    throw new Error(`${channel} membutuhkan pageId dan accessToken.`);
  }
  const result = await requestJson(
    `https://graph.facebook.com/${apiVersion}/${pageId}?fields=name&access_token=${encodeURIComponent(accessToken)}`
  );
  return `Koneksi ${channel} aktif ke halaman ${String((result as JsonRecord).name ?? pageId)}.`;
}

async function sendTelegramMessage(config: JsonRecord, recipient: string, campaign: SendableCampaign) {
  const botToken = cleanString(config.botToken);
  if (!botToken) throw new Error("botToken Telegram belum diisi.");

  const payload = await requestJson(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: recipient,
      text: campaign.message,
      parse_mode: cleanString(config.parseMode) ?? "HTML",
      disable_web_page_preview: true,
    }),
  });

  return String((((payload as JsonRecord).result as JsonRecord | undefined)?.message_id ?? ""));
}

/**
 * Mengirim pesan WhatsApp lewat perangkat OpenWA yang tertaut.
 *
 * `sessionKey` adalah accountKey koneksi — itulah yang jadi nama session di
 * gateway, jadi tidak perlu konfigurasi baseUrl/apiKey lagi.
 */
async function sendOpenwaMessage(
  sessionKey: string,
  recipient: string,
  campaign: SendableCampaign
) {
  // Bila kampanye punya gambar, kirim gambar + caption. Caption dibatasi
  // karena OpenWA memotong deskripsi panjang pada beberapa versi.
  const mediaUrl = cleanString(campaign.mediaUrl);
  if (mediaUrl) {
    return whatsappService.sendImage(
      sessionKey,
      recipient,
      mediaUrl,
      campaign.message.slice(0, 1000) || null
    );
  }
  return whatsappService.sendText(sessionKey, recipient, campaign.message);
}

async function sendMetaMessage(
  config: JsonRecord,
  recipient: string,
  campaign: SendableCampaign,
  channel: "INSTAGRAM" | "FACEBOOK"
) {
  const accessToken = cleanString(config.accessToken);
  const pageId = cleanString(config.pageId);
  const apiVersion = cleanString(config.apiVersion) ?? "v21.0";
  if (!accessToken || !pageId) {
    throw new Error(`${channel} membutuhkan pageId dan accessToken.`);
  }

  // Meta Messenger/Instagram menerima gambar lewat `attachment` dengan URL
  // publik. Tanpa media, pesan dikirim sebagai teks biasa.
  const mediaUrl = cleanString(campaign.mediaUrl);
  const messagePayload: JsonRecord = mediaUrl
    ? {
        attachment: {
          type: "image",
          payload: { url: mediaUrl, is_reusable: true },
        },
        ...(campaign.message ? { text: campaign.message } : {}),
      }
    : { text: campaign.message };

  const result = await requestJson(
    `https://graph.facebook.com/${apiVersion}/${pageId}/messages?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_type: "MESSAGE_TAG",
        tag: cleanString(config.tag) ?? "ACCOUNT_UPDATE",
        ...(channel === "INSTAGRAM" ? { messaging_product: "instagram" } : {}),
        recipient: { id: recipient },
        message: messagePayload,
      }),
    }
  );

  return String((result as JsonRecord).message_id ?? (result as JsonRecord).recipient_id ?? "");
}

/**
 * Mempublikasikan post lewat modul media sosial opensource.
 *
 * Catatan penting soal kapabilitas: Instagram dan Threads **tidak**
 * mengizinkan broadcast DM massal ke kontak acak (Meta memblokirnya). Yang
 * realistis dengan modul opensource adalah mempublikasikan post ke feed akun
 * sendiri, lalu tersebarkannya lewat kanal lain (WhatsApp/email).
 *
 * Karena itu, koneksi provider opensource memakai akun yang tertaut
 * (`socialAccountId`) dan `recipient` dipakai sebagai penyebut (@handle)
 * bila tersedia.
 *
 * Instagram opensource hanya bisa mengunggah foto — kalau tidak ada gambar,
 * publikasi pasti gagal. Pesan error-nya dibuat eksplisit supaya admin tahu
 * apa yang harus diperbaiki, bukan mysterious failure.
 */
async function sendOpenSourcePost(
  platform: "INSTAGRAM" | "THREADS",
  accountId: string,
  recipient: string,
  campaign: SendableCampaign
) {
  const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
  if (!account) {
    throw new Error("Akun media sosial belum ditautkan pada koneksi ini.");
  }

  // Daftar penyebut berasal dari seluruh audiens kampanye, bukan per kontak.
  // Dengan begitu satu post cukup untuk satu kampanye.
  const mentions = (campaign.socialMentions ?? []).filter(Boolean);
  const mention = mentions.length > 0 ? `${mentions.join(" ")} ` : "";
  const text = mention ? `${mention}${campaign.message}` : campaign.message;

  const mediaUrl = cleanString(campaign.mediaUrl);

  if (platform === "INSTAGRAM" && !mediaUrl) {
    throw new Error(
      "Instagram opensource hanya bisa mempublikasikan foto. Lampirkan gambar pada kampanye kanal Instagram."
    );
  }

  const result = await socialService.publishPost(accountId, {
    text,
    imageUrl: mediaUrl,
  });
  return result.externalId;
}

/**
 * Apakah provider ini memakai modul media sosial opensource.
 *
 * Provider ini mempublikasikan post ke feed akun sendiri, bukan mengirim DM
 * ke tiap kontak. Karena itu satu kampanye = satu post.
 */
export function isOpenSourceSocialProvider(provider: BroadcastProvider): boolean {
  return provider === "INSTAGRAM_PRIVATE_API" || provider === "THREADS_API";
}

/**
 * Account key koneksi = nama session di gateway OpenWA.
 * Satu-satunya sumber kebenaran, jadi tidak ada lagi baseUrl/apiKey/endpoint
 * yang perlu dikelola.
 */
function getOpenwaSessionKey(connection: {
  id: string;
  provider: BroadcastProvider;
  accountKey: string;
  config: Prisma.JsonValue | null;
}) {
  if (connection.provider !== "WHATSAPP_OPENWA") {
    throw ApiError.badRequest("Sesi QR hanya tersedia untuk akun WhatsApp OpenWA.");
  }
  return connection.accountKey;
}

/** Memperbarui status koneksi di DB mengikuti state session gateway. */
async function syncConnectionSessionStatus(
  connectionId: string,
  session: BroadcastConnectionSession,
  fallbackMessage?: string
) {
  const mappedStatus =
    session.state === "CONNECTED"
      ? BroadcastConnectionStatus.CONNECTED
      : session.state === "ERROR"
        ? BroadcastConnectionStatus.ERROR
        : BroadcastConnectionStatus.DISCONNECTED;

  await prisma.broadcastChannelConnection.update({
    where: { id: connectionId },
    data: {
      status: mappedStatus,
      statusMessage: session.message ?? fallbackMessage ?? null,
      lastCheckedAt: new Date(),
    },
  });
}

/** Memulai sesi WhatsApp di gateway OpenWA untuk sebuah koneksi. */
async function startOpenwaSession(
  connection: {
    id: string;
    provider: BroadcastProvider;
    accountKey: string;
    config: Prisma.JsonValue | null;
  },
  phoneNumber?: string | null
) {
  const sessionKey = getOpenwaSessionKey(connection);
  return whatsappService.startSession(sessionKey, phoneNumber);
}

/** Membaca status session terkini tanpa memulai ulang socket. */
async function readOpenwaSessionState(connection: {
  id: string;
  provider: BroadcastProvider;
  accountKey: string;
  config: Prisma.JsonValue | null;
}) {
  const sessionKey = getOpenwaSessionKey(connection);
  return whatsappService.readSession(sessionKey);
}

/** Meminta QR baru. */
async function refreshOpenwaSessionQr(connection: {
  id: string;
  provider: BroadcastProvider;
  accountKey: string;
  config: Prisma.JsonValue | null;
}) {
  const sessionKey = getOpenwaSessionKey(connection);
  return whatsappService.refreshSession(sessionKey);
}

/**
 * Membungkus kegagalan gateway menjadi ApiError yang jelas.
 *
 * Tanpa ini, error gateway jatuh ke errorHandler dan dibalas 500 dengan
 * pesan "Internal server error" — admin tidak tahu apa yang salah.
 */
function toGatewayApiError(error: unknown, fallbackMessage: string): ApiError {
  const message = error instanceof Error ? error.message : fallbackMessage;
  logger.error(`[Broadcast] ${fallbackMessage}:`, error);
  return ApiError.serviceUnavailable(message);
}

/** Memutus session di gateway. */
async function disconnectOpenwaSession(connection: {
  id: string;
  provider: BroadcastProvider;
  accountKey: string;
  config: Prisma.JsonValue | null;
}) {
  const sessionKey = getOpenwaSessionKey(connection);
  let message = "Sesi WhatsApp diputus.";
  let state: BroadcastConnectionSessionState = "DISCONNECTED";

  try {
    await whatsappService.disconnectSession(sessionKey);
  } catch (error) {
    message = error instanceof Error ? error.message : "Gateway gagal memutus session.";
    state = "ERROR";
  }

  const session: BroadcastConnectionSession = {
    sessionKey,
    state,
    qrCodeDataUrl: null,
    qrCodeText: null,
    pairingCode: null,
    phoneNumber: null,
    displayName: null,
    message,
    canScanQr: false,
    qrExpiresAt: null,
    lastSyncedAt: new Date().toISOString(),
  };

  await syncConnectionSessionStatus(connection.id, session, message);
  return session;
}

/**
 * Pairing lewat kode 8 karakter: admin memasukkan nomor WhatsApp, gateway
 * membalas kode yang diketik di ponsel. Lebih mudah daripada QR bila panel
 * admin dibuka di perangkat yang sama dengan WhatsApp.
 */
async function requestOpenwaPairingCode(
  connection: {
    id: string;
    provider: BroadcastProvider;
    accountKey: string;
    config: Prisma.JsonValue | null;
  },
  phoneNumber: string
) {
  const sessionKey = getOpenwaSessionKey(connection);
  const digits = cleanPhone(phoneNumber);
  if (!digits) {
    throw ApiError.badRequest("Nomor WhatsApp tidak valid. Gunakan format 62812xxxxxxx.");
  }

  try {
    return await whatsappService.requestPairingCode(sessionKey, digits);
  } catch (error) {
    throw ApiError.badRequest(
      error instanceof Error
        ? `Gagal membuat kode pairing: ${error.message}`
        : "Gagal membuat kode pairing."
    );
  }
}

async function testConnectionProvider(connection: {
  channel: BroadcastChannel;
  provider: BroadcastProvider;
  config: Prisma.JsonValue | null;
  accountKey: string;
  socialAccountId?: string | null;
}) {
  const config = asConfig(connection.config);

  switch (connection.provider) {
    case "EMAIL_SMTP":
      if (!isMailEnabled()) throw new Error("SMTP backend belum dikonfigurasi.");
      await verifyMailConnection();
      return "SMTP backend terhubung.";
    case "TELEGRAM_BOT":
      return testTelegram(config);
    case "WHATSAPP_OPENWA":
      return testOpenwaGateway(connection.accountKey);
    case "INSTAGRAM_META":
      return testMetaConnection(config, "INSTAGRAM");
    case "INSTAGRAM_PRIVATE_API":
      return testOpenSourceConnection("INSTAGRAM", connection.socialAccountId ?? null);
    case "THREADS_API":
      return testOpenSourceConnection("THREADS", connection.socialAccountId ?? null);
    case "FACEBOOK_META":
      return testMetaConnection(config, "FACEBOOK");
  }
}

/**
 * Menguji koneksi provider media sosial opensource.
 *
 * Koneksi dianggap aktif bila akun tertaut punya sesi login berstatus
 * CONNECTED. Bila akun belum ditautkan, pesan error yang jelas dikembalikan
 * supaya admin tahu apa yang harus dilakukan.
 */
async function testOpenSourceConnection(
  platform: "INSTAGRAM" | "THREADS",
  socialAccountId: string | null
) {
  if (!socialAccountId) {
    throw new Error(
      `Koneksi ${platform} opensource harus ditautkan ke akun media sosial (menu Media Sosial).`
    );
  }

  const account = await prisma.socialAccount.findUnique({ where: { id: socialAccountId } });
  if (!account) throw new Error("Akun media sosial yang ditautkan tidak ditemukan.");
  if (account.sessionStatus !== "CONNECTED") {
    throw new Error(
      `Sesi akun ${account.username} belum aktif. Login dulu lewat menu Media Sosial.`
    );
  }

  return `Sesi ${platform} aktif untuk akun @${account.username}.`;
}

/**
 * Mengirim pesan lewat satu koneksi akun pengirim.
 *
 * Diekspor supaya modul Marketing memakai jalur pengiriman yang sama dengan
 * Broadcast — termasuk koneksi media sosial opensource (Instagram/Threads)
 * dan Graph API. Tanpa ini Marketing akan punya pengiriman terpisah yang
 * tidak pernah membaca akun media sosial yang sudah ditautkan admin.
 */
export async function sendThroughConnection(
  connection: ConnectionPoolItem,
  recipient: string,
  campaign: SendableCampaign
) {
  switch (connection.provider) {
    case "EMAIL_SMTP":
      if (!isMailEnabled()) throw new Error("SMTP backend belum dikonfigurasi.");
      await sendMail({
        to: recipient,
        subject: campaign.subject ?? campaign.title,
        html: campaign.message.replace(/\n/g, "<br />"),
      });
      return "";
    case "TELEGRAM_BOT":
      return sendTelegramMessage(connection.config, recipient, campaign);
    case "WHATSAPP_OPENWA":
      return sendOpenwaMessage(connection.accountKey, recipient, campaign);
    case "INSTAGRAM_META":
      return sendMetaMessage(connection.config, recipient, campaign, "INSTAGRAM");
    case "INSTAGRAM_PRIVATE_API":
      return sendOpenSourcePost(
        "INSTAGRAM",
        connection.socialAccountId ?? "",
        recipient,
        campaign
      );
    case "THREADS_API":
      return sendOpenSourcePost(
        "THREADS",
        connection.socialAccountId ?? "",
        recipient,
        campaign
      );
    case "FACEBOOK_META":
      return sendMetaMessage(connection.config, recipient, campaign, "FACEBOOK");
  }
}

function computeCampaignStats(deliveries: Array<{ status: BroadcastDeliveryStatus }>) {
  return deliveries.reduce(
    (acc, delivery) => {
      acc.total += 1;
      if (delivery.status === "SENT") acc.sent += 1;
      if (delivery.status === "FAILED") acc.failed += 1;
      if (delivery.status === "SKIPPED") acc.skipped += 1;
      if (delivery.status === "PENDING") acc.pending += 1;
      return acc;
    },
    { total: 0, sent: 0, failed: 0, skipped: 0, pending: 0 }
  );
}

function mapCampaign(row: Awaited<ReturnType<typeof listCampaigns>>[number]) {
  return row;
}

/**
 * Menyeragamkan bentuk koneksi yang dikirim ke API.
 *
 * `_count` opsional karena beberapa jalur (mis. `update`) tidak menyertakan
 * relasi terhitung — metriknya diambil dari data yang sudah ada.
 */
function mapConnectionMetrics<
  T extends {
    config: Prisma.JsonValue | null;
    _count?: { campaigns: number; deliveries: number };
  }
>(row: T) {
  const { _count, ...rest } = row;
  return {
    ...rest,
    config: asConfig(row.config),
    metrics: {
      campaigns: _count?.campaigns ?? 0,
      deliveries: _count?.deliveries ?? 0,
    },
  };
}

async function ensureSinglePrimary(channel: BroadcastChannel, keepId: string) {
  await prisma.broadcastChannelConnection.updateMany({
    where: { channel, id: { not: keepId } },
    data: { isPrimary: false },
  });
}

async function validateSelectedConnection(channel: BroadcastChannel, connectionId: string | null | undefined) {
  if (!connectionId) return null;
  const connection = await prisma.broadcastChannelConnection.findUnique({ where: { id: connectionId } });
  if (!connection) throw ApiError.badRequest("Koneksi channel tidak ditemukan.");
  if (connection.channel !== channel) {
    throw ApiError.badRequest("Koneksi tidak cocok dengan channel kampanye.");
  }
  return connection;
}

/**
 * Daftar koneksi aktif yang boleh dipakai untuk kanal tertentu.
 *
 * Diekspor supaya modul Marketing bisa memakai pool koneksi yang sama —
 * ini yang membuat Marketing benar-benar terhubung ke akun media sosial
 * (Instagram/Threads) yang sudah ditautkan lewat menu Broadcast.
 */
export async function listEligibleConnections(
  channel: BroadcastChannel,
  pinnedConnectionId?: string | null
) {
  const now = new Date();
  const rows = pinnedConnectionId
    ? await prisma.broadcastChannelConnection.findMany({
        where: { id: pinnedConnectionId, channel, isEnabled: true },
      })
    : await prisma.broadcastChannelConnection.findMany({
        where: {
          channel,
          isEnabled: true,
          OR: [{ cooldownUntil: null }, { cooldownUntil: { lte: now } }],
        },
        orderBy: [
          { isPrimary: "desc" },
          { priority: "asc" },
          { lastUsedAt: "asc" },
          { createdAt: "asc" },
        ],
      });

  return rows.map((row) => ({
    id: row.id,
    channel: row.channel,
    provider: row.provider,
    accountKey: row.accountKey,
    label: row.label,
    senderIdentity: row.senderIdentity,
    isPrimary: row.isPrimary,
    priority: row.priority,
    weight: Math.max(row.weight, 1),
    dailyLimit: row.dailyLimit,
    hourlyLimit: row.hourlyLimit,
    config: asConfig(row.config),
    lastUsedAt: row.lastUsedAt,
    socialAccountId: row.socialAccountId,
  })) satisfies ConnectionPoolItem[];
}

async function getUsageCounts(connectionIds: string[]) {
  if (connectionIds.length === 0) {
    return { hour: new Map<string, number>(), day: new Map<string, number>() };
  }

  const [hourRows, dayRows] = await Promise.all([
    prisma.broadcastDelivery.groupBy({
      by: ["connectionId"],
      where: {
        connectionId: { in: connectionIds },
        status: BroadcastDeliveryStatus.SENT,
        sentAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      },
      _count: { _all: true },
    }),
    prisma.broadcastDelivery.groupBy({
      by: ["connectionId"],
      where: {
        connectionId: { in: connectionIds },
        status: BroadcastDeliveryStatus.SENT,
        sentAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      _count: { _all: true },
    }),
  ]);

  return {
    hour: new Map(hourRows.map((row) => [row.connectionId ?? "", row._count._all])),
    day: new Map(dayRows.map((row) => [row.connectionId ?? "", row._count._all])),
  };
}

function buildWeightedPool(connections: ConnectionPoolItem[]) {
  return connections.flatMap((connection) =>
    Array.from({ length: Math.min(Math.max(connection.weight, 1), 20) }, () => connection.id)
  );
}

function canUseConnection(
  connection: ConnectionPoolItem,
  usage: { hour: Map<string, number>; day: Map<string, number> }
) {
  const hourCount = usage.hour.get(connection.id) ?? 0;
  const dayCount = usage.day.get(connection.id) ?? 0;
  if (connection.hourlyLimit && hourCount >= connection.hourlyLimit) return false;
  if (connection.dailyLimit && dayCount >= connection.dailyLimit) return false;
  return true;
}

function planConnectionRouting(
  contacts: ContactCandidate[],
  connections: ConnectionPoolItem[]
) {
  if (connections.length === 0) {
    throw ApiError.badRequest("Belum ada akun pengirim aktif untuk channel ini.");
  }

  const usage = {
    hour: new Map<string, number>(),
    day: new Map<string, number>(),
  };
  const weightedPool = buildWeightedPool(connections);
  let cursor = 0;

  return getUsageCounts(connections.map((connection) => connection.id)).then((persistedUsage) => {
    usage.hour = persistedUsage.hour;
    usage.day = persistedUsage.day;

    return contacts.map((contact) => {
      let selectedConnectionId: string | null = null;

      for (let offset = 0; offset < weightedPool.length; offset += 1) {
        const idx = (cursor + offset) % weightedPool.length;
        const candidateId = weightedPool[idx];
        const candidate = connections.find((connection) => connection.id === candidateId);
        if (!candidate || !canUseConnection(candidate, usage)) continue;
        selectedConnectionId = candidate.id;
        cursor = (idx + 1) % weightedPool.length;
        usage.hour.set(candidate.id, (usage.hour.get(candidate.id) ?? 0) + 1);
        usage.day.set(candidate.id, (usage.day.get(candidate.id) ?? 0) + 1);
        break;
      }

      if (!selectedConnectionId) {
        throw ApiError.badRequest("Semua akun pengirim telah mencapai limit atau sedang cooldown.");
      }

      return {
        contactId: contact.contactId,
        recipient: contact.recipient,
        preferredConnectionId: selectedConnectionId,
        fallbackConnectionIds: connections
          .filter((connection) => connection.id !== selectedConnectionId)
          .map((connection) => connection.id),
      } satisfies PlannedSend;
    });
  });
}

async function resolveContactsForCampaign(campaign: {
  channel: BroadcastChannel;
  audienceType: string;
  audienceFilter: Prisma.JsonValue | null;
}) {
  const tagFilter = normalizeTags(
    (asConfig(campaign.audienceFilter).tags as Prisma.JsonValue | undefined) ?? null
  );
  const contacts = await prisma.broadcastContact.findMany({
    where: {
      isActive: true,
      ...(campaign.audienceType === "CONSENTED_ONLY" || campaign.audienceType === "TAGGED"
        ? { consent: true }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: MAX_CONTACTS,
  });

  return contacts
    .filter((contact) => {
      if (campaign.audienceType !== "TAGGED" || tagFilter.length === 0) return true;
      const contactTags = normalizeTags(contact.tags);
      return tagFilter.some((tag) => contactTags.includes(tag));
    })
    .map((contact) => ({
      contactId: contact.id,
      recipient: getRecipient(contact, campaign.channel),
      name: contact.name,
    }))
    .filter((contact): contact is ContactCandidate => Boolean(contact.recipient));
}

export async function syncBroadcastContactFromInquiry(params: {
  inquiryId: string;
  name: string;
  email: string;
  phone?: string | null;
  marketingConsent: boolean;
  preferredChannel?: BroadcastChannel | null;
}) {
  const phone = cleanPhone(params.phone);
  const canCreate =
    Boolean(cleanString(params.email)) ||
    Boolean(phone) ||
    Boolean(params.preferredChannel === "TELEGRAM");

  if (!params.marketingConsent || !canCreate) return null;

  return prisma.broadcastContact.upsert({
    where: { inquiryId: params.inquiryId },
    update: {
      name: params.name,
      email: params.email,
      phone,
      preferredChannel: params.preferredChannel ?? null,
      consent: true,
      consentSource: "public-contact-form",
      isActive: true,
    },
    create: {
      inquiryId: params.inquiryId,
      name: params.name,
      email: params.email,
      phone,
      preferredChannel: params.preferredChannel ?? null,
      consent: true,
      consentSource: "public-contact-form",
      isActive: true,
      tags: ["inquiry", "website"] as Prisma.JsonArray,
    },
  });
}

export async function listConnections() {
  const rows = await prisma.broadcastChannelConnection.findMany({
    orderBy: [
      { channel: "asc" },
      { isPrimary: "desc" },
      { priority: "asc" },
      { createdAt: "asc" },
    ],
    include: {
      _count: {
        select: { campaigns: true, deliveries: true },
      },
    },
  });

  return rows.map(mapConnectionMetrics);
}

/**
 * Ambil satu koneksi pengirim beserta provider-nya.
 *
 * Dipakai oleh OAuth Meta untuk memastikan token hanya bisa ditempel ke
 * koneksi yang memang memakai provider Meta.
 */
export async function getConnection(id: string) {
  const row = await prisma.broadcastChannelConnection.findUnique({
    where: { id },
  });
  if (!row) throw ApiError.notFound("Koneksi pengirim tidak ditemukan.");
  return row;
}

export async function createConnection(input: BroadcastConnectionCreateInput) {
  assertProviderMatchesChannel(input.channel, input.provider);

  const created = await prisma.$transaction(async (tx) => {
    const connection = await tx.broadcastChannelConnection.create({
      data: {
        channel: input.channel,
        provider: input.provider,
        mode: input.mode,
        accountKey: input.accountKey,
        label: input.label,
        senderIdentity: cleanString(input.senderIdentity),
        isEnabled: input.isEnabled ?? false,
        isPrimary: input.isPrimary ?? false,
        priority: input.priority ?? 100,
        weight: input.weight ?? 1,
        dailyLimit: input.dailyLimit ?? null,
        hourlyLimit: input.hourlyLimit ?? null,
        cooldownUntil: parseDate(input.cooldownUntil),
        // `DbNull` menulis SQL NULL, bukan nilai JSON `null`. Pada kolom JSONB
        // PostgreSQL keduanya nilai yang berbeda, jadi pilihannya harus eksplisit.
        config:
          normalizeConnectionConfig(input.config) !== undefined
            ? normalizeConnectionConfig(input.config)!
            : Prisma.DbNull,
        // Akun media sosial opensource yang dipakai koneksi ini.
        socialAccountId: cleanString(input.socialAccountId),
      },
      include: {
        _count: {
          select: { campaigns: true, deliveries: true },
        },
      },
    });

    if (connection.isPrimary) {
      await tx.broadcastChannelConnection.updateMany({
        where: { channel: input.channel, id: { not: connection.id } },
        data: { isPrimary: false },
      });
    }

    return connection;
  });

  return mapConnectionMetrics(created);
}

export async function updateConnection(id: string, input: BroadcastConnectionUpdateInput) {
  const existing = await prisma.broadcastChannelConnection.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Broadcast connection not found");

  const provider = input.provider ?? existing.provider;
  assertProviderMatchesChannel(existing.channel, provider);

  const updated = await prisma.$transaction(async (tx) => {
    const connection = await tx.broadcastChannelConnection.update({
      where: { id },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.provider !== undefined ? { provider } : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.senderIdentity !== undefined
          ? { senderIdentity: cleanString(input.senderIdentity) }
          : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.weight !== undefined ? { weight: input.weight } : {}),
        ...(input.dailyLimit !== undefined ? { dailyLimit: input.dailyLimit ?? null } : {}),
        ...(input.hourlyLimit !== undefined ? { hourlyLimit: input.hourlyLimit ?? null } : {}),
        ...(input.cooldownUntil !== undefined
          ? { cooldownUntil: parseDate(input.cooldownUntil) }
          : {}),
        ...(input.config !== undefined
          ? { config: normalizeConnectionConfig(input.config)! }
          : {}),
        ...(input.socialAccountId !== undefined
          ? { socialAccountId: cleanString(input.socialAccountId) }
          : {}),
        ...(input.isEnabled === false
          ? {
              status: BroadcastConnectionStatus.DISCONNECTED,
              statusMessage: "Akun pengirim dinonaktifkan.",
            }
          : {}),
      },
      include: {
        _count: {
          select: { campaigns: true, deliveries: true },
        },
      },
    });

    if (input.isPrimary === true) {
      await tx.broadcastChannelConnection.updateMany({
        where: { channel: existing.channel, id: { not: id } },
        data: { isPrimary: false },
      });
    }

    return connection;
  });

  return mapConnectionMetrics(updated);
}

function slugifyAccountKey(value: string) {
  const slug = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "wa";
}

/** Account key unik per channel — dipakai juga sebagai nama session di gateway. */
async function nextAvailableAccountKey(channel: BroadcastChannel, base: string) {
  const taken = await prisma.broadcastChannelConnection.findMany({
    where: { channel, accountKey: { startsWith: base } },
    select: { accountKey: true },
  });
  const used = new Set(taken.map((row) => row.accountKey));
  if (!used.has(base)) return base;
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

/**
 * Jalur cepat "hubungkan WhatsApp": admin cukup memberi nama perangkat.
 *
 * Gateway OpenWA berdiri sendiri — jadi TIDAK ada URL
 * gateway atau API key yang perlu diisi. Form cukup minta nama perangkat,
 * lalu QR (atau kode pairing) langsung terbit.
 *
 * PENTING — jangan menunggu engine siap di dalam request ini.
 *
 * Boot engine WhatsApp Web di sisi OpenWA butuh 7-60 detik. Kalau request
 * HTTP ikut menunggu, admin terkunci di tombol "Menyiapkan..." selama itu, dan
 * server action frontend bisa kena batas waktu 15 detik. Jadi:
 *
 * 1. Akun dibuat di database dan langsung dikembalikan.
 * 2. Penyalaan engine dijalankan di latar (fire-and-forget).
 * 3. Panel admin mem-poll status session (yang read-only) dan QR muncul
 *    begitu OpenWA menerbitkannya.
 */
export async function quickConnectWhatsApp(input: {
  label: string;
  senderIdentity?: string | null;
  isPrimary?: boolean;
}): Promise<{
  connection: ReturnType<typeof mapConnectionMetrics>;
  session: BroadcastConnectionSession | null;
}> {
  const accountKey = await nextAvailableAccountKey(
    BroadcastChannel.WHATSAPP,
    slugifyAccountKey(input.label)
  );

  const connection = await prisma.$transaction(async (tx) => {
    const created = await tx.broadcastChannelConnection.create({
      data: {
        channel: BroadcastChannel.WHATSAPP,
        provider: BroadcastProvider.WHATSAPP_OPENWA,
        mode: "EXPERIMENTAL",
        accountKey,
        label: input.label,
        senderIdentity: cleanPhone(input.senderIdentity) ?? cleanString(input.senderIdentity),
        isEnabled: true,
        isPrimary: input.isPrimary ?? false,
        status: BroadcastConnectionStatus.DISCONNECTED,
        statusMessage: "Menyiapkan sesi WhatsApp. Tunggu sebentar...",
        // Gateway bersifat lokal — hanya nama session yang perlu disimpan.
        config: { session: accountKey } as Prisma.InputJsonValue,
      },
      include: { _count: { select: { campaigns: true, deliveries: true } } },
    });

    if (created.isPrimary) {
      await tx.broadcastChannelConnection.updateMany({
        where: { channel: BroadcastChannel.WHATSAPP, id: { not: created.id } },
        data: { isPrimary: false },
      });
    }

    return created;
  });

  // Penyalaan engine dijalankan di latar supaya request ini selesai cepat.
  // Kegagalan dicatat di status koneksi — akun tetap ada dan admin bisa
  // menekan "Mulai" lagi dari kartu perangkat.
  void startOpenwaSession(connection)
    .then(async (session) => {
      await syncConnectionSessionStatus(connection.id, session);
    })
    .catch(async (error) => {
      const message =
        error instanceof Error ? error.message : "Gateway OpenWA tidak merespons.";
      logger.error(`[Broadcast] Gagal menyiapkan session OpenWA ${accountKey}:`, error);
      await prisma.broadcastChannelConnection
        .update({
          where: { id: connection.id },
          data: {
            status: BroadcastConnectionStatus.ERROR,
            statusMessage: message,
            lastCheckedAt: new Date(),
          },
        })
        .catch((updateError) => {
          logger.error(
            "[Broadcast] Gagal menyimpan status error session OpenWA:",
            updateError
          );
        });
    });

  return { connection: mapConnectionMetrics(connection), session: null };
}

export async function deleteConnection(id: string) {
  const connection = await prisma.broadcastChannelConnection.findUnique({ where: { id } });
  if (!connection) throw ApiError.notFound("Broadcast connection not found");

  // Session gateway ikut diputus supaya perangkat tidak tertinggal tertaut.
  if (connection.provider === "WHATSAPP_OPENWA") {
    try {
      await disconnectOpenwaSession(connection);
    } catch {
      // Gateway mati bukan alasan untuk menahan penghapusan akun lokal.
    }

    // Berkas kredensial juga dihapus. Tanpa ini, perangkat baru dengan
    // accountKey sama akan mewarisi kredensial setengah jadi — WhatsApp
    // membalas 401 dan akun ikut ter-logout di ponsel.
    try {
      await whatsappService.purgeSession(connection.accountKey);
    } catch (error) {
      logger.error("[Broadcast] Gagal membersihkan berkas session:", error);
    }
  }

  // Campaign & delivery memakai onDelete: SetNull, jadi riwayat tetap utuh.
  await prisma.broadcastChannelConnection.delete({ where: { id } });
  return { id };
}

export async function testConnection(id: string) {
  const connection = await prisma.broadcastChannelConnection.findUnique({ where: { id } });
  if (!connection) throw ApiError.notFound("Broadcast connection not found");

  let status: BroadcastConnectionStatus = BroadcastConnectionStatus.CONNECTED;
  let statusMessage = "Koneksi siap digunakan.";

  try {
    statusMessage = await testConnectionProvider(connection);
  } catch (error) {
    status = BroadcastConnectionStatus.ERROR;
    statusMessage = error instanceof Error ? error.message : "Koneksi gagal diuji.";
  }

  return prisma.broadcastChannelConnection.update({
    where: { id },
    data: {
      status,
      statusMessage,
      lastCheckedAt: new Date(),
    },
  });
}

async function requireOpenwaConnection(id: string) {
  const connection = await prisma.broadcastChannelConnection.findUnique({ where: { id } });
  if (!connection) throw ApiError.notFound("Broadcast connection not found");
  if (connection.provider !== "WHATSAPP_OPENWA") {
    throw ApiError.badRequest("QR session hanya tersedia untuk akun WhatsApp OpenWA.");
  }
  return connection;
}

export async function getConnectionSession(id: string) {
  const connection = await requireOpenwaConnection(id);

  try {
    const session = await readOpenwaSessionState(connection);

    // Sesi belum ada di gateway = engine belum naik (dinyalakan di latar).
    // Balas placeholder "menyiapkan" supaya panel admin tidak salah
    // menampilkan "terputus" lalu membuat admin mengira pairing gagal.
    if (!session) {
      return preparingSession(connection.accountKey);
    }

    await syncConnectionSessionStatus(connection.id, session);
    return session;
  } catch (error) {
    // Tanpa try/catch, kegagalan gateway (socket belum siap, berkas session
    // rusak, dsb.) jatuh ke errorHandler dan dibalas 500 "Internal server
    // error" — admin tidak pernah tahu apa yang sebenarnya salah.
    throw toGatewayApiError(error, "Gagal membaca status session WhatsApp.");
  }
}

/**
 * Sesi placeholder untuk perangkat yang engine-nya sedang dinyalakan.
 *
 * Dipakai saat session belum ada di gateway (engine belum naik). Statusnya
 * `QR_READY` dengan pesan "menyiapkan" — bukan `DISCONNECTED`, karena
 * "terputus" akan membuat admin mengira pairing gagal.
 */
function preparingSession(sessionKey: string): BroadcastConnectionSession {
  return {
    sessionKey,
    state: "QR_READY",
    qrCodeDataUrl: null,
    qrCodeText: null,
    pairingCode: null,
    phoneNumber: null,
    displayName: null,
    message: "Menyiapkan sesi WhatsApp. Tunggu sebentar...",
    canScanQr: false,
    qrExpiresAt: null,
    lastSyncedAt: new Date().toISOString(),
  };
}

/**
 * Memulai engine OpenWA untuk sebuah koneksi.
 *
 * Boot engine butuh 7-60 detik, jadi request ini TIDAK menunggu engine siap.
 * Penyalaan berjalan di latar; admin mem-poll status (jalur baca) sampai QR
 * muncul. Status awal yang dikembalikan apa adanya — supaya panel admin
 * bisa langsung menampilkan "Menyiapkan sesi...".
 */
export async function startConnectionSession(id: string) {
  const connection = await requireOpenwaConnection(id);

  // Status saat ini dibaca dulu supaya UI tidak menunggu apa pun. Kalau
  // session belum ada di gateway, pakai placeholder "menyiapkan".
  const current = await readOpenwaSessionState(connection).catch(() => null);
  const snapshot =
    current && (current.qrCodeDataUrl || current.pairingCode)
      ? current
      : preparingSession(connection.accountKey);

  void startOpenwaSession(connection)
    .then(async (session) => {
      await syncConnectionSessionStatus(connection.id, session);
    })
    .catch(async (error) => {
      const message =
        error instanceof Error ? error.message : "Gagal memulai session WhatsApp.";
      logger.error(`[Broadcast] Gagal memulai session OpenWA ${connection.accountKey}:`, error);
      await prisma.broadcastChannelConnection
        .update({
          where: { id: connection.id },
          data: {
            status: BroadcastConnectionStatus.ERROR,
            statusMessage: message,
            lastCheckedAt: new Date(),
          },
        })
        .catch(() => undefined);
    });

  return snapshot;
}

/**
 * Meminta QR baru.
 *
 * Seperti `startConnectionSession`, penyalaan engine berjalan di latar —
 * permintaan tidak menunggu QR terbit.
 */
export async function refreshConnectionSessionQr(id: string) {
  const connection = await requireOpenwaConnection(id);

  const current = await readOpenwaSessionState(connection).catch(() => null);
  const snapshot =
    current && (current.qrCodeDataUrl || current.pairingCode)
      ? current
      : preparingSession(connection.accountKey);

  void refreshOpenwaSessionQr(connection)
    .then(async (session) => {
      await syncConnectionSessionStatus(connection.id, session);
    })
    .catch(async (error) => {
      const message =
        error instanceof Error ? error.message : "Gagal memperbarui QR WhatsApp.";
      logger.error(
        `[Broadcast] Gagal memperbarui QR session ${connection.accountKey}:`,
        error
      );
      await prisma.broadcastChannelConnection
        .update({
          where: { id: connection.id },
          data: {
            status: BroadcastConnectionStatus.ERROR,
            statusMessage: message,
            lastCheckedAt: new Date(),
          },
        })
        .catch(() => undefined);
    });

  return snapshot;
}

export async function requestConnectionPairingCode(id: string, phoneNumber: string) {
  const connection = await requireOpenwaConnection(id);

  try {
    const session = await requestOpenwaPairingCode(connection, phoneNumber);
    await syncConnectionSessionStatus(connection.id, session);
    return session;
  } catch (error) {
    throw toGatewayApiError(error, "Gagal membuat kode pairing WhatsApp.");
  }
}

export async function disconnectConnectionSession(id: string) {
  const connection = await requireOpenwaConnection(id);
  return disconnectOpenwaSession(connection);
}

export async function deleteCampaign(id: string) {
  const campaign = await prisma.broadcastCampaign.findUnique({ where: { id } });
  if (!campaign) throw ApiError.notFound("Broadcast campaign not found");
  if (campaign.status === BroadcastCampaignStatus.SENDING) {
    throw ApiError.badRequest("Kampanye sedang berjalan, tunggu sampai selesai.");
  }

  // Delivery ikut terhapus lewat onDelete: Cascade.
  await prisma.broadcastCampaign.delete({ where: { id } });
  return { id };
}

/** Kontak yang ditambahkan manual — mis. daftar klien lama di luar form publik. */
export async function createContact(input: BroadcastContactInput) {
  const phone = cleanPhone(input.phone);
  const email = cleanString(input.email);
  const telegramChatId = cleanString(input.telegramChatId);
  const instagramHandle = cleanString(input.instagramHandle);
  const threadsHandle = cleanString(input.threadsHandle);
  const facebookPageScopedId = cleanString(input.facebookPageScopedId);

  // Semua kanal yang punya kolom di tabel BroadcastContact ikut diperiksa.
  // Sebelumnya Instagram/Threads/Facebook tidak ikut, sehingga kontak dengan
  // handle media sosial saja ditolak — padahal handle itu adalah alamat
  // penerima yang dipakai kanal tersebut.
  if (!email && !phone && !telegramChatId && !instagramHandle && !threadsHandle && !facebookPageScopedId) {
    throw ApiError.badRequest(
      "Isi minimal satu kanal: email, nomor WhatsApp, Telegram chat id, atau handle media sosial."
    );
  }

  return prisma.broadcastContact.create({
    data: {
      name: input.name,
      email,
      phone,
      telegramChatId,
      instagramHandle,
      threadsHandle,
      facebookPageScopedId,
      preferredChannel: input.preferredChannel ?? null,
      consent: input.consent ?? false,
      consentSource: input.consent ? "admin-manual" : null,
      notes: cleanString(input.notes),
      tags: (input.tags?.length ? input.tags : ["manual"]) as Prisma.InputJsonValue,
      isActive: true,
    },
  });
}

export async function updateContact(id: string, input: BroadcastContactUpdateInput) {
  const existing = await prisma.broadcastContact.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Broadcast contact not found");

  return prisma.broadcastContact.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: cleanString(input.email) } : {}),
      ...(input.phone !== undefined ? { phone: cleanPhone(input.phone) } : {}),
      ...(input.telegramChatId !== undefined
        ? { telegramChatId: cleanString(input.telegramChatId) }
        : {}),
      ...(input.instagramHandle !== undefined
        ? { instagramHandle: cleanString(input.instagramHandle) }
        : {}),
      ...(input.threadsHandle !== undefined
        ? { threadsHandle: cleanString(input.threadsHandle) }
        : {}),
      ...(input.facebookPageScopedId !== undefined
        ? { facebookPageScopedId: cleanString(input.facebookPageScopedId) }
        : {}),
      ...(input.preferredChannel !== undefined
        ? { preferredChannel: input.preferredChannel ?? null }
        : {}),
      ...(input.consent !== undefined
        ? { consent: input.consent, consentSource: input.consent ? existing.consentSource ?? "admin-manual" : null }
        : {}),
      ...(input.notes !== undefined ? { notes: cleanString(input.notes) } : {}),
      ...(input.tags !== undefined ? { tags: input.tags as Prisma.InputJsonValue } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

/** Penghapusan bersifat lunak: riwayat delivery tetap bisa diaudit. */
export async function deactivateContact(id: string) {
  const existing = await prisma.broadcastContact.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Broadcast contact not found");

  await prisma.broadcastContact.update({
    where: { id },
    data: { isActive: false, consent: false },
  });
  return { id };
}

export async function listContacts() {
  const rows = await prisma.broadcastContact.findMany({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: {
      _count: {
        select: { deliveries: true },
      },
    },
  });

  return rows.map(({ _count, ...row }) => ({
    ...row,
    tags: normalizeTags(row.tags),
    metrics: { deliveries: _count.deliveries },
  }));
}

export async function listCampaigns() {
  const rows = await prisma.broadcastCampaign.findMany({
    orderBy: [{ createdAt: "desc" }],
    take: 50,
    include: {
      connection: true,
      createdBy: { select: { id: true, name: true, email: true } },
      deliveries: { select: { status: true } },
      template: { select: { id: true, name: true, category: true } },
    },
  });

  return rows.map(({ deliveries, ...row }) => ({
    ...row,
    audienceFilter: asConfig(row.audienceFilter),
    connection: row.connection
      ? { ...row.connection, config: asConfig(row.connection.config) }
      : null,
    stats: computeCampaignStats(deliveries),
  }));
}

/**
 * Detail pengiriman (delivery) untuk satu kampanye.
 *
 * Panel admin butuh melihat penerima mana yang gagal dan alasannya — tanpa
 * itu, kampanye berstatus `PARTIAL` atau `FAILED` tidak bisa ditindaklanjuti.
 * Data diambil terpisah dari `listCampaigns` supaya daftar kampanye tetap
 * ringan (hanya agregat status), sedangkan tabel detail hanya dimuat saat
 * admin benar-benar membuka sebuah kampanye.
 *
 * Halaman dibatasi supaya tweaks bahasa tidak bisa menarik seluruh riwayat
 * pengiriman ke satu browser.
 */
export async function listCampaignDeliveries(
  campaignId: string,
  options: { status?: BroadcastDeliveryStatus; limit?: number } = {}
) {
  const campaign = await prisma.broadcastCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, title: true, channel: true, status: true },
  });
  if (!campaign) throw ApiError.notFound("Broadcast campaign not found");

  const limit = Math.min(Math.max(options.limit ?? 200, 1), 500);

  const [rows, grouped] = await Promise.all([
    prisma.broadcastDelivery.findMany({
      where: {
        campaignId,
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      take: limit,
      include: {
        contact: { select: { id: true, name: true } },
        connection: { select: { id: true, label: true, provider: true } },
      },
    }),
    prisma.broadcastDelivery.groupBy({
      by: ["status"],
      where: { campaignId },
      _count: { _all: true },
    }),
  ]);

  const counts: Record<string, number> = {
    PENDING: 0,
    SENT: 0,
    FAILED: 0,
    SKIPPED: 0,
  };
  for (const entry of grouped) {
    counts[entry.status] = entry._count._all;
  }

  return {
    campaign,
    counts,
    total: Object.values(counts).reduce((sum, value) => sum + value, 0),
    deliveries: rows.map((row) => ({
      id: row.id,
      recipient: row.recipient,
      status: row.status,
      externalId: row.externalId,
      errorMessage: row.errorMessage,
      sentAt: row.sentAt,
      createdAt: row.createdAt,
      contact: row.contact,
      connection: row.connection,
    })),
  };
}

/**
 * Mengganti placeholder pesan dengan data penerima.
 *
 * Placeholder yang tidak punya data dibiarkan apa adanya supaya admin melihat
 * kesalahan dengan jelas, bukan pesan yang diam-diam kehilangan bagian penting.
 *
 * Implementasi ini identik dengan `renderTemplate` di modul template WhatsApp —
 * dipakai satu helper yang sama supaya perilaku placeholder di dua tempat
 * tidak pernah berbeda.
 */
function renderTemplateVariables(content: string, variables: Record<string, string>) {
  return renderTemplate(content, variables);
}

/**
 * Mengambil template WhatsApp yang dirujuk.
 *
 * Template yang tidak ada tidak boleh menggagalkan pembuatan kampanye — admin
 * tetap bisa menulis pesan sendiri. Penghitung pemakaian naik saat template
 * benar-benar dipakai untuk mengirim.
 */
async function resolveTemplate(templateId: string | null | undefined) {
  if (!templateId) return null;
  const template = await prisma.whatsAppTemplate.findUnique({ where: { id: templateId } });
  if (!template) throw ApiError.badRequest("Template WhatsApp tidak ditemukan.");
  return template;
}

export async function createCampaign(userId: string, input: BroadcastCampaignInput) {
  const connection = await validateSelectedConnection(input.channel, input.connectionId);
  const template = await resolveTemplate(input.templateId);

  return prisma.broadcastCampaign.create({
    data: {
      title: input.title,
      channel: input.channel,
      connectionId: connection?.id ?? null,
      audienceType: input.audienceType,
      audienceFilter: input.tags?.length
        ? ({ tags: input.tags } as Prisma.InputJsonValue)
        : Prisma.DbNull,
      subject: input.subject ?? null,
      // Isi pesan disimpan penuh supaya riwayat kampanye tidak berubah saat
      // template diedit di kemudian hari.
      message: input.message || template?.content || "",
      templateId: template?.id ?? null,
      mediaUrl: cleanString(input.mediaUrl),
      createdById: userId,
    },
  });
}

export async function updateCampaign(id: string, input: BroadcastCampaignUpdateInput) {
  const existing = await prisma.broadcastCampaign.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Broadcast campaign not found");
  if (existing.status === BroadcastCampaignStatus.SENT) {
    throw ApiError.badRequest("Kampanye yang sudah terkirim tidak dapat diubah.");
  }

  const channel = input.channel ?? existing.channel;
  let connectionId = existing.connectionId;

  if (input.connectionId !== undefined) {
    const connection = await validateSelectedConnection(channel, input.connectionId);
    connectionId = connection?.id ?? null;
  } else if (input.channel && existing.connectionId) {
    const existingConnection = await prisma.broadcastChannelConnection.findUnique({
      where: { id: existing.connectionId },
    });
    if (!existingConnection || existingConnection.channel !== channel) {
      connectionId = null;
    }
  }

  return prisma.broadcastCampaign.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.channel !== undefined ? { channel } : {}),
      ...(input.audienceType !== undefined ? { audienceType: input.audienceType } : {}),
      ...(input.tags !== undefined
        ? {
            audienceFilter: input.tags.length
              ? ({ tags: input.tags } as Prisma.InputJsonValue)
              : Prisma.DbNull,
          }
        : {}),
      ...(input.subject !== undefined ? { subject: input.subject ?? null } : {}),
      ...(input.message !== undefined ? { message: input.message } : {}),
      ...(input.mediaUrl !== undefined ? { mediaUrl: cleanString(input.mediaUrl) } : {}),
      ...(input.connectionId !== undefined || input.channel !== undefined
        ? { connectionId }
        : {}),
    },
  });
}

export async function sendCampaign(id: string, force = false) {
  const campaign = await prisma.broadcastCampaign.findUnique({
    where: { id },
    include: { connection: true },
  });
  if (!campaign) throw ApiError.notFound("Broadcast campaign not found");
  if (campaign.status === BroadcastCampaignStatus.SENT && !force) {
    throw ApiError.badRequest("Kampanye ini sudah pernah dikirim.");
  }

  const contacts = await resolveContactsForCampaign(campaign);
  if (contacts.length === 0) {
    throw ApiError.badRequest("Belum ada kontak yang cocok untuk channel kampanye ini.");
  }

  const connections = await listEligibleConnections(campaign.channel, campaign.connectionId);
  if (connections.length === 0) {
    throw ApiError.badRequest("Belum ada akun pengirim aktif untuk channel kampanye ini.");
  }

  const routingPlan = await planConnectionRouting(contacts, connections);
  const connectionMap = new Map(connections.map((connection) => [connection.id, connection]));
  const sendableCampaign: SendableCampaign = {
    title: campaign.title,
    subject: campaign.subject,
    message: campaign.message,
    mediaUrl: campaign.mediaUrl ?? null,
    // Penyebut (@handle) diambil dari audiens kampanye. Untuk kanal media
    // sosial opensource, satu post cukup dan semua handle disebut sekaligus.
    socialMentions: contacts
      .map((contact) => contact.recipient)
      .filter((handle) => handle && !handle.includes("@") && /^[a-zA-Z0-9._]+$/.test(handle))
      .slice(0, 20),
  };

  // Nama kontak ikut dibawa ke rencana pengiriman supaya placeholder
  // template bisa diganti per-penerima.
  const contactNameById = new Map(contacts.map((contact) => [contact.contactId, contact.name]));

  await prisma.broadcastCampaign.update({
    where: { id },
    data: {
      status: BroadcastCampaignStatus.SENDING,
      sentAt: null,
    },
  });

  if (force || campaign.status !== BroadcastCampaignStatus.SENT) {
    await prisma.broadcastDelivery.deleteMany({ where: { campaignId: id } });
  }

  let attempts: DeliveryAttempt[] = [];

  /**
   * Cache publikasi per koneksi media sosial opensource.
   *
   * Provider opensource mempublikasikan post ke feed akun sendiri — bukan
   * mengirim DM ke tiap kontak. Tanpa cache ini, satu kampanye ke 50 kontak
   * akan membuat 50 post identik di feed. Peta ini menyimpan promise yang
   * sedang berjalan, jadi panggilan bersamaan menunggu hasil yang sama.
   */
  const openSourcePublishCache = new Map<string, Promise<string>>();

  try {
    attempts = await runInBatches(routingPlan, 5, async (planned) => {
      const orderedConnectionIds = [planned.preferredConnectionId, ...planned.fallbackConnectionIds];
      let lastError = "Pengiriman gagal.";

      for (const connectionId of orderedConnectionIds) {
        const connection = connectionMap.get(connectionId);
        if (!connection) continue;

        try {
          // Placeholder template diganti per-penerima (mis. {{nama}}).
          const personalized = {
            ...sendableCampaign,
            message: renderTemplateVariables(sendableCampaign.message, {
              nama: contactNameById.get(planned.contactId) ?? "",
            }),
          };

          if (isOpenSourceSocialProvider(connection.provider)) {
            // Satu post untuk satu koneksi — penerima berikutnya memakai
            // hasil publikasi yang sama.
            const cached = openSourcePublishCache.get(connection.id);
            if (cached) {
              const externalId = await cached;
              return {
                contactId: planned.contactId,
                recipient: planned.recipient,
                status: BroadcastDeliveryStatus.SKIPPED,
                externalId,
                sentAt: new Date(),
                connectionId: connection.id,
              } satisfies DeliveryAttempt;
            }

            const publishPromise = sendThroughConnection(
              connection,
              planned.recipient,
              personalized
            );
            openSourcePublishCache.set(connection.id, publishPromise);

            try {
              const externalId = await publishPromise;
              return {
                contactId: planned.contactId,
                recipient: planned.recipient,
                status: BroadcastDeliveryStatus.SENT,
                externalId,
                sentAt: new Date(),
                connectionId: connection.id,
              } satisfies DeliveryAttempt;
            } catch (error) {
              // Publikasi gagal — cache dibuang supaya fallback koneksi lain
              // masih punya kesempatan mencoba.
              openSourcePublishCache.delete(connection.id);
              throw error;
            }
          }

          const externalId = await sendThroughConnection(connection, planned.recipient, personalized);
          return {
            contactId: planned.contactId,
            recipient: planned.recipient,
            status: BroadcastDeliveryStatus.SENT,
            externalId,
            sentAt: new Date(),
            connectionId: connection.id,
          } satisfies DeliveryAttempt;
        } catch (error) {
          lastError = error instanceof Error ? error.message : "Pengiriman gagal.";
        }
      }

      return {
        contactId: planned.contactId,
        recipient: planned.recipient,
        status: BroadcastDeliveryStatus.FAILED,
        errorMessage: lastError,
        connectionId: planned.preferredConnectionId,
      } satisfies DeliveryAttempt;
    });
  } catch (error) {
    await prisma.broadcastCampaign.update({
      where: { id },
      data: {
        status: BroadcastCampaignStatus.FAILED,
        sentAt: null,
      },
    });
    throw ApiError.badRequest(error instanceof Error ? error.message : "Pengiriman kampanye gagal.");
  }

  if (attempts.length > 0) {
    await prisma.broadcastDelivery.createMany({
      data: attempts.map((attempt) => ({
        campaignId: campaign.id,
        channel: campaign.channel,
        recipient: attempt.recipient,
        status: attempt.status,
        externalId: attempt.externalId,
        errorMessage: attempt.errorMessage,
        sentAt: attempt.sentAt,
        contactId: attempt.contactId,
        connectionId: attempt.connectionId ?? null,
      })),
    });
  }

  const usedConnectionIds = Array.from(
    new Set(
      attempts
        .filter((attempt) => attempt.status === BroadcastDeliveryStatus.SENT)
        .map((attempt) => attempt.connectionId)
        .filter((value): value is string => Boolean(value))
    )
  );

  if (usedConnectionIds.length > 0) {
    await prisma.broadcastChannelConnection.updateMany({
      where: { id: { in: usedConnectionIds } },
      data: { lastUsedAt: new Date() },
    });
  }

  const sentCount = attempts.filter((attempt) => attempt.status === BroadcastDeliveryStatus.SENT).length;
  const failedCount = attempts.filter((attempt) => attempt.status === BroadcastDeliveryStatus.FAILED).length;
  const dominantConnectionId =
    attempts.find((attempt) => attempt.status === BroadcastDeliveryStatus.SENT)?.connectionId ??
    campaign.connectionId;

  // Template yang dipakai naik satu kali per kampanye (bukan per penerima),
  // supaya angka pemakaian tetap masuk akal.
  if (campaign.templateId && sentCount > 0) {
    await prisma.whatsAppTemplate
      .update({
        where: { id: campaign.templateId },
        data: { usageCount: { increment: 1 } },
      })
      .catch(() => {
        // Template yang terhapus tidak boleh menggagalkan hasil pengiriman.
      });
  }

  const nextStatus =
    sentCount > 0 && failedCount === 0
      ? BroadcastCampaignStatus.SENT
      : sentCount > 0
        ? BroadcastCampaignStatus.PARTIAL
        : BroadcastCampaignStatus.FAILED;

  return prisma.broadcastCampaign.update({
    where: { id },
    data: {
      status: nextStatus,
      sentAt: sentCount > 0 ? new Date() : null,
      connectionId: dominantConnectionId ?? null,
    },
    include: {
      connection: true,
      // `errorMessage` ikut diambil supaya admin bisa melihat penyebab
      // kegagalan tanpa harus membuka log server.
      deliveries: { select: { status: true, errorMessage: true, recipient: true } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
  });
}

export async function getOverview() {
  const [connections, contacts, campaigns] = await Promise.all([
    listConnections(),
    listContacts(),
    listCampaigns(),
  ]);

  const summary = {
    totalContacts: contacts.length,
    consentedContacts: contacts.filter((contact) => contact.consent).length,
    enabledConnections: connections.filter((connection) => connection.isEnabled).length,
    activeChannels: new Set(
      connections.filter((connection) => connection.isEnabled).map((connection) => connection.channel)
    ).size,
    draftCampaigns: campaigns.filter((campaign) => campaign.status === "DRAFT").length,
    sentCampaigns: campaigns.filter((campaign) => campaign.status === "SENT").length,
    partialCampaigns: campaigns.filter((campaign) => campaign.status === "PARTIAL").length,
  };

  return {
    summary,
    connections,
    contacts,
    campaigns: campaigns.map(mapCampaign),
  };
}
