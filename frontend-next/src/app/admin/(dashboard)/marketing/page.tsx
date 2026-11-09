import type { Metadata } from "next";
import Link from "next/link";
import {
  Plus,
  Search,
  ArrowRight,
  MessageSquare,
  Mail,
  Instagram,
  Megaphone,
  BarChart3,
  FileUp,
  Users,
  Send,
  Eye,
  Target,
  Zap,
  PieChart,
  TrendingUp,
} from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  btn,
  TableWrap,
  Th,
  Td,
  Tr,
  EmptyState,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import {
  getMarketingCampaigns,
  getMarketingAnalytics,
  type MarketingCampaignRow,
} from "@/lib/marketing";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Marketing Dashboard" };

/**
 * Dashboard marketing.
 *
 * Seluruh angka berasal dari API marketing — bukan data contoh. Modul ini
 * dulu menampilkan array mock sehingga terlihat "berisi" padahal tidak
 * terhubung ke database sama sekali.
 */

const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  SMS: "SMS",
  UNKNOWN: "Tidak Diketahui",
};

function ChannelIcon({ channel }: { channel: string }) {
  const tone =
    channel === "WHATSAPP"
      ? "text-emerald-300"
      : channel === "EMAIL"
        ? "text-sky-300"
        : channel === "INSTAGRAM"
          ? "text-pink-300"
          : "text-charcoal-400";
  const Icon =
    channel === "WHATSAPP"
      ? MessageSquare
      : channel === "EMAIL"
        ? Mail
        : channel === "INSTAGRAM"
          ? Instagram
          : Megaphone;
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

function StatTile({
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
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 backdrop-blur-xl">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
        {icon}
      </div>
      <div className="text-2xl font-semibold text-white">{value}</div>
      <div className="mt-1 text-sm text-charcoal-400">{label}</div>
      {hint && <div className="mt-1 text-xs text-charcoal-500">{hint}</div>}
    </div>
  );
}

export default async function MarketingDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const { q } = await searchParams;

  // Kegagalan backend tidak boleh menjatuhkan halaman: Marketing tetap tampil
  // dengan keadaan kosong, bukan error layar penuh.
  const [campaignsRes, analyticsRes] = await Promise.all([
    getMarketingCampaigns({ page: 1, limit: 8 }).catch(() => null),
    getMarketingAnalytics({}).catch(() => null),
  ]);

  const campaigns: MarketingCampaignRow[] = campaignsRes?.data ?? [];
  const filtered = q
    ? campaigns.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()))
    : campaigns;

  const analytics = analyticsRes?.data ?? null;
  const overview = analytics?.overview;
  const channelRows = analytics?.byChannel ?? [];

  const quickActions = [
    {
      label: "Buat Kampanye",
      icon: <Plus size={18} />,
      href: "/admin/marketing/campaigns/new",
      color: "text-desert-300 border-desert-400/20 bg-desert-400/10",
    },
    {
      label: "Impor Kontak",
      icon: <FileUp size={18} />,
      href: "/admin/marketing/contacts",
      color: "text-emerald-300 border-emerald-300/20 bg-emerald-300/10",
    },
    {
      label: "Kelola Template",
      icon: <FileUp size={18} />,
      href: "/admin/marketing/templates",
      color: "text-amber-300 border-amber-300/20 bg-amber-300/10",
    },
    {
      label: "Lihat Analytics",
      icon: <BarChart3 size={18} />,
      href: "/admin/marketing/analytics",
      color: "text-violet-300 border-violet-300/20 bg-violet-300/10",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Dashboard Marketing"
        description="Kelola kampanye, kontak, dan analisis pemasaran"
        actions={
          <Link href="/admin/marketing/campaigns/new" className={btn("primary")}>
            <Plus size={15} />
            Kampanye Baru
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Total Kampanye"
          value={String(
            analytics?.campaigns.total ?? campaignsRes?.pagination.total ?? 0
          )}
          hint={`${analytics?.campaigns.draft ?? 0} masih draf`}
          icon={<Megaphone size={20} />}
        />
        <StatTile
          label="Pesan Terkirim"
          value={(overview?.totalSent ?? 0).toLocaleString("id-ID")}
          hint="30 hari terakhir"
          icon={<Send size={20} />}
        />
        <StatTile
          label="Tingkat Kirim Berhasil"
          value={`${overview?.deliveryRate ?? 0}%`}
          hint="terkirim ÷ total penerima"
          icon={<TrendingUp size={20} />}
        />
        <StatTile
          label="Kontak subscribed"
          value={(analytics?.contacts.subscribed ?? 0).toLocaleString("id-ID")}
          hint={`${analytics?.contacts.total ?? 0} kontak terdaftar`}
          icon={<Users size={20} />}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map((action) => (
          <Link
            key={action.label}
            href={action.href}
            className={`flex items-center gap-3 rounded-xl border p-4 transition hover:bg-white/[0.05] ${action.color}`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-current/20 bg-current/10">
              {action.icon}
            </span>
            <span className="font-medium">{action.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel
          title="Kampanye Terbaru"
          className="lg:col-span-2"
          actions={
            <Link
              href="/admin/marketing/campaigns"
              className="flex items-center gap-1 text-xs text-desert-400 hover:text-desert-200"
            >
              Lihat Semua <ArrowRight size={12} />
            </Link>
          }
        >
          <form method="get" className="mb-4 flex items-center gap-3">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
              />
              <input
                type="text"
                name="q"
                defaultValue={q ?? ""}
                placeholder="Cari kampanye..."
                className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 py-2.5 pl-10 pr-3.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
              />
            </div>
            <button
              type="submit"
              className="rounded-full border border-white/10 bg-charcoal-700/60 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-100 transition hover:bg-charcoal-700"
            >
              Cari
            </button>
          </form>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Megaphone size={22} />}
              title={q ? "Kampanye tidak ditemukan" : "Belum ada kampanye"}
              description={
                q
                  ? "Coba kata kunci lain atau kosongkan pencarian."
                  : "Buat kampanye pertama untuk mulai menghubungi prospek."
              }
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
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr>
                    <Th>Kampanye</Th>
                    <Th>Kanal</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Terkirim</Th>
                    <Th className="text-right">Penerima</Th>
                    <Th>Dibuat</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((campaign) => (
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
                          <span>{CHANNEL_LABEL[campaign.type] ?? campaign.type}</span>
                        </div>
                      </Td>
                      <Td>
                        <StatusBadge status={campaign.status} />
                      </Td>
                      <Td className="text-right tabular-nums">
                        {campaign.statsSent.toLocaleString("id-ID")}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {campaign.recipientCount.toLocaleString("id-ID")}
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

        <Panel
          title="Performa Channel"
          description="Statistik 30 hari terakhir"
        >
          {channelRows.length === 0 ? (
            <EmptyState
              icon={<Zap size={22} />}
              title="Belum ada data kanal"
              description="Statistik per kanal muncul setelah kampanye pertama dikirim."
            />
          ) : (
            <div className="space-y-4">
              {channelRows.map((channel) => {
                const rate =
                  channel.total > 0
                    ? Math.round((channel.sent / channel.total) * 100)
                    : 0;
                return (
                  <div
                    key={channel.channel}
                    className="rounded-xl border border-white/[0.07] p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ChannelIcon channel={channel.channel} />
                        <span className="font-medium text-white">
                          {CHANNEL_LABEL[channel.channel] ?? channel.channel}
                        </span>
                      </div>
                      <span className="text-sm text-charcoal-400">
                        {channel.sent.toLocaleString("id-ID")} terkirim
                      </span>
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
                    {channel.failed > 0 && (
                      <p className="mt-2 text-xs text-red-300">
                        {channel.failed.toLocaleString("id-ID")} gagal terkirim
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <Link
            href="/admin/marketing/analytics"
            className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/12 p-3 text-sm text-charcoal-400 transition hover:border-desert-400/30 hover:text-desert-400"
          >
            <PieChart size={16} />
            Lihat Analisis Lengkap
          </Link>
        </Panel>
      </div>

      <Panel title="Ringkasan Aktivitas" description="Ringkasan 30 hari terakhir">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Kampanye Terkirim"
            value={String(analytics?.campaigns.sent ?? 0)}
            icon={<Send size={18} />}
          />
          <StatTile
            label="Pesan Diklik"
            value={(overview?.totalClicked ?? 0).toLocaleString("id-ID")}
            icon={<Eye size={18} />}
          />
          <StatTile
            label="Pesan Gagal"
            value={(overview?.totalFailed ?? 0).toLocaleString("id-ID")}
            icon={<Target size={18} />}
          />
          <StatTile
            label="Kontak Baru"
            value={String(analytics?.contacts.newThisPeriod ?? 0)}
            icon={<Users size={18} />}
          />
        </div>
      </Panel>
    </div>
  );
}
