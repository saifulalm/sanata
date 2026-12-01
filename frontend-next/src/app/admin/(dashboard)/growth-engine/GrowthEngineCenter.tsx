"use client";

/**
 * Pusat Growth Engine.
 *
 * Menggabungkan tiga Workflow Engine menjadi satu panel:
 * 1. **Social Radar** — temukan tren viral & prospek dari media sosial.
 * 2. **Omnichannel Broadcast** — kirim pesan ke prospek & kanal sosial.
 * 3. **Akun** — kredensial scraping/publish yang dipakai keduanya.
 *
 * Notifikasi aksi diletakkan di level halaman (bukan di dalam dialog) supaya
 * pesan sukses tak hilang saat formulir ditutup.
 */

import { useCallback, useState, useTransition } from "react";
import {
  Flame,
  HardHat,
  Megaphone,
  Radar,
  RefreshCw,
  Target,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { PageHeader, Panel, btn } from "@/components/admin/ui";
import { StatCard } from "@/components/admin/StatCard";
import { AccountManager } from "./components/AccountManager";
import { CampaignCenter } from "./components/CampaignCenter";
import { CampaignForm } from "./components/CampaignForm";
import { ChannelAccountPanel } from "./components/ChannelAccountPanel";
import { ProjectWatchPanel } from "./components/ProjectWatchPanel";
import { RadarScrapeForm } from "./components/RadarScrapeForm";
import { LeadsTable, TrendsTable } from "./components/RadarTables";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  getAutomationAccounts,
  getBroadcastLogs,
  getCampaigns,
  getLeads,
  getTrends,
} from "@/lib/growthEngineClient";
import {
  useGrowthEngineSocket,
  type GrowthEngineProgress,
} from "@/lib/growthEngineSocket";
import type {
  AutomationAccount,
  BroadcastLog,
  OmnichannelCampaign,
  ScrapedLead,
  ScrapedTrend,
} from "@/lib/growthEngineResources";
import type { ChannelAccount } from "@/lib/accountRegistryResources";
import type {
  ProjectSignalView,
  ProjectSourceOutcome,
  ProjectWatchRecord,
} from "@/lib/projectMonitorResources";

/** Tab utama Growth Engine. */
type TabKey = "radar" | "proyek" | "broadcast" | "accounts" | "akun-terpadu";

export function GrowthEngineCenter({
  initialAccounts,
  initialChannelAccounts,
  initialTrends,
  initialLeads,
  initialCampaigns,
  initialLogs,
  initialMetrics,
  projectWatches,
  projectSignals,
  projectStatuses,
}: {
  initialAccounts: AutomationAccount[];
  /**
   * Registry akun terpadu — dimuat di Server Component lalu diteruskan
   * sebagai prop. `accountRegistryApi` bersifat `server-only`, jadi
   * Client Component tak bisa memanggilnya sendiri.
   */
  initialChannelAccounts: ChannelAccount[];
  initialTrends: ScrapedTrend[];
  initialLeads: ScrapedLead[];
  initialCampaigns: OmnichannelCampaign[];
  initialLogs: BroadcastLog[];
  initialMetrics: {
    totalCampaigns: number;
    runningCampaigns: number;
    completedCampaigns: number;
    totalSent: number;
    totalFailed: number;
    seoPostsPublished: number;
    firstCommentsInjected: number;
    waMessagesSent: number;
  } | null;
  /**
   * Data pantauan proyek konstruksi.
   *
   * Dimuat di Server Component lalu diteruskan sebagai prop — client
   * `projectMonitorClient.ts` hanya boleh dipakai di browser.
   */
  projectWatches: ProjectWatchRecord[];
  projectSignals: ProjectSignalView[];
  projectStatuses: ProjectSourceOutcome[];
}) {
  const [tab, setTab] = useState<TabKey>("radar");
  const [accounts, setAccounts] = useState<AutomationAccount[]>(initialAccounts);
  const [channelAccounts, setChannelAccounts] = useState<ChannelAccount[]>(
    initialChannelAccounts,
  );
  const [trends, setTrends] = useState<ScrapedTrend[]>(initialTrends);
  const [leads, setLeads] = useState<ScrapedLead[]>(initialLeads);
  const [campaigns, setCampaigns] = useState<OmnichannelCampaign[]>(initialCampaigns);
  const [logs, setLogs] = useState<BroadcastLog[]>(initialLogs);
  const [metrics, setMetrics] = useState(initialMetrics);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isRefreshing, startRefresh] = useTransition();

  // Registry dimuat di server lalu diteruskan lewat prop. Kalau prop-nya
  // berubah (mis. navigasi ulang), state lokal ikut menyesuaikan —
  // pola "adjust state saat prop berubah" dari dokumentasi React, bukan
  // menulis state di dalam efek.
  const [lastChannelAccounts, setLastChannelAccounts] = useState<ChannelAccount[]>(
    initialChannelAccounts,
  );
  if (lastChannelAccounts !== initialChannelAccounts) {
    setLastChannelAccounts(initialChannelAccounts);
    setChannelAccounts(initialChannelAccounts);
  }

  /** Notifikasi sukses di level halaman. */
  const notify = useCallback((text: string) => {
    setSuccess(text);
    setError(null);
  }, []);

  /** Muat ulang seluruh data Growth Engine. */
  const reload = useCallback(() => {
    startRefresh(async () => {
      try {
        const [accountData, trendResult, leadResult, campaignResult, logResult] =
          await Promise.all([
            getAutomationAccounts(),
            getTrends({ limit: 50 }),
            getLeads({ limit: 100 }),
            getCampaigns({ limit: 50 }),
            getBroadcastLogs({ limit: 100 }),
          ]);

        setAccounts(accountData);
        setTrends(trendResult.data);
        setLeads(leadResult.data);
        setCampaigns(campaignResult.data);
        setLogs(logResult.data);
        setMetrics(logResult.meta.metrics ?? null);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat data Growth Engine."));
      }
    });
  }, []);

  /** Dipanggil setelah radar selesai — muat ulang tren & prospek. */
  const handleRadarDone = useCallback(() => {
    reload();
  }, [reload]);

  /** Dipanggil setelah kampanye dibuat — muat ulang daftar kampanye. */
  const handleCampaignCreated = useCallback(() => {
    reload();
    notify("Kampanye dibuat. Buka tab Broadcast untuk menjalankannya.");
  }, [reload, notify]);

  /**
   * Terjemahkan event progres realtime menjadi pesan yang bisa dibaca admin.
   *
   * Backend memancarkan `phase` berbeda-beda (radar & broadcast), jadi tiap
   * fase dipetakan ke kalimat singkat. Event `*_finished`/`*_failed` juga
   * memicu muat ulang data supaya angka di kartu statistik ikut segar.
   */
  const handleProgress = useCallback(
    (payload: GrowthEngineProgress) => {
      switch (payload.phase) {
        case "radar_job_started":
          notify(`Social Radar berjalan untuk "${payload.keyword ?? "-"}".`);
          break;
        case "radar_job_finished":
          notify("Social Radar selesai. Tren & prospek diperbarui.");
          reload();
          break;
        case "campaign_started":
          notify(
            `Kampanye "${payload.title ?? payload.campaignId ?? "-"}" mulai jalan.`
          );
          break;
        case "campaign_finished":
          notify(
            `Kampanye selesai — ${payload.sent ?? 0} terkirim, ${payload.failed ?? 0} gagal.`
          );
          reload();
          break;
        case "campaign_failed":
          setError(
            `Kampanye gagal: ${payload.message ?? "kegagalan tidak diketahui."}`
          );
          reload();
          break;
        default:
          // Fase per-target (whatsapp_progress, social_progress) hanya
          // informatif — tidak perlu memicu notifikasi tambahan.
          break;
      }
    },
    [notify, reload]
  );

  const { isConnected } = useGrowthEngineSocket(handleProgress);

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Radar }> = [
    { key: "radar", label: "Social Radar", icon: Radar },
    { key: "proyek", label: "Pantau Proyek", icon: HardHat },
    { key: "broadcast", label: "Broadcast", icon: Megaphone },
    { key: "accounts", label: "Akun", icon: Target },
    { key: "akun-terpadu", label: "Akun Terpadu", icon: Users },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Growth Engine"
        title="Mesin Pertumbuhan"
        description="Temukan tren viral, bangun daftar prospek, lalu jalankan kampanye omnichannel."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${
                isConnected
                  ? "border-emerald-400/25 bg-emerald-500/12 text-emerald-200"
                  : "border-white/10 bg-charcoal-700/60 text-charcoal-400"
              }`}
            >
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isConnected ? "Realtime aktif" : "Terputus"}
            </span>
            <button
              type="button"
              onClick={reload}
              disabled={isRefreshing}
              className={btn("secondary", "md")}
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin" : undefined}
              />
              {isRefreshing ? "Memuat…" : "Muat ulang"}
            </button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Tutup pesan">
            <X size={14} />
          </button>
        </div>
      )}
      {success && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess(null)} aria-label="Tutup pesan">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Akun Terdaftar"
          value={accounts.length}
          icon={<Target size={20} />}
          hint="Kredensial scraping & publish"
        />
        <StatCard
          label="Tren Terdeteksi"
          value={trends.length}
          icon={<Flame size={20} />}
          hint="Post viral dari Social Radar"
        />
        <StatCard
          label="Prospek"
          value={leads.length}
          icon={<Radar size={20} />}
          hint="Profil lead hasil enrichment"
        />
        <StatCard
          label="Pesan Terkirim"
          value={metrics?.totalSent ?? 0}
          icon={<Megaphone size={20} />}
          hint={
            metrics
              ? `${metrics.runningCampaigns} kampanye berjalan · ${metrics.totalFailed} gagal`
              : "Belum ada data broadcast"
          }
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                active
                  ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                  : "border-white/10 bg-charcoal-800/60 text-charcoal-400 hover:text-charcoal-200"
              }`}
            >
              <Icon size={13} />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "radar" && (
        <div className="space-y-4">
          <Panel
            title="Jalankan Social Radar"
            description="Mencari post yang sedang viral sesuai kata kunci, lalu memperkaya profil prospeknya."
          >
            <RadarScrapeForm onCompleted={handleRadarDone} />
          </Panel>

          <Panel
            title="Tren Viral"
            description="Diurutkan berdasarkan skor kecepatan.(like + komentar) / umur posting."
            padded={false}
          >
            <TrendsTable trends={trends} />
          </Panel>

          <Panel
            title="Prospek"
            description="Status tindak lanjut bisa diubah langsung di tabel."
            padded={false}
          >
            <LeadsTable leads={leads} />
          </Panel>

          <button
            type="button"
            onClick={handleRadarDone}
            className={btn("secondary", "sm")}
          >
            <RefreshCw size={13} />
            Muat ulang tren &amp; prospek
          </button>
        </div>
      )}

      {tab === "proyek" && (
        <ProjectWatchPanel
          initialWatches={projectWatches}
          initialSignals={projectSignals}
          initialStatuses={projectStatuses}
        />
      )}

      {tab === "broadcast" && (
        <div className="space-y-4">
          <Panel
            title="Buat Kampanye"
            description="Pilih kanal, susun template pesan, lalu jalankan dari tabel kampanye."
          >
            <CampaignForm onCreated={handleCampaignCreated} />
          </Panel>

          <CampaignCenter
            initialCampaigns={campaigns}
            initialLogs={logs}
            onChanged={reload}
          />
        </div>
      )}

      {tab === "accounts" && (
        <AccountManager initialAccounts={accounts} onChanged={reload} />
      )}

      {tab === "akun-terpadu" && (
        <ChannelAccountPanel
          initialAccounts={channelAccounts}
          onChanged={reload}
        />
      )}
    </div>
  );
}
