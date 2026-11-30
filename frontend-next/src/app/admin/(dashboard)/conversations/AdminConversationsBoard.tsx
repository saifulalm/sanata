"use client";

/**
 * Panel percakapan klien untuk admin panel.
 *
 * Komponen ini menangani interaksi: memilih percakapan, membalas pesan, dan
 * menandai pesan sebagai dibaca. Data awal diambil oleh Server Component
 * (`page.tsx`) lewat `conversationAdminApi`.
 */

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, Loader2, MessagesSquare, Send, Wifi, WifiOff } from "lucide-react";
import { Badge, EmptyState, Panel, PageHeader, Toolbar } from "@/components/admin/ui";
import {
  getAdminMessages,
  markAdminConversationRead,
  sendAdminMessage,
} from "@/lib/conversationAdminClient";
import { useAdminConversationSocket } from "@/lib/adminConversationSocket";
import type {
  AdminConversation,
  AdminConversationDetail,
  AdminMessage,
} from "@/lib/conversationAdminResources";

/** Format waktu relatif sederhana dalam Bahasa Indonesia. */
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Daftar percakapan di sisi kiri. */
function ConversationList({
  conversations,
  activeId,
  onSelect,
}: {
  conversations: AdminConversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto">
      {conversations.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-charcoal-500">
          Belum ada percakapan dengan klien.
        </p>
      ) : (
        conversations.map((conv) => (
          <button
            key={conv.id}
            type="button"
            onClick={() => onSelect(conv.id)}
            className={`rounded-xl border p-3 text-left transition-all ${
              activeId === conv.id
                ? "border-desert-400/40 bg-desert-400/10"
                : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="truncate text-sm font-semibold text-charcoal-100">
                {conv.project?.clientName || conv.project?.title || conv.title || "Tanpa judul"}
              </p>
              {conv.unreadPMCount > 0 && (
                <span className="shrink-0 rounded-full bg-desert-400/20 px-2 py-0.5 text-[10px] font-bold text-desert-300">
                  {conv.unreadPMCount}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-charcoal-500">
              {conv.project?.number ? `${conv.project.number} · ` : ""}
              {conv.project?.title || conv.title}
            </p>
            {conv.lastMessage && (
              <p className="mt-1 truncate text-xs text-charcoal-400">
                {conv.lastMessage.senderName}: {conv.lastMessage.content}
              </p>
            )}
          </button>
        ))
      )}
    </div>
  );
}

/** Panel pesan + kotak kirim. */
function ConversationThread({
  detail,
  convId,
  realtimeMessages,
}: {
  detail: AdminConversationDetail;
  convId: string;
  /** Pesan yang masuk lewat socket realtime (bukan dari REST). */
  realtimeMessages: AdminMessage[];
}) {
  const [loadedMessages, setLoadedMessages] = useState<AdminMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // Pesan dimuat saat percakapan yang dipilih berubah.
  //
  // Penulisan state awal (reset daftar pesan + flag loading) ditunda ke
  // microtask. Kalau ditulis langsung di body efek, React memicu render
  // berantai — menundanya ke microtask menjaga hanya satu render tambahan.
  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      setIsLoading(true);
      setLoadedMessages([]);
    });

    void (async () => {
      try {
        const result = await getAdminMessages(convId, { limit: 100 });
        if (cancelled) return;
        setLoadedMessages(result.messages);
        await markAdminConversationRead(convId).catch(() => undefined);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Gagal memuat pesan.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [convId]);

  // Gabungkan pesan dari REST dengan pesan realtime, tanpa duplikat.
  const messages = useMemo(() => {
    const map = new Map<string, AdminMessage>();
    for (const msg of loadedMessages) map.set(msg.id, msg);
    for (const msg of realtimeMessages) map.set(msg.id, msg);
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [loadedMessages, realtimeMessages]);

  const handleSend = () => {
    const content = draft.trim();
    if (!content) return;

    startTransition(async () => {
      try {
        const message = await sendAdminMessage(convId, content);
        setDraft("");
        setLoadedMessages((prev) =>
          prev.some((m) => m.id === message.id) ? prev : [...prev, message]
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal mengirim pesan.");
      }
    });
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col">
      <div className="border-b border-white/10 pb-3">
        <p className="text-sm font-semibold text-charcoal-100">
          {detail.project?.clientName || detail.conversation.title || "Percakapan"}
        </p>
        <p className="text-xs text-charcoal-500">
          {detail.project?.number ? `${detail.project.number} · ` : ""}
          {detail.project?.title || detail.conversation.title}
        </p>
      </div>

      {error && (
        <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto py-4">
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-charcoal-500">
            <Loader2 size={14} className="animate-spin" />
            Memuat pesan…
          </div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-charcoal-500">
            Belum ada pesan dalam percakapan ini.
          </p>
        ) : (
          messages.map((msg) => {
            const fromClient = msg.senderType === "CLIENT";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${fromClient ? "items-start" : "items-end"}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                    fromClient
                      ? "border border-white/10 bg-charcoal-800/80 text-charcoal-100"
                      : "border border-desert-400/25 bg-desert-400/12 text-desert-100"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
                <p className="mt-1 text-[10px] text-charcoal-600">
                  {msg.senderName} · {formatTime(msg.createdAt)}
                  {msg.isReadClient && !fromClient ? " · dibaca klien" : ""}
                </p>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-white/10 pt-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={3}
          placeholder="Tulis balasan untuk klien... (Enter untuk kirim, Shift+Enter untuk baris baru)"
          className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-charcoal-600">
            Balasan terkirim ke portal klien dan memicu notifikasi.
          </span>
          <button
            type="button"
            onClick={handleSend}
            disabled={!draft.trim() || isPending}
            className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/12 px-4 py-1.5 text-xs font-semibold text-desert-300 transition-all hover:bg-desert-400/20 disabled:opacity-40"
          >
            {isPending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            Kirim
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminConversationsBoard({
  conversations,
  activeId,
  detail,
}: {
  conversations: AdminConversation[];
  activeId: string | null;
  detail: AdminConversationDetail | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(activeId);

  // Daftar percakapan lokal — dipakai untuk memperbarui badge unread
  // tanpa perlu `router.refresh()` tiap pesan masuk.
  const [convList, setConvList] = useState<AdminConversation[]>(conversations);
  // Pesan realtime untuk percakapan yang sedang aktif.
  const [realtimeMessages, setRealtimeMessages] = useState<AdminMessage[]>([]);

  const currentId = useMemo(() => selected ?? activeId, [selected, activeId]);

  // Admin bergabung ke room proyek dari daftar percakapan yang tampil —
  // room itu yang membuat pesan klien masuk secara realtime.
  const rabIds = useMemo(
    () => Array.from(new Set(convList.map((c) => c.rabId).filter(Boolean))),
    [convList]
  );

  const { isConnected } = useAdminConversationSocket({
    rabIds,
    onMessage: (payload) => {
      const message = payload.message;
      if (!message) return;

      // Pesan masuk untuk percakapan yang sedang dibuka → tampilkan langsung.
      if (message.convId === currentId) {
        setRealtimeMessages((prev) =>
          prev.some((m) => m.id === message.id) ? prev : [...prev, message]
        );
      }

      // Perbarui baris daftar percakapan: pesan terakhir + badge unread PM.
      //
      // Badge naik HANYA bila pesan datang dari klien DAN percakapan itu
      // sedang dibuka. Kalau percakapan yang sedang dibaca, PM sudah melihat
      // pesannya — menaikkan badge menghasilkan angka 1 untuk pesan yang
      // sudah dibaca.
      setConvList((prev) =>
        prev.map((conv) =>
          conv.id === message.convId
            ? {
                ...conv,
                unreadPMCount:
                  message.senderType === "CLIENT" && message.convId !== currentId
                    ? conv.unreadPMCount + 1
                    : conv.unreadPMCount,
                lastMessage: {
                  content: message.content,
                  senderType: message.senderType,
                  senderName: message.senderName,
                  createdAt: message.createdAt,
                },
              }
            : conv
        )
      );
    },
    onRead: (payload) => {
      setRealtimeMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId ? { ...m, isReadClient: true } : m
        )
      );
    },
    onReadAll: (payload) => {
      if (payload.convId !== currentId) return;
      setRealtimeMessages((prev) => prev.map((m) => ({ ...m, isReadClient: true })));
    },
    onDeleted: (payload) => {
      if (!payload.messageId) return;
      setRealtimeMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
    },
  });

  // Pesan lama dibersihkan saat pindah percakapan supaya tidak bocor ke
  // thread lain.
  //
  // Penulisan state ditunda ke microtask supaya tidak memicu render
  // berantai; lihat catatan pola yang sama di atas.
  useEffect(() => {
    queueMicrotask(() => {
      setRealtimeMessages([]);
    });
  }, [currentId]);

  // Sinkronkan daftar percakapan lokal dengan prop dari server.
  //
  // Tanpa ini, `convList` hanya pernah berubah lewat event realtime.
  // Setelah `router.refresh()` atau navigasi, server bisa mengembalikan data
  // yang lebih baru (mis. percakapan baru, judul yang diperbarui) — tapi
  // state lokal tetap menampilkan versi lama.
  useEffect(() => {
    queueMicrotask(() => {
      setConvList(conversations);
    });
  }, [conversations]);

  // Membuka percakapan berarti PM sudah membaca — badge unread untuk
  // percakapan itu langsung dinolkan supaya tidak stale sampai reload.
  useEffect(() => {
    if (!currentId) return;
    queueMicrotask(() => {
      setConvList((prev) =>
        prev.map((conv) =>
          conv.id === currentId ? { ...conv, unreadPMCount: 0 } : conv
        )
      );
    });
  }, [currentId]);

  const handleSelect = (id: string) => {
    setSelected(id);
    router.push(`/admin/conversations?conv=${id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Portal Klien"
        title="Percakapan Klien"
        description="Baca dan balas pesan klien yang masuk lewat portal proyek."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={isConnected ? "success" : "warning"}>
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isConnected ? "Realtime aktif" : "Realtime terputus"}
            </Badge>
            {currentId ? (
              // Angka unread diambil dari state lokal (`convList`) yang
              // diperbarui realtime — memakai `detail` dari server membuat
              // badge tetap stale sampai halaman di-refresh.
              <Badge tone="info">
                <CheckCheck size={12} />{" "}
                {convList.find((c) => c.id === currentId)?.unreadPMCount ?? 0} belum
                dibaca
              </Badge>
            ) : null}
          </div>
        }
      />

      {convList.length === 0 ? (
        <EmptyState
          icon={<MessagesSquare size={20} />}
          title="Belum ada percakapan"
          description="Percakapan muncul saat klien mengirim pesan dari portal proyeknya."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <Panel padded={false}>
            <div className="p-3">
              <Toolbar>
                <span className="text-xs text-charcoal-500">
                  {convList.length} percakapan
                </span>
              </Toolbar>
            </div>
            <div className="px-3 pb-3">
              <ConversationList
                conversations={convList}
                activeId={currentId}
                onSelect={handleSelect}
              />
            </div>
          </Panel>

          <Panel padded={false}>
            <div className="p-4">
              {detail && currentId ? (
                <ConversationThread
                  detail={detail}
                  convId={currentId}
                  realtimeMessages={realtimeMessages}
                />
              ) : (
                <p className="py-16 text-center text-xs text-charcoal-500">
                  Pilih percakapan di sebelah kiri untuk membaca pesannya.
                </p>
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
