/**
 * Service kampanye Omnichannel.
 *
 * Mengatur lifecycle kampanye:
 * `DRAFT → QUEUED → RUNNING → COMPLETED | PARTIAL | FAILED`.
 *
 * Eksekusi dan orchestrasi antar-kana dilakukan di `OmnichannelQueueWorker`;
 * modul ini fokus pada pembuatan kampanye, penentuan target, dan pencatatan
 * log per-target.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import type {
  OmnichannelCampaignType,
  OmnichannelChannel,
  OmnichannelCampaignStatus,
  OmnichannelLogStatus,
} from "@prisma/client";
import {
  pickWhatsappFollowupTargets,
  pickSocialReplyTargets,
  listLeads,
} from "@/services/socialRadar/radar.service";

/** Kanal yang bisa dipakai sebuah kampanye. */
export const ALL_CHANNELS: OmnichannelChannel[] = [
  "WHATSAPP",
  "THREADS",
  "FACEBOOK_PAGE",
  "FACEBOOK_GROUP",
  "INSTAGRAM",
];

/** Bentuk kampanye yang dikirim ke klien. */
export interface CampaignView {
  id: string;
  title: string;
  campaignType: OmnichannelCampaignType;
  status: OmnichannelCampaignStatus;
  channels: OmnichannelChannel[];
  targetSeoUrl: string | null;
  anchorKeyword: string | null;
  messageTemplate: string;
  firstCommentLinkMode: boolean;
  firstCommentDelayMinSec: number;
  firstCommentDelayMaxSec: number;
  waDelayMinSec: number;
  waDelayMaxSec: number;
  humanPresenceEnabled: boolean;
  humanPresenceMinSec: number;
  humanPresenceMaxSec: number;
  mediaUrl: string | null;
  audienceFilter: unknown;
  totalTargets: number;
  sentCount: number;
  failedCount: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Bentuk log broadcast yang dikirim ke klien. */
export interface BroadcastLogView {
  id: string;
  campaignId: string;
  channel: OmnichannelChannel;
  target: string;
  targetLabel: string | null;
  status: OmnichannelLogStatus;
  externalId: string | null;
  postUrl: string | null;
  commentUrl: string | null;
  errorMessage: string | null;
  renderedMessage: string | null;
  sentAt: Date | null;
  createdAt: Date;
}

/** Memetakan baris kampanye ke bentuk yang dikirim ke klien. */
function mapCampaign(row: {
  id: string;
  title: string;
  campaignType: OmnichannelCampaignType;
  status: OmnichannelCampaignStatus;
  channels: unknown;
  targetSeoUrl: string | null;
  anchorKeyword: string | null;
  messageTemplate: string;
  firstCommentLinkMode: boolean;
  firstCommentDelayMinSec: number;
  firstCommentDelayMaxSec: number;
  waDelayMinSec: number;
  waDelayMaxSec: number;
  humanPresenceEnabled: boolean;
  humanPresenceMinSec: number;
  humanPresenceMaxSec: number;
  mediaUrl: string | null;
  audienceFilter: unknown;
  totalTargets: number;
  sentCount: number;
  failedCount: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}): CampaignView {
  return {
    ...row,
    channels: Array.isArray(row.channels)
      ? (row.channels as OmnichannelChannel[])
      : [],
  };
}

/**
 * Membuat kampanye baru.
 *
 * Kampanye selalu dibuat dalam status `DRAFT` — eksekusi dijalankan
 * terpisah oleh worker (atau tombol "Jalankan" pada panel admin).
 */
export async function createCampaign(input: {
  title: string;
  campaignType: OmnichannelCampaignType;
  channels: OmnichannelChannel[];
  targetSeoUrl?: string | null;
  anchorKeyword?: string | null;
  messageTemplate: string;
  firstCommentLinkMode?: boolean;
  firstCommentDelayMinSec?: number;
  firstCommentDelayMaxSec?: number;
  waDelayMinSec?: number;
  waDelayMaxSec?: number;
  humanPresenceEnabled?: boolean;
  humanPresenceMinSec?: number;
  humanPresenceMaxSec?: number;
  mediaUrl?: string | null;
  audienceFilter?: Record<string, unknown> | null;
  createdById?: string | null;
}): Promise<CampaignView> {
  if (!input.title.trim()) throw ApiError.badRequest("Judul kampanye wajib diisi.");
  if (!input.messageTemplate.trim()) {
    throw ApiError.badRequest("Template pesan wajib diisi.");
  }
  if (input.channels.length === 0) {
    throw ApiError.badRequest("Pilih minimal satu kanal broadcast.");
  }
  if (input.targetSeoUrl) {
    try {
      new URL(input.targetSeoUrl);
    } catch {
      throw ApiError.badRequest("URL target SEO tidak valid.");
    }
  }

  const row = await prisma.omnichannelCampaign.create({
    data: {
      title: input.title.trim(),
      campaignType: input.campaignType,
      status: "DRAFT",
      channels: input.channels,
      targetSeoUrl: input.targetSeoUrl ?? null,
      anchorKeyword: input.anchorKeyword ?? null,
      messageTemplate: input.messageTemplate,
      firstCommentLinkMode: input.firstCommentLinkMode ?? false,
      firstCommentDelayMinSec: input.firstCommentDelayMinSec ?? 15,
      firstCommentDelayMaxSec: input.firstCommentDelayMaxSec ?? 45,
      waDelayMinSec: input.waDelayMinSec ?? 25,
      waDelayMaxSec: input.waDelayMaxSec ?? 90,
      humanPresenceEnabled: input.humanPresenceEnabled ?? true,
      humanPresenceMinSec: input.humanPresenceMinSec ?? 3,
      humanPresenceMaxSec: input.humanPresenceMaxSec ?? 7,
      mediaUrl: input.mediaUrl ?? null,
      audienceFilter: (input.audienceFilter ?? null) as never,
      createdById: input.createdById ?? null,
    },
  });

  return mapCampaign(row);
}

/** Daftar kampanye. */
export async function listCampaigns(options: {
  status?: OmnichannelCampaignStatus | null;
  campaignType?: OmnichannelCampaignType | null;
  limit?: number;
  offset?: number;
}): Promise<{ data: CampaignView[]; total: number }> {
  const where = {
    ...(options.status ? { status: options.status } : {}),
    ...(options.campaignType ? { campaignType: options.campaignType } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.omnichannelCampaign.count({ where }),
    prisma.omnichannelCampaign.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: Math.min(options.limit ?? 50, 200),
      skip: options.offset ?? 0,
    }),
  ]);

  return { data: rows.map(mapCampaign), total };
}

/** Detail satu kampanye beserta log-nya. */
export async function getCampaign(
  id: string
): Promise<{ campaign: CampaignView; logs: BroadcastLogView[] }> {
  const row = await prisma.omnichannelCampaign.findUnique({ where: { id } });
  if (!row) throw ApiError.notFound("Kampanye tidak ditemukan.");

  const logs = await prisma.omnichannelBroadcastLog.findMany({
    where: { campaignId: id },
    orderBy: { createdAt: "asc" },
  });

  return { campaign: mapCampaign(row), logs };
}

/** Menghapus kampanye (beserta log-nya — cascade di database). */
export async function deleteCampaign(id: string): Promise<{ id: string }> {
  const existing = await prisma.omnichannelCampaign.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Kampanye tidak ditemukan.");
  if (existing.status === "RUNNING") {
    throw ApiError.badRequest("Kampanye sedang berjalan — hentikan dulu.");
  }
  await prisma.omnichannelCampaign.delete({ where: { id } });
  return { id };
}

/** Target WhatsApp untuk sebuah kampanye. */
export interface WhatsappTarget {
  leadId: string | null;
  to: string;
  label: string | null;
  fullName: string | null;
  username: string | null;
  contextSnippet: string | null;
}

/**
 * Menentukan target WhatsApp untuk sebuah kampanye.
 *
 * - `LEAD_FOLLOWUP` → prospek dari `ScrapedLeadProfile` yang punya nomor WA.
 * - `WA_PROMO_BLAST` → kontak broadcast yang punya nomor telepon, atau lead
 *   pending bila `audienceFilter.useLeads` disetel.
 */
export async function resolveWhatsappTargets(
  campaign: CampaignView,
  options: { limit?: number } = {}
): Promise<WhatsappTarget[]> {
  const limit = Math.min(options.limit ?? 200, 1000);

  if (campaign.campaignType === "LEAD_FOLLOWUP") {
    const leads = await pickWhatsappFollowupTargets({ limit });
    return leads.map((lead) => ({
      leadId: lead.id,
      to: lead.extractedWhatsapp,
      label: lead.fullName ?? lead.username,
      fullName: lead.fullName,
      username: lead.username,
      contextSnippet: lead.contextSnippet,
    }));
  }

  // WA_PROMO_BLAST — pakai kontak broadcast yang punya nomor + consent.
  const contacts = await prisma.broadcastContact.findMany({
    where: {
      isActive: true,
      consent: true,
      phone: { not: null },
    },
    take: limit,
  });

  return contacts.map((contact) => ({
    leadId: null,
    to: contact.phone as string,
    label: contact.name,
    fullName: contact.name,
    username: contact.threadsHandle ?? null,
    contextSnippet: null,
  }));
}

/**
 * Target untuk auto-reply kontekstual — lead tanpa nomor WhatsApp.
 */
export async function resolveSocialReplyTargets(
  options: { limit?: number; platform?: string | null } = {}
): Promise<
  Array<{
    leadId: string;
    platform: string;
    username: string;
    profileUrl: string | null;
    contextSnippet: string | null;
    postUrl: string | null;
  }>
> {
  const leads = await pickSocialReplyTargets({
    limit: options.limit ?? 50,
    platform: options.platform ?? null,
  });

  // Ambil URL post sumber untuk bisa membalas di thread yang benar.
  const postIds = leads
    .map((lead) => lead.sourcePostId)
    .filter((id): id is string => Boolean(id));

  const posts = postIds.length
    ? await prisma.scrapedSocialTrend.findMany({
        where: { id: { in: postIds } },
        select: { id: true, postUrl: true },
      })
    : [];
  const postUrlMap = new Map(posts.map((post) => [post.id, post.postUrl]));

  return leads.map((lead) => ({
    leadId: lead.id,
    platform: lead.platform,
    username: lead.username,
    profileUrl: lead.profileUrl,
    contextSnippet: lead.contextSnippet,
    postUrl: lead.sourcePostId ? (postUrlMap.get(lead.sourcePostId) ?? null) : null,
  }));
}

/** Target sosmed untuk broadcast SEO (akun yang akan menerbitkan post). */
export async function resolveSocialPublishTargets(
  options: { limit?: number } = {}
): Promise<
  Array<{
    socialAccountId: string;
    username: string;
    platform: string;
  }>
> {
  const accounts = await prisma.socialAccount.findMany({
    where: { isEnabled: true },
    take: Math.min(options.limit ?? 10, 50),
  });

  return accounts.map((account) => ({
    socialAccountId: account.id,
    username: account.username,
    platform: account.platform,
  }));
}

/** Membuat baris log broadcast untuk satu target. */
export async function createLog(input: {
  campaignId: string;
  channel: OmnichannelChannel;
  target: string;
  targetLabel?: string | null;
  status?: OmnichannelLogStatus;
  renderedMessage?: string | null;
}): Promise<string> {
  const row = await prisma.omnichannelBroadcastLog.create({
    data: {
      campaignId: input.campaignId,
      channel: input.channel,
      target: input.target,
      targetLabel: input.targetLabel ?? null,
      status: input.status ?? "PENDING",
      renderedMessage: input.renderedMessage ?? null,
    },
  });
  return row.id;
}

/** Memperbarui status satu baris log. */
export async function updateLog(
  id: string,
  data: {
    status?: OmnichannelLogStatus;
    externalId?: string | null;
    postUrl?: string | null;
    commentUrl?: string | null;
    errorMessage?: string | null;
    renderedMessage?: string | null;
  }
): Promise<void> {
  await prisma.omnichannelBroadcastLog.update({
    where: { id },
    data: {
      ...(data.status ? { status: data.status } : {}),
      ...(data.externalId !== undefined ? { externalId: data.externalId } : {}),
      ...(data.postUrl !== undefined ? { postUrl: data.postUrl } : {}),
      ...(data.commentUrl !== undefined ? { commentUrl: data.commentUrl } : {}),
      ...(data.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
      ...(data.renderedMessage !== undefined
        ? { renderedMessage: data.renderedMessage }
        : {}),
      ...(data.status === "SENT" ? { sentAt: new Date() } : {}),
    },
  });
}

/** Memperbarui ringkasan counters kampanye. */
export async function refreshCampaignCounters(campaignId: string): Promise<void> {
  const grouped = await prisma.omnichannelBroadcastLog.groupBy({
    by: ["status"],
    where: { campaignId },
    _count: { _all: true },
  });

  let sent = 0;
  let failed = 0;
  let total = 0;

  for (const entry of grouped) {
    total += entry._count._all;
    if (entry.status === "SENT") sent += entry._count._all;
    if (entry.status === "FAILED") failed += entry._count._all;
  }

  await prisma.omnichannelCampaign.update({
    where: { id: campaignId },
    data: { totalTargets: total, sentCount: sent, failedCount: failed },
  });
}

/** Mengubah status kampanye. */
export async function setCampaignStatus(
  campaignId: string,
  status: OmnichannelCampaignStatus,
  extra: { startedAt?: Date; finishedAt?: Date } = {}
): Promise<void> {
  await prisma.omnichannelCampaign.update({
    where: { id: campaignId },
    data: {
      status,
      ...(extra.startedAt ? { startedAt: extra.startedAt } : {}),
      ...(extra.finishedAt ? { finishedAt: extra.finishedAt } : {}),
    },
  });
}

/** Metrik ringkas untuk dashboard. */
export async function campaignMetrics(): Promise<{
  totalCampaigns: number;
  runningCampaigns: number;
  completedCampaigns: number;
  totalSent: number;
  totalFailed: number;
  seoPostsPublished: number;
  firstCommentsInjected: number;
  waMessagesSent: number;
}> {
  const [totalCampaigns, runningCampaigns, completedCampaigns, sentAgg, failedAgg] =
    await Promise.all([
      prisma.omnichannelCampaign.count(),
      prisma.omnichannelCampaign.count({ where: { status: "RUNNING" } }),
      prisma.omnichannelCampaign.count({ where: { status: "COMPLETED" } }),
      prisma.omnichannelBroadcastLog.count({ where: { status: "SENT" } }),
      prisma.omnichannelBroadcastLog.count({ where: { status: "FAILED" } }),
    ]);

  const seoPostsPublished = await prisma.omnichannelBroadcastLog.count({
    where: {
      status: "SENT",
      channel: { in: ["THREADS", "INSTAGRAM", "FACEBOOK_PAGE", "FACEBOOK_GROUP"] },
    },
  });

  const firstCommentsInjected = await prisma.omnichannelBroadcastLog.count({
    where: { status: "SENT", commentUrl: { not: null } },
  });

  const waMessagesSent = await prisma.omnichannelBroadcastLog.count({
    where: { status: "SENT", channel: "WHATSAPP" },
  });

  return {
    totalCampaigns,
    runningCampaigns,
    completedCampaigns,
    totalSent: sentAgg,
    totalFailed: failedAgg,
    seoPostsPublished,
    firstCommentsInjected,
    waMessagesSent,
  };
}

/** Log broadcast dengan filter. */
export async function listLogs(options: {
  campaignId?: string | null;
  channel?: OmnichannelChannel | null;
  status?: OmnichannelLogStatus | null;
  limit?: number;
  offset?: number;
}): Promise<{ data: BroadcastLogView[]; total: number }> {
  const where = {
    ...(options.campaignId ? { campaignId: options.campaignId } : {}),
    ...(options.channel ? { channel: options.channel } : {}),
    ...(options.status ? { status: options.status } : {}),
  };

  const [total, data] = await Promise.all([
    prisma.omnichannelBroadcastLog.count({ where }),
    prisma.omnichannelBroadcastLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: Math.min(options.limit ?? 50, 200),
      skip: options.offset ?? 0,
    }),
  ]);

  return { data, total };
}

/** Daftar lead yang siap untuk follow-up (dipakai panel admin). */
export async function listFollowupReadyLeads(options: {
  limit?: number;
  platform?: string | null;
}) {
  const result = await listLeads({
    platform: options.platform ?? null,
    hasWhatsapp: true,
    followupStatus: "PENDING",
    limit: options.limit ?? 50,
  });
  return result;
}
