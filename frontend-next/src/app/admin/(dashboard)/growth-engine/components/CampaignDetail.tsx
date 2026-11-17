"use client";

/**
 * Detail satu kampanye beserta log per target.
 *
 * Dibuka sebagai panel melayang dari tabel kampanye. Menampilkan konfigurasi
 * kampanye (kanal, template, jeda) dan log eksekusi sehingga admin bisa
 * melihat pesan mana yang gagal beserta alasannya.
 */

import { useEffect, useState, useTransition } from "react";
import {
  ExternalLink,
  Loader2,
  RefreshCw,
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
import { formatAdminError } from "@/lib/adminApi.client";
import { getCampaign } from "@/lib/growthEngineClient";
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_TYPE_LABELS,
  LOG_STATUS_LABELS,
  PLATFORM_LABELS,
  type BroadcastLog,
  type OmnichannelCampaign,
} from "@/lib/growthEngineResources";

export function CampaignDetail({
  campaignId,
  onClose,
}: {
  campaignId: string;
  onClose: () => void;
}) {
  const [campaign, setCampaign] = useState<OmnichannelCampaign | null>(null);
  const [logs, setLogs] = useState<BroadcastLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, startLoading] = useTransition();

  /** Memuat detail kampanye dari server. */
  const load = () => {
    startLoading(async () => {
      try {
        const result = await getCampaign(campaignId);
        setCampaign(result.campaign);
        setLogs(result.logs);
        setError(null);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat detail kampanye."));
      }
    });
  };

  // Muat saat komponen dibuka. `useEffect` (bukan pemanggilan saat render)
  // supaya tak memicu loop setState.
  useEffect(() => {
    startLoading(async () => {
      try {
        const result = await getCampaign(campaignId);
        setCampaign(result.campaign);
        setLogs(result.logs);
        setError(null);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat detail kampanye."));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  return (
    <Panel
      title={campaign ? campaign.title : "Detail Kampanye"}
      description={
        campaign
          ? `${CAMPAIGN_TYPE_LABELS[campaign.campaignType] ?? campaign.campaignType} · ${
              campaign.totalTargets
            } target · ${campaign.sentCount} terkirim · ${campaign.failedCount} gagal`
          : undefined
      }
      actions={
        <>
          <button
            type="button"
            onClick={load}
            disabled={isLoading}
            className={btn("ghost", "sm")}
          >
            <RefreshCw
              size={13}
              className={isLoading ? "animate-spin" : undefined}
            />
            Muat ulang
          </button>
          <button type="button" onClick={onClose} className={btn("ghost", "sm")}>
            <X size={13} />
            Tutup
          </button>
        </>
      }
    >
      {error && (
        <p className="mb-3 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {!campaign ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-charcoal-400">
          <Loader2 size={14} className="animate-spin" />
          Memuat detail kampanye…
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
                Status
              </p>
              <div className="mt-1">
                <Badge tone="info">
                  {CAMPAIGN_STATUS_LABELS[campaign.status] ?? campaign.status}
                </Badge>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
                Kanal
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {campaign.channels.length === 0 ? (
                  <span className="text-xs text-charcoal-500">—</span>
                ) : (
                  campaign.channels.map((channel) => (
                    <Badge key={channel} tone="neutral">
                      {PLATFORM_LABELS[channel] ?? channel}
                    </Badge>
                  ))
                )}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
                Jeda WA
              </p>
              <p className="mt-1 text-xs text-charcoal-200">
                {campaign.waDelayMinSec}–{campaign.waDelayMaxSec} detik
                {campaign.humanPresenceEnabled && " · simulasi mengetik"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
                Injeksi komentar
              </p>
              <p className="mt-1 text-xs text-charcoal-200">
                {campaign.firstCommentLinkMode
                  ? `${campaign.firstCommentDelayMinSec}–${campaign.firstCommentDelayMaxSec} detik`
                  : "Nonaktif"}
              </p>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
              Template pesan
            </p>
            <pre className="mt-1 whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-charcoal-900/60 p-3 text-xs leading-relaxed text-charcoal-300">
              {campaign.messageTemplate}
            </pre>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
              Log per target ({logs.length})
            </p>
            {logs.length === 0 ? (
              <EmptyState
                title="Belum ada log"
                description="Log muncul setelah kampanye dijalankan dan target ditemukan."
              />
            ) : (
              <TableWrap>
                <table className="w-full min-w-[800px] text-sm">
                  <thead>
                    <tr>
                      <Th>Kanal</Th>
                      <Th>Target</Th>
                      <Th>Status</Th>
                      <Th>Tautan</Th>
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
                          {log.errorMessage && (
                            <p className="mt-1 max-w-[260px] text-[11px] text-rose-300">
                              {log.errorMessage}
                            </p>
                          )}
                        </Td>
                        <Td>
                          <Badge
                            tone={
                              log.status === "SENT"
                                ? "success"
                                : log.status === "FAILED"
                                  ? "danger"
                                  : log.status === "SKIPPED"
                                    ? "warning"
                                    : "neutral"
                            }
                          >
                            {LOG_STATUS_LABELS[log.status] ?? log.status}
                          </Badge>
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
                          <span className="text-xs text-charcoal-400">
                            {(log.sentAt ?? log.createdAt)
                              .slice(0, 16)
                              .replace("T", " ")}
                          </span>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
