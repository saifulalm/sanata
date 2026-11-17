/**
 * Orkestrasi Social Radar — scraping tren + pengayaan lead.
 *
 * Alur lengkap satu siklus radar:
 *
 * 1. Pilih akun Growth Engine yang siap dipakai untuk platform target.
 * 2. Ambil kredensial terenkripsi → bentuk `RadarCredentials`.
 * 3. Panggil `NetworkInterceptScraper.scrapeTrends` (Layer 1 + Layer 2).
 * 4. Simpan tren ke `ScrapedSocialTrend` (upsert per platform + external id).
 * 5. Untuk tiap tren: ambil komentar → enrich profil → simpan ke
 *    `ScrapedLeadProfile` (upsert per platform + username).
 *
 * Semua hasil dilaporkan lewat Socket.IO room `growth-engine` supaya panel
 * admin bisa memantau progres secara real-time.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { getIO } from "@/lib/socket";
import { ApiError } from "@/utils/ApiError";
import {
  scrapeTrends,
  scrapeComments,
  type RadarPlatform,
  type RadarTrend,
} from "@/services/socialRadar/NetworkInterceptScraper";
import {
  enrichLeadProfile,
  type RawLeadProfile,
} from "@/services/socialRadar/LeadProfileEnricher";
import {
  pickUsableAccount,
  readCredentials,
  markHealthy,
  markRateLimited,
} from "@/services/socialRadar/account.service";
import { GROWTH_ENGINE_ROOM } from "@/services/socialRadar/constants";

export { GROWTH_ENGINE_ROOM };

/** Platform yang didukung Social Radar. */
const SUPPORTED_PLATFORMS: RadarPlatform[] = ["THREADS", "FACEBOOK", "INSTAGRAM"];

/** Emit progres ke dashboard. */
function emitProgress(payload: Record<string, unknown>): void {
  try {
    const io = getIO();
    if (!io) return;
    io.to(GROWTH_ENGINE_ROOM).emit("growth-engine:progress", payload);
  } catch {
    // Socket.IO belum siap — progress hanya informatif, tidak boleh
    // menggagalkan scraping.
  }
}

/** Ringkasan hasil satu eksekusi radar. */
export interface RadarRunSummary {
  keyword: string;
  platforms: Array<{
    platform: RadarPlatform;
    trendsFound: number;
    trendsSaved: number;
    leadsFound: number;
    leadsSaved: number;
    error: string | null;
  }>;
  durationMs: number;
}

/** Opsi eksekusi radar. */
export interface RadarRunOptions {
  keyword: string;
  platforms: RadarPlatform[];
  limit?: number;
  /** Jumlah komentar yang diambil per post (0 = tidak ambil komentar). */
  commentLimit?: number;
  /** Akun Growth Engine khusus (bila tidak diisi, dipilih otomatis). */
  accountId?: string | null;
  /** Aktifkan pengayaan profil lead. */
  enrichLeads?: boolean;
  userId?: string | null;
}

/**
 * Menjalankan satu siklus Social Radar.
 *
 * Kegagalan per platform tidak menghentikan platform lain — hasil parsial
 * tetap dikembalikan supaya admin bisa melihat platform mana yang bermasalah.
 */
export async function runRadar(
  options: RadarRunOptions
): Promise<RadarRunSummary> {
  const startedAt = Date.now();
  const keyword = options.keyword.trim();

  if (!keyword) throw ApiError.badRequest("Kata kunci pencarian wajib diisi.");

  const platforms = options.platforms.filter((platform) =>
    SUPPORTED_PLATFORMS.includes(platform)
  );
  if (platforms.length === 0) {
    throw ApiError.badRequest(
      `Platform tidak didukung. Pilihan yang tersedia: ${SUPPORTED_PLATFORMS.join(", ")}.`
    );
  }

  const limit = options.limit ?? 20;
  const commentLimit = options.commentLimit ?? 15;
  const enrichLeads = options.enrichLeads !== false;

  emitProgress({
    phase: "started",
    keyword,
    platforms,
    at: new Date().toISOString(),
  });

  const summaries: RadarRunSummary["platforms"] = [];

  for (const platform of platforms) {
    const platformSummary = {
      platform,
      trendsFound: 0,
      trendsSaved: 0,
      leadsFound: 0,
      leadsSaved: 0,
      error: null as string | null,
    };

    try {
      const account = options.accountId
        ? await resolveAccount(options.accountId, platform)
        : await resolveAutomaticAccount(platform);

      if (!account) {
        platformSummary.error = `Tidak ada akun Growth Engine yang siap dipakai untuk ${platform}.`;
        summaries.push(platformSummary);
        emitProgress({
          phase: "platform_error",
          keyword,
          platform,
          message: platformSummary.error,
        });
        continue;
      }

      const credentials = account.credentials;

      emitProgress({
        phase: "scraping",
        keyword,
        platform,
        account: account.username,
      });

      const trends = await scrapeTrends({
        keyword,
        platform,
        limit,
        credentials,
      });

      platformSummary.trendsFound = trends.length;

      if (trends.length === 0) {
        platformSummary.error = "Tidak ada tren yang ditemukan untuk kata kunci ini.";
        summaries.push(platformSummary);
        continue;
      }

      // Simpan tren.
      const savedTrendIds = await persistTrends(trends);
      platformSummary.trendsSaved = savedTrendIds.size;

      // Ambil & enrich lead.
      if (enrichLeads) {
        const leadResult = await enrichLeadsFromTrends(
          trends,
          savedTrendIds,
          platform,
          credentials,
          commentLimit
        );
        platformSummary.leadsFound = leadResult.found;
        platformSummary.leadsSaved = leadResult.saved;
      }

      await markHealthy(account.id, `${trends.length} tren ditemukan`);

      emitProgress({
        phase: "platform_done",
        keyword,
        platform,
        trends: platformSummary.trendsFound,
        leads: platformSummary.leadsSaved,
      });
    } catch (error) {
      platformSummary.error =
        error instanceof Error ? error.message : "Gagal menjalankan scraping.";
      logger.error(`[social-radar] ${platform} "${keyword}" gagal:`, error);
      emitProgress({
        phase: "platform_error",
        keyword,
        platform,
        message: platformSummary.error,
      });
    }

    summaries.push(platformSummary);
  }

  const summary: RadarRunSummary = {
    keyword,
    platforms: summaries,
    durationMs: Date.now() - startedAt,
  };

  emitProgress({ phase: "finished", ...summary });

  return summary;
}

/**
 * Memilih akun Growth Engine yang siap dipakai, lalu membaca kredensialnya.
 *
 * Dipakai ketika admin tidak menentukan akun secara eksplisit — worker
 * memilih akun paling lama tidak dipakai yang statusnya masih sehat.
 */
async function resolveAutomaticAccount(
  platform: RadarPlatform
): Promise<{
  id: string;
  username: string;
  credentials?: {
    cookie?: string | null;
    fbDtsg?: string | null;
    lsd?: string | null;
    igAppId?: string | null;
    userAgent?: string | null;
    proxyUrl?: string | null;
  };
} | null> {
  const picked = await pickUsableAccount(platform as never);
  if (!picked) return null;

  const credentials = await readCredentials(picked.id);

  return {
    id: picked.id,
    username: picked.username,
    ...(credentials
      ? {
          credentials: {
            cookie: credentials.cookie ?? null,
            fbDtsg: credentials.fbDtsg ?? null,
            lsd: credentials.lsd ?? null,
            igAppId: credentials.igAppId ?? null,
            userAgent: credentials.userAgent ?? null,
            proxyUrl: credentials.proxyUrl ?? null,
          },
        }
      : {}),
  };
}

/** Resolusi akun spesifik + kredensialnya. */
async function resolveAccount(
  accountId: string,
  platform: RadarPlatform
): Promise<{
  id: string;
  username: string;
  credentials?: {
    cookie?: string | null;
    fbDtsg?: string | null;
    lsd?: string | null;
    igAppId?: string | null;
    userAgent?: string | null;
    proxyUrl?: string | null;
  };
}> {
  const row = await prisma.socialAutomationAccount.findUnique({
    where: { id: accountId },
  });
  if (!row) throw ApiError.notFound("Akun Growth Engine tidak ditemukan.");
  if (row.platform !== platform) {
    throw ApiError.badRequest(
      `Akun "${row.username}" terdaftar sebagai ${row.platform}, bukan ${platform}.`
    );
  }

  const credentials = await readCredentials(accountId);

  return {
    id: row.id,
    username: row.username,
    ...(credentials
      ? {
          credentials: {
            cookie: credentials.cookie ?? null,
            fbDtsg: credentials.fbDtsg ?? null,
            lsd: credentials.lsd ?? null,
            igAppId: credentials.igAppId ?? null,
            userAgent: credentials.userAgent ?? null,
            proxyUrl: credentials.proxyUrl ?? null,
          },
        }
      : {}),
  };
}

/**
 * Menyimpan tren ke database.
 *
 * Memakai upsert berdasarkan `(platform, postExternalId)` supaya aman
 * dijalankan berkali-kali untuk keyword yang sama.
 *
 * @returns Map dari `postExternalId` → id tren di database.
 */
export async function persistTrends(
  trends: RadarTrend[]
): Promise<Map<string, string>> {
  const idMap = new Map<string, string>();

  for (const trend of trends) {
    const row = await prisma.scrapedSocialTrend.upsert({
      where: {
        platform_postExternalId: {
          platform: trend.platform,
          postExternalId: trend.postExternalId,
        },
      },
      create: {
        platform: trend.platform,
        keywordQuery: trend.keywordQuery,
        postExternalId: trend.postExternalId,
        postUrl: trend.postUrl,
        authorUsername: trend.authorUsername,
        authorProfileUrl: trend.authorProfileUrl,
        contentText: trend.contentText,
        mediaUrls: trend.mediaUrls,
        likesCount: trend.likesCount,
        commentsCount: trend.commentsCount,
        sharesCount: trend.sharesCount,
        trendVelocityScore: trend.trendVelocityScore,
        postAgeHours: trend.postAgeHours,
        rawPayload: (trend.rawPayload ?? null) as never,
        scrapedAt: new Date(),
      },
      update: {
        keywordQuery: trend.keywordQuery,
        postUrl: trend.postUrl,
        authorUsername: trend.authorUsername,
        authorProfileUrl: trend.authorProfileUrl,
        contentText: trend.contentText,
        mediaUrls: trend.mediaUrls,
        likesCount: trend.likesCount,
        commentsCount: trend.commentsCount,
        sharesCount: trend.sharesCount,
        trendVelocityScore: trend.trendVelocityScore,
        postAgeHours: trend.postAgeHours,
        rawPayload: (trend.rawPayload ?? null) as never,
        scrapedAt: new Date(),
      },
    });

    idMap.set(trend.postExternalId, row.id);
  }

  return idMap;
}

/**
 * Mengambil komentar tiap tren lalu memperkaya profilnya.
 *
 * Penulis post selalu diproses sebagai lead (`POST_AUTHOR`). Komentator
 * diproses sebagai lead `COMMENTER`.
 */
async function enrichLeadsFromTrends(
  trends: RadarTrend[],
  trendIdMap: Map<string, string>,
  platform: RadarPlatform,
  credentials:
    | {
        cookie?: string | null;
        fbDtsg?: string | null;
        lsd?: string | null;
        igAppId?: string | null;
        userAgent?: string | null;
        proxyUrl?: string | null;
      }
    | undefined,
  commentLimit: number
): Promise<{ found: number; saved: number }> {
  const rawProfiles: RawLeadProfile[] = [];

  for (const trend of trends) {
    // Penulis post.
    if (trend.authorUsername) {
      rawProfiles.push({
        platform,
        username: trend.authorUsername,
        fullName: trend.authorUsername,
        profileUrl: trend.authorProfileUrl,
        bioText: null,
        externalUrl: trend.authorProfileUrl,
        followersCount: 0,
        contextSnippet: trend.contentText,
        sourceType: "POST_AUTHOR",
        sourcePostId: trendIdMap.get(trend.postExternalId) ?? null,
      });
    }

    // Komentator.
    if (commentLimit <= 0) continue;

    const comments = await scrapeComments(trend.postUrl, {
      limit: commentLimit,
      credentials,
    });

    for (const comment of comments) {
      if (!comment.authorUsername) continue;
      rawProfiles.push({
        platform,
        username: comment.authorUsername,
        fullName: comment.authorUsername,
        profileUrl: comment.authorProfileUrl,
        bioText: null,
        externalUrl: comment.authorProfileUrl,
        followersCount: 0,
        contextSnippet: comment.contentText,
        sourceType: "COMMENTER",
        sourcePostId: trendIdMap.get(trend.postExternalId) ?? null,
      });
    }
  }

  if (rawProfiles.length === 0) return { found: 0, saved: 0 };

  // Dedup per (platform, username) — penulis yang juga berkomentar cukup satu.
  const unique = new Map<string, RawLeadProfile>();
  for (const profile of rawProfiles) {
    const key = `${profile.platform}:${profile.username}`;
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, profile);
    } else if (existing.sourceType === "POST_AUTHOR") {
      // Penulis post lebih bernilai — pertahankan.
      continue;
    } else {
      // Komentator yang juga penulis → ganti dengan data penulis.
      unique.set(key, existing);
    }
  }

  let saved = 0;
  for (const profile of unique.values()) {
    const enriched = enrichLeadProfile(profile);
    const savedOne = await persistLead(enriched);
    if (savedOne) saved += 1;
  }

  return { found: unique.size, saved };
}

/**
 * Menyimpan satu profil lead ter-enrichment.
 *
 * `upsert` berdasarkan `(platform, username)`. Data kontak yang sudah
 * ter-ekstraksi TIDAK ditimpa bila scraping berikutnya tidak berhasil
 * mengekstraknya lagi — supaya nomor yang sudah ketemu tidak hilang.
 */
export async function persistLead(
  enriched: ReturnType<typeof enrichLeadProfile>
): Promise<boolean> {
  const key = {
    platform_username: {
      platform: enriched.platform,
      username: enriched.username,
    },
  };

  const existing = await prisma.scrapedLeadProfile.findUnique({
    where: key,
    select: { id: true, extractedWhatsapp: true, extractedEmail: true },
  });

  // Bila lead sudah ada, nomor WhatsApp lama tidak ditimpa saat scraping
  // berikutnya gagal mengekstraknya lagi — supaya kontak yang sudah ketemu
  // tidak hilang.
  const extractedWhatsapp = enriched.extractedWhatsapp ?? existing?.extractedWhatsapp ?? null;
  const extractedEmail = enriched.extractedEmail ?? existing?.extractedEmail ?? null;

  await prisma.scrapedLeadProfile.upsert({
    where: key,
    create: {
      platform: enriched.platform,
      username: enriched.username,
      fullName: enriched.fullName ?? null,
      profileUrl: enriched.profileUrl ?? null,
      bioText: enriched.bioText ?? null,
      externalUrl: enriched.externalUrl ?? null,
      followersCount: enriched.followersCount ?? 0,
      extractedWhatsapp,
      extractedEmail,
      sourcePostId: enriched.sourcePostId ?? null,
      sourceType: enriched.sourceType ?? "POST_AUTHOR",
      contextSnippet: enriched.contextSnippet ?? null,
      intentLabel: enriched.intentLabel,
      notes: enriched.notes,
      scrapedAt: new Date(),
    },
    update: {
      fullName: enriched.fullName ?? null,
      profileUrl: enriched.profileUrl ?? null,
      bioText: enriched.bioText ?? null,
      externalUrl: enriched.externalUrl ?? null,
      followersCount: enriched.followersCount ?? 0,
      extractedWhatsapp,
      extractedEmail,
      sourcePostId: enriched.sourcePostId ?? null,
      sourceType: enriched.sourceType ?? "POST_AUTHOR",
      contextSnippet: enriched.contextSnippet ?? null,
      intentLabel: enriched.intentLabel,
      notes: enriched.notes,
      scrapedAt: new Date(),
    },
  });

  return true;
}

/* -------------------------------------------------------------------------
 * Query
 * ---------------------------------------------------------------------- */

/** Daftar tren hasil scraping. */
export async function listTrends(options: {
  platform?: string | null;
  keyword?: string | null;
  limit?: number;
  offset?: number;
  minVelocity?: number | null;
}): Promise<{
  data: Array<{
    id: string;
    platform: string;
    keywordQuery: string;
    postExternalId: string;
    postUrl: string;
    authorUsername: string | null;
    authorProfileUrl: string | null;
    contentText: string | null;
    mediaUrls: unknown;
    likesCount: number;
    commentsCount: number;
    sharesCount: number;
    trendVelocityScore: number;
    postAgeHours: number | null;
    scrapedAt: Date;
  }>;
  total: number;
}> {
  const where = {
    ...(options.platform ? { platform: options.platform } : {}),
    ...(options.keyword ? { keywordQuery: { contains: options.keyword } } : {}),
    ...(options.minVelocity !== null && options.minVelocity !== undefined
      ? { trendVelocityScore: { gte: options.minVelocity } }
      : {}),
  };

  const [total, data] = await Promise.all([
    prisma.scrapedSocialTrend.count({ where }),
    prisma.scrapedSocialTrend.findMany({
      where,
      orderBy: [{ trendVelocityScore: "desc" }, { scrapedAt: "desc" }],
      take: Math.min(options.limit ?? 50, 200),
      skip: options.offset ?? 0,
    }),
  ]);

  return { data, total };
}

/** Daftar lead prospek. */
export async function listLeads(options: {
  platform?: string | null;
  intentLabel?: string | null;
  followupStatus?: string | null;
  hasWhatsapp?: boolean | null;
  search?: string | null;
  limit?: number;
  offset?: number;
}): Promise<{
  data: Array<{
    id: string;
    platform: string;
    username: string;
    fullName: string | null;
    profileUrl: string | null;
    bioText: string | null;
    externalUrl: string | null;
    followersCount: number;
    extractedWhatsapp: string | null;
    extractedEmail: string | null;
    sourcePostId: string | null;
    sourceType: string;
    contextSnippet: string | null;
    intentLabel: string;
    followupStatus: string;
    notes: string | null;
    lastCampaignId: string | null;
    lastContactedAt: Date | null;
    scrapedAt: Date;
  }>;
  total: number;
}> {
  const where = {
    ...(options.platform ? { platform: options.platform } : {}),
    ...(options.intentLabel ? { intentLabel: options.intentLabel as never } : {}),
    ...(options.followupStatus
      ? { followupStatus: options.followupStatus as never }
      : {}),
    ...(options.hasWhatsapp === true
      ? { extractedWhatsapp: { not: null } }
      : options.hasWhatsapp === false
        ? { extractedWhatsapp: null }
        : {}),
    ...(options.search
      ? {
          OR: [
            { username: { contains: options.search } },
            { fullName: { contains: options.search } },
            { contextSnippet: { contains: options.search } },
          ],
        }
      : {}),
  };

  const [total, data] = await Promise.all([
    prisma.scrapedLeadProfile.count({ where }),
    prisma.scrapedLeadProfile.findMany({
      where,
      orderBy: [{ intentLabel: "asc" }, { scrapedAt: "desc" }],
      take: Math.min(options.limit ?? 50, 200),
      skip: options.offset ?? 0,
    }),
  ]);

  return { data, total };
}

/**
 * Memperbarui status tindak lanjut sebuah lead.
 *
 * Dipakai adapter broadcast setelah pesan WA terkirim atau lead dibalas.
 */
export async function updateLeadFollowup(
  id: string,
  status: "PENDING" | "WA_SENT" | "SOCIAL_REPLIED" | "CONVERTED" | "SKIPPED",
  campaignId?: string | null
): Promise<void> {
  await prisma.scrapedLeadProfile.update({
    where: { id },
    data: {
      followupStatus: status,
      ...(campaignId ? { lastCampaignId: campaignId, lastContactedAt: new Date() } : {}),
    },
  });
}

/**
 * Memilih lead yang siap untuk follow-up WhatsApp.
 *
 * Syarat: punya nomor WhatsApp dan status masih PENDING.
 */
export async function pickWhatsappFollowupTargets(options: {
  limit?: number;
  intentLabel?: string | null;
}): Promise<
  Array<{
    id: string;
    username: string;
    fullName: string | null;
    extractedWhatsapp: string;
    contextSnippet: string | null;
    intentLabel: string;
  }>
> {
  const rows = await prisma.scrapedLeadProfile.findMany({
    where: {
      extractedWhatsapp: { not: null },
      followupStatus: "PENDING",
      ...(options.intentLabel ? { intentLabel: options.intentLabel as never } : {}),
    },
    orderBy: [{ intentLabel: "asc" }, { scrapedAt: "asc" }],
    take: Math.min(options.limit ?? 100, 500),
  });

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    extractedWhatsapp: row.extractedWhatsapp as string,
    contextSnippet: row.contextSnippet,
    intentLabel: row.intentLabel,
  }));
}

/**
 * Memilih lead tanpa nomor WhatsApp untuk auto-reply kontekstual.
 *
 * Syarat: intensi HOT_LEAD atau ASKING_INFO, dan belum ada balasan sosial.
 */
export async function pickSocialReplyTargets(options: {
  limit?: number;
  platform?: string | null;
}): Promise<
  Array<{
    id: string;
    platform: string;
    username: string;
    fullName: string | null;
    profileUrl: string | null;
    contextSnippet: string | null;
    intentLabel: string;
    sourcePostId: string | null;
  }>
> {
  const rows = await prisma.scrapedLeadProfile.findMany({
    where: {
      extractedWhatsapp: null,
      followupStatus: "PENDING",
      intentLabel: { in: ["HOT_LEAD", "ASKING_INFO"] },
      ...(options.platform ? { platform: options.platform } : {}),
    },
    orderBy: [{ intentLabel: "asc" }, { scrapedAt: "asc" }],
    take: Math.min(options.limit ?? 50, 200),
  });

  return rows.map((row) => ({
    id: row.id,
    platform: row.platform,
    username: row.username,
    fullName: row.fullName,
    profileUrl: row.profileUrl,
    contextSnippet: row.contextSnippet,
    intentLabel: row.intentLabel,
    sourcePostId: row.sourcePostId,
  }));
}

/** Menjadikan seluruh lead sebagai target follow-up (fallback). */
export async function markAllLeadsContacted(
  campaignId: string,
  leadIds: string[]
): Promise<number> {
  if (leadIds.length === 0) return 0;
  const result = await prisma.scrapedLeadProfile.updateMany({
    where: { id: { in: leadIds } },
    data: { followupStatus: "WA_SENT", lastCampaignId: campaignId, lastContactedAt: new Date() },
  });
  return result.count;
}

/** Menandai akun yang terkena rate limit (dipanggil worker). */
export async function flagRateLimited(
  accountId: string,
  message: string
): Promise<void> {
  await markRateLimited(accountId, 30, message);
}
