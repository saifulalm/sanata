import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
// Server Component memakai API server-side agar cookie sesi tidak bocor ke browser.
import {
  getAutomationAccounts,
  getBroadcastLogs,
  getCampaigns,
  getLeads,
  getTrends,
} from "@/lib/growthEngineApi";
import { getSignals, getSourceStatus, getWatches } from "@/lib/projectMonitorApi";
import { GrowthEngineCenter } from "./GrowthEngineCenter";

export const metadata: Metadata = { title: "Growth Engine" };

export default async function GrowthEnginePage() {
  await requireAdminRole("ADMIN", "EDITOR");

  const [
    accounts,
    trends,
    leads,
    campaigns,
    logs,
    projectWatches,
    projectSignals,
    projectStatuses,
  ] = await Promise.all([
    getAutomationAccounts().catch(() => []),
    getTrends({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getLeads({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getCampaigns({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getBroadcastLogs({ limit: 100 }).catch(() => ({ data: [], meta: null })),
    getWatches().catch(() => []),
    getSignals({ limit: 50 }).catch(() => []),
    getSourceStatus().catch(() => []),
  ]);

  return (
    <GrowthEngineCenter
      initialAccounts={accounts}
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
