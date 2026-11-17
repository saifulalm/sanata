/**
 * Omnichannel Queue Worker.
 *
 * Background worker terpusat yang mengatur eksekusi:
 *
 * 1. **Scraping radar** — pencarian tren + pengayaan lead.
 * 2. **Broadcast WhatsApp** — follow-up lead & promosi massal.
 * 3. **Broadcast SEO sosial** — publish post + injeksi komentar pertama.
 * 4. **Auto-reply kontekstual** — lead tanpa nomor WhatsApp.
 *
 * Aturan penting:
 * - **Tidak ada dua eksekusi campaign yang tumpang tindih** (guard `running`).
 * - **Rate limit per akun** — jeda minimum antar pesan, dan akun yang
 *   cooldown tidak dipakai.
 * - **Progress real-time** — emit via Socket.IO ke room `growth-engine`.
 * - **Kegagalan tidak menghapus state** — statusQUENCE campanha dicatat di
 *   database supaya admin bisa melihat sendiri apa yang salah.
 */

import { logger } from "@/lib/logger";
import { getIO } from "@/lib/socket";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { runRadar, updateLeadFollowup, GROWTH_ENGINE_ROOM } from "@/services/socialRadar/radar.service";
import { pickUsableAccount } from "@/services/socialRadar/account.service";
import {
  runLeadFollowup,
  runPromoBlast,
  isSessionReady,
  type HumanTimingOptions,
} from "@/services/omnichannelBroadcast/WhatsAppBroadcastAdapter";
import {
  publishSeoPost,
  sendContextualReply,
  type SocialSeoChannel,
} from "@/services/omnichannelBroadcast/SocialSeoBroadcastAdapter";
import {
  getCampaign,
  resolveSocialPublishTargets,
  resolveSocialReplyTargets,
  resolveWhatsappTargets,
  createLog,
  updateLog,
  refreshCampaignCounters,
  setCampaignStatus,
  type CampaignView,
} from "@/services/omnichannelBroadcast/campaign.service";
import type { OmnichannelCampaignStatus } from "@prisma/client";

/** Campaign yang sedang dieksekusi — mencegah tumpang tindih. */
const runningCampaigns = new Set<string>();

/** Emit progres ke dashboard admin. */
export function emitProgress(payload: Record<string, unknown>): void {
  try {
    const io = getIO();
    if (!io) return;
    io.to(GROWTH_ENGINE_ROOM).emit("growth-engine:progress", payload);
  } catch {
    // Progress informatif — tidak boleh menggagalkan eksekusi.
  }
}

/**
 * Mendaftarkan room Socket.IO untuk growth engine.
 *
 * Dipanggil dari `lib/socket.ts` supaya klien admin bisa bergabung ke room
 * `growth-engine` dan menerima progres real-time.
 */
export function registerGrowthEngineRoom(): void {
  const io = getIO();
  if (!io) return;

  io.on("connection", (socket) => {
    socket.on("growth-engine:join", () => {
      void socket.join(GROWTH_ENGINE_ROOM);
    });
    socket.on("growth-engine:leave", () => {
      void socket.leave(GROWTH_ENGINE_ROOM);
    });
  });
}

/**
 * Menjalankan satu kampanye secara penuh.
 *
 * Alur:
 * 1. Pastikan kampanye tidak sedang berjalan.
 * 2. Tentukan target per kanal.
 * 3. Jalankan tiap kanal (WhatsApp, sosmed, auto-reply).
 * 4. Perbarui counters + status akhir.
 */
export async function executeCampaign(campaignId: string): Promise<{
  campaignId: string;
  status: OmnichannelCampaignStatus;
  sent: number;
  failed: number;
}> {
  if (runningCampaigns.has(campaignId)) {
    throw ApiError.badRequest("Kampanye ini sedang berjalan.");
  }

  runningCampaigns.add(campaignId);

  try {
    const { campaign } = await getCampaign(campaignId);

    await setCampaignStatus(campaignId, "RUNNING", { startedAt: new Date() });
    emitProgress({
      phase: "campaign_started",
      campaignId,
      title: campaign.title,
      channels: campaign.channels,
    });

    let sent = 0;
    let failed = 0;

    // --- Kanal WhatsApp ---------------------------------------------------
    if (campaign.channels.includes("WHATSAPP")) {
      const waResult = await executeWhatsappChannel(campaign);
      sent += waResult.sent;
      failed += waResult.failed;
    }

    // --- Kanal media sosial (SEO syndication) -----------------------------
    const socialChannels = campaign.channels.filter(
      (channel): channel is SocialSeoChannel =>
        channel === "THREADS" ||
        channel === "INSTAGRAM" ||
        channel === "FACEBOOK_PAGE" ||
        channel === "FACEBOOK_GROUP"
    );

    if (socialChannels.length > 0) {
      const socialResult = await executeSocialChannel(campaign, socialChannels);
      sent += socialResult.sent;
      failed += socialResult.failed;
    }

    // --- Auto-reply kontekstual ------------------------------------------
    if (
      campaign.campaignType === "LEAD_FOLLOWUP" ||
      campaign.campaignType === "ALL_IN_ONE" ||
      campaign.campaignType === "SEO_SYNDICATION"
    ) {
      const replyResult = await executeContextualReply(campaign);
      sent += replyResult.sent;
      failed += replyResult.failed;
    }

    await refreshCampaignCounters(campaignId);

    const finalStatus: OmnichannelCampaignStatus =
      failed === 0 ? "COMPLETED" : sent === 0 ? "FAILED" : "PARTIAL";

    await setCampaignStatus(campaignId, finalStatus, { finishedAt: new Date() });

    emitProgress({
      phase: "campaign_finished",
      campaignId,
      status: finalStatus,
      sent,
      failed,
    });

    return { campaignId, status: finalStatus, sent, failed };
  } catch (error) {
    logger.error(`[growth-engine] Kampanye ${campaignId} gagal:`, error);

    await setCampaignStatus(campaignId, "FAILED", { finishedAt: new Date() }).catch(
      () => undefined
    );
    await refreshCampaignCounters(campaignId).catch(() => undefined);

    emitProgress({
      phase: "campaign_failed",
      campaignId,
      message: error instanceof Error ? error.message : "Kegagalan tidak diketahui.",
    });

    throw error;
  } finally {
    runningCampaigns.delete(campaignId);
  }
}

/**
 * Menjalankan kanal WhatsApp untuk sebuah kampanye.
 *
 * Memakai akun Growth Engine bertipe `WHATSAPP` yang menunjuk ke sesi
 * gateway OpenWA. Bila tidak ada, searching koneksi `BroadcastChannelConnection`
 * kanal WHATSAPP yang aktif — supaya modul ini tetap bisa jalan walau admin
 * belum mendaftarkan akun Growth Engine.
 */
async function executeWhatsappChannel(
  campaign: CampaignView
): Promise<{ sent: number; failed: number }> {
  const sessionKey = await resolveWhatsappSessionKey();

  if (!sessionKey) {
    logger.warn(
      `[growth-engine] Tidak ada sesi WhatsApp siap untuk kampanye ${campaign.id}.`
    );
    const targets = await resolveWhatsappTargets(campaign);
    for (const target of targets) {
      const logId = await createLog({
        campaignId: campaign.id,
        channel: "WHATSAPP",
        target: target.to,
        targetLabel: target.label,
        status: "SKIPPED",
      });
      await updateLog(logId, {
        errorMessage: "Tidak ada sesi WhatsApp yang terhubung (gateway OpenWA).",
      });
    }
    return { sent: 0, failed: 0 };
  }

  if (!(await isSessionReady(sessionKey))) {
    const targets = await resolveWhatsappTargets(campaign);
    for (const target of targets) {
      const logId = await createLog({
        campaignId: campaign.id,
        channel: "WHATSAPP",
        target: target.to,
        targetLabel: target.label,
        status: "SKIPPED",
      });
      await updateLog(logId, {
        errorMessage: `Sesi WhatsApp "${sessionKey}" belum CONNECTED.`,
      });
    }
    return { sent: 0, failed: 0 };
  }

  const timing: HumanTimingOptions = {
    humanPresence: campaign.humanPresenceEnabled,
    presenceMinSec: campaign.humanPresenceMinSec,
    presenceMaxSec: campaign.humanPresenceMaxSec,
    delayMinSec: campaign.waDelayMinSec,
    delayMaxSec: campaign.waDelayMaxSec,
  };

  const targets = await resolveWhatsappTargets(campaign);
  if (targets.length === 0) {
    logger.warn(`[growth-engine] Kampanye ${campaign.id} tidak punya target WhatsApp.`);
    return { sent: 0, failed: 0 };
  }

  //Buat log PENDING untuk tiap target lebih dulu supaya admin melihat
  // rencana eksekusi even sebelum pesan terkirim.
  const logIds = new Map<string, string>();
  for (const target of targets) {
    const logId = await createLog({
      campaignId: campaign.id,
      channel: "WHATSAPP",
      target: target.to,
      targetLabel: target.label,
      status: "PENDING",
    });
    logIds.set(target.to, logId);
  }

  const onProgress = (processed: number, total: number): void => {
    emitProgress({
      phase: "whatsapp_progress",
      campaignId: campaign.id,
      processed,
      total,
    });
  };

  const result =
    campaign.campaignType === "WA_PROMO_BLAST"
      ? await runPromoBlast({
          sessionKey,
          targets: targets.map((target) => ({
            to: target.to,
            label: target.label,
          })),
          template: campaign.messageTemplate,
          seoUrl: campaign.targetSeoUrl,
          anchorKeyword: campaign.anchorKeyword,
          campaignId: campaign.id,
          mediaUrl: campaign.mediaUrl,
          timing,
          onProgress,
        })
      : await runLeadFollowup({
          sessionKey,
          leads: targets.map((target) => ({
            id: target.leadId ?? target.to,
            username: target.username ?? target.to,
            fullName: target.fullName,
            extractedWhatsapp: target.to,
            contextSnippet: target.contextSnippet,
            intentLabel: "PENDING",
          })),
          template: campaign.messageTemplate,
          seoUrl: campaign.targetSeoUrl,
          anchorKeyword: campaign.anchorKeyword,
          campaignId: campaign.id,
          mediaUrl: campaign.mediaUrl,
          timing,
          onProgress,
        });

  // Perbarui status log per target + tandai lead sebagai WA_SENT.
  for (const item of result.results) {
    const logId = logIds.get(item.target);
    const target = targets.find((candidate) => candidate.to === item.target);

    if (logId) {
      await updateLog(logId, {
        status: item.success ? "SENT" : "FAILED",
        externalId: item.externalId ?? null,
        errorMessage: item.success ? null : (item.error ?? null),
      });
    }

    if (item.success && target?.leadId) {
      await updateLeadFollowup(target.leadId, "WA_SENT", campaign.id).catch(
        () => undefined
      );
    }
  }

  return { sent: result.sent, failed: result.failed };
}

/**
 * Menjalankan kanal media sosial untuk sebuah kampanye.
 *
 * Publish memakai akun `SocialAccount` yang aktif — itu satu-satunya jalur
 * publish yang sudah ada di aplikasi ini.
 */
async function executeSocialChannel(
  campaign: CampaignView,
  channels: SocialSeoChannel[]
): Promise<{ sent: number; failed: number }> {
  const accounts = await resolveSocialPublishTargets();

  if (accounts.length === 0) {
    logger.warn(
      `[growth-engine] Tidak ada akun media sosial aktif untuk kampanye ${campaign.id}.`
    );
    for (const channel of channels) {
      const logId = await createLog({
        campaignId: campaign.id,
        channel: channel as never,
        target: campaign.title,
        status: "SKIPPED",
      });
      await updateLog(logId, {
        errorMessage: "Tidak ada akun media sosial aktif yang bisa publish.",
      });
    }
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;

  for (const channel of channels) {
    // Cocokkan channel dengan akun yang platform-nya sama.
    const matching = accounts.filter((account) => {
      if (channel === "THREADS") return account.platform === "THREADS";
      if (channel === "INSTAGRAM") return account.platform === "INSTAGRAM";
      return account.platform === "FACEBOOK";
    });

    if (matching.length === 0) {
      const logId = await createLog({
        campaignId: campaign.id,
        channel: channel as never,
        target: channel,
        status: "SKIPPED",
      });
      await updateLog(logId, {
        errorMessage: `Tidak ada akun aktif untuk kanal ${channel}.`,
      });
      continue;
    }

    for (const account of matching) {
      const logId = await createLog({
        campaignId: campaign.id,
        channel: channel as never,
        target: account.username,
        targetLabel: account.username,
        status: "PENDING",
      });

      const outcome = await publishSeoPost({
        channel,
        socialAccountId: account.socialAccountId,
        target: account.username,
        postText: campaign.messageTemplate,
        imageUrl: campaign.mediaUrl,
        seoUrl: campaign.targetSeoUrl,
        anchorKeyword: campaign.anchorKeyword,
        firstCommentLinkMode: campaign.firstCommentLinkMode,
        delayMinSec: campaign.firstCommentDelayMinSec,
        delayMaxSec: campaign.firstCommentDelayMaxSec,
        campaignId: campaign.id,
      });

      await updateLog(logId, {
        status: outcome.success ? "SENT" : "FAILED",
        postUrl: outcome.postUrl ?? null,
        commentUrl: outcome.commentUrl ?? null,
        externalId: outcome.externalId ?? null,
        errorMessage: outcome.error ?? null,
        renderedMessage: campaign.messageTemplate,
      });

      if (outcome.success) sent += 1;
      else failed += 1;

      emitProgress({
        phase: "social_progress",
        campaignId: campaign.id,
        channel,
        target: account.username,
        success: outcome.success,
        postUrl: outcome.postUrl,
        commentUrl: outcome.commentUrl,
      });
    }
  }

  return { sent, failed };
}

/**
 * Menjalankan auto-reply kontekstual untuk lead tanpa nomor WhatsApp.
 */
async function executeContextualReply(
  campaign: CampaignView
): Promise<{ sent: number; failed: number }> {
  const targets = await resolveSocialReplyTargets({ limit: 30 });

  if (targets.length === 0) return { sent: 0, failed: 0 };

  const accounts = await resolveSocialPublishTargets();
  const threadsAccount = accounts.find((account) => account.platform === "THREADS");

  let sent = 0;
  let failed = 0;

  for (const target of targets) {
    const logId = await createLog({
      campaignId: campaign.id,
      channel: "THREADS",
      target: `@${target.username}`,
      targetLabel: target.username,
      status: "PENDING",
    });

    if (!threadsAccount) {
      await updateLog(logId, {
        status: "SKIPPED",
        errorMessage: "Tidak ada akun Threads aktif untuk auto-reply.",
      });
      continue;
    }

    const outcome = await sendContextualReply({
      channel: "THREADS",
      socialAccountId: threadsAccount.socialAccountId,
      targetUsername: target.username,
      postUrl: target.postUrl,
      contextSnippet: target.contextSnippet,
      seoUrl: campaign.targetSeoUrl,
      campaignId: campaign.id,
    });

    await updateLog(logId, {
      status: outcome.success ? "SENT" : "FAILED",
      errorMessage: outcome.error ?? null,
      renderedMessage: outcome.message ?? null,
    });

    if (outcome.success) {
      sent += 1;
      await updateLeadFollowup(target.leadId, "SOCIAL_REPLIED", campaign.id).catch(
        () => undefined
      );
    } else {
      failed += 1;
    }
  }

  return { sent, failed };
}

/**
 * Menentukan sesi WhatsApp yang dipakai.
 *
 * Urutan: akun Growth Engine bertipe WHATSAPP → koneksi broadcast WHATSAPP
 * yang aktif dan primary.
 */
async function resolveWhatsappSessionKey(): Promise<string | null> {
  const automationAccount = await pickUsableAccount("WHATSAPP" as never);
  if (automationAccount?.waSessionKey) return automationAccount.waSessionKey;

  const connection = await prisma.broadcastChannelConnection.findFirst({
    where: { channel: "WHATSAPP", isEnabled: true },
    orderBy: [{ isPrimary: "desc" }, { priority: "asc" }],
  });

  return connection?.accountKey ?? null;
}

/**
 * Menjalankan satu siklus radar sebagai worker background.
 *
 * Dipakai oleh endpoint trigger manual — tidak dijadwalkan otomatis karena
 * scraping Meta bersifat sensitif terhadap rate limit.
 */
export async function runRadarJob(input: {
  keyword: string;
  platforms: Array<"THREADS" | "FACEBOOK" | "INSTAGRAM">;
  limit?: number;
  commentLimit?: number;
  accountId?: string | null;
  userId?: string | null;
}): Promise<Awaited<ReturnType<typeof runRadar>>> {
  emitProgress({
    phase: "radar_job_started",
    keyword: input.keyword,
    platforms: input.platforms,
  });

  const summary = await runRadar({
    keyword: input.keyword,
    platforms: input.platforms,
    limit: input.limit,
    commentLimit: input.commentLimit,
    accountId: input.accountId,
    enrichLeads: true,
    userId: input.userId,
  });

  emitProgress({ phase: "radar_job_finished", ...summary });

  return summary;
}

/** Status worker untuk health-check endpoint. */
export function workerStatus(): {
  runningCampaigns: string[];
  isIdle: boolean;
} {
  return {
    runningCampaigns: Array.from(runningCampaigns),
    isIdle: runningCampaigns.size === 0,
  };
}
