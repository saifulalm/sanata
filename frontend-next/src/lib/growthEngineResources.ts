/**
 * Tipe & helper Growth Engine untuk frontend.
 *
 * Satu sumber kebenaran untuk bentuk data Growth Engine — dipakai bersama
 * oleh client-side (`growthEngineClient.ts`) dan server-side
 * (`growthEngineApi.ts`).
 */

/* ------------------------------- Akun ----------------------------------- */

export type GrowthEnginePlatform =
  | "THREADS"
  | "FACEBOOK"
  | "INSTAGRAM"
  | "WHATSAPP";

export type SocialAutomationAuthType =
  | "OFFICIAL_API"
  | "PRIVATE_COOKIE"
  | "WA_SESSION";

export type SocialAutomationAccountStatus =
  | "ACTIVE"
  | "RATE_LIMITED"
  | "CHECKPOINT"
  | "EXPIRED";

export interface AutomationAccount {
  id: string;
  platform: GrowthEnginePlatform;
  username: string;
  label: string | null;
  authType: SocialAutomationAuthType;
  status: SocialAutomationAccountStatus;
  statusMessage: string | null;
  waSessionKey: string | null;
  socialAccountId: string | null;
  cooldownUntil: string | null;
  lastCheckedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  hasCredentials: boolean;
  hasCookie: boolean;
  hasAccessToken: boolean;
}

/* ------------------------------ Radar ----------------------------------- */

export type RadarPlatform = "THREADS" | "FACEBOOK" | "INSTAGRAM";

export type LeadIntentLabel =
  | "HOT_LEAD"
  | "ASKING_INFO"
  | "GENERAL_DISCUSSION";

export type LeadFollowupStatus =
  | "PENDING"
  | "WA_SENT"
  | "SOCIAL_REPLIED"
  | "CONVERTED"
  | "SKIPPED";

export interface ScrapedTrend {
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
  scrapedAt: string;
}

export interface ScrapedLead {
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
  intentLabel: LeadIntentLabel;
  followupStatus: LeadFollowupStatus;
  notes: string | null;
  lastCampaignId: string | null;
  lastContactedAt: string | null;
  scrapedAt: string;
}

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

/* ---------------------------- Broadcast --------------------------------- */

export type OmnichannelChannel =
  | "WHATSAPP"
  | "THREADS"
  | "FACEBOOK_PAGE"
  | "FACEBOOK_GROUP"
  | "INSTAGRAM";

export type OmnichannelCampaignType =
  | "SEO_SYNDICATION"
  | "WA_PROMO_BLAST"
  | "LEAD_FOLLOWUP"
  | "ALL_IN_ONE";

export type OmnichannelCampaignStatus =
  | "DRAFT"
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export type OmnichannelLogStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED";

export interface OmnichannelCampaign {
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
  startedAt: string | null;
  finishedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastLog {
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
  sentAt: string | null;
  createdAt: string;
}

export interface CampaignMetrics {
  totalCampaigns: number;
  runningCampaigns: number;
  completedCampaigns: number;
  totalSent: number;
  totalFailed: number;
  seoPostsPublished: number;
  firstCommentsInjected: number;
  waMessagesSent: number;
}

export interface PaginatedMeta {
  total: number;
  limit?: number;
  offset?: number;
  metrics?: CampaignMetrics;
  worker?: { runningCampaigns: string[]; isIdle: boolean };
}

/* ------------------------------ Helper ---------------------------------- */

/** Membangun query string dari objek (nilai kosong dilewati). */
export function buildGrowthQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      search.set(key, value.join(","));
      continue;
    }
    search.set(key, String(value));
  }

  const query = search.toString();
  return query ? `?${query}` : "";
}

/** Label platform yang mudah dibaca. */
export const PLATFORM_LABELS: Record<string, string> = {
  THREADS: "Threads",
  FACEBOOK: "Facebook",
  FACEBOOK_PAGE: "Facebook Page",
  FACEBOOK_GROUP: "Facebook Group",
  INSTAGRAM: "Instagram",
  WHATSAPP: "WhatsApp",
};

/** Label status akun Growth Engine. */
export const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Aktif",
  RATE_LIMITED: "Kena rate limit",
  CHECKPOINT: "Perlu verifikasi ulang",
  EXPIRED: "Sesi kedaluwarsa",
};

/** Label intensi lead. */
export const INTENT_LABELS: Record<string, string> = {
  HOT_LEAD: "Lead panas",
  ASKING_INFO: "Menanyakan info",
  GENERAL_DISCUSSION: "Diskusi umum",
};

/** Label status tindak lanjut. */
export const FOLLOWUP_STATUS_LABELS: Record<string, string> = {
  PENDING: "Menunggu",
  WA_SENT: "WA terkirim",
  SOCIAL_REPLIED: "Dibalas di sosial",
  CONVERTED: "Jadi pelanggan",
  SKIPPED: "Dilewatkan",
};

/** Label status kampanye. */
export const CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draf",
  QUEUED: "Terjadwal",
  RUNNING: "Berjalan",
  COMPLETED: "Selesai",
  PARTIAL: "Sebagian gagal",
  FAILED: "Gagal",
  CANCELLED: "Dibatalkan",
};

/** Label status satu baris log broadcast. */
export const LOG_STATUS_LABELS: Record<string, string> = {
  PENDING: "Menunggu",
  SENT: "Terkirim",
  FAILED: "Gagal",
  SKIPPED: "Dilewatkan",
};

/** Label jenis autentikasi akun Growth Engine. */
export const AUTH_TYPE_LABELS: Record<string, string> = {
  OFFICIAL_API: "API Resmi",
  PRIVATE_COOKIE: "Cookie Privat",
  WA_SESSION: "Sesi WhatsApp",
};

/** Label sumber profil prospek. */
export const LEAD_SOURCE_LABELS: Record<string, string> = {
  POST_AUTHOR: "Penulis post",
  COMMENTER: "Komentator",
};

/** Label jenis kampanye. */
export const CAMPAIGN_TYPE_LABELS: Record<string, string> = {
  SEO_SYNDICATION: "Sindikasi SEO",
  WA_PROMO_BLAST: "Promo Blast WA",
  LEAD_FOLLOWUP: "Follow-up Lead",
  ALL_IN_ONE: "Omnichannel All-in-One",
};
