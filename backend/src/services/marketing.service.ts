import { Prisma } from "@prisma/client";
import type {
  BroadcastChannel,
  DiscountType,
  MarketingCampaignStatus,
  MarketingCampaignType,
  OfferStatus,
  OfferType,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { logger } from "@/lib/logger";
import type { MarketingContact } from "@prisma/client";
import {
  listEligibleConnections,
  sendThroughConnection,
  type ConnectionPoolItem,
  type SendableCampaign,
} from "@/services/broadcast.service";
import type {
  MarketingChannel,
  MarketingCampaignInput,
  MarketingCampaignUpdateInput,
  MarketingContactInput,
  MarketingContactUpdateInput,
  MarketingContactImportInput,
  MarketingTemplateInput,
  MarketingTemplateUpdateInput,
  MarketingOfferInput,
  MarketingOfferUpdateInput,
  MarketingBroadcastListInput,
  MarketingBroadcastListUpdateInput,
  MarketingBroadcastListAddContactsInput,
  MarketingAnalyticsQuery,
} from "@/validators/marketing.validator";

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Menormalkan nomor telepon ke format internasional tanpa "+".
 *
 * Nomor lokal Indonesia "0812-3456-7890" diubah jadi "6281234567890" supaya
 * bisa langsung dipakai gateway OpenWA. Tanpa ini pesan WhatsApp gagal
 * terkirim karena gateway tidak mengenali format lokal.
 */
function cleanPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return "62" + digits;
  return digits;
}

function asConfig(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asArray(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v)).filter(Boolean);
}

/**
 * Membaca daftar URL media dari kolom JSON `media`.
 *
 * Format kolom ini tidak konsisten historis:
 * - array URL polos          → `["https://…/a.jpg"]`
 * - array objek media        → `[{ "type": "image", "url": "https://…" }]`
 *
 * Karena `asConfig` selalu mengembalikan objek kosong untuk array, memakai
 * satu helper ini membuat pembacaan media tidak pernah kehilangan data.
 */
function extractMediaUrls(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const url = (item as Record<string, unknown>).url;
        return typeof url === "string" ? url.trim() : "";
      }
      return "";
    })
    .filter((url) => url.length > 0);
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Pemetaan kanal Marketing ke kanal Broadcast.
 *
 * Keduanya memakai satu sumber akun pengirim, jadi pemetaannya harus eksplisit.
 * Kanal OFFER tidak punya akun pengirim karena kanal ini hanya untuk kampanye
 * yang materinya memakai penawaran promo, sehingga ditandai null.
 */
const CHANNEL_TO_BROADCAST: Record<MarketingChannel, BroadcastChannel | null> = {
  WHATSAPP: "WHATSAPP",
  EMAIL: "EMAIL",
  INSTAGRAM: "INSTAGRAM",
  FACEBOOK: "FACEBOOK",
  TELEGRAM: "TELEGRAM",
  THREADS: "THREADS",
};

/** Daftar kanal yang punya akun pengirim (tanpa `OFFER`). */
const SENDABLE_CHANNELS = Object.keys(CHANNEL_TO_BROADCAST) as MarketingChannel[];

/**
 * Normalisasi handle media sosial — buang "@" di depan dan spasi di tengah.
 * Handle Instagram/Threads tanpa "@" adalah format yang dipakai modul social.
 */
function cleanHandle(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^@+/, "");
  return trimmed.length > 0 ? trimmed : null;
}

async function readJsonOrText(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

async function requestJson(url: string, init: RequestInit = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const payload = await readJsonOrText(response);
    if (!response.ok) {
      const detail = payload && typeof payload === "object" ? JSON.stringify(payload).slice(0, 300) : String(payload ?? response.statusText).slice(0, 300);
      throw new Error(detail || "HTTP " + response.status);
    }
    return payload;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("Request timeout");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Mengirim pesan lewat satu koneksi akun pengirim yang aktif.
 *
 * Modul Marketing memakai jalur pengiriman milik Broadcast, sehingga:
 * - WhatsApp  -> gateway OpenWA (sesi QR / pairing)
 * - Email     -> SMTP
 * - Telegram  -> bot Telegram
 * - Instagram -> Graph API atau akun media sosial opensource
 * - Threads   -> akun media sosial opensource
 * - Facebook  -> Graph API Messenger
 *
 * Dengan begitu Marketing otomatis terhubung ke akun media sosial yang
 * sudah ditautkan admin lewat menu Broadcast/Media Sosial.
 */
async function sendViaConnections(
  connections: ConnectionPoolItem[],
  recipient: string,
  campaign: SendableCampaign
): Promise<string> {
  let lastError = "Pengiriman gagal.";

  for (const connection of connections) {
    try {
      return await sendThroughConnection(connection, recipient, campaign);
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      logger.warn("[Marketing] Pengiriman lewat koneksi gagal, mencoba koneksi lain:", {
        connectionId: connection.id,
        channel: connection.channel,
        error: lastError,
      });
    }
  }

  throw new Error(lastError);
}

/**
 * Mengambil daftar koneksi aktif untuk sebuah kanal pemasaran.
 *
 * Kalau kampanye menunjuk `connectionId` tertentu, koneksi itu yang dipakai
 * (dan harus cocok kanalnya). Selain itu semua koneksi aktif kanal tersebut
 * dipakai sebagai cadangan.
 */
async function resolveCampaignConnections(
  channel: MarketingChannel,
  pinnedConnectionId?: string | null
): Promise<ConnectionPoolItem[]> {
  const broadcastChannel = CHANNEL_TO_BROADCAST[channel];
  if (!broadcastChannel) {
    throw ApiError.badRequest(
      "Kanal ini belum punya akun pengirim. Pilih kanal WhatsApp, Email, Instagram, Facebook, Telegram, atau Threads."
    );
  }

  if (pinnedConnectionId) {
    const pinned = await prisma.broadcastChannelConnection.findUnique({
      where: { id: pinnedConnectionId },
    });
    if (!pinned) throw ApiError.badRequest("Koneksi akun pengirim tidak ditemukan.");
    if (pinned.channel !== broadcastChannel) {
      throw ApiError.badRequest("Koneksi yang dipilih tidak cocok dengan kanal kampanye.");
    }
    if (!pinned.isEnabled) {
      throw ApiError.badRequest("Koneksi yang dipilih sedang tidak aktif.");
    }
    return listEligibleConnections(broadcastChannel, pinnedConnectionId);
  }

  return listEligibleConnections(broadcastChannel);
}

function substituteVariables(content: string, variables: Record<string, string>): string {
  let result = content;
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp("\\{\\{" + key + "\\}\\}", "g"), value);
    result = result.replace(new RegExp("\\$\\{" + key + "\\}", "g"), value);
  }
  result = result.replace(/\{\{date\}\}/g, new Date().toLocaleDateString("id-ID"));
  result = result.replace(/\{\{time\}\}/g, new Date().toLocaleTimeString("id-ID"));
  return result;
}

/**
 * Daftar status kampanye yang sah menurut enum database.
 *
 * Nilai di luar daftar ini akan ditolak Prisma dengan error runtime, jadi
 * filter dari query string wajib divalidasi sebelum dipakai.
 */
const CAMPAIGN_STATUSES: MarketingCampaignStatus[] = [
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "SENT",
  "PAUSED",
  "CANCELLED",
  "PARTIAL",
  "FAILED",
];

/** Daftar jenis kampanye yang sah menurut enum database. */
const CAMPAIGN_TYPES: MarketingCampaignType[] = [
  "WHATSAPP",
  "INSTAGRAM",
  "EMAIL",
  "OFFER",
  "FACEBOOK",
  "TELEGRAM",
  "THREADS",
];

/** Daftar status penawaran yang sah menurut enum database. */
const OFFER_STATUSES: OfferStatus[] = ["DRAFT", "ACTIVE", "EXPIRED", "PAUSED"];

/** Cek apakah nilai string adalah status kampanye yang sah. */
export function isCampaignStatus(value: string): value is MarketingCampaignStatus {
  return (CAMPAIGN_STATUSES as string[]).includes(value);
}

/** Cek apakah nilai string adalah jenis kampanye yang sah. */
export function isCampaignType(value: string): value is MarketingCampaignType {
  return (CAMPAIGN_TYPES as string[]).includes(value);
}

/** Cek apakah nilai string adalah status penawaran yang sah. */
export function isOfferStatus(value: string): value is OfferStatus {
  return (OFFER_STATUSES as string[]).includes(value);
}

function computeCampaignStats(deliveries: Array<{ status: string }>) {
  return deliveries.reduce((acc, d) => {
    acc.total += 1;
    if (d.status === "SENT") acc.sent += 1;
    if (d.status === "FAILED") acc.failed += 1;
    if (d.status === "CLICKED") acc.clicked += 1;
    if (d.status === "PENDING") acc.pending += 1;
    return acc;
  }, { total: 0, sent: 0, failed: 0, clicked: 0, pending: 0 });
}

/**
 * Daftar kampanye dengan paginasi, pencarian, dan filter status.
 *
 * Filter status harus divalidasi terhadap enum database — nilai yang tidak
 * dikenal (mis. "FAILED" saat enum belum punya) akan membuat Prisma menolak
 * query dan endpoint membalas 500.
 */
export async function listCampaigns(params?: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  channel?: string;
}) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 20, 100);
  const skip = (page - 1) * limit;

  const where: Prisma.MarketingCampaignWhereInput = {};
  if (params?.status && isCampaignStatus(params.status)) {
    where.status = params.status;
  }
  if (params?.channel && isCampaignType(params.channel)) {
    where.type = params.channel;
  }
  if (params?.search) {
    const term = params.search.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { subject: { contains: term, mode: "insensitive" } },
      { notes: { contains: term, mode: "insensitive" } },
    ];
  }

  const [campaigns, total] = await Promise.all([
    prisma.marketingCampaign.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take: limit,
      include: {
        template: true,
        // Relasi koneksi ikut diambil supaya daftar kampanye bisa menampilkan
        // akun pengirim yang dipakai beserta statusnya.
        connection: {
          select: { id: true, label: true, channel: true, status: true, statusMessage: true },
        },
        _count: { select: { recipients: true } },
      },
    }),
    prisma.marketingCampaign.count({ where }),
  ]);
  return {
    data: campaigns.map((c) => ({
      id: c.id, name: c.name, type: c.type, status: c.status, content: c.content,
      subject: c.subject, templateId: c.templateId, scheduledAt: c.scheduledAt,
      sentAt: c.sentAt, statsSent: c.statsSent, statsDelivered: c.statsDelivered,
      statsFailed: c.statsFailed, statsClicked: c.statsClicked, createdAt: c.createdAt,
      updatedAt: c.updatedAt, recipientCount: c._count.recipients,
      connectionId: c.connectionId,
      connectionLabel: c.connection?.label ?? null,
      connectionStatus: c.connection?.status ?? null,
      connectionStatusMessage: c.connection?.statusMessage ?? null,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getCampaign(id: string) {
  const campaign = await prisma.marketingCampaign.findUnique({
    where: { id },
    include: {
      template: true,
      connection: true,
      recipients: { take: 100, orderBy: { createdAt: "desc" } },
    },
  });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  return {
    id: campaign.id, name: campaign.name, type: campaign.type, status: campaign.status,
    content: campaign.content, subject: campaign.subject,
    media: extractMediaUrls(campaign.media),
    templateId: campaign.templateId, template: campaign.template,
    targetAudience: asConfig(campaign.targetAudience), scheduledAt: campaign.scheduledAt,
    sentAt: campaign.sentAt, pausedAt: campaign.pausedAt,
    connectionId: campaign.connectionId,
    connection: campaign.connection
      ? {
          id: campaign.connection.id,
          label: campaign.connection.label,
          channel: campaign.connection.channel,
          provider: campaign.connection.provider,
          isEnabled: campaign.connection.isEnabled,
          isPrimary: campaign.connection.isPrimary,
          socialAccountId: campaign.connection.socialAccountId,
        }
      : null,
    stats: { sent: campaign.statsSent, delivered: campaign.statsDelivered, failed: campaign.statsFailed, clicked: campaign.statsClicked, converted: campaign.statsConverted, unsubscribed: campaign.statsUnsubscribed },
    notes: campaign.notes, createdAt: campaign.createdAt, updatedAt: campaign.updatedAt,
    recentRecipients: campaign.recipients.slice(0, 50),
  };
}

export async function createCampaign(input: MarketingCampaignInput, _userId: string) {
  // Koneksi akun pengirim harus cocok kanal kampanye. Kalau tidak, admin
    // akan mendapat kesalahan yang membingungkan saat menekan tombol Kirim.
    if (input.connectionId) {
      await assertConnectionMatchesChannel(input.connectionId, input.channel);
    }

  return prisma.marketingCampaign.create({
    data: {
      name: input.title,
      type: input.channel,
      status: input.status,
      content: input.content,
      subject: cleanString(input.subject),
      media: input.mediaUrls as any,
      templateId: input.templateId ?? null,
      scheduledAt: parseDate(input.scheduledAt ?? null),
      targetAudience: buildTargetAudience(input.audienceType, input.audienceFilter),
      notes: cleanString(input.description),
      connectionId: input.connectionId ?? null,
    },
  });
}

export async function updateCampaign(id: string, input: MarketingCampaignUpdateInput) {
  const existing = await prisma.marketingCampaign.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Campaign not found");

  const nextChannel = input.channel ?? existing.type;
  if (input.connectionId) {
    await assertConnectionMatchesChannel(input.connectionId, nextChannel);
  }

  return prisma.marketingCampaign.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { name: input.title } : {}),
      ...(input.description !== undefined ? { notes: cleanString(input.description) } : {}),
      ...(input.channel !== undefined ? { type: input.channel } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.audienceType !== undefined || input.audienceFilter !== undefined
        ? {
            targetAudience: buildTargetAudience(
              input.audienceType ?? (asConfig(existing.targetAudience).audienceType as string | undefined),
              input.audienceFilter ?? asConfig(existing.targetAudience)
            ),
          }
        : {}),
      ...(input.subject !== undefined ? { subject: cleanString(input.subject) } : {}),
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.templateId !== undefined ? { templateId: input.templateId ?? null } : {}),
      ...(input.scheduledAt !== undefined ? { scheduledAt: parseDate(input.scheduledAt ?? null) } : {}),
      ...(input.mediaUrls !== undefined ? { media: input.mediaUrls as any } : {}),
      ...(input.connectionId !== undefined ? { connectionId: input.connectionId ?? null } : {}),
    },
  });
}

/**
 * Menyusun filter audiens yang disimpan di kolom JSON `targetAudience`.
 *
 * Filter selalu disimpan sebagai satu objek: `audienceType` menentukan cara
 * Kampanye memilih penerima, sedangkan `tags`, `contactIds`, dan
 * `broadcastListId` memperkecil kelompok tersebut.
 */
function buildTargetAudience(
  audienceType?: string | null,
  filter?: Record<string, unknown> | null
): Prisma.InputJsonValue {
  const merged = { ...(filter ?? {}) };
  if (audienceType) merged.audienceType = audienceType;
  return merged as Prisma.InputJsonValue;
}

/** Memastikan koneksi akun pengirim ada dan cocok dengan kanal kampanye. */
async function assertConnectionMatchesChannel(connectionId: string, channel: string) {
  const broadcastChannel = CHANNEL_TO_BROADCAST[channel as MarketingChannel];
  if (!broadcastChannel) {
    throw ApiError.badRequest(
      "Kanal ini belum punya akun pengirim. Pilih kanal WhatsApp, Email, Instagram, Facebook, Telegram, atau Threads."
    );
  }
  const connection = await prisma.broadcastChannelConnection.findUnique({
    where: { id: connectionId },
  });
  if (!connection) throw ApiError.badRequest("Koneksi akun pengirim tidak ditemukan.");
  if (connection.channel !== broadcastChannel) {
    throw ApiError.badRequest("Koneksi yang dipilih tidak cocok dengan kanal kampanye.");
  }
}

export async function deleteCampaign(id: string) {
  const campaign = await prisma.marketingCampaign.findUnique({ where: { id } });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status === "SENDING") throw ApiError.badRequest("Kampanye sedang berjalan, tunggu sampai selesai.");
  await prisma.marketingCampaign.delete({ where: { id } });
  return { id };
}

/**
 * Memilih penerima kampanye sesuai audiens yang tersimpan di `targetAudience`.
 *
 * `audienceType` menentukan siapa yang boleh menerima pesan:
 * - `ALL_CONTACTS`   — semua kontak aktif yang menyetujui pemasaran.
 * - `SUBSCRIBERS`    — hanya kontak dengan status subscribed.
 * - `TAGGED`         — kontak yang punya salah satu tag pada filter.
 * - `BROADCAST_LIST` — anggota daftar kontak (broadcast list).
 *
 * Daftar kontak dan pilihan manual (contactIds) boleh mempersempit hasilnya.
 * Konsentrasi pemasaran (consent) tetap jadi syarat mutlak — tanpa itu
 * penerima tidak pernah dikirimi pesan.
 */
async function resolveCampaignContacts(campaign: {
  targetAudience: Prisma.JsonValue | null;
}): Promise<MarketingContact[]> {
  const audience = asConfig(campaign.targetAudience);
  const audienceType = String(audience.audienceType ?? "ALL_CONTACTS");
  const tags = asArray(audience.tags as Prisma.JsonValue | undefined);
  const contactIds = asArray(audience.contactIds as Prisma.JsonValue | undefined);
  const broadcastListId =
    typeof audience.broadcastListId === "string" ? audience.broadcastListId : null;

  // Kontak dari daftar kontak (broadcast list).
  let listContactIds: string[] = [];
  if (audienceType === "BROADCAST_LIST" && broadcastListId) {
    const list = await prisma.broadcastList.findUnique({
      where: { id: broadcastListId },
      select: { contactIds: true },
    });
    listContactIds = asArray(list?.contactIds);
  }

  // Id kontak yang dipilih manual menggantikan sumber audiens lain.
  const manualIds = contactIds.length > 0 ? contactIds : listContactIds;

  const contacts = await prisma.marketingContact.findMany({
    where: {
      status: "ACTIVE",
      consentMarketing: true,
      ...(manualIds.length > 0 ? { id: { in: manualIds } } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 5000,
  });

  if (audienceType === "TAGGED" && tags.length > 0) {
    return contacts.filter((contact) => {
      const contactTags = asArray(contact.tags);
      return tags.some((tag) => contactTags.includes(tag));
    });
  }

  if (audienceType === "SUBSCRIBERS") {
    // Kontak subscribed = kontak aktif yang menyetujui pemasaran. Karena
    // query di atas sudah memfilter itu, tidak ada penyaringan tambahan.
    return contacts;
  }

  return contacts;
}

/**
 * Menentukan alamat tujuan penerima untuk sebuah kanal.
 *
 * Alamat yang tidak sesuai kanal menghasilkan string kosong supaya penerima
 * tercatat sebagai GAGAL dengan alasan yang jelas, bukan terkirim sia-sia.
 */
function resolveRecipient(
  contact: {
    email: string | null;
    phone: string | null;
    telegramChatId: string | null;
    instagramHandle: string | null;
    threadsHandle: string | null;
    facebookPageScopedId: string | null;
  },
  channel: string
): string {
  switch (channel) {
    case "EMAIL":
      return cleanString(contact.email) ?? "";
    case "WHATSAPP":
      return cleanPhone(contact.phone) ?? "";
    case "TELEGRAM":
      return cleanString(contact.telegramChatId) ?? "";
    case "INSTAGRAM":
      return cleanHandle(contact.instagramHandle) ?? "";
    case "THREADS":
      return cleanHandle(contact.threadsHandle) ?? "";
    case "FACEBOOK":
      return cleanString(contact.facebookPageScopedId) ?? "";
    default:
      return cleanString(contact.email) ?? cleanPhone(contact.phone) ?? "";
  }
}

/**
 * Mengirim satu kampanye marketing.
 *
 * Pengiriman memakai pool koneksi yang sama dengan modul Broadcast, sehingga
 * Marketing otomatis memakai akun WhatsApp, email, Telegram, Instagram,
 * Threads, dan Facebook yang sudah ditautkan admin lewat menu Broadcast /
 * Perangkat Tertaut. Kalau kampanye menunjuk `connectionId` tertentu,
 * koneksi itulah yang dipakai; selain itu semua koneksi aktif kanal tersebut
 * dipakai sebagai cadangan.
 */
export async function sendCampaign(id: string, force = false) {
  const campaign = await prisma.marketingCampaign.findUnique({
    where: { id },
    include: { template: true },
  });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status === "SENT" && !force) {
    throw ApiError.badRequest("Kampanye ini sudah pernah dikirim.");
  }

  const channel = campaign.type as MarketingChannel;
  const contacts = await resolveCampaignContacts(campaign);
  if (contacts.length === 0) {
    throw ApiError.badRequest(
      "Belum ada kontak yang cocok untuk kampanye ini. Pastikan kontak berstatus aktif, menyetujui pemasaran, dan sesuai filter audiens."
    );
  }

  // Koneksi akun pengirim. Kalau tidak ada, admin perlu menautkan akun dulu
  // lewat menu Broadcast / Perangkat Tertaut.
  const connections = await resolveCampaignConnections(channel, campaign.connectionId);
  if (connections.length === 0) {
    throw ApiError.badRequest(
      "Belum ada akun pengirim aktif untuk kanal ini. Hubungkan akun lewat menu Broadcast atau Perangkat Tertaut terlebih dahulu."
    );
  }

  const content = campaign.content ?? campaign.template?.content ?? "";
  if (!content.trim()) {
    throw ApiError.badRequest("Isi pesan kampanye masih kosong.");
  }

  // URL media pertama pada kampanye dipakai sebagai lampiran (gambar) saat
  // pengiriman. Kanal Instagram opensource mewajibkan gambar.
  const mediaUrls = extractMediaUrls(campaign.media);

  await prisma.marketingCampaign.update({
    where: { id },
    data: { status: "SENDING", sentAt: null },
  });

  // Pengiriman ulang menghapus log lama supaya statistik tidak dobel.
  await prisma.campaignRecipient.deleteMany({ where: { campaignId: id } });

  const recipients: Array<{
    campaignId: string;
    contactId: string;
    status: "SENT" | "FAILED";
    sentAt: Date | null;
    error: string | null;
  }> = [];
  let sentCount = 0;
  let failedCount = 0;

  for (const contact of contacts) {
    const recipient = resolveRecipient(contact, channel);
    if (!recipient) {
      recipients.push({
        campaignId: id,
        contactId: contact.id,
        status: "FAILED",
        sentAt: null,
        error: "Kontak tidak punya alamat yang cocok untuk kanal ini.",
      });
      failedCount++;
      continue;
    }

    try {
      const personalized = substituteVariables(content, {
        name: contact.name,
        email: contact.email ?? "",
        phone: contact.phone ?? "",
      });
      const sendable: SendableCampaign = {
        title: campaign.name,
        subject: campaign.subject,
        message: personalized,
        // Media diambil dari kolom JSON `media`. Kanal Instagram opensource
        // mewajibkan gambar, jadi tanpa ini publikasi selalu gagal.
        mediaUrl: mediaUrls[0] ?? null,
      };

      await sendViaConnections(connections, recipient, sendable);

      recipients.push({
        campaignId: id,
        contactId: contact.id,
        status: "SENT",
        sentAt: new Date(),
        error: null,
      });
      sentCount++;
      await prisma.marketingContact.update({
        where: { id: contact.id },
        data: { lastContactedAt: new Date() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pengiriman gagal.";
      recipients.push({
        campaignId: id,
        contactId: contact.id,
        status: "FAILED",
        sentAt: null,
        error: message.slice(0, 500),
      });
      failedCount++;
      logger.warn("[Marketing] Pengiriman ke penerima gagal", {
        campaignId: id,
        contactId: contact.id,
        error: message,
      });
    }
  }

  if (recipients.length > 0) {
    await prisma.campaignRecipient.createMany({ data: recipients as any });
  }

  // Status akhir: SENT kalau semua berhasil, PARTIAL kalau sebagian, dan
  // FAILED kalau tidak ada satu pun pesan yang terkirim.
  const nextStatus =
    sentCount > 0 && failedCount === 0
      ? "SENT"
      : sentCount > 0
        ? "PARTIAL"
        : "FAILED";

  return prisma.marketingCampaign.update({
    where: { id },
    data: {
      status: nextStatus,
      sentAt: sentCount > 0 ? new Date() : null,
      statsSent: sentCount,
      statsFailed: failedCount,
    },
  });
}

export async function getCampaignStats(id: string) {
  const campaign = await prisma.marketingCampaign.findUnique({
    where: { id },
    include: { recipients: { take: 500, orderBy: { sentAt: "desc" } } },
  });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  const recipients = campaign.recipients;
  const stats = computeCampaignStats(recipients);
  return {
    campaign: { id: campaign.id, name: campaign.name, type: campaign.type, status: campaign.status, createdAt: campaign.createdAt, sentAt: campaign.sentAt },
    stats: { ...stats, deliveryRate: stats.total > 0 ? Math.round((stats.sent / stats.total) * 10000) / 100 : 0 },
    recentRecipients: recipients.slice(0, 50),
  };
}

// ============== CONTACT OPERATIONS =============

export async function listContacts(params?: { page?: number; limit?: number; search?: string; tags?: string[] }) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 50, 200);
  const skip = (page - 1) * limit;
  const where: Prisma.MarketingContactWhereInput = {};
  if (params?.search) {
    where.OR = [
      { name: { contains: params.search, mode: "insensitive" } },
      { email: { contains: params.search, mode: "insensitive" } },
      { phone: { contains: params.search } },
    ];
  }

  // Kolom `tags` bertipe Json, bukan scalar list. Prisma tidak mendukung
  // operator `hasSome` untuk JSON, jadi filter tag dilakukan di memori
  // setelah data diambil.
  const tagFilter = (params?.tags ?? []).map((tag) => tag.trim()).filter(Boolean);

  const [allContacts, total] = await Promise.all([
    prisma.marketingContact.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: tagFilter.length > 0 ? 0 : skip,
      take: tagFilter.length > 0 ? 5000 : limit,
    }),
    prisma.marketingContact.count({ where }),
  ]);

  const data = tagFilter.length > 0
    ? allContacts.filter((contact) => {
        const contactTags = asArray(contact.tags);
        return tagFilter.some((tag) => contactTags.includes(tag));
      })
    : allContacts;

  // Paginasi dihitung ulang setelah penyaringan tag.
  const paged = tagFilter.length > 0 ? data.slice(skip, skip + limit) : data;

  return {
    data: paged.map((c) => ({ ...c, tags: asArray(c.tags) })),
    pagination: {
      page,
      limit,
      total: tagFilter.length > 0 ? data.length : total,
      totalPages: Math.ceil((tagFilter.length > 0 ? data.length : total) / limit),
    },
  };
}

export async function createContact(input: MarketingContactInput) {
  const phone = cleanPhone(input.phone);
  const email = cleanString(input.email);
  const telegram = cleanString(input.telegram);
  const instagram = cleanHandle(input.instagram);
  const threads = cleanHandle(input.threads);
  const facebook = cleanString(input.facebook);
  // Minimal satu alamat agar kontak bisa dijangkau lewat kanal mana pun.
  if (!email && !phone && !telegram && !instagram && !threads && !facebook) {
    throw ApiError.badRequest(
      "Isi minimal satu alamat: email, telepon, Telegram, Instagram, Threads, atau Facebook."
    );
  }
  return prisma.marketingContact.create({
    data: {
      name: input.name,
      email,
      phone,
      instagramHandle: instagram,
      telegramChatId: telegram,
      threadsHandle: threads,
      facebookPageScopedId: facebook,
      preferredChannel: input.preferredChannel ?? null,
      tags: (input.tags?.length ? input.tags : ["manual"]) as any,
      source: cleanString(input.source),
      consentMarketing: input.isSubscribed,
      consentDate: input.isSubscribed ? new Date() : null,
      status: "ACTIVE",
    },
  });
}

export async function updateContact(id: string, input: MarketingContactUpdateInput) {
  const existing = await prisma.marketingContact.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Contact not found");
  return prisma.marketingContact.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: cleanString(input.email) } : {}),
      ...(input.phone !== undefined ? { phone: cleanPhone(input.phone) } : {}),
      ...(input.instagram !== undefined
        ? { instagramHandle: cleanHandle(input.instagram) }
        : {}),
      ...(input.telegram !== undefined
        ? { telegramChatId: cleanString(input.telegram) }
        : {}),
      ...(input.threads !== undefined
        ? { threadsHandle: cleanHandle(input.threads) }
        : {}),
      ...(input.facebook !== undefined
        ? { facebookPageScopedId: cleanString(input.facebook) }
        : {}),
      ...(input.preferredChannel !== undefined
        ? { preferredChannel: input.preferredChannel ?? null }
        : {}),
      ...(input.tags !== undefined ? { tags: input.tags as any } : {}),
      ...(input.source !== undefined ? { source: cleanString(input.source) } : {}),
      ...(input.isSubscribed !== undefined
        ? {
            consentMarketing: input.isSubscribed,
            consentDate: input.isSubscribed ? new Date() : null,
          }
        : {}),
    },
  });
}

export async function deleteContact(id: string) {
  const contact = await prisma.marketingContact.findUnique({ where: { id } });
  if (!contact) throw ApiError.notFound("Contact not found");

  // Nonaktifkan kontak DAN arsipkan percakapan WhatsApp-nya.
  //
  // Tanpa arsip, thread tetap tampil di panel percakapan padahal kontak
  // sudah dihapus — inilah penyebab utama "hapus tapi datanya masih ada".
  // Soft delete dipakai supaya riwayat percakapan masih bisa ditelusuri.
  const archivedThreads = await prisma.marketingChatThread.findMany({
    where: { contactId: id, archivedAt: null },
    select: { id: true },
  });

  await prisma.$transaction([
    prisma.marketingContact.update({
      where: { id },
      data: { status: "INACTIVE", unreadChatCount: 0 },
    }),
    prisma.marketingChatThread.updateMany({
      where: { contactId: id, archivedAt: null },
      data: { archivedAt: new Date(), unreadCount: 0 },
    }),
  ]);

  // Kabari panel admin yang sedang terbuka supaya thread yang baru
  // diarsipkan langsung hilang dari daftar, tanpa perlu refresh halaman.
  // Import socket dilakukan dinamis supaya tidak terjadi circular import
  // antara service marketing dan service percakapan.
  try {
    const { getIO } = await import("@/lib/socket");
    const {
      MARKETING_CHAT_ROOM,
      MARKETING_CHAT_THREAD_ARCHIVED_EVENT,
    } = await import("@/services/marketingChat/constants");
    const io = getIO();
    if (io) {
      for (const thread of archivedThreads) {
        io.to(MARKETING_CHAT_ROOM).emit(MARKETING_CHAT_THREAD_ARCHIVED_EVENT, {
          threadId: thread.id,
          contactId: id,
          contactName: contact.name,
          archivedAt: new Date().toISOString(),
        });
      }
    }
  } catch (error) {
    logger.warn(
      "[marketing] Gagal mengirim event realtime arsip percakapan:",
      error
    );
  }

  logger.info(
    `[marketing] Kontak "${contact.name}" dinonaktifkan; ${archivedThreads.length} percakapan diarsipkan.`
  );

  return { id, archivedThreadIds: archivedThreads.map((thread) => thread.id) };
}

export async function importContacts(input: MarketingContactImportInput) {
  const results = { imported: 0, skipped: 0, updated: 0, errors: [] as string[] };
  const defaultTags = input.tags ?? [];
  for (const contact of input.contacts) {
    try {
      const email = cleanString(contact.email);
      const phone = cleanPhone(contact.phone ?? contact.whatsapp ?? undefined);
      if (!email && !phone) {
        results.skipped++;
        results.errors.push("Kontak " + contact.name + ": tidak ada email atau telepon.");
        continue;
      }
      const existing = await prisma.marketingContact.findFirst({
        where: { OR: [{ email: email ?? undefined }, { phone: phone ?? undefined }].filter((w) => w !== undefined) as any },
      });
      if (existing) {
        if (input.duplicateHandling === "SKIP") { results.skipped++; }
        else {
          const tags = [...new Set([...asArray(existing.tags), ...(contact.tags ?? []), ...defaultTags])];
          await prisma.marketingContact.update({
            where: { id: existing.id },
            data: {
              name: contact.name,
              tags: tags as any,
              source: cleanString(contact.source),
              // Data baru menggantikan yang lama, tapi alamat yang sudah ada
              // dipertahankan kalau impor tidak menyertakan kolom itu.
              ...(email ? { email } : {}),
              ...(phone ? { phone } : {}),
            },
          });
          results.updated++;
        }
      } else {
        const tags = [...new Set([...(contact.tags ?? []), ...defaultTags])];
        await prisma.marketingContact.create({
          data: {
            name: contact.name,
            email,
            phone,
            tags: tags as any,
            source: cleanString(contact.source),
            consentMarketing: true,
            consentDate: new Date(),
            status: "ACTIVE",
          },
        });
        results.imported++;
      }
    } catch (error) {
      results.skipped++;
      results.errors.push("Kontak " + contact.name + ": " + (error instanceof Error ? error.message : "Unknown error"));
    }
  }
  return results;
}

// ============== TEMPLATE OPERATIONS =============

export async function listTemplates(params?: { type?: string; page?: number; limit?: number }) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 20, 100);
  const skip = (page - 1) * limit;
  // Filter tipe harus sesuai enum database — nilai lain membuat Prisma menolak
  // query dan endpoint membalas 500.
  const where: Prisma.MarketingTemplateWhereInput =
    params?.type && isCampaignType(params.type) ? { type: params.type } : {};
  const [templates, total] = await Promise.all([
    prisma.marketingTemplate.findMany({ where, orderBy: { updatedAt: "desc" }, skip, take: limit }),
    prisma.marketingTemplate.count({ where }),
  ]);
  return {
    data: templates.map((t) => ({ ...t, variables: asArray(t.variables) })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getTemplate(id: string) {
  const template = await prisma.marketingTemplate.findUnique({ where: { id } });
  if (!template) throw ApiError.notFound("Template not found");
  return { ...template, variables: asArray(template.variables) };
}

export async function createTemplate(input: MarketingTemplateInput) {
  return prisma.marketingTemplate.create({
    data: {
      name: input.name,
      type: input.type,
      subject: cleanString(input.subject),
      content: input.content,
      category: cleanString(input.category),
      description: cleanString(input.thumbnailUrl),
      variables: input.variables as any,
      isActive: true,
    },
  });
}

export async function updateTemplate(id: string, input: MarketingTemplateUpdateInput) {
  const existing = await prisma.marketingTemplate.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Template not found");
  return prisma.marketingTemplate.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.subject !== undefined ? { subject: cleanString(input.subject) } : {}),
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.thumbnailUrl !== undefined ? { description: cleanString(input.thumbnailUrl) } : {}),
      ...(input.category !== undefined ? { category: cleanString(input.category) } : {}),
      ...(input.variables !== undefined ? { variables: input.variables as any } : {}),
    },
  });
}

export async function deleteTemplate(id: string) {
  const template = await prisma.marketingTemplate.findUnique({ where: { id } });
  if (!template) throw ApiError.notFound("Template not found");
  await prisma.marketingTemplate.delete({ where: { id } });
  return { id };
}

// ============== OFFER OPERATIONS =============

export async function listOffers(params?: { status?: string; page?: number; limit?: number }) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 20, 100);
  const skip = (page - 1) * limit;
  // Filter status harus sesuai enum database — nilai lain (mis. "SCHEDULED")
  // membuat Prisma menolak query dan endpoint membalas 500.
  const statusFilter = params?.status && isOfferStatus(params.status) ? params.status : undefined;
  const where: Prisma.OfferWhereInput = statusFilter ? { status: statusFilter } : {};
  const [offers, total] = await Promise.all([
    prisma.offer.findMany({ where, orderBy: { updatedAt: "desc" }, skip, take: limit }),
    prisma.offer.count({ where }),
  ]);
  return {
    data: offers,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getOffer(id: string) {
  const offer = await prisma.offer.findUnique({ where: { id } });
  if (!offer) throw ApiError.notFound("Offer not found");
  return offer;
}

export async function createOffer(input: MarketingOfferInput) {
  // Enum DiscountType di skema hanya punya PERCENTAGE, FIXED_AMOUNT,
  // FREE_SERVICE, dan BUNDLE. Nilai "FREE_ITEM" dari validator harus dipetakan
  // ke tipe yang benar agar Prisma tidak ditolak saat insert.
  const discountTypeMap: Record<string, DiscountType> = {
    PERCENTAGE: "PERCENTAGE",
    FIXED_AMOUNT: "FIXED_AMOUNT",
    FREE_ITEM: "FREE_SERVICE",
    FREE_SERVICE: "FREE_SERVICE",
    BUNDLE: "BUNDLE",
  };
  const now = new Date();
  return prisma.offer.create({
    data: {
      title: input.title,
      description: input.description ?? "",
      // Jenis penawaran dan tombol ajakan bertindak sudah punya kolomnya di
      // database. Kalau tidak ditulis, data hilang diam-diam saat offer
      // dibuka lagi di formulir.
      type: input.type,
      ctaText: cleanString(input.ctaText),
      ctaUrl: cleanString(input.ctaUrl),
      discountType: discountTypeMap[input.discountType ?? "PERCENTAGE"] ?? "PERCENTAGE",
      discountValue: input.discountValue ?? 0,
      minimumOrder: input.minPurchase ?? null,
      validFrom: parseDate(input.startDate ?? null) ?? now,
      validUntil:
        parseDate(input.endDate ?? null) ??
        new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      offerCode: cleanString(input.code),
      usageLimit: input.usageLimit ?? null,
      terms: cleanString(input.terms),
      targetAudience: (input.audienceTags ?? []) as any,
      // Status Offer hanya DRAFT, ACTIVE, EXPIRED, PAUSED — nilai "SCHEDULED"
      // dari validator perlu dipetakan ke DRAFT.
      status:
        input.status === "ACTIVE" || input.status === "EXPIRED" || input.status === "PAUSED"
          ? input.status
          : "DRAFT",
      imageUrl: cleanString(input.imageUrl),
    },
  });
}

export async function updateOffer(id: string, input: MarketingOfferUpdateInput) {
  const existing = await prisma.offer.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Offer not found");

  const discountTypeMap: Record<string, DiscountType> = {
    PERCENTAGE: "PERCENTAGE",
    FIXED_AMOUNT: "FIXED_AMOUNT",
    FREE_ITEM: "FREE_SERVICE",
    FREE_SERVICE: "FREE_SERVICE",
    BUNDLE: "BUNDLE",
  };

  const updateData: any = {};
  if (input.title !== undefined) updateData.title = input.title;
  if (input.description !== undefined) updateData.description = input.description ?? "";
  if (input.status !== undefined) {
    updateData.status =
      input.status === "ACTIVE" || input.status === "EXPIRED" || input.status === "PAUSED"
        ? input.status
        : "DRAFT";
  }
  if (input.code !== undefined) updateData.offerCode = cleanString(input.code);
  if (input.discountType !== undefined) {
    updateData.discountType =
      discountTypeMap[input.discountType] ?? "PERCENTAGE";
  }
  if (input.discountValue !== undefined) updateData.discountValue = input.discountValue != null ? String(input.discountValue) : null;
  if (input.minPurchase !== undefined) updateData.minimumOrder = input.minPurchase;
  if (input.startDate !== undefined) updateData.validFrom = parseDate(input.startDate ?? null);
  if (input.endDate !== undefined) updateData.validUntil = parseDate(input.endDate ?? null);
  if (input.usageLimit !== undefined) updateData.usageLimit = input.usageLimit;
  if (input.terms !== undefined) updateData.terms = cleanString(input.terms);
  if (input.audienceTags !== undefined) updateData.targetAudience = input.audienceTags as any;
  if (input.imageUrl !== undefined) updateData.imageUrl = cleanString(input.imageUrl);
  if (input.type !== undefined) updateData.type = input.type;
  if (input.ctaText !== undefined) updateData.ctaText = cleanString(input.ctaText);
  if (input.ctaUrl !== undefined) updateData.ctaUrl = cleanString(input.ctaUrl);

  return prisma.offer.update({ where: { id }, data: updateData });
}

export async function deleteOffer(id: string) {
  const offer = await prisma.offer.findUnique({ where: { id } });
  if (!offer) throw ApiError.notFound("Offer not found");
  await prisma.offer.delete({ where: { id } });
  return { id };
}

// ============== BROADCAST LIST OPERATIONS =============

export async function listBroadcastLists(params?: { page?: number; limit?: number }) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 20, 100);
  const skip = (page - 1) * limit;
  const [lists, total] = await Promise.all([
    prisma.broadcastList.findMany({ orderBy: { updatedAt: "desc" }, skip, take: limit }),
    prisma.broadcastList.count(),
  ]);
  return {
    data: lists.map((l) => ({ ...l, contactIds: asArray(l.contactIds) })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getBroadcastList(id: string) {
  const list = await prisma.broadcastList.findUnique({ where: { id } });
  if (!list) throw ApiError.notFound("Broadcast list not found");
  const contactIds = asArray(list.contactIds);
  const contacts = contactIds.length > 0
    ? await prisma.marketingContact.findMany({ where: { id: { in: contactIds } }, take: 100 })
    : [];
  return {
    ...list, contactIds, contactCount: contactIds.length,
    contactsPreview: contacts.slice(0, 20).map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone })),
  };
}

export async function createBroadcastList(input: MarketingBroadcastListInput) {
  return prisma.broadcastList.create({
    data: {
      name: input.name, description: cleanString(input.description),
      contactIds: [] as any, contactCount: 0,
    },
  });
}

export async function updateBroadcastList(id: string, input: MarketingBroadcastListUpdateInput) {
  const existing = await prisma.broadcastList.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Broadcast list not found");
  return prisma.broadcastList.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: cleanString(input.description) } : {}),
    },
  });
}

export async function addContactsToBroadcastList(id: string, input: MarketingBroadcastListAddContactsInput) {
  const list = await prisma.broadcastList.findUnique({ where: { id } });
  if (!list) throw ApiError.notFound("Broadcast list not found");
  const existingIds = new Set(asArray(list.contactIds));
  if (input.mode === "ADD") {
    const newIds = input.contactIds.filter((cid) => !existingIds.has(cid));
    const allIds = [...existingIds, ...newIds];
    await prisma.broadcastList.update({ where: { id }, data: { contactIds: allIds as any, contactCount: allIds.length } });
    return { added: newIds.length, skipped: input.contactIds.length - newIds.length, total: allIds.length };
  } else {
    const remainingIds = [...existingIds].filter((cid) => !input.contactIds.includes(cid));
    await prisma.broadcastList.update({ where: { id }, data: { contactIds: remainingIds as any, contactCount: remainingIds.length } });
    return { removed: input.contactIds.length, total: remainingIds.length };
  }
}

// ============== ANALYTICS =============

export async function getAnalytics(query: MarketingAnalyticsQuery) {
  const startDate = query.startDate ? new Date(query.startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const endDate = query.endDate ? new Date(query.endDate) : new Date();

  // Filter kanal sudah tervalidasi oleh zod (hanya nilai enum yang lolos),
  // tapi dicek ulang di sini supaya query tetap aman kalau service dipanggil
  // langsung tanpa lewat controller.
  const channelFilter = query.channel && isCampaignType(query.channel) ? query.channel : undefined;

  const whereClause: Prisma.CampaignRecipientWhereInput = {
    sentAt: { gte: startDate, lte: endDate },
    ...(channelFilter ? { campaign: { type: channelFilter } } : {}),
    ...(query.campaignId ? { campaignId: query.campaignId } : {}),
  };

  const [recipients, campaigns, newContacts] = await Promise.all([
    prisma.campaignRecipient.findMany({
      where: whereClause,
      orderBy: { sentAt: "desc" },
      // Kanal pengiriman tidak tersimpan di penerima, jadi harus ikut diambil
      // lewat relasi kampanye. Tanpa ini seluruh statistik per kanal akan
      // terkelompok ke satu kanal saja.
      include: { campaign: { select: { type: true } } },
    }),
    prisma.marketingCampaign.findMany({ where: { createdAt: { gte: startDate, lte: endDate } } }),
    prisma.marketingContact.findMany({ where: { createdAt: { gte: startDate, lte: endDate } } }),
  ]);

  const stats = recipients.reduce((acc, r) => {
    acc.total++;
    if (r.status === "SENT" || r.status === "DELIVERED") acc.sent++;
    if (r.status === "FAILED") acc.failed++;
    if (r.status === "CLICKED") acc.clicked++;
    return acc;
  }, { total: 0, sent: 0, failed: 0, clicked: 0 });

  const totalContacts = await prisma.marketingContact.count();
  const subscribedContacts = await prisma.marketingContact.count({ where: { status: "ACTIVE", consentMarketing: true } });

  const byChannel: Record<string, any> = {};
  for (const r of recipients) {
    // Kanal diambil dari kampanye induk penerima, bukan nilai tetap.
    const channel = r.campaign?.type ?? "UNKNOWN";
    if (!byChannel[channel]) byChannel[channel] = { sent: 0, failed: 0, clicked: 0, total: 0 };
    byChannel[channel].total++;
    if (r.status === "SENT" || r.status === "DELIVERED") byChannel[channel].sent++;
    if (r.status === "FAILED") byChannel[channel].failed++;
    if (r.status === "CLICKED") byChannel[channel].clicked++;
  }

  return {
    period: { startDate, endDate, groupBy: query.groupBy ?? "day" },
    overview: { totalSent: stats.sent, totalFailed: stats.failed, totalClicked: stats.clicked, deliveryRate: stats.total > 0 ? Math.round((stats.sent / stats.total) * 10000) / 100 : 0 },
    contacts: { total: totalContacts, subscribed: subscribedContacts, newThisPeriod: newContacts.length },
    campaigns: { total: campaigns.length, sent: campaigns.filter((c) => c.status === "SENT").length, draft: campaigns.filter((c) => c.status === "DRAFT").length },
    byChannel: Object.entries(byChannel).map(([channel, data]) => ({ channel, ...data })),
  };
}
