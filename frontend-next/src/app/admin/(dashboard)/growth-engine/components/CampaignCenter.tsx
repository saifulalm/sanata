"use client";

/**
 * Tabel kampanye + log broadcast.
 *
 * Kampanye dibuat lewat `CampaignForm`, sedangkan tabel ini menangani aksi
 * "Jalankan" dan "Hapus" serta menampilkan log per target sehingga admin bisa
 * melihat apa yang benar-benar terkirim dan apa yang gagal.
 */

import { useState, useTransition } from "react";
import {
  ExternalLink,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  Badge,
  EmptyState,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  btn,
} from "@/components/admin/ui";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  deleteCampaign,
  getBroadcastLogs,
  getCampaigns,
  runCampaign,
} from "@/lib/growthEngineClient";
import { CampaignDetail } from "./CampaignDetail";
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_TYPE_LABELS,
  LOG_STATUS_LABELS,
  PLATFORM_LABELS,
  type BroadcastLog,
  type OmnichannelCampaign,
} from "@/lib/growthEngineResources";

/** Pemetaan status kampanye ke warna badge. */
function campaignTone(status: string) {
  if (status === "COMPLETED") return "success" as const;
  if (status === "RUNNING" || status === "QUEUED") return "info" as const;
  if (status === "PARTIAL") return "warning" as const;
  if (status === "FAILED") return "danger" as const;
  return "neutral" as const;
}

/** Pemetaan status log ke warna badge. */
function logTone(status: string) {
  if (status === "SENT") return "success" as const;
  if (status === "FAILED") return "danger" as const;
  if (status === "SKIPPED") return "warning" as const;
  return "neutral" as const;
}

export function CampaignCenter({
  initialCampaigns,
  initialLogs,
  onChanged,
}: {
  initialCampaigns: OmnichannelCampaign[];
  initialLogs: BroadcastLog[];
  /** Dipanggil setelah kampanye dibuat/dijalankan/dihapus agar statistik induk sinkron. */
  onChanged?: () => void;
}) {
  const [campaigns, setCampaigns] = useState<OmnichannelCampaign[]>(initialCampaigns);
  const [logs, setLogs] = useState<BroadcastLog[]>(initialLogs);
  const [deleteTarget, setDeleteTarget] = useState<OmnichannelCampaign | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();

  // Data awal bisa berubah lewat tombol "Muat ulang" di halaman induk —
  // props disinkronkan kembali supaya tabel tidak menampilkan data basi.
  //
  // Penyesuaian dilakukan saat render (pola "adjust state saat prop berubah"
  // dari dokumentasi React) dan bukan di dalam efek: menulis state di efek
  // memicu render berantai, sedangkan pola ini hanya merender ulang satu
  // kali ketika prop-nya benar-benar berubah.
  const [lastInitialCampaigns, setLastInitialCampaigns] =
    useState<OmnichannelCampaign[]>(initialCampaigns);
  if (lastInitialCampaigns !== initialCampaigns) {
    setLastInitialCampaigns(initialCampaigns);
    setCampaigns(initialCampaigns);
  }

  const [lastInitialLogs, setLastInitialLogs] =
    useState<BroadcastLog[]>(initialLogs);
  if (lastInitialLogs !== initialLogs) {
    setLastInitialLogs(initialLogs);
    setLogs(initialLogs);
  }

  /** Muat ulang kampanye + log dari server. */
  const reload = () => {
    startRefresh(async () => {
      try {
        const [campaignResult, logResult] = await Promise.all([
          getCampaigns({ limit: 50 }),
          getBroadcastLogs({ limit: 100 }),
        ]);
        setCampaigns(campaignResult.data);
        setLogs(logResult.data);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat data kampanye."));
      }
    });
  };

  /** Menjalankan kampanye. */
  const handleRun = (campaign: OmnichannelCampaign) => {
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        await runCampaign(campaign.id);
        setSuccess(
          `Kampanye "${campaign.title}" dijadwalkan. Pantau progres di tabel log.`
        );
        onChanged?.();
        // Muat ulang setelah jeda singkat supaya status worker terlihat.
        setTimeout(() => reload(), 1500);
      } catch (err) {
        setError(formatAdminError(err, "Gagal menjalankan kampanye."));
      }
    });
  };

  /** Menghapus kampanye. */
  const handleDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    startTransition(async () => {
      try {
        await deleteCampaign(target.id);
        setCampaigns((prev) => prev.filter((item) => item.id !== target.id));
        setLogs((prev) => prev.filter((log) => log.campaignId !== target.id));
        setSuccess(`Kampanye "${target.title}" dihapus.`);
        onChanged?.();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menghapus kampanye."));
      }
    });
  };

  return (
    <div className="space-y-4">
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

      <Panel
        title="Kampanye Omnichannel"
        description="Broadcast WhatsApp, sindikasi SEO sosial, dan follow-up lead."
        padded={false}
        actions={
          <button
            type="button"
            onClick={reload}
            disabled={isRefreshing}
            className={btn("ghost", "sm")}
          >
            <RefreshCw
              size={13}
              className={isRefreshing ? "animate-spin" : undefined}
            />
            Muat ulang
          </button>
        }
      >
        {campaigns.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Play size={20} />}
              title="Belum ada kampanye"
              description="Buat kampanye lewat formulir di atas, lalu tekan Jalankan untuk eksekusi."
            />
          </div>
        ) : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr>
                  <Th>Judul</Th>
                  <Th>Jenis</Th>
                  <Th>Kanal</Th>
                  <Th>Status</Th>
                  <Th>Progres</Th>
                  <Th>Dibuat</Th>
                  <Th>Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((campaign) => (
                  <Tr key={campaign.id}>
                    <Td>
                      <span className="font-medium text-charcoal-100">
                        {campaign.title}
                      </span>
                      {campaign.anchorKeyword && (
                        <p className="mt-0.5 text-xs text-charcoal-500">
                          Anchor: {campaign.anchorKeyword}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-300">
                        {CAMPAIGN_TYPE_LABELS[campaign.campaignType] ??
                          campaign.campaignType}
                      </span>
                    </Td>
                    <Td>
                      <span className="flex flex-wrap gap-1">
                        {campaign.channels.length === 0 ? (
                          <span className="text-xs text-charcoal-500">—</span>
                        ) : (
                          campaign.channels.map((channel) => (
                            <Badge key={channel} tone="neutral">
                              {PLATFORM_LABELS[channel] ?? channel}
                            </Badge>
                          ))
                        )}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={campaignTone(campaign.status)}>
                        {CAMPAIGN_STATUS_LABELS[campaign.status] ?? campaign.status}
                      </Badge>
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-300">
                        {campaign.sentCount} terkirim · {campaign.failedCount} gagal
                        {campaign.totalTargets > 0 && (
                          <span className="text-charcoal-500">
                            {" "}
                            / {campaign.totalTargets} target
                          </span>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-400">
                        {new Date(campaign.createdAt).toLocaleString("id-ID")}
                      </span>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailId(campaign.id)}
                          className={btn("ghost", "sm")}
                        >
                          <Eye size={12} />
                          Detail
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRun(campaign)}
                          disabled={isPending || campaign.status === "RUNNING"}
                          className={btn("primary", "sm")}
                        >
                          {isPending ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Play size={12} />
                          )}
                          Jalankan
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(campaign)}
                          className={btn("danger", "sm")}
                        >
                          <Trash2 size={12} />
                          Hapus
                        </button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>

      {detailId && (
        <CampaignDetail campaignId={detailId} onClose={() => setDetailId(null)} />
      )}

      <Panel
        title="Log Broadcast"
        description="Catatan per target: terkirim, gagal, atau dilewatkan."
        padded={false}
      >
        {logs.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Belum ada log broadcast"
              description="Log muncul setelah sebuah kampanye dijalankan."
            />
          </div>
        ) : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr>
                  <Th>Kanal</Th>
                  <Th>Target</Th>
                  <Th>Status</Th>
                  <Th>Tautan</Th>
                  <Th>Pesan</Th>
                  <Th>Waktu</Th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <Tr key={log.id}>
                    <Td>
                      <Badge tone="neutral">
                        {PLATFORM_LABELS[log.channel] ?? log.channel}
                      </Badge>
                    </Td>
                    <Td>
                      <span className="font-medium text-charcoal-100">
                        {log.targetLabel || log.target}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={logTone(log.status)}>
                        {LOG_STATUS_LABELS[log.status] ?? log.status}
                      </Badge>
                      {log.errorMessage && (
                        <p className="mt-1 max-w-[240px] text-[11px] text-rose-300">
                          {log.errorMessage}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <span className="flex flex-wrap items-center gap-2">
                        {log.postUrl && (
                          <a
                            href={log.postUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-charcoal-200 hover:text-desert-300"
                          >
                            Post <ExternalLink size={11} />
                          </a>
                        )}
                        {log.commentUrl && (
                          <a
                            href={log.commentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-charcoal-200 hover:text-desert-300"
                          >
                            Komentar <ExternalLink size={11} />
                          </a>
                        )}
                        {!log.postUrl && !log.commentUrl && (
                          <span className="text-xs text-charcoal-500">—</span>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <p className="line-clamp-2 max-w-sm text-xs text-charcoal-400">
                        {log.renderedMessage || "—"}
                      </p>
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-400">
                        {(log.sentAt ?? log.createdAt).slice(0, 16).replace("T", " ")}
                      </span>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus kampanye?"
        description={
          deleteTarget
            ? `Kampanye "${deleteTarget.title}" beserta seluruh lognya akan dihapus permanen.`
            : undefined
        }
        confirmLabel="Hapus"
        pending={isPending}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
