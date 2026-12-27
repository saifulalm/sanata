"use client";

/**
 * Orkestrator operasional Broadcast. Pengelolaan akun pengirim dipusatkan
 * di menu Konektivitas; halaman ini hanya menjalankan kampanye dan audiens.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ContactRound,
  Layers,
  Megaphone,
  MessageSquareText,
  Send,
  TriangleAlert,
} from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { WhatsAppTemplatePanel } from "./WhatsAppTemplatePanel";
import { AudiencePanel } from "./AudiencePanel";
import { CampaignComposerPanel } from "./CampaignComposerPanel";
import { CampaignQueuePanel } from "./CampaignQueuePanel";
import { BroadcastOssStackPanel } from "./BroadcastOssStackPanel";
import type {
  BroadcastOverview,
  WhatsappTemplate,
} from "@/lib/adminResources";

type BroadcastTab = "compose" | "queue" | "audience" | "templates" | "oss";

const TABS: Array<{
  key: BroadcastTab;
  label: string;
  description: string;
  icon: typeof Send;
}> = [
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
}: {
  overview: BroadcastOverview;
  templates: WhatsappTemplate[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<BroadcastTab>("compose");
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  /** Notifikasi tetap di level halaman setelah dialog/form ditutup. */
  const showNotice = (message: string) => {
    setNotice({ tone: "success", message });
  };

  const activeMeta = TABS.find((item) => item.key === tab);
  const tabCounts: Record<BroadcastTab, number> = {
    compose: 0,
    queue: overview.campaigns.length,
    audience: overview.contacts.length,
    templates: templates.length,
    oss: 0,
  };

  return (
    <div className="space-y-6">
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

      <nav
        aria-label="Tab broadcast"
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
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
