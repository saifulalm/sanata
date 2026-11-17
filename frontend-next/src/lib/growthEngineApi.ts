/**
 * Server-side API client Growth Engine.
 *
 * Pasangan server-side dari `growthEngineClient.ts`:
 *
 * | Konteks            | Berkas                 | Lapisan auth            |
 * |--------------------|------------------------|-------------------------|
 * | Server Component   | `growthEngineApi.ts`   | `adminApi` (cookie JWT) |
 * | Client Component   | `growthEngineClient.ts`| `adminApi.client`       |
 *
 * Pemisahan ini WAJIB: `adminApi.client` membaca `document.cookie`, dan
 * `document` tidak ada di server.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import {
  buildGrowthQuery,
  type AutomationAccount,
  type BroadcastLog,
  type OmnichannelCampaign,
  type PaginatedMeta,
  type ScrapedLead,
  type ScrapedTrend,
} from "@/lib/growthEngineResources";

/** Daftar akun Growth Engine. */
export async function getAutomationAccounts(
  params: { platform?: string; status?: string } = {}
): Promise<AutomationAccount[]> {
  const res = await adminFetch<{ data: AutomationAccount[] }>(
    `/growth-engine/accounts${buildGrowthQuery(params as Record<string, unknown>)}`
  );
  return res.data;
}

/** Daftar tren viral. */
export async function getTrends(
  params: {
    platform?: string;
    keyword?: string;
    limit?: number;
    offset?: number;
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
