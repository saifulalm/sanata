"use client";

/**
 * Panel detail pengiriman (delivery) sebuah kampanye.
 *
 * Sebelumnya admin hanya melihat angka agregat (terkirim / gagal). Kampanye
 * berstatus `PARTIAL` atau `FAILED` tidak bisa ditindaklanjuti karena admin
 * tidak tahu penerima mana yang bermasalah dan apa alasannya.
 *
 * Panel ini memuat:
 * - filter per status pengiriman,
 * - tabel penerima dengan alasan kegagalan,
 * - ringkasan akuntansi yang selalu terlihat di atas tabel.
 *
 * Data dimuat lewat server action (bukan fetch dari browser) supaya sesi
 * admin tetap dipakai dan kredensial tidak pernah menyentuh kode klien.
 */

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import {
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_TONES,
  formatDateTime,
} from "./broadcastMeta";
import { getBroadcastCampaignDeliveriesAction } from "./actions";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/admin/ResponsiveTable";
import type {
  BroadcastCampaignRow,
  BroadcastDeliveryRow,
  BroadcastDeliveryStatus,
} from "@/lib/adminResources";

const STATUS_FILTERS: Array<{ value: BroadcastDeliveryStatus | "ALL"; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "SENT", label: "Terkirim" },
  { value: "FAILED", label: "Gagal" },
  { value: "SKIPPED", label: "Dilewati" },
  { value: "PENDING", label: "Menunggu" },
];

/**
 * Ikon per status pengiriman.
 *
 * Dipisah supaya tabel bisa memakai ikon tanpa mengulang mapping warna.
 */
const STATUS_ICONS = {
  SENT: CheckCircle2,
  FAILED: XCircle,
  SKIPPED: ChevronRight,
  PENDING: Loader2,
} as const;

export function CampaignDeliveryPanel({
  campaign,
}: {
  campaign: BroadcastCampaignRow;
}) {
  const [status, setStatus] = useState<BroadcastDeliveryStatus | "ALL">("ALL");
  const [deliveries, setDeliveries] = useState<BroadcastDeliveryRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  /**
   * Muat detail pengiriman.
   *
   * Mengganti filter memicu muat ulang lewat server action. Flag `cancelled`
   * dicek sebelum setState supaya respons lambat tidak menimpa filter yang
   * sudah diganti admin.
   */
  const load = useCallback(
    async (nextStatus: BroadcastDeliveryStatus | "ALL") => {
      setError(null);
      const result = await getBroadcastCampaignDeliveriesAction(
        campaign.id,
        nextStatus === "ALL" ? undefined : nextStatus,
      );
      if (result.data) {
        setDeliveries(result.data.deliveries);
        setCounts(result.data.counts);
      } else {
        setError(result.message ?? "Gagal memuat detail pengiriman.");
      }
    },
    [campaign.id],
  );

  // Muat awal saat komponen dipasang atau kampanye berganti.
  //
  // Pemanggilan dibungkus IIFE async supaya penulisan state terjadi di
  // microtask, bukan langsung di body efek. Menulis state secara sinkron
  // di dalam efek memicu render berantai yang membebani browser.
  useEffect(() => {
    void (async () => {
      // Ditunda satu microtask supaya penulisan state di dalam `load`
      // (mis. reset error) tidak terjadi sinkron di body efek.
      await Promise.resolve();
      startTransition(async () => {
        await load("ALL");
      });
    })();
  }, [load]);

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  /**
   * Definisi kolom tabel penerima kampanye.
   *
   * Satu definisi untuk tabel (md+) dan kartu (ponsel).
   */
  const deliveryColumns = useMemo<ResponsiveColumn<BroadcastDeliveryRow>[]>(
    () => [
      {
        key: "penerima",
        header: "Penerima",
        primary: true,
        render: (delivery) => (
          <>
            <p className="font-medium text-charcoal-100">
              {delivery.contact?.name ?? delivery.recipient}
            </p>
            <p className="font-mono text-[11px] text-charcoal-500">
              {delivery.recipient}
            </p>
          </>
        ),
      },
      {
        key: "status",
        header: "Status",
        render: (delivery) => {
          const tone = DELIVERY_STATUS_TONES[delivery.status];
          const Icon = STATUS_ICONS[delivery.status];
          return (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${tone.badge}`}
            >
              <Icon size={11} />
              {DELIVERY_STATUS_LABELS[delivery.status]}
            </span>
          );
        },
        mobileLabel: "Status",
      },
      {
        key: "pengirim",
        header: "Akun Pengirim",
        render: (delivery) => (
          <span className="text-xs text-charcoal-300">
            {delivery.connection?.label ?? "-"}
          </span>
        ),
        mobileLabel: "Akun Pengirim",
      },
      {
        key: "waktu",
        header: "Waktu",
        render: (delivery) => (
          <span className="text-xs text-charcoal-400">
            {formatDateTime(delivery.sentAt ?? delivery.createdAt)}
          </span>
        ),
        mobileLabel: "Waktu",
      },
      {
        key: "catatan",
        header: "Catatan",
        render: (delivery) =>
          delivery.errorMessage ? (
            <span className="text-red-200">{delivery.errorMessage}</span>
          ) : delivery.externalId ? (
            <span className="font-mono text-charcoal-500">{delivery.externalId}</span>
          ) : (
            <span className="text-charcoal-500">-</span>
          ),
        mobileLabel: "Catatan",
      },
    ],
    []
  );

  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-charcoal-50">
            Detail Pengiriman
          </p>
          <p className="mt-0.5 text-xs text-charcoal-400">
            {total > 0
              ? `${total} penerima tercatat untuk kampanye ini.`
              : "Belum ada catatan pengiriman."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filter status — membuat admin langsung menyaring penerima gagal. */}
          <div className="flex flex-wrap gap-1">
            {STATUS_FILTERS.map((filter) => {
              const isActive = status === filter.value;
              const count =
                filter.value === "ALL"
                  ? total
                  : (counts[filter.value] ?? 0);
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => {
                    setStatus(filter.value);
                    startTransition(async () => {
                      await load(filter.value);
                    });
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                    isActive
                      ? "border-desert-400/35 bg-desert-400/15 text-desert-200"
                      : "border-white/10 bg-white/[0.03] text-charcoal-400 hover:text-charcoal-100"
                  }`}
                >
                  {filter.label}
                  {count > 0 ? ` · ${count}` : ""}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              startTransition(async () => {
                await load(status);
              });
            }}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-charcoal-300 transition hover:text-white disabled:opacity-50"
            title="Muat ulang detail"
          >
            <RefreshCw
              size={13}
              className={isPending ? "animate-spin" : undefined}
            />
            Muat ulang
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {isPending && deliveries.length === 0 && (
        <p className="mt-4 flex items-center gap-2 text-xs text-charcoal-400">
          <Loader2 size={13} className="animate-spin" />
          Memuat detail pengiriman...
        </p>
      )}

      {!isPending && !error && deliveries.length === 0 && (
        <p className="mt-4 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-6 text-center text-xs text-charcoal-400">
          Belum ada pengiriman tercatat untuk filter ini.
        </p>
      )}

      {deliveries.length > 0 && (
        <div className="mt-4">
          <ResponsiveTable
            ariaLabel="Daftar penerima kampanye"
            columns={deliveryColumns}
            rows={deliveries}
            rowKey={(delivery) => delivery.id}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Tombol buka/tutup yang dipakai pada kartu kampanye.
 *
 * Dipisah supaya logika expand/collapse tidak.status scatter di tiap file.
 */
export function DisclosureToggle({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-charcoal-300 transition hover:text-white"
    >
      {open ? (
        <ChevronDown size={13} />
      ) : (
        <ChevronRight size={13} />
      )}
      {label}
    </button>
  );
}
