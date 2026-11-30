"use client";

/**
 * Panel "Antrean Kampanye" (campaign queue).
 *
 * Admin butuh dua hal dari daftar kampanye: status terkirim/gagal, dan
 * **detail per penerima** ketika ada yang bermasalah. Panel ini menyediakan
 * keduanya — setiap kartu bisa dibuka untuk melihat tabel delivery lengkap
 * (penerima, status, akun pengirim, alasan gagal).
 *
 * Filter status memakai union string, bukan boolean terpisah, supaya hanya
 * satu aksi yang aktif pada satu waktu (tidak ada tombol yang ikut disabled
 * karena kebetulan berbagi flag pending).
 */

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, Send, Trash2 } from "lucide-react";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  AUDIENCE_LABELS,
  CAMPAIGN_STATUS_TONES,
  CHANNEL_ICONS,
  CHANNEL_LABELS,
  formatDateTime,
} from "./broadcastMeta";
import { CampaignDeliveryPanel } from "./CampaignDeliveryPanel";
import {
  deleteBroadcastCampaignAction,
  sendBroadcastCampaignAction,
} from "./actions";
import type { BroadcastCampaignRow, BroadcastCampaignStatus } from "@/lib/adminResources";

type StatusFilter = BroadcastCampaignStatus | "ALL";

const FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "DRAFT", label: "Draft" },
  { value: "SENT", label: "Terkirim" },
  { value: "PARTIAL", label: "Sebagian" },
  { value: "FAILED", label: "Gagal" },
  { value: "SENDING", label: "Mengirim" },
];

/** Kartu satu kampanye. */
function CampaignCard({
  campaign,
  onNotice,
}: {
  campaign: BroadcastCampaignRow;
  onNotice: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);
  const tone = CAMPAIGN_STATUS_TONES[campaign.status];
  const Icon = CHANNEL_ICONS[campaign.channel];
  const isRunning = campaign.status === "SENDING";
  const hasFailures = campaign.stats.failed > 0;

  return (
    <article className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-charcoal-700/60 text-charcoal-200">
            <Icon size={16} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-charcoal-50">
              {campaign.title}
            </p>
            <p className="mt-0.5 text-[11px] text-charcoal-500">
              {CHANNEL_LABELS[campaign.channel]} ·{" "}
              {AUDIENCE_LABELS[campaign.audienceType] ?? campaign.audienceType} ·{" "}
              {campaign.connection?.label ?? "auto-route"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${tone.badge}`}
          >
            {tone.label}
          </span>
        </div>
      </div>

      {campaign.subject && (
        <p className="mt-3 text-xs text-charcoal-300">
          <span className="text-charcoal-500">Subjek:</span> {campaign.subject}
        </p>
      )}

      <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-charcoal-300">
        {campaign.message}
      </p>

      {hasFailures && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          {campaign.stats.failed} penerima gagal dikirimi. Buka {"Detail pengiriman"}
          untuk melihat alasannya.
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="Target" value={campaign.stats.total} />
        <Metric label="Terkirim" value={campaign.stats.sent} tone="success" />
        <Metric label="Gagal" value={campaign.stats.failed} tone="danger" />
        <Metric
          label="Terakhir kirim"
          value={formatDateTime(campaign.sentAt)}
          isText
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] text-charcoal-500">
          Dibuat oleh {campaign.createdBy.name} ·{" "}
          {formatDateTime(campaign.createdAt)}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-300 transition hover:text-white"
          >
            {expanded ? "Tutup detail" : "Detail pengiriman"}
          </button>

          <button
            type="button"
            disabled={isPending || isRunning}
            onClick={() =>
              startTransition(async () => {
                const result = await sendBroadcastCampaignAction(campaign.id);
                onNotice(
                  result.message ??
                    (result.ok ? "Broadcast diproses." : "Broadcast gagal."),
                );
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-desert-400/30 bg-desert-400/15 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
          >
            <Send size={13} />
            {isRunning ? "Mengirim..." : "Kirim"}
          </button>

          <button
            type="button"
            disabled={isPending || isRunning}
            onClick={() =>
              ask({
                title: `Hapus campaign "${campaign.title}"?`,
                description:
                  "Riwayat pengiriman kampanye ini ikut terhapus dan tidak bisa dikembalikan.",
                confirmLabel: "Hapus Campaign",
                onConfirm: () => {
                  startTransition(async () => {
                    const result = await deleteBroadcastCampaignAction(campaign.id);
                    onNotice(
                      result.message ??
                        (result.ok ? "Campaign dihapus." : "Gagal menghapus."),
                    );
                  });
                },
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-red-400/25 bg-red-500/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
          >
            <Trash2 size={13} />
            Hapus
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4">
          <CampaignDeliveryPanel campaign={campaign} />
        </div>
      )}

      <ConfirmDialog {...dialogProps} />
    </article>
  );
}

/** Metrik kecil di dalam kartu kampanye. */
function Metric({
  label,
  value,
  tone,
  isText,
}: {
  label: string;
  value: number | string;
  tone?: "success" | "danger";
  isText?: boolean;
}) {
  const toneClass =
    tone === "success"
      ? "text-emerald-200"
      : tone === "danger"
        ? "text-red-200"
        : "text-charcoal-100";

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
      <p className="text-[10px] uppercase tracking-[0.14em] text-charcoal-500">
        {label}
      </p>
      <p
        className={`mt-0.5 ${isText ? "text-[11px]" : "text-lg"} font-semibold ${toneClass}`}
      >
        {value}
      </p>
    </div>
  );
}

/**
 * Daftar kampanye + filter status.
 *
 * Filter dihitung dari data yang sudah ada di memori — tidak perlu request
 * tambahan ke server.
 */
export function CampaignQueuePanel({
  campaigns,
  onNotice,
}: {
  campaigns: BroadcastCampaignRow[];
  onNotice: (message: string) => void;
}) {
  const [filter, setFilter] = useState<StatusFilter>("ALL");

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: campaigns.length };
    for (const campaign of campaigns) {
      map[campaign.status] = (map[campaign.status] ?? 0) + 1;
    }
    return map;
  }, [campaigns]);

  const filtered = useMemo(
    () =>
      filter === "ALL"
        ? campaigns
        : campaigns.filter((campaign) => campaign.status === filter),
    [campaigns, filter],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((item) => {
          const isActive = filter === item.value;
          const count = counts[item.value] ?? 0;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                isActive
                  ? "border-desert-400/35 bg-desert-400/15 text-desert-200"
                  : "border-white/10 bg-white/[0.03] text-charcoal-400 hover:text-charcoal-100"
              }`}
            >
              {item.label}
              {count > 0 ? ` · ${count}` : ""}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
          <p className="text-sm font-medium text-charcoal-100">
            Belum ada campaign
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-charcoal-400">
            {filter === "ALL"
              ? "Buat draft di tab Kampanye, lalu kirim dari sini."
              : `Tidak ada campaign berstatus "${FILTERS.find((item) => item.value === filter)?.label}".`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((campaign) => (
            <CampaignCard
              key={campaign.id}
              campaign={campaign}
              onNotice={onNotice}
            />
          ))}
        </div>
      )}
    </div>
  );
}
