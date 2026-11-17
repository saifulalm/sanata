import type { Metadata } from "next";
import Link from "next/link";
import {
  Plus,
  Search,
  Megaphone,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  btn,
  EmptyState,
  TableWrap,
  Th,
  Td,
  Tr,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingCampaigns } from "@/lib/marketing";
import {
  MARKETING_CHANNELS,
  marketingChannelLabel,
  type MarketingChannelKey,
} from "@/lib/marketingChannels";
import { formatDate } from "@/lib/format";
import { CampaignRowActions } from "../components/MarketingActions";
import { deleteMarketingCampaignAction, sendMarketingCampaignAction } from "../actions";

export const metadata: Metadata = { title: "Kampanye Marketing" };

function ChannelIcon({ channel }: { channel: string }) {
  const meta = MARKETING_CHANNELS[channel as MarketingChannelKey];
  const Icon = meta?.icon ?? Megaphone;
  const tone = meta?.tone ?? "text-charcoal-400";
  return <Icon size={14} className={tone} />;
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "SENT":
      return <Badge tone="success">Selesai</Badge>;
    case "SENDING":
      return <Badge tone="info">Mengirim</Badge>;
    case "SCHEDULED":
      return <Badge tone="warning">Terjadwal</Badge>;
    case "DRAFT":
      return <Badge tone="neutral">Draf</Badge>;
    case "FAILED":
      return <Badge tone="danger">Gagal</Badge>;
    case "PARTIAL":
      return <Badge tone="warning">Sebagian</Badge>;
    case "CANCELLED":
      return <Badge tone="neutral">Dibatalkan</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

/**
 * Badge status koneksi akun pengirim.
 *
 * Menampilkan apakah akun yang dipakai kampanye benar-benar tersambung ke
 * gateway — supaya admin langsung tahu kalau kampanye memakai akun yang
 * bermasalah.
 */
function ConnectionBadge({ status }: { status: string | null }) {
  if (!status) {
    return <Badge tone="neutral">Otomatis</Badge>;
  }
  switch (status) {
    case "CONNECTED":
      return <Badge tone="success">Tersambung</Badge>;
    case "CONNECTING":
      return <Badge tone="info">Menyambung</Badge>;
    case "QR_READY":
      return <Badge tone="info">Siap-taut QR</Badge>;
    case "ERROR":
      return <Badge tone="danger">Perlu perhatian</Badge>;
    case "DISCONNECTED":
      return <Badge tone="warning">Terputus</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; q?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;
  const page = Number(params.page) || 1;

  const res = await getMarketingCampaigns({
    page,
    limit: 20,
    status: params.status,
    search: params.q,
  }).catch(() => null);

  const campaigns = res?.data ?? [];
  const meta = res?.pagination;

  const buildHref = (nextPage: number) => {
    const qs = new URLSearchParams();
    if (nextPage > 1) qs.set("page", String(nextPage));
    if (params.status) qs.set("status", params.status);
    if (params.q) qs.set("q", params.q);
    const suffix = qs.toString();
    return suffix ? `/admin/marketing/campaigns?${suffix}` : "/admin/marketing/campaigns";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Kampanye"
        description="Kelola kampanye WhatsApp, email, dan media sosial"
        actions={
          <Link href="/admin/marketing/campaigns/new" className={btn("primary")}>
            <Plus size={15} />
            Kampanye Baru
          </Link>
        }
      />

      <Panel>
        <form method="get" className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
            />
            <input
              type="text"
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Cari kampanye..."
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 py-2.5 pl-10 pr-3.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
            />
          </div>
          <select
            name="status"
            defaultValue={params.status ?? ""}
            className="rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="">Semua Status</option>
            <option value="DRAFT">Draf</option>
            <option value="SCHEDULED">Terjadwal</option>
            <option value="SENDING">Mengirim</option>
            <option value="SENT">Selesai</option>
            <option value="FAILED">Gagal</option>
          </select>
          <button
            type="submit"
            className="rounded-full border border-white/10 bg-charcoal-700/60 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-100 transition hover:bg-charcoal-700"
          >
            Terapkan
          </button>
        </form>

        {campaigns.length === 0 ? (
          <EmptyState
            icon={<Megaphone size={22} />}
            title="Belum ada kampanye"
            description="Kampanye yang dibuat akan tampil di sini lengkap dengan statistik pengiriman."
            action={
              <Link
                href="/admin/marketing/campaigns/new"
                className={btn("primary", "sm")}
              >
                <Plus size={14} /> Kampanye Baru
              </Link>
            }
          />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr>
                  <Th>Kampanye</Th>
                  <Th>Kanal</Th>
                  <Th>Status</Th>
                  <Th>Akun Pengirim</Th>
                  <Th className="text-right">Terkirim</Th>
                  <Th className="text-right">Gagal</Th>
                  <Th className="text-right">Penerima</Th>
                  <Th>Dibuat</Th>
                  <Th className="text-right">Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((campaign) => (
                  <Tr key={campaign.id}>
                    <Td>
                      <Link
                        href={`/admin/marketing/campaigns/${campaign.id}`}
                        className="font-medium text-desert-200 hover:text-desert-100"
                      >
                        {campaign.name}
                      </Link>
                      {campaign.subject && (
                        <p className="mt-0.5 truncate text-xs text-charcoal-500">
                          {campaign.subject}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <ChannelIcon channel={campaign.type} />
                        <span>{marketingChannelLabel(campaign.type)}</span>
                      </div>
                    </Td>
                    <Td>
                      <StatusBadge status={campaign.status} />
                    </Td>
                    <Td>
                      <div className="space-y-1">
                        {campaign.connectionLabel ? (
                          <p className="text-xs text-charcoal-200">
                            {campaign.connectionLabel}
                          </p>
                        ) : null}
                        <ConnectionBadge status={campaign.connectionStatus} />
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {campaign.statsSent.toLocaleString("id-ID")}
                    </Td>
                    <Td className="text-right tabular-nums text-red-300">
                      {campaign.statsFailed.toLocaleString("id-ID")}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {campaign.recipientCount.toLocaleString("id-ID")}
                    </Td>
                    <Td className="text-xs text-charcoal-500">
                      {formatDate(campaign.createdAt)}
                    </Td>
                    <Td>
                      <CampaignRowActions
                        campaignId={campaign.id}
                        status={campaign.status}
                        onDelete={deleteMarketingCampaignAction}
                        onSend={sendMarketingCampaignAction}
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}

        {meta && meta.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-charcoal-400">
            <span>
              Halaman {meta.page} dari {meta.totalPages} · {meta.total} kampanye
            </span>
            <div className="flex items-center gap-2">
              <Link
                href={buildHref(Math.max(1, page - 1))}
                aria-disabled={page <= 1}
                className={`inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 transition ${
                  page <= 1
                    ? "pointer-events-none opacity-40"
                    : "text-charcoal-200 hover:border-desert-400/30 hover:text-desert-300"
                }`}
              >
                <ChevronLeft size={14} /> Sebelumnya
              </Link>
              <Link
                href={buildHref(Math.min(meta.totalPages, page + 1))}
                aria-disabled={page >= meta.totalPages}
                className={`inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 transition ${
                  page >= meta.totalPages
                    ? "pointer-events-none opacity-40"
                    : "text-charcoal-200 hover:border-desert-400/30 hover:text-desert-300"
                }`}
              >
                Berikutnya <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
