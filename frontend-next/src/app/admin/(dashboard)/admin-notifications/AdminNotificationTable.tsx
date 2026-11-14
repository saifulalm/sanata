"use client";

/**
 * Tabel notifikasi admin (komponen client).
 *
 * Pemisahan ini wajib: `page.tsx` adalah Server Component yang mengambil data
 * lewat `socialTopicApi` (server-side, cookie JWT). Komponen ini hanya
 * menangani interaksi — tandai dibaca, tandai semua, dan hapus.
 */

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronRight, Trash2, X } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Th, Td, Toolbar, inputClass } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  deleteAdminNotification,
  getAdminNotifications,
  markAllAdminNotificationsRead,
  markAdminNotificationRead,
} from "@/lib/socialTopicClient";
import { type AdminNotification } from "@/lib/socialTopicResources";

/** Pemetaan jenis notifikasi ke label & warna badge. */
function typeMeta(type: string): { tone: "neutral" | "success" | "warning" | "danger" | "info"; label: string } {
  switch (type) {
    case "INQUIRY":
      return { tone: "info", label: "Inquiry" };
    case "QC":
      return { tone: "warning", label: "QC" };
    case "PROGRESS":
      return { tone: "success", label: "Progress" };
    case "CONTENT":
      return { tone: "neutral", label: "Content" };
    case "BROADCAST":
      return { tone: "info", label: "Broadcast" };
    case "SOCIAL":
      return { tone: "success", label: "Social" };
    case "SYSTEM":
      return { tone: "neutral", label: "System" };
    default:
      return { tone: "neutral", label: type ?? "—" };
  }
}

function AdminNotificationRow({
  item,
  onMarkRead,
  onDelete,
}: {
  item: AdminNotification;
  onMarkRead: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className={`transition-colors hover:bg-white/[0.02] ${item.isRead ? "" : "bg-white/[0.03]"}`}>
        <Td>
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-2 w-2 shrink-0 rounded-full ${item.isRead ? "bg-charcoal-600" : "bg-desert-400"}`}
            />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="truncate text-left text-sm font-medium text-charcoal-200 hover:text-desert-300"
              >
                {item.title}
              </button>
              {item.message && (
                <p className="truncate text-xs text-charcoal-500">{item.message}</p>
              )}
            </div>
          </div>
        </Td>
        <Td>
          <Badge tone={typeMeta(item.type).tone}>{typeMeta(item.type).label}</Badge>
        </Td>
        <Td>
          <span className="text-xs text-charcoal-500">{item.entity ?? "—"}</span>
        </Td>
        <Td>
          <span className="text-xs text-charcoal-500">{item.actionLabel ?? "—"}</span>
        </Td>
        <Td>
          <span className="text-xs text-charcoal-500">
            {item.isRead ? (
              <>
                <X size={12} className="mr-1 inline text-charcoal-500" />
                {item.readAt ? "Dibaca" : "—"}
              </>
            ) : (
              <>
                <CheckCircle2 size={12} className="mr-1 inline text-amber-400" />
                Belum dibaca
              </>
            )}
          </span>
        </Td>
        <Td className="text-right">
          <span className="text-xs text-charcoal-500">
            {item.createdAt ? new Date(item.createdAt).toLocaleString("id-ID") : "—"}
          </span>
        </Td>
        <Td className="text-right">
          <div className="flex items-center justify-end gap-1">
            {!item.isRead && (
              <button
                onClick={() => onMarkRead(item.id)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-emerald-400 transition-all hover:bg-emerald-500/10 hover:text-emerald-300 disabled:opacity-40"
                title="Tandai dibaca"
              >
                <CheckCircle2 size={13} />
              </button>
            )}
            <button
              onClick={() => onDelete(item.id)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-charcoal-400 transition-all hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
              title="Hapus"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </Td>
      </tr>
      {open && (
        <tr className="bg-charcoal-900/40">
          <Td colSpan={7}>
            <p className="text-sm text-charcoal-200">{item.message}</p>
            {item.link && (
              <a
                href={item.link}
                target="_blank"
                rel="noopener"
                className="mt-2 inline-flex items-center gap-2 text-xs text-desert-400 transition hover:text-desert-200"
              >
                <ChevronRight size={12} />
                Buka menu: {item.link}
              </a>
            )}
          </Td>
        </tr>
      )}
    </>
  );
}

export default function AdminNotificationTable({
  notifications,
  unreadCount,
}: {
  notifications: AdminNotification[];
  unreadCount: number;
}) {
  const router = useRouter();
  // `useSearchParams()` mengembalikan objek ReadonlyURLSearchParams — bukan
  // array. Destructure `[searchParams]` menghasilkan tuple `[string, string]`,
  // bukan objek query.
  const searchParams = useSearchParams();
  const [localNotifications, setLocalNotifications] = useState<AdminNotification[]>(notifications);
  const [unread, setUnread] = useState(unreadCount);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);

  const setParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== "page") params.delete("page");
    router.push(`/admin/admin-notifications?${params.toString()}`);
  };

  const load = () => {
    void (async () => {
      try {
        const result = await getAdminNotifications({ limit: 50 });
        setLocalNotifications(result.notifications);
        setUnread(result.unreadCount);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat notifikasi.");
      }
    })();
  };

  const handleMarkRead = (id: string) => {
    startTransition(async () => {
      try {
        await markAdminNotificationRead(id);
        load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menandai notifikasi.");
      }
    });
  };

  const handleMarkAllRead = () => {
    startTransition(async () => {
      try {
        await markAllAdminNotificationsRead();
        load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menandai semua notifikasi.");
      }
    });
  };

  const handleDelete = (id: string) =>
    ask({
      title: "Hapus notifikasi?",
      description: "Notifikasi akan dihapus secara permanen.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        void (async () => {
          try {
            await deleteAdminNotification(id);
            load();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Gagal menghapus.");
          }
        })();
      },
    });

  const hasUnread = unread > 0;
  const activeType = searchParams.get("type") ?? "";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Notifikasi Internal"
        title="Notifikasi Admin"
        description="Notifikasi staf untuk memantau kegiatan tim — tandai dibaca atau hapus."
        actions={
          <button
            onClick={handleMarkAllRead}
            disabled={!hasUnread || isPending}
            className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-500/20 disabled:opacity-40"
          >
            <CheckCircle2 size={14} />
            Tandai Semua Dibaca
          </button>
        }
      />

      {hasUnread && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-500/10 px-4 py-3">
          <span className="text-sm font-semibold text-amber-300">{unread} belum dibaca</span>
          <span className="text-xs text-amber-200/80">
            notifikasi belum dibaca perlu ditinjau
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      <Toolbar>
        <select
          value={activeType}
          onChange={(e) => setParam("type", e.target.value)}
          className={`${inputClass} w-auto max-w-[160px] text-xs`}
          aria-label="Filter jenis notifikasi"
        >
          <option value="">Semua jenis</option>
          <option value="INQUIRY">Inquiry</option>
          <option value="QC">QC</option>
          <option value="PROGRESS">Progress</option>
          <option value="CONTENT">Content</option>
          <option value="BROADCAST">Broadcast</option>
          <option value="SOCIAL">Social</option>
          <option value="SYSTEM">System</option>
        </select>
        <span className="text-xs text-charcoal-500">{localNotifications.length} notifikasi</span>
      </Toolbar>

      {localNotifications.length === 0 ? (
        <EmptyState
          icon={<ListTodoIcon />}
          title="Belum ada notifikasi"
          description="Notifikasi staf akan muncul di sini saat ada aktivitas internal admin."
        />
      ) : (
        <Panel padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <Th>Pesan</Th>
                  <Th>Jenis</Th>
                  <Th>Entitas</Th>
                  <Th>Aksi</Th>
                  <Th>Baca?</Th>
                  <Th className="text-right">Waktu</Th>
                  <Th className="text-right">Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {localNotifications.map((item: AdminNotification) => (
                  <AdminNotificationRow
                    key={item.id}
                    item={item}
                    onMarkRead={handleMarkRead}
                    onDelete={handleDelete}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}

/** Ikon empty state. */
function ListTodoIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  );
}
