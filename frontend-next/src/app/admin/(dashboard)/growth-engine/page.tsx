import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
// PENTING: Server Component memakai `growthEngineApi` (server-side).
// `growthEngineClient` memakai `adminApi.client` yang membaca `document.cookie`
// — `document` tidak ada di server, sehingga request terkirim tanpa header
// Authorization → backend membalas 401 → halaman gagal dimuat.
import {
  getAutomationAccounts,
  getBroadcastLogs,
  getCampaigns,
  getLeads,
  getTrends,
} from "@/lib/growthEngineApi";
import { getChannelAccounts } from "@/lib/accountRegistryApi";
// Sama seperti di atas — `projectMonitorApi` (server-only) untuk Server
// Component, `projectMonitorClient` (browser) untuk Client Component.
import { getSignals, getSourceStatus, getWatches } from "@/lib/projectMonitorApi";
import { GrowthEngineCenter } from "./GrowthEngineCenter";

export const metadata: Metadata = { title: "Growth Engine" };

export default async function GrowthEnginePage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // Kegagalan pemuatan data tidak boleh membuat halaman kosong total —
  // panel tetap tampil dengan pesan error dan tombol muat ulang.
  const [
    accounts,
    trends,
    leads,
    campaigns,
    logs,
    channelAccounts,
    projectWatches,
    projectSignals,
    projectStatuses,
  ] = await Promise.all([
    getAutomationAccounts().catch(() => []),
    getTrends({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getLeads({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getCampaigns({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getBroadcastLogs({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getChannelAccounts().catch(() => []),
    getWatches().catch(() => []),
    getSignals({ limit: 50 }).catch(() => []),
    getSourceStatus().catch(() => []),
  ]);

  return (
    <GrowthEngineCenter
      initialAccounts={accounts}
      initialChannelAccounts={channelAccounts}
      initialTrends={trends.data}
      initialLeads={leads.data}
      initialCampaigns={campaigns.data}
      initialLogs={logs.data}
      initialMetrics={logs.meta?.metrics ?? null}
      projectWatches={projectWatches}
      projectSignals={projectSignals}
      projectStatuses={projectStatuses}
    />
  );
}
