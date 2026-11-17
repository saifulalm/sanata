"use client";

/**
 * Halaman "Perangkat Tertaut" — orkestrator tab per kategori.
 *
 * Halaman ini menyatukan tiga kategori entitas yang sifatnya berbeda jauh:
 *
 * 1. **Perangkat WhatsApp** — nomor bisnis yang ditautkan lewat QR / pairing.
 * 2. **Akun media sosial** — profil Instagram / Threads / Facebook.
 * 3. **Kredensial API** — rahasia layanan pihak ketiga (AES-256-GCM).
 *
 * Semuanya dulu ditumpuk dalam satu deretan panel, sehingga admin tidak
 * bisa tahu "entri ini kategori apa" hanya dari tampilan. Sekarang tiap
 * kategori punya tab sendiri, lengkap dengan ringkasan jumlah dan statusnya
 * di baris tab — jadi konteks kategori terbaca tanpa perlu menggulir.
 *
 * Arsitektur: `page.tsx` (Server Component) mengambil data, lalu file ini
 * (Client Component) mengatur tab dan notifikasi. Masing-masing kategori
 * punya berkas panel sendiri supaya logika form tidak menumpuk di satu file.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { CATEGORY_META, type DeviceCategory } from "./deviceMeta";
import { CredentialsPanel } from "./CredentialsPanel";
import { SocialAccountsPanel } from "./SocialAccountsPanel";
import { WhatsAppPanel } from "./WhatsAppPanel";
import { deleteSocialAccountAction, deleteWhatsappDeviceAction } from "./actions";
import type { ApiCredential, CredentialSlotStatus } from "@/lib/devicesApi";
import type { BroadcastConnection } from "@/lib/adminResources";
import type { SocialAccount } from "@/lib/socialResources";

export function DevicesCenter({
  credentials,
  slotStatus,
  whatsappConnections,
  socialAccounts,
}: {
  credentials: ApiCredential[];
  slotStatus: CredentialSlotStatus[];
  whatsappConnections: BroadcastConnection[];
  socialAccounts: SocialAccount[];
}) {
  const router = useRouter();
  const [category, setCategory] = useState<DeviceCategory>("whatsapp");
  const [actionNotice, setActionNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isDeletePending, startDelete] = useTransition();
  const { ask, dialogProps } = useConfirm(isDeletePending);

  /**
   * Ringkasan per kategori — dipakai sebagai label pada baris tab.
   *
   * Dihitung langsung dari data, bukan dari API terpisah, supaya angka di
   * tab tidak pernah meleset dari isi panelnya.
   */
  const summaries: Record<DeviceCategory, { count: number; detail: string }> = {
    whatsapp: {
      count: whatsappConnections.length,
      detail: `${whatsappConnections.filter((c) => c.status === "CONNECTED").length} terhubung`,
    },
    social: {
      count: socialAccounts.length,
      detail: `${socialAccounts.filter((a) => a.sessionStatus === "CONNECTED").length} tersambung`,
    },
    credentials: {
      count: credentials.length,
      detail: `${credentials.filter((c) => c.isEnabled).length} aktif`,
    },
  };

  /** Hapus perangkat WhatsApp — dengan konfirmasi karena memutus nomor di ponsel. */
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

  /** Hapus akun media sosial beserta post yang tersimpan. */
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pengaturan"
        title="Perangkat Tertaut"
        description="Kelola perangkat WhatsApp, akun media sosial, dan kredensial API dari satu tempat"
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

      {/* Baris kategori — semua entri punya label kategori yang jelas. */}
      <nav
        aria-label="Kategori perangkat tertaut"
        className="grid gap-3 sm:grid-cols-3"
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
        <WhatsAppPanel
          connections={whatsappConnections}
          onDelete={handleDeleteDevice}
        />
      )}

      {category === "social" && (
        <SocialAccountsPanel
          accounts={socialAccounts}
          onDelete={handleDeleteSocial}
        />
      )}

      {category === "credentials" && (
        <CredentialsPanel credentials={credentials} slotStatus={slotStatus} />
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
