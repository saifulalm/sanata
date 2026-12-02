"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Mail,
  MessageSquareReply,
  Phone,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { adminFetch, formatAdminError } from "@/lib/adminApi.client";
import { useToast } from "@/components/admin/ToastProviderWrapper";
import { Badge, PageHeader, Panel } from "@/components/admin/ui";
import { formatDateTime } from "@/lib/format";
import { CHANNEL_LABELS } from "@/app/admin/(dashboard)/broadcasts/broadcastMeta";
import type { Inquiry } from "@/lib/adminResources";

const STATUS_META: Record<
  Inquiry["status"],
  { label: string; tone: "neutral" | "success" | "warning" | "info" }
> = {
  NEW: { label: "Baru", tone: "info" },
  CONTACTED: { label: "Dihubungi", tone: "warning" },
  CLOSED: { label: "Ditutup", tone: "neutral" },
};

/**
 * Label kanal pilihan.
 *
 * Nilai enum dari backend ("WHATSAPP") tidak pernah ditampilkan mentah —
 * admin melihat nama produk ("WhatsApp"). Peta label yang sama sudah dipakai
 * panel Broadcast, jadi cukup satu sumber kebenaran di repo ini.
 */
function channelLabel(channel: Inquiry["preferredChannel"]): string {
  if (!channel) return "-";
  return CHANNEL_LABELS[channel] ?? channel;
}

/**
 * Persetujuan komunikasi marketing.
 *
 * Field ini menentukan apakah pengirim boleh dihubungi ulang untuk promosi,
 * jadi harus kelihatan di halaman detail. `undefined` berarti data lama yang
 * tak pernah menyimpan persetujuan — ditampilkan sebagai "-", bukan "Tidak",
 * supaya admin tak salah paham bahwa pengirim menolak.
 */
function consentLabel(consent: boolean | undefined): string {
  if (consent === undefined) return "-";
  return consent ? "Ya" : "Tidak";
}

/**
 * Detail inquiry.
 *
 * Halaman ini menampilkan isi pesan lengkap dari Kotak Masuk sekaligus aksi
 * ubah status. Perubahan status memakai PATCH /api/inquiries/:id/status
 * supaya jejak audit backend tetap tercatat (endpoint baca GET tidak pernah
 * menulis apa pun).
 */
export function InquiryDetailClient({ inquiry }: { inquiry: Inquiry }) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, setIsPending] = useState(false);
  const [status, setStatus] = useState<Inquiry["status"]>(inquiry.status);

  const changeStatus = async (next: Inquiry["status"]) => {
    if (isPending) return;
    setIsPending(true);
    try {
      await adminFetch(`/inquiries/${inquiry.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setStatus(next);
      toast(`Status pesan diubah menjadi "${STATUS_META[next].label}"`, "success");
      router.refresh();
    } catch (err) {
      // Pesan server (mis. 422 "Validation failed") diteruskan ke admin lewat
      // formatAdminError, supaya yang tampil bukan teks generik.
      toast(formatAdminError(err, "Gagal mengubah status pesan"), "error");
    } finally {
      setIsPending(false);
    }
  };

  const meta = STATUS_META[status] ?? { label: status, tone: "neutral" as const };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/inquiries"
          className="mb-1 flex items-center gap-1.5 text-xs text-charcoal-400 transition hover:text-desert-400"
        >
          <ArrowLeft size={14} /> Kembali ke Kotak Masuk
        </Link>
        <PageHeader
          eyebrow="Kotak Masuk"
          title={inquiry.name}
          description={`Pesan masuk pada ${formatDateTime(inquiry.createdAt)}`}
          actions={<Badge tone={meta.tone}>{meta.label}</Badge>}
        />
      </div>

      <Panel title="Detail Pengirim">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <Mail size={15} className="shrink-0 text-charcoal-500" />
            <span className="break-all">{inquiry.email}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <Phone size={15} className="shrink-0 text-charcoal-500" />
            <span>{inquiry.phone ?? "-"}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <Tag size={15} className="shrink-0 text-charcoal-500" />
            <span>{inquiry.service ?? "-"}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <Clock size={15} className="shrink-0 text-charcoal-500" />
            <span>{channelLabel(inquiry.preferredChannel)}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <ShieldCheck size={15} className="shrink-0 text-charcoal-500" />
            <span>Persetujuan Komunikasi Marketing</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300">
            <span className="w-[15px] shrink-0" aria-hidden="true" />
            <span>{consentLabel(inquiry.marketingConsent)}</span>
          </div>
        </dl>
      </Panel>

      <Panel title="Isi Pesan">
        <p className="whitespace-pre-wrap text-sm leading-7 text-charcoal-200">
          {inquiry.message}
        </p>
      </Panel>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending || status === "CONTACTED"}
          onClick={() => changeStatus("CONTACTED")}
          className="inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-200 transition disabled:opacity-50"
        >
          <MessageSquareReply size={15} /> Tandai Dihubungi
        </button>
        <button
          type="button"
          disabled={isPending || status === "CLOSED"}
          onClick={() => changeStatus("CLOSED")}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-charcoal-300 transition disabled:opacity-50"
        >
          Tandai Ditutup
        </button>
      </div>
    </div>
  );
}
