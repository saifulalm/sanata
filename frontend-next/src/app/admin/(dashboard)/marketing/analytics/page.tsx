import type { Metadata } from "next";
import Link from "next/link";
import {
  BarChart3,
  Send,
  Eye,
  Target,
  Users,
  MousePointerClick,
  TrendingUp,
  MessageSquare,
  Mail,
  Instagram,
  Megaphone,
} from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  EmptyState,
  TableWrap,
  Th,
  Td,
  Tr,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingAnalytics, getMarketingCampaigns } from "@/lib/marketing";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Analitik Marketing" };

const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  SMS: "SMS",
  UNKNOWN: "Tidak Diketahui",
};

function ChannelIcon({ channel }: { channel: string }) {
  const Icon =
    channel === "WHATSAPP"
      ? MessageSquare
      : channel === "EMAIL"
        ? Mail
        : channel === "INSTAGRAM"
          ? Instagram
          : Megaphone;
  const tone =
    channel === "WHATSAPP"
      ? "text-emerald-300"
      : channel === "EMAIL"
        ? "text-sky-300"
        : channel === "INSTAGRAM"
          ? "text-pink-300"
          : "text-charcoal-400";
  return <Icon size={14} className={tone} />;
}

function MetricTile({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
        {icon}
      </div>
      <div className="text-2xl font-semibold text-white">{value}</div>
      <div className="mt-1 text-sm text-charcoal-400">{label}</div>
      {hint && <div className="mt-1 text-xs text-charcoal-500">{hint}</div>}
    </div>
  );
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string; range?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const { channel, range } = await searchParams;

  // Rentang waktu: 7 / 30 / 90 hari terakhir.
  const days = range === "7" ? 7 : range === "90" ? 90 : 30;
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

  const [analyticsRes, campaignsRes] = await Promise.all([
    getMarketingAnalytics({
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      channel: channel || undefined,
      groupBy: "day",
    }).catch(() => null),
    getMarketingCampaigns({ page: 1, limit: 20 }).catch(() => null),
  ]);

  const analytics = analyticsRes?.data ?? null;
  const overview = analytics?.overview;
  const campaigns = campaignsRes?.data ?? [];
  const channelRows = analytics?.byChannel ?? [];

  const buildHref = (next: { channel?: string; range?: string }) => {
    const qs = new URLSearchParams();
    if (next.channel) qs.set("channel", next.channel);
    if (next.range) qs.set("range", next.range);
    const suffix = qs.toString();
    return suffix ? `/admin/marketing/analytics?${suffix}` : "/admin/marketing/analytics";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Analitik"
        description="Kinerja kampanye, kanal, dan interaksi kontak"
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
          Periode
        </span>
        {[
          { value: "7", label: "7 Hari" },
          { value: "30", label: "30 Hari" },
          { value: "90", label: "90 Hari" },
        ].map((option) => (
          <Link
            key={option.value}
            href={buildHref({ range: option.value, channel })}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] transition ${
              (range ?? "30") === option.value
                ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                : "border-white/10 bg-charcoal-700/50 text-charcoal-300 hover:border-desert-400/30"
            }`}
          >
            {option.label}
          </Link>
        ))}
        <span className="ml-2 text-xs uppercase tracking-[0.16em] text-charcoal-500">
          Kanal
        </span>
        <Link
          href={buildHref({ range, channel: "" })}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] transition ${
            !channel
              ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
              : "border-white/10 bg-charcoal-700/50 text-charcoal-300 hover:border-desert-400/30"
          }`}
        >
          Semua
        </Link>
        {Object.entries(CHANNEL_LABEL)
          .filter(([key]) => key !== "UNKNOWN")
          .map(([key, label]) => (
            <Link
              key={key}
              href={buildHref({ range, channel: key })}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                channel === key
                  ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                  : "border-white/10 bg-charcoal-700/50 text-charcoal-300 hover:border-desert-400/30"
              }`}
            >
              {label}
            </Link>
          ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          label="Pesan Terkirim"
          value={(overview?.totalSent ?? 0).toLocaleString("id-ID")}
          hint={`${days} hari terakhir`}
          icon={<Send size={20} />}
        />
        <MetricTile
          label="Tingkat Berhasil"
          value={`${overview?.deliveryRate ?? 0}%`}
          hint="terkirim ÷ total penerima"
          icon={<TrendingUp size={20} />}
        />
        <MetricTile
          label="Pesan Diklik"
          value={(overview?.totalClicked ?? 0).toLocaleString("id-ID")}
          icon={<MousePointerClick size={20} />}
        />
        <MetricTile
          label="Pesan Gagal"
          value={(overview?.totalFailed ?? 0).toLocaleString("id-ID")}
          icon={<Target size={20} />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Panel title="Performa per Kanal" description="Pengiriman menurut kanal">
          {channelRows.length === 0 ? (
            <EmptyState
              icon={<BarChart3 size={22} />}
              title="Belum ada data"
              description="Statistik muncul setelah ada kampanye yang dikirim pada periode ini."
            />
          ) : (
            <div className="space-y-4">
              {channelRows.map((row) => {
                const rate =
                  row.total > 0
                    ? Math.round((row.sent / row.total) * 100)
                    : 0;
                return (
                  <div
                    key={row.channel}
                    className="rounded-xl border border-white/[0.07] p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ChannelIcon channel={row.channel} />
                        <span className="font-medium text-white">
                          {CHANNEL_LABEL[row.channel] ?? row.channel}
                        </span>
                      </div>
                      <Badge tone="neutral">{row.total} penerima</Badge>
                    </div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-charcoal-500">Tingkat kirim</span>
                      <span className="text-desert-400">{rate}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/5">
                      <div
                        className="h-2 rounded-full bg-gradient-to-r from-desert-500 to-desert-400"
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-charcoal-500">
                      <span>{row.sent} terkirim</span>
                      {row.failed > 0 && (
                        <span className="text-red-300">{row.failed} gagal</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Basis Kontak" description="Status basis prospek">
          <div className="grid gap-4 sm:grid-cols-3">
            <MetricTile
              label="Total Kontak"
              value={String(analytics?.contacts.total ?? 0)}
              icon={<Users size={20} />}
            />
            <MetricTile
              label="Subscribed"
              value={String(analytics?.contacts.subscribed ?? 0)}
              hint="boleh diberi pesan"
              icon={<Badge tone="success">OK</Badge>}
            />
            <MetricTile
              label="Kontak Baru"
              value={String(analytics?.contacts.newThisPeriod ?? 0)}
              hint={`${days} hari terakhir`}
              icon={<Eye size={20} />}
            />
          </div>
        </Panel>
      </div>

      <Panel title="Kampanye Terakhir" description="20 kampanye terbaru">
        {campaigns.length === 0 ? (
          <EmptyState
            icon={<Megaphone size={22} />}
            title="Belum ada kampanye"
            description="Buat kampanye untuk mulai mengukur kinerja."
          />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <Th>Kampanye</Th>
                  <Th>Kanal</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Terkirim</Th>
                  <Th className="text-right">Gagal</Th>
                  <Th>Dibuat</Th>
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
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <ChannelIcon channel={campaign.type} />
                        <span>
                          {CHANNEL_LABEL[campaign.type] ?? campaign.type}
                        </span>
                      </div>
                    </Td>
                    <Td>
                      <Badge
                        tone={
                          campaign.status === "SENT"
                            ? "success"
                            : campaign.status === "FAILED"
                              ? "danger"
                              : campaign.status === "SENDING"
                                ? "info"
                                : "neutral"
                        }
                      >
                        {campaign.status}
                      </Badge>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {campaign.statsSent.toLocaleString("id-ID")}
                    </Td>
                    <Td className="text-right tabular-nums text-red-300">
                      {campaign.statsFailed.toLocaleString("id-ID")}
                    </Td>
                    <Td className="text-xs text-charcoal-500">
                      {formatDate(campaign.createdAt)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
    </div>
  );
}
