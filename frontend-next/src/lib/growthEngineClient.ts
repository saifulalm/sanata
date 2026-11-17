/**
 * Client-side API client Growth Engine.
 *
 * Dipakai oleh komponen client (panel admin) yang butuh interaksi langsung:
 * trigger scraping, buat kampanye, pantau log. Autentikasi memakai cookie
 * access token admin yang sudah dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildGrowthQuery,
  type AutomationAccount,
  type BroadcastLog,
  type OmnichannelCampaign,
  type PaginatedMeta,
  type RadarRunSummary,
  type ScrapedLead,
  type ScrapedTrend,
} from "@/lib/growthEngineResources";

/* ------------------------------ Akun ------------------------------------ */

/** Daftar akun Growth Engine. */
export async function getAutomationAccounts(
  params: { platform?: string; status?: string } = {}
): Promise<AutomationAccount[]> {
  const res = await adminFetch<{ data: AutomationAccount[] }>(
    `/growth-engine/accounts${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return res.data;
}

/** Status koneksi WhatsApp (dibaca dari gateway OpenWA). */
export async function getWhatsappStatus(): Promise<{
  accounts: AutomationAccount[];
  hint: string;
}> {
  const res = await adminFetch<{
    data: { accounts: AutomationAccount[]; hint: string };
  }>("/growth-engine/accounts/whatsapp-status");
  return res.data;
}

/** Mendaftarkan akun Growth Engine baru. */
export async function createAutomationAccount(input: {
  platform: string;
  username: string;
  label?: string | null;
  authType: string;
  credentials?: Record<string, string | null> | null;
  waSessionKey?: string | null;
  socialAccountId?: string | null;
}): Promise<AutomationAccount> {
  const res = await adminFetch<{ data: AutomationAccount }>(
    "/growth-engine/accounts",
    { method: "POST", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Memperbarui akun Growth Engine. */
export async function updateAutomationAccount(
  id: string,
  input: Record<string, unknown>
): Promise<AutomationAccount> {
  const res = await adminFetch<{ data: AutomationAccount }>(
    `/growth-engine/accounts/${id}`,
    { method: "PATCH", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Menghapus akun Growth Engine. */
export async function deleteAutomationAccount(id: string): Promise<void> {
  await adminFetch(`/growth-engine/accounts/${id}`, { method: "DELETE" });
}

/* ------------------------------ Radar ----------------------------------- */

/** Menjalankan pencarian tren + lead profiler. */
export async function runRadarScrape(input: {
  keyword: string;
  platforms: string[];
  limit?: number;
  commentLimit?: number;
  accountId?: string | null;
  enrichLeads?: boolean;
}): Promise<RadarRunSummary> {
  const res = await adminFetch<{ data: RadarRunSummary }>("/growth-engine/radar/scrape", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Daftar tren viral. */
export async function getTrends(
  params: {
    platform?: string;
    keyword?: string;
    limit?: number;
    offset?: number;
    minVelocity?: number;
  } = {}
): Promise<{ data: ScrapedTrend[]; meta: PaginatedMeta }> {
  const res = await adminFetch<{ data: ScrapedTrend[]; meta: PaginatedMeta }>(
    `/growth-engine/radar/trends${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Daftar prospek. */
export async function getLeads(
  params: {
    platform?: string;
    intentLabel?: string;
    followupStatus?: string;
    hasWhatsapp?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ data: ScrapedLead[]; meta: PaginatedMeta }> {
  const res = await adminFetch<{ data: ScrapedLead[]; meta: PaginatedMeta }>(
    `/growth-engine/radar/leads${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Memperbarui status tindak lanjut lead. */
export async function updateLeadFollowup(
  id: string,
  followupStatus: string
): Promise<void> {
  await adminFetch(`/growth-engine/radar/leads/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ followupStatus }),
  });
}

/* ---------------------------- Broadcast --------------------------------- */

/** Daftar kampanye. */
export async function getCampaigns(
  params: { status?: string; campaignType?: string; limit?: number; offset?: number } = {}
): Promise<{ data: OmnichannelCampaign[]; meta: PaginatedMeta }> {
  const res = await adminFetch<{ data: OmnichannelCampaign[]; meta: PaginatedMeta }>(
    `/growth-engine/broadcast/campaigns${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Detail kampanye beserta log. */
export async function getCampaign(
  id: string
): Promise<{ campaign: OmnichannelCampaign; logs: BroadcastLog[] }> {
  const res = await adminFetch<{
    data: { campaign: OmnichannelCampaign; logs: BroadcastLog[] };
  }>(`/growth-engine/broadcast/campaigns/${id}`);
  return res.data;
}

/** Membuat kampanye baru. */
export async function createCampaign(input: Record<string, unknown>): Promise<OmnichannelCampaign> {
  const res = await adminFetch<{ data: OmnichannelCampaign }>(
    "/growth-engine/broadcast/campaigns",
    { method: "POST", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Menjalankan kampanye. */
export async function runCampaign(id: string): Promise<void> {
  await adminFetch(`/growth-engine/broadcast/campaigns/${id}/run`, { method: "POST" });
}

/** Menghapus kampanye. */
export async function deleteCampaign(id: string): Promise<void> {
  await adminFetch(`/growth-engine/broadcast/campaigns/${id}`, { method: "DELETE" });
}

/** Log broadcast + metrik. */
export async function getBroadcastLogs(
  params: {
    campaignId?: string;
    channel?: string;
    status?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ data: BroadcastLog[]; meta: PaginatedMeta }> {
  const res = await adminFetch<{ data: BroadcastLog[]; meta: PaginatedMeta }>(
    `/growth-engine/broadcast/logs${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return { data: res.data, meta: res.meta };
}

/** Preview render template (spintax + variabel + UTM). */
export async function previewTemplate(input: {
  template: string;
  variables?: Record<string, string>;
  seoUrl?: string | null;
  anchorKeyword?: string | null;
}): Promise<{ message: string; trackedUrl: string | null }> {
  const res = await adminFetch<{ data: { message: string; trackedUrl: string | null } }>(
    "/growth-engine/broadcast/template-preview",
    { method: "POST", body: JSON.stringify(input) }
  );
  return res.data;
}
