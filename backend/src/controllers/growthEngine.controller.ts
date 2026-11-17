/**
 * Controller Growth Engine.
 *
 * Menjembatani REST API `/api/growth-engine/*` ke service:
 * - Social Radar (`services/socialRadar/`)
 * - Omnichannel Broadcast (`services/omnichannelBroadcast/`)
 *
 * Semua endpoint dilindungi JWT + role ADMIN/EDITOR, sama seperti modul
 * broadcast dan media sosial yang sudah ada.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as accountService from "@/services/socialRadar/account.service";
import * as radarService from "@/services/socialRadar/radar.service";
import * as campaignService from "@/services/omnichannelBroadcast/campaign.service";
import {
  executeCampaign,
  runRadarJob,
  workerStatus,
} from "@/services/omnichannelBroadcast/OmnichannelQueueWorker";
import { buildMessage } from "@/services/omnichannelBroadcast/WhatsAppBroadcastAdapter";
import {
  accountCreateSchema,
  accountListSchema,
  accountUpdateSchema,
  broadcastLogListSchema,
  campaignCreateSchema,
  campaignListSchema,
  leadListSchema,
  radarScrapeSchema,
  templatePreviewSchema,
  trendListSchema,
} from "@/validators/growthEngine.validator";

/* -------------------------------------------------------------------------
 * Akun Growth Engine
 * ---------------------------------------------------------------------- */

/**
 * GET /api/growth-engine/accounts
 * Daftar akun Growth Engine (kredensial tidak pernah ikut dikembalikan).
 */
export const listAccounts = asyncHandler(async (req: Request, res: Response) => {
  const query = accountListSchema.parse(req.query);
  const data = await accountService.listAccounts({
    platform: query.platform ?? null,
    status: query.status ?? null,
  });
  res.json({ success: true, data });
});

/**
 * GET /api/growth-engine/accounts/:id
 * Detail satu akun Growth Engine.
 */
export const getAccount = asyncHandler(async (req: Request, res: Response) => {
  const data = await accountService.getAccount(req.params.id);
  res.json({ success: true, data });
});

/**
 * POST /api/growth-engine/accounts
 * Mendaftarkan akun baru (cookie/token privat, API resmi, atau sesi WA).
 */
export const createAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = accountCreateSchema.parse(req.body);
  const account = await accountService.createAccount(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialAutomationAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.status(201).json({ success: true, data: account });
});

/**
 * PATCH /api/growth-engine/accounts/:id
 * Memperbarui akun (kredensial, status, label).
 */
export const updateAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = accountUpdateSchema.parse(req.body);
  const account = await accountService.updateAccount(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "SocialAutomationAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.json({ success: true, data: account });
});

/**
 * DELETE /api/growth-engine/accounts/:id
 * Menghapus akun Growth Engine.
 */
export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const result = await accountService.deleteAccount(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "SocialAutomationAccount",
    entityId: result.id,
  });

  res.json({ success: true, data: result });
});

/**
 * GET /api/growth-engine/accounts/whatsapp-status
 * Status koneksi WhatsApp milik gateway OpenWA yang sudah ada.
 *
 * Tidak membuat koneksi baru — hanya membaca status sesi yang sudah
 * tertaut di perangkat.
 */
export const whatsappStatus = asyncHandler(async (req: Request, res: Response) => {
  const connections = await accountService.listAccounts({ platform: "WHATSAPP" });
  res.json({
    success: true,
    data: {
      accounts: connections,
      hint:
        "Status sesi WhatsApp dibaca dari gateway OpenWA. Tautkan perangkat di menu Perangkat Tertaut.",
    },
  });
});

/* -------------------------------------------------------------------------
 * Social Radar
 * ---------------------------------------------------------------------- */

/**
 * POST /api/growth-engine/radar/scrape
 * Menjalankan pencarian tren + pengayaan lead.
 */
export const scrapeTrends = asyncHandler(async (req: Request, res: Response) => {
  const input = radarScrapeSchema.parse(req.body);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialRadarRun",
    meta: { keyword: input.keyword, platforms: input.platforms },
  });

  const summary = await runRadarJob({
    keyword: input.keyword,
    platforms: input.platforms,
    limit: input.limit,
    commentLimit: input.commentLimit,
    accountId: input.accountId ?? null,
    userId: req.user!.sub,
  });

  res.json({ success: true, data: summary });
});

/**
 * GET /api/growth-engine/radar/trends
 * Daftar topik/postingan viral beserta skor kecepatan.
 */
export const listTrends = asyncHandler(async (req: Request, res: Response) => {
  const query = trendListSchema.parse(req.query);
  const result = await radarService.listTrends({
    platform: query.platform ?? null,
    keyword: query.keyword ?? null,
    limit: query.limit,
    offset: query.offset,
    minVelocity: query.minVelocity ?? null,
  });

  res.json({
    success: true,
    data: result.data,
    meta: { total: result.total, limit: query.limit, offset: query.offset },
  });
});

/**
 * GET /api/growth-engine/radar/leads
 * Daftar profil prospek hasil scraping.
 */
export const listLeads = asyncHandler(async (req: Request, res: Response) => {
  const query = leadListSchema.parse(req.query);
  const result = await radarService.listLeads({
    platform: query.platform ?? null,
    intentLabel: query.intentLabel ?? null,
    followupStatus: query.followupStatus ?? null,
    hasWhatsapp: query.hasWhatsapp ?? null,
    search: query.search ?? null,
    limit: query.limit,
    offset: query.offset,
  });

  res.json({
    success: true,
    data: result.data,
    meta: { total: result.total, limit: query.limit, offset: query.offset },
  });
});

/**
 * PATCH /api/growth-engine/radar/leads/:id
 * Memperbarui status tindak lanjut satu lead.
 */
export const updateLead = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as {
    followupStatus?: "PENDING" | "WA_SENT" | "SOCIAL_REPLIED" | "CONVERTED" | "SKIPPED";
  };

  if (!body.followupStatus) {
    res.status(400).json({
      success: false,
      message: "followupStatus wajib diisi.",
    });
    return;
  }

  await radarService.updateLeadFollowup(req.params.id, body.followupStatus);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ScrapedLeadProfile",
    entityId: req.params.id,
    meta: { followupStatus: body.followupStatus },
  });

  res.json({ success: true, data: { id: req.params.id, followupStatus: body.followupStatus } });
});

/* -------------------------------------------------------------------------
 * Broadcast / Kampanye
 * ---------------------------------------------------------------------- */

/**
 * POST /api/growth-engine/broadcast/campaigns
 * Membuat kampanye (dan opsional langsung menjalankannya).
 */
export const createCampaign = asyncHandler(async (req: Request, res: Response) => {
  const input = campaignCreateSchema.parse(req.body);

  const campaign = await campaignService.createCampaign({
    title: input.title,
    campaignType: input.campaignType,
    channels: input.channels,
    targetSeoUrl: input.targetSeoUrl ?? null,
    anchorKeyword: input.anchorKeyword ?? null,
    messageTemplate: input.messageTemplate,
    firstCommentLinkMode: input.firstCommentLinkMode,
    firstCommentDelayMinSec: input.firstCommentDelayMinSec,
    firstCommentDelayMaxSec: input.firstCommentDelayMaxSec,
    waDelayMinSec: input.waDelayMinSec,
    waDelayMaxSec: input.waDelayMaxSec,
    humanPresenceEnabled: input.humanPresenceEnabled,
    humanPresenceMinSec: input.humanPresenceMinSec,
    humanPresenceMaxSec: input.humanPresenceMaxSec,
    mediaUrl: input.mediaUrl ?? null,
    audienceFilter: input.audienceFilter ?? null,
    createdById: req.user!.sub,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "OmnichannelCampaign",
    entityId: campaign.id,
    meta: {
      campaignType: campaign.campaignType,
      channels: campaign.channels,
    },
  });

  // Eksekusi campaign adalah proses panjang (jeda WA bisapuluhan detik per
  // pesan). Endpoint ini hanya menjadwalkannya supaya request tidak
  // timeout; eksekusi berjalan di worker.
  if (input.autoStart) {
    void executeCampaign(campaign.id).catch(() => undefined);
    res.status(201).json({
      success: true,
      data: { ...campaign, status: "QUEUED" },
      message: "Kampanye dijadwalkan untuk dijalankan.",
    });
    return;
  }

  res.status(201).json({ success: true, data: campaign });
});

/**
 * GET /api/growth-engine/broadcast/campaigns
 * Daftar kampanye.
 */
export const listCampaigns = asyncHandler(async (req: Request, res: Response) => {
  const query = campaignListSchema.parse(req.query);
  const result = await campaignService.listCampaigns({
    status: query.status ?? null,
    campaignType: query.campaignType ?? null,
    limit: query.limit,
    offset: query.offset,
  });

  res.json({
    success: true,
    data: result.data,
    meta: { total: result.total, limit: query.limit, offset: query.offset },
  });
});

/**
 * GET /api/growth-engine/broadcast/campaigns/:id
 * Detail kampanye beserta log per-target.
 */
export const getCampaign = asyncHandler(async (req: Request, res: Response) => {
  const result = await campaignService.getCampaign(req.params.id);
  res.json({ success: true, data: result });
});

/**
 * POST /api/growth-engine/broadcast/campaigns/:id/run
 * Menjalankan kampanye (dalam background worker).
 */
export const runCampaign = asyncHandler(async (req: Request, res: Response) => {
  await campaignService.getCampaign(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "OmnichannelCampaign",
    entityId: req.params.id,
    meta: { action: "RUN" },
  });

  void executeCampaign(req.params.id).catch(() => undefined);

  res.json({
    success: true,
    data: { id: req.params.id, status: "QUEUED" },
    message: "Kampanye sedang dijalankan. Pantau progres di panel.",
  });
});

/**
 * DELETE /api/growth-engine/broadcast/campaigns/:id
 * Menghapus kampanye.
 */
export const deleteCampaign = asyncHandler(async (req: Request, res: Response) => {
  const result = await campaignService.deleteCampaign(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "OmnichannelCampaign",
    entityId: result.id,
  });

  res.json({ success: true, data: result });
});

/**
 * GET /api/growth-engine/broadcast/logs
 * Metrik & log eksekusi broadcast.
 */
export const listLogs = asyncHandler(async (req: Request, res: Response) => {
  const query = broadcastLogListSchema.parse(req.query);

  const [logs, metrics] = await Promise.all([
    campaignService.listLogs({
      campaignId: query.campaignId ?? null,
      channel: query.channel ?? null,
      status: query.status ?? null,
      limit: query.limit,
      offset: query.offset,
    }),
    campaignService.campaignMetrics(),
  ]);

  res.json({
    success: true,
    data: logs.data,
    meta: {
      total: logs.total,
      limit: query.limit,
      offset: query.offset,
      metrics,
      worker: workerStatus(),
    },
  });
});

/**
 * POST /api/growth-engine/broadcast/template-preview
 * Preview hasil render template (spintax + variabel + UTM).
 */
export const previewTemplate = asyncHandler(async (req: Request, res: Response) => {
  const input = templatePreviewSchema.parse(req.body);

  const result = buildMessage({
    template: input.template,
    variables: input.variables,
    seoUrl: input.seoUrl ?? null,
    anchorKeyword: input.anchorKeyword ?? null,
    utmSource: "preview",
    campaignId: "preview",
  });

  res.json({ success: true, data: result });
});
