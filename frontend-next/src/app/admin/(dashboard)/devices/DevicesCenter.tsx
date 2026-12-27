"use client";

/**
 * Satu orkestrator Konektivitas. Form dan payload mutasi tetap dimiliki
 * komponen kanal masing-masing; file ini hanya mengatur kategori, dialog
 * konfirmasi, dan pembaruan data setelah aksi.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { AccountManager } from "@/app/admin/(dashboard)/growth-engine/components/AccountManager";
import { ChannelAccountPanel } from "@/app/admin/(dashboard)/growth-engine/components/ChannelAccountPanel";
import {
  AddConnectionPanel,
  SenderAccountsPanel,
} from "@/app/admin/(dashboard)/broadcasts/SenderAccountsPanel";
import {
  WhatsAppQrDialog,
  type WhatsAppDialogTarget,
} from "@/app/admin/(dashboard)/broadcasts/WhatsAppQrDialog";
import { CATEGORY_META, type DeviceCategory } from "./deviceMeta";
import { CredentialsPanel } from "./CredentialsPanel";
import { SocialAccountsPanel } from "./SocialAccountsPanel";
import { WhatsAppPanel } from "./WhatsAppPanel";
import { deleteSocialAccountAction, deleteWhatsappDeviceAction } from "./actions";
import type { ApiCredential, CredentialSlotStatus } from "@/lib/devicesApi";
import type {
  BroadcastConnection,
  BroadcastSocialAccount,
} from "@/lib/adminResources";
import type { AutomationAccount } from "@/lib/growthEngineResources";
import type { ChannelAccount } from "@/lib/accountRegistryResources";
import type { SocialAccount } from "@/lib/socialResources";

export function DevicesCenter({
  credentials,
  slotStatus,
  whatsappConnections,
  socialAccounts,
  broadcastSocialAccounts,
  automationAccounts,
  channelAccounts,
  connections,
}: {
  credentials: ApiCredential[];
  slotStatus: CredentialSlotStatus[];
  whatsappConnections: BroadcastConnection[];
  socialAccounts: SocialAccount[];
  broadcastSocialAccounts: BroadcastSocialAccount[];
  automationAccounts: AutomationAccount[];
  channelAccounts: ChannelAccount[];
  connections: BroadcastConnection[];
}) {
  const router = useRouter();
  const [category, setCategory] = useState<DeviceCategory>("whatsapp");
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [qrTarget, setQrTarget] = useState<WhatsAppDialogTarget | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isDeletePending, startDelete] = useTransition();
  const { ask, dialogProps } = useConfirm(isDeletePending);

  const summaries: Record<DeviceCategory, { count: number; detail: string }> = {
    whatsapp: {
      count: connections.length,
      detail: `${connections.filter((item) => item.status === "CONNECTED").length} terhubung`,
    },
    social: {
      count: socialAccounts.length,
      detail: `${socialAccounts.filter((account) => account.sessionStatus === "CONNECTED").length} tersambung`,
    },
    automation: {
      count: automationAccounts.length,
      detail: `${automationAccounts.filter((account) => account.status === "ACTIVE").length} aktif`,
    },
    registry: {
      count: channelAccounts.length,
      detail: `${channelAccounts.filter((account) => account.status === "ACTIVE").length} aktif`,
    },
    credentials: {
      count: credentials.length,
      detail: `${credentials.filter((credential) => credential.isEnabled).length} aktif`,
    },
  };

  /** Hapus perangkat WhatsApp setelah konfirmasi eksplisit. */
  const handleDeleteDevice = (connection: BroadcastConnection) => {
    ask({
      title: `Hapus perangkat ${connection.label}?`,
      description:
        "Perangkat akan diputus dari WhatsApp dan berkas kredensialnya dihapus dari server. Tindakan ini tidak bisa dibatalkan.",
      confirmLabel: "Hapus Perangkat",
      onConfirm: () => {
        startDelete(async () => {
          const result = await deleteWhatsappDeviceAction(connection.id);
          setActionNotice({
            tone: result.ok ? "success" : "error",
            message: result.message ?? "Perangkat dihapus.",
          });
          if (result.ok) router.refresh();
        });
      },
    });
  };

  /** Hapus akun publikasi sosial setelah konfirmasi eksplisit. */
  const handleDeleteSocial = (account: SocialAccount) => {
    ask({
      title: `Hapus akun @${account.username}?`,
      description:
        "Sesi login dan seluruh post yang tersimpan dari akun ini akan dihapus.",
      confirmLabel: "Hapus Akun",
      onConfirm: () => {
        startDelete(async () => {
          const result = await deleteSocialAccountAction(account.id);
          setActionNotice({
            tone: result.ok ? "success" : "error",
            message: result.message ?? "Akun dihapus.",
          });
          if (result.ok) router.refresh();
        });
      },
    });
  };

  const activeMeta = CATEGORY_META.find((item) => item.key === category);
  const nonWhatsappConnections = connections.filter(
    (connection) => connection.channel !== "WHATSAPP",
  );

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
        eyebrow="Pengaturan"
        title="Konektivitas"
        description="Kelola semua kanal pengirim, akun media sosial, radar, registry, dan kredensial dari satu menu"
      />

      {actionNotice && (
        <p
          className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
            actionNotice.tone === "success"
              ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/20 bg-red-500/10 text-red-200"
          }`}
        >
          {actionNotice.tone === "success" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          ) : (
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          )}
          {actionNotice.message}
        </p>
      )}

      <nav
        aria-label="Kategori konektivitas"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
      >
        {CATEGORY_META.map((item) => {
          const Icon = item.icon;
          const summary = summaries[item.key];
          const isActive = item.key === category;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setCategory(item.key)}
              aria-current={isActive ? "true" : undefined}
              className={`group flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                isActive
                  ? "border-desert-400/30 bg-desert-400/10"
                  : "border-white/10 bg-charcoal-800/60 hover:border-white/20 hover:bg-charcoal-800"
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                  isActive
                    ? "bg-desert-400/20 text-desert-200"
                    : "bg-charcoal-700/60 text-charcoal-300 group-hover:text-charcoal-100"
                }`}
              >
                <Icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      isActive ? "text-desert-100" : "text-charcoal-100"
                    }`}
                  >
                    {item.label}
                  </span>
                  <span className="text-xs text-charcoal-500">{summary.count}</span>
                </span>
                <span className="mt-0.5 block text-[11px] text-charcoal-500">
                  {summary.detail}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {activeMeta && (
        <p className="-mt-2 text-xs text-charcoal-400">{activeMeta.description}</p>
      )}

      {category === "whatsapp" && (
        <div className="space-y-5">
          <WhatsAppPanel
            connections={whatsappConnections}
            onDelete={handleDeleteDevice}
          />

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-charcoal-50">
                Pengirim Email, Telegram, dan media sosial
              </h2>
              <button
                type="button"
                onClick={() => setShowAddAccount((current) => !current)}
                className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-300 transition hover:text-white"
              >
                {showAddAccount ? "Tutup" : "+ Tambah akun manual"}
              </button>
            </div>

            {showAddAccount && (
              <div className="mb-4 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] p-4">
                <AddConnectionPanel socialAccounts={broadcastSocialAccounts} />
              </div>
            )}

            <SenderAccountsPanel
              connections={nonWhatsappConnections}
              socialAccounts={broadcastSocialAccounts}
              onLinkDevice={(connection) =>
                setQrTarget({ mode: "existing", connection })
              }
              onNotice={(message) =>
                setActionNotice({ tone: "success", message })
              }
            />
          </section>
        </div>
      )}

      {category === "social" && (
        <SocialAccountsPanel
          accounts={socialAccounts}
          onDelete={handleDeleteSocial}
        />
      )}

      {category === "automation" && (
        <AccountManager
          initialAccounts={automationAccounts}
          onChanged={() => router.refresh()}
        />
      )}

      {category === "registry" && (
        <ChannelAccountPanel
          initialAccounts={channelAccounts}
          onChanged={() => router.refresh()}
        />
      )}

      {category === "credentials" && (
        <CredentialsPanel credentials={credentials} slotStatus={slotStatus} />
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
