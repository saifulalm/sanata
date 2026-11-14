"use client";

/**
 * Halaman "Broadcast Center" — orkestrator tab.
 *
 * Halaman ini sebelumnya berisi seluruh alur broadcast dalam satu file
 * 1.500 baris: kartu akun, form kampanye, antrean, template, dan daftar
 * kontak saling berdesakan dalam satu halaman panjang. Sulit dipindai, dan
 * satu perubahan menyentuh semuanya.
 *
 * Sekarang halaman ini hanya jadi **kerangka tab**:
 *
 * - **Perangkat** — akun pengirim + gerbang QR WhatsApp.
 * - **Kampanye** — composer bertahap (kanal → pengirim → audiens → pesan).
 * - **Antrean** — daftar kampanye + detail pengiriman per penerima.
 * - **Audiens** — kontak broadcast + pencarian + filter consent.
 * - **Template** — template pesan WhatsApp yang dipakai bersama.
 * - **Stack OSS** — rekomendasi pustaka open source per kanal & lapisan.
 *
 * Semua isi tiap tab hidup di berkas panel sendiri sehingga bisa diubah
 * tanpa menyentuh kerangka ini.
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ContactRound,
  Layers,
  Megaphone,
  MessageSquareText,
  Send,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { WhatsAppQrDialog, type WhatsAppDialogTarget } from "./WhatsAppQrDialog";
import { WhatsAppTemplatePanel } from "./WhatsAppTemplatePanel";
import { AudiencePanel } from "./AudiencePanel";
import { CampaignComposerPanel } from "./CampaignComposerPanel";
import { CampaignQueuePanel } from "./CampaignQueuePanel";
import { BroadcastOssStackPanel } from "./BroadcastOssStackPanel";
import { AddConnectionPanel, SenderAccountsPanel } from "./SenderAccountsPanel";
import type {
  BroadcastConnection,
  BroadcastOverview,
  BroadcastSocialAccount,
  WhatsappTemplate,
} from "@/lib/adminResources";

/** Tab yang tersedia di halaman broadcast. */
type BroadcastTab =
  | "devices"
  | "compose"
  | "queue"
  | "audience"
  | "templates"
  | "oss";

const TABS: Array<{
  key: BroadcastTab;
  label: string;
  description: string;
  icon: typeof Send;
}> = [
  {
    key: "devices",
    label: "Perangkat",
    description:
      "Akun pengirim per kanal. WhatsApp ditautkan lewat pemindaian QR — tanpa konfigurasi JSON.",
    icon: Smartphone,
  },
  {
    key: "compose",
    label: "Kampanye",
    description:
      "Buat draft kampanye dalam empat langkah: kanal, pengirim, audiens, lalu pesan.",
    icon: MessageSquareText,
  },
  {
    key: "queue",
    label: "Antrean",
    description:
      "Daftar kampanye beserta hasil kirim per penerima. Buka detail untuk melihat alasan gagal.",
    icon: Send,
  },
  {
    key: "audience",
    label: "Audiens",
    description:
      "Kontak broadcast yang siap dikirimi pesan. Hanya kontak yang menyetujui yang menerima pesan.",
    icon: ContactRound,
  },
  {
    key: "templates",
    label: "Template",
    description:
      "Template pesan WhatsApp yang dipakai bersama oleh seluruh perangkat tertaut.",
    icon: Megaphone,
  },
  {
    key: "oss",
    label: "Stack OSS",
    description:
      "Rekomendasi pustaka open source per kanal, termasuk yang perlu dihindari karena lisensinya.",
    icon: Layers,
  },
];

export function BroadcastCenter({
  overview,
  templates,
  socialAccounts,
}: {
  overview: BroadcastOverview;
  templates: WhatsappTemplate[];
  socialAccounts: BroadcastSocialAccount[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<BroadcastTab>("devices");
  const [qrTarget, setQrTarget] = useState<WhatsAppDialogTarget | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [showAddAccount, setShowAddAccount] = useState(false);

  /**
   * Notifikasi tingkat halaman.
   *
   * Disimpan di level halaman, bukan di dalam dialog — kalau disimpan di
   * dialog, notifikasi lenyap begitu dialog ditutup dan admin tak pernah
   * melihat hasil aksinya.
   */
  const showNotice = (message: string) => {
    setNotice({ tone: "success", message });
  };

  const whatsappConnections = useMemo(
    () =>
      overview.connections.filter(
        (connection) => connection.provider === "WHATSAPP_OPENWA",
      ),
    [overview.connections],
  );

  const connectedWhatsapp = whatsappConnections.filter(
    (connection) => connection.status === "CONNECTED",
  ).length;

  const activeMeta = TABS.find((item) => item.key === tab);

  /** Ringkasan jumlah per tab — supaya admin tahu isi tiap tab. */
  const tabCounts: Record<BroadcastTab, number> = {
    devices: overview.connections.length,
    compose: 0,
    queue: overview.campaigns.length,
    audience: overview.contacts.length,
    templates: templates.length,
    oss: 0,
  };

  return (
    <div className="space-y-6">
      {qrTarget && (
        <WhatsAppQrDialog
          target={qrTarget}
          onClose={() => {
            setQrTarget(null);
            router.refresh();
          }}
        />
      )}

      <PageHeader
        eyebrow="Marketing"
        title="Broadcast Center"
        description="Kirim pesan massal ke Email, Telegram, WhatsApp, dan media sosial dari satu tempat"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-charcoal-300">
              {overview.summary.activeChannels} kanal aktif
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-charcoal-300">
              {overview.summary.enabledConnections} akun aktif
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-charcoal-300">
              {overview.summary.consentedContacts} kontak consent
            </span>
          </div>
        }
      />

      {notice && (
        <p
          className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
            notice.tone === "success"
              ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/20 bg-red-500/10 text-red-200"
          }`}
        >
          {notice.tone === "success" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          ) : (
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          )}
          {notice.message}
        </p>
      )}

      {/* Baris tab — ringkasan jumlah di dalam label supaya konteks terbaca. */}
      <nav aria-label="Tab broadcast" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {TABS.map((item) => {
          const Icon = item.icon;
          const isActive = item.key === tab;
          const count = tabCounts[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-current={isActive ? "true" : undefined}
              className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition ${
                isActive
                  ? "border-desert-400/30 bg-desert-400/10"
                  : "border-white/10 bg-charcoal-800/60 hover:border-white/20 hover:bg-charcoal-800"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  isActive
                    ? "bg-desert-400/20 text-desert-200"
                    : "bg-charcoal-700/60 text-charcoal-300"
                }`}
              >
                <Icon size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span
                    className={`text-xs font-semibold ${
                      isActive ? "text-desert-100" : "text-charcoal-100"
                    }`}
                  >
                    {item.label}
                  </span>
                  {count > 0 && (
                    <span className="text-[10px] text-charcoal-500">{count}</span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {activeMeta && (
        <p className="-mt-2 text-xs text-charcoal-400">{activeMeta.description}</p>
      )}

      {tab === "devices" && (
        <div className="space-y-5">
          {/* Gerbang WhatsApp — posisi pertama karena itu kanal utama. */}
          <section className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.05] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/12 text-emerald-200">
                  <Smartphone size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-charcoal-50">
                    Perangkat WhatsApp
                  </p>
                  <p className="mt-0.5 text-xs text-charcoal-400">
                    {whatsappConnections.length > 0
                      ? `${connectedWhatsapp} dari ${whatsappConnections.length} perangkat tertaut.`
                      : "Belum ada perangkat. Tautkan nomor WhatsApp dengan memindai QR."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrTarget({ mode: "new" })}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-100 transition hover:bg-emerald-400/20"
              >
                <Smartphone size={14} />
                Hubungkan WhatsApp
              </button>
            </div>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-charcoal-50">
                Akun pengirim per kanal
              </h2>
              <button
                type="button"
                onClick={() => setShowAddAccount((prev) => !prev)}
                className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-300 transition hover:text-white"
              >
                {showAddAccount ? "Tutup" : "+ Tambah akun manual"}
              </button>
            </div>

            {showAddAccount && (
              <div className="mb-4 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] p-4">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-charcoal-500">
                  Akun Email, Telegram, atau media sosial
                </p>
                <AddConnectionPanel socialAccounts={socialAccounts} />
              </div>
            )}

            <SenderAccountsPanel
              connections={overview.connections}
              socialAccounts={socialAccounts}
              onLinkDevice={(connection) =>
                setQrTarget({ mode: "existing", connection })
              }
              onNotice={showNotice}
            />
          </section>
        </div>
      )}

      {tab === "compose" && (
        <CampaignComposerPanel
          connections={overview.connections}
          templates={templates}
          onNotice={showNotice}
          onCreated={() => router.refresh()}
        />
      )}

      {tab === "queue" && (
        <CampaignQueuePanel
          campaigns={overview.campaigns}
          onNotice={(message) => {
            showNotice(message);
            router.refresh();
          }}
        />
      )}

      {tab === "audience" && (
        <AudiencePanel
          contacts={overview.contacts}
          onNotice={(message) => {
            showNotice(message);
            router.refresh();
          }}
        />
      )}

      {tab === "templates" && (
        <div className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-5">
          <WhatsAppTemplatePanel templates={templates} />
        </div>
      )}

      {tab === "oss" && (
        <div className="rounded-2xl border border-white/10 bg-charcoal-900/40 p-5">
          <BroadcastOssStackPanel />
        </div>
      )}
    </div>
  );
}
