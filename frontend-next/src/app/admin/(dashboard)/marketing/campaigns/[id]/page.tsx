import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  MessageSquare,
  Mail,
  Instagram,
  Megaphone,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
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
  getMarketingCampaign,
  getMarketingCampaignStats,
  type MarketingCampaignDetail,
} from "@/lib/marketing";
import { formatDate } from "@/lib/format";
import { CampaignRowActions } from "../../components/MarketingActions";
import { deleteMarketingCampaignAction, sendMarketingCampaignAction } from "../../actions";

export const metadata: Metadata = { title: "Detail Kampanye" };

const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  SMS: "SMS",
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
  return <Icon size={16} />;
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

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const { id } = await params;

  const [detailRes, statsRes] = await Promise.all([
    getMarketingCampaign(id).catch(() => null),
    getMarketingCampaignStats(id).catch(() => null),
  ]);

  if (!detailRes) notFound();
  const campaign: MarketingCampaignDetail = detailRes.data;
  const stats = statsRes?.data?.stats ?? null;
  const recipients = statsRes?.data?.recentRecipients ?? campaign.recentRecipients;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/marketing/campaigns"
        className="inline-flex items-center gap-2 text-sm text-charcoal-400 transition hover:text-charcoal-100"
      >
        <ArrowLeft size={16} /> Kembali ke daftar kampanye
      </Link>

      <PageHeader
        eyebrow={CHANNEL_LABEL[campaign.type] ?? campaign.type}
        title={campaign.name}
        description={campaign.notes ?? undefined}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={campaign.status} />
            <CampaignRowActions
              campaignId={campaign.id}
              status={campaign.status}
              onDelete={deleteMarketingCampaignAction}
              onSend={sendMarketingCampaignAction}
            />
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
            <Users size={20} />
          </div>
          <div className="text-2xl font-semibold text-white">
            {(stats?.total ?? campaign.recipientCount).toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-sm text-charcoal-400">Penerima</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
            <CheckCircle2 size={20} />
          </div>
          <div className="text-2xl font-semibold text-white">
            {(stats?.sent ?? campaign.statsSent).toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-sm text-charcoal-400">Terkirim</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
            <XCircle size={20} />
          </div>
          <div className="text-2xl font-semibold text-white">
            {(stats?.failed ?? campaign.statsFailed).toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-sm text-charcoal-400">Gagal</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
            <Eye size={20} />
          </div>
          <div className="text-2xl font-semibold text-white">
            {campaign.stats.clicked.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-sm text-charcoal-400">Diklik</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Isi Pesan">
          {campaign.subject && (
            <div className="mb-4">
              <p className="text-[11px] uppercase tracking-[0.16em] text-charcoal-500">
                Subjek
              </p>
              <p className="mt-1 text-sm font-medium text-charcoal-100">
                {campaign.subject}
              </p>
            </div>
          )}
          <p className="whitespace-pre-wrap text-sm leading-7 text-charcoal-200">
            {campaign.content || "—"}
          </p>
        </Panel>

        <Panel title="Ringkasan">
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
              <dt className="flex items-center gap-2 text-charcoal-400">
                <ChannelIcon channel={campaign.type} /> Kanal
              </dt>
              <dd className="text-charcoal-100">
                {CHANNEL_LABEL[campaign.type] ?? campaign.type}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
              <dt className="flex items-center gap-2 text-charcoal-400">
                <Users size={14} /> Audiens
              </dt>
              <dd className="text-charcoal-100">
                {String(
                  campaign.targetAudience?.audienceType ?? "ALL_CONTACTS"
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
              <dt className="flex items-center gap-2 text-charcoal-400">
                <Clock size={14} /> Dibuat
              </dt>
              <dd className="text-charcoal-100">
                {formatDate(campaign.createdAt)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
              <dt className="flex items-center gap-2 text-charcoal-400">
                <Clock size={14} /> Terjadwal
              </dt>
              <dd className="text-charcoal-100">
                {campaign.scheduledAt ? formatDate(campaign.scheduledAt) : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-charcoal-400">
                <Clock size={14} /> Dikirim
              </dt>
              <dd className="text-charcoal-100">
                {campaign.sentAt ? formatDate(campaign.sentAt) : "Belum dikirim"}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel title="Log Penerima" description="50 penerima terakhir">
        {recipients.length === 0 ? (
          <EmptyState
            icon={<Users size={22} />}
            title="Belum ada penerima"
            description="Log penerima muncul setelah kampanye dikirim."
          />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr>
                  <Th>Status</Th>
                  <Th>Waktu</Th>
                  <Th>Pesan</Th>
                </tr>
              </thead>
              <tbody>
                {recipients.map((recipient) => (
                  <Tr key={recipient.id}>
                    <Td>
                      <Badge
                        tone={
                          recipient.status === "SENT" ||
                          recipient.status === "DELIVERED"
                            ? "success"
                            : recipient.status === "FAILED"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {recipient.status}
                      </Badge>
                    </Td>
                    <Td className="text-xs text-charcoal-500">
                      {recipient.sentAt ? formatDate(recipient.sentAt) : "—"}
                    </Td>
                    <Td className="text-xs text-charcoal-400">
                      {recipient.error ?? "—"}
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
