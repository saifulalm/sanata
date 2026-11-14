"use client";

/**
 * Panel "Perangkat WhatsApp".
 *
 * Kategori ini berisi nomor WhatsApp bisnis yang ditautkan ke gateway OpenWA.
 * Setiap entri adalah satu perangkat — bukan akun media sosial dan bukan
 * kredensial — jadi panel ini punya lifecycle sendiri: tautkan (QR/pairing),
 * uji koneksi, ubah, dan putuskan.
 *
 * Koneksi WhatsApp bisa berstatus `CONNECTED`, `ERROR`, atau belum tertaut.
 * Admin tidak boleh menebak artinya, jadi setiap status selalu disertai
 * penjelasan singkat di dalam kartunya.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Pencil,
  Plus,
  QrCode,
  Settings,
  Smartphone,
  Trash2,
} from "lucide-react";
import { Badge, EmptyState, Panel } from "@/components/admin/ui";
import { testWhatsappDeviceAction } from "./actions";
import { WhatsAppDeviceDialog } from "./DeviceDialogs";
import {
  WhatsAppQrDialog,
  type WhatsAppDialogTarget,
} from "@/app/admin/(dashboard)/broadcasts/WhatsAppQrDialog";
import type { BroadcastConnection } from "@/lib/adminResources";

export function WhatsAppPanel({
  connections,
  onDelete,
}: {
  connections: BroadcastConnection[];
  /** Hapus perangkat — dialog konfirmasi dipegang halaman induk. */
  onDelete: (connection: BroadcastConnection) => void;
}) {
  const router = useRouter();
  const [qrTarget, setQrTarget] = useState<WhatsAppDialogTarget | null>(null);
  const [editing, setEditing] = useState<BroadcastConnection | null>(null);
  const [isPending, startPending] = useTransition();

  /** Uji koneksi perangkat — status gateway ditampilkan sebagai notis. */
  const handleTest = (id: string) => {
    startPending(async () => {
      await testWhatsappDeviceAction(id);
      router.refresh();
    });
  };

  return (
    <Panel
      title="Perangkat WhatsApp"
      description="Nomor WhatsApp bisnis yang tautan ke gateway OpenWA lewat pemindaian QR atau kode pairing."
      actions={
        <button
          type="button"
          onClick={() => setQrTarget({ mode: "new" })}
          className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25"
        >
          <Plus size={14} />
          Tautkan Perangkat
        </button>
      }
    >
      {connections.length === 0 ? (
        <EmptyState
          title="Belum ada perangkat WhatsApp"
          description="Tautkan nomor WhatsApp agar pesan pengunjung masuk ke inbox tim."
          action={
            <button
              type="button"
              onClick={() => setQrTarget({ mode: "new" })}
              className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25"
            >
              <Plus size={14} />
              Tautkan Perangkat
            </button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {connections.map((connection) => {
            const connected = connection.status === "CONNECTED";
            const errored = connection.status === "ERROR";
            return (
              <li
                key={connection.id}
                className="rounded-2xl border border-white/10 bg-charcoal-900/60 p-4"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      connected
                        ? "bg-emerald-400/12 text-emerald-300"
                        : errored
                          ? "bg-red-400/12 text-red-300"
                          : "bg-desert-400/12 text-desert-300"
                    }`}
                  >
                    <Smartphone size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-charcoal-100">
                      {connection.label}
                      {connection.isPrimary && (
                        <span className="ml-2 text-[10px] font-normal uppercase tracking-[0.14em] text-desert-300">
                          Utama
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[11px] text-charcoal-500">
                      {connection.accountKey}
                      {connection.senderIdentity
                        ? ` · ${connection.senderIdentity}`
                        : ""}
                    </p>
                  </div>
                  <Badge
                    tone={connected ? "success" : errored ? "danger" : "warning"}
                  >
                    {connected
                      ? "Terhubung"
                      : errored
                        ? "Perlu perhatian"
                        : "Belum tertaut"}
                  </Badge>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleTest(connection.id)}
                      disabled={isPending}
                      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
                      aria-label={`Uji koneksi ${connection.label}`}
                      title="Uji koneksi"
                    >
                      <Activity size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(connection)}
                      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white"
                      aria-label={`Ubah perangkat ${connection.label}`}
                      title="Ubah perangkat"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrTarget({ mode: "existing", connection })
                      }
                      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white"
                      aria-label={`Kelola perangkat ${connection.label}`}
                      title={connected ? "Kelola perangkat" : "Tautkan perangkat"}
                    >
                      {connected ? <Settings size={15} /> : <QrCode size={15} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(connection)}
                      disabled={isPending}
                      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                      aria-label={`Hapus perangkat ${connection.label}`}
                      title="Hapus perangkat"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Penjelasan status — admin tidak boleh menebak artinya. */}
                {!connected && (
                  <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-charcoal-400">
                    {connection.statusMessage ??
                      "Belum tertaut ke WhatsApp. Buka untuk memindai QR atau memakai kode pairing."}
                  </p>
                )}
                {connected && connection.lastCheckedAt && (
                  <p className="mt-2 text-[11px] text-charcoal-500">
                    Terakhir diperiksa{" "}
                    {new Date(connection.lastCheckedAt).toLocaleString("id-ID")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {qrTarget && (
        <WhatsAppQrDialog
          target={qrTarget}
          onClose={() => {
            setQrTarget(null);
            router.refresh();
          }}
        />
      )}

      {editing && (
        <WhatsAppDeviceDialog
          connection={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </Panel>
  );
}
