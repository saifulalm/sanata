import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type { PaginatedMeta } from "@/lib/api";

/**
 * Klien API modul Marketing.
 *
 * Semua modul marketing (dashboard, kampanye, kontak, template, penawaran,
 * analitik) memakai satu sumber data ini supaya angka di dashboard tidak
 * pernah berbeda dengan isi tabel di halaman masing-masing.
 */

/**
 * Kanal yang didukung modul Marketing.
 *
 * Daftar ini HARUS sama dengan enum `MarketingCampaignType` di database.
 * Kanal yang tidak ada di enum akan ditolak Prisma dengan error runtime
 * (HTTP 500), jadi menambah kanal baru berarti menambah enum + migrasi dulu.
 */
export type MarketingChannel =
  | "EMAIL"
  | "WHATSAPP"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TELEGRAM"
  | "THREADS";

export type MarketingCampaignStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "SENDING"
  | "SENT"
  | "PARTIAL"
  | "FAILED"
  | "PAUSED"
  | "CANCELLED";

export type MarketingContactStatus = "ACTIVE" | "INACTIVE" | "UNSUBSCRIBED";

export interface MarketingCampaignRow {
  id: string;
  name: string;
  type: MarketingChannel;
  status: MarketingCampaignStatus;
  content: string | null;
  subject: string | null;
  templateId: string | null;
  scheduledAt: string | null;
  sentAt: string | null;
  statsSent: number;
  statsDelivered: number;
  statsFailed: number;
  statsClicked: number;
  createdAt: string;
  updatedAt: string;
  recipientCount: number;
  /** Label akun pengirim yang dipakai kampanye (null = otomatis). */
  connectionLabel: string | null;
  /** Status koneksi akun pengirim: CONNECTED, DISCONNECTED, ERROR, ... */
  connectionStatus: string | null;
  /** Penjelasan status koneksi, mis. alasan koneksi gagal. */
  connectionStatusMessage: string | null;
}

export interface MarketingCampaignDetail extends MarketingCampaignRow {
  media: Record<string, unknown>;
  template: MarketingTemplate | null;
  targetAudience: Record<string, unknown>;
  pausedAt: string | null;
  notes: string | null;
  stats: {
    sent: number;
    delivered: number;
    failed: number;
    clicked: number;
    converted: number;
    unsubscribed: number;
  };
  recentRecipients: Array<{
    id: string;
    contactId: string;
    status: string;
    sentAt: string | null;
    error: string | null;
  }>;
}

export interface MarketingContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  instagramHandle: string | null;
  telegramChatId: string | null;
  preferredChannel: string | null;
  tags: string[];
  source: string | null;
  consentMarketing: boolean;
  status: MarketingContactStatus;
  lastContactedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingTemplate {
  id: string;
  name: string;
  type: MarketingChannel;
  subject: string | null;
  content: string;
  category: string | null;
  description: string | null;
  variables: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingOffer {
  id: string;
  title: string;
  description: string;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT";
  discountValue: string | number | null;
  minimumOrder: string | number | null;
  validFrom: string | null;
  validUntil: string | null;
  offerCode: string | null;
  usageLimit: number | null;
  terms: string | null;
  targetAudience: string[];
  status: "ACTIVE" | "INACTIVE" | "SCHEDULED" | "EXPIRED";
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingBroadcastList {
  id: string;
  name: string;
  description: string | null;
  contactIds: string[];
  contactCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingAnalytics {
  period: { startDate: string; endDate: string; groupBy: string };
  overview: {
    totalSent: number;
    totalFailed: number;
    totalClicked: number;
    deliveryRate: number;
  };
  contacts: { total: number; subscribed: number; newThisPeriod: number };
  campaigns: { total: number; sent: number; draft: number };
  byChannel: Array<{
    channel: string;
    sent: number;
    failed: number;
    total: number;
  }>;
}

/**
 * Kanal yang punya akun pengirim.
 *
 * Sama persis dengan enum `BroadcastChannel` di database.
 */
export type BroadcastChannelKey =
  | "WHATSAPP"
  | "EMAIL"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TELEGRAM"
  | "THREADS";

/**
 * Koneksi akun pengirim yang bisa dipilih untuk sebuah kampanye.
 *
 * Data ini diambil dari modul Broadcast — Marketing memakai pool koneksi yang
 * sama supaya tidak ada dua sistem pengiriman yang terpisah.
 */
export interface MarketingConnection {
  id: string;
  channel: BroadcastChannelKey;
  provider: string;
  accountKey: string;
  label: string;
  senderIdentity: string | null;
  isEnabled: boolean;
  isPrimary: boolean;
  /** Status koneksi menurut gateway (CONNECTED, DISCONNECTED, ERROR, ...). */
  status: string;
  /** Penjelasan status terakhir, mis. alasan koneksi gagal. */
  statusMessage: string | null;
  /** Waktu terakhir status koneksi diperiksa. */
  lastCheckedAt: string | null;
}

/**
 * Daftar koneksi akun pengirim.
 *
 * SEMUA koneksi dikembalikan — termasuk yang nonaktif atau bermasalah.
 * Sebelumnya hanya `isEnabled` yang dikembalikan sehingga admin melihat
 * "Belum ada akun pengirim aktif" padahal akun WhatsApp-nya sebenarnya
 * tersambung.
 *
 * Helper pemilihan akun ada di `@/lib/marketingConnections` supaya bisa
 * dipakai komponen client (modul ini `server-only`).
 */
export async function getMarketingConnections(): Promise<MarketingConnection[]> {
  const res = await adminFetch<{ data: MarketingConnection[] }>(
    "/broadcasts/connections"
  );
  return res.data ?? [];
}

/** Daftar kampanye dengan paginasi. */
export async function getMarketingCampaigns(params: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  channel?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
    ...(params.status ? { status: params.status } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.channel ? { channel: params.channel } : {}),
  });
  return adminFetch<{
    data: MarketingCampaignRow[];
    pagination: PaginatedMeta;
  }>(`/admin/marketing/campaigns?${qs.toString()}`);
}

export async function getMarketingCampaign(id: string) {
  return adminFetch<{ data: MarketingCampaignDetail }>(
    `/admin/marketing/campaigns/${id}`
  );
}

export async function getMarketingCampaignStats(id: string) {
  return adminFetch<{
    data: {
      campaign: { id: string; name: string; type: string; status: string };
      stats: {
        total: number;
        sent: number;
        failed: number;
        clicked: number;
        pending: number;
        deliveryRate: number;
      };
      recentRecipients: Array<{
        id: string;
        contactId: string;
        status: string;
        sentAt: string | null;
        error: string | null;
      }>;
    };
  }>(`/admin/marketing/campaigns/${id}/stats`);
}

export async function getMarketingContacts(params: {
  page?: number;
  limit?: number;
  search?: string;
  tags?: string[];
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 50),
    ...(params.search ? { search: params.search } : {}),
  });
  if (params.tags?.length) qs.set("tags", params.tags.join(","));
  return adminFetch<{
    data: MarketingContact[];
    pagination: PaginatedMeta;
  }>(`/admin/marketing/contacts?${qs.toString()}`);
}

export async function getMarketingTemplates(params: {
  page?: number;
  limit?: number;
  type?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
    ...(params.type ? { type: params.type } : {}),
  });
  return adminFetch<{
    data: MarketingTemplate[];
    pagination: PaginatedMeta;
  }>(`/admin/marketing/templates?${qs.toString()}`);
}

export async function getMarketingOffers(params: {
  page?: number;
  limit?: number;
  status?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
    ...(params.status ? { status: params.status } : {}),
  });
  return adminFetch<{
    data: MarketingOffer[];
    pagination: PaginatedMeta;
  }>(`/admin/marketing/offers?${qs.toString()}`);
}

export async function getMarketingBroadcastLists(params: {
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
  });
  return adminFetch<{
    data: MarketingBroadcastList[];
    pagination: PaginatedMeta;
  }>(`/admin/marketing/broadcast-lists?${qs.toString()}`);
}

export async function getMarketingAnalytics(params: {
  startDate?: string;
  endDate?: string;
  channel?: string;
  groupBy?: string;
}) {
  const qs = new URLSearchParams();
  if (params.startDate) qs.set("startDate", params.startDate);
  if (params.endDate) qs.set("endDate", params.endDate);
  if (params.channel) qs.set("channel", params.channel);
  if (params.groupBy) qs.set("groupBy", params.groupBy);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return adminFetch<{ data: MarketingAnalytics }>(
    `/admin/marketing/analytics${suffix}`
  );
}
