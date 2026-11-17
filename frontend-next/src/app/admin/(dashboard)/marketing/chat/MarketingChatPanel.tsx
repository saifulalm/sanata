"use client";

/**
 * Panel percakapan WhatsApp Marketing.
 *
 * Komponen ini membungkus tiga bagian:
 * 1. **Daftar thread** (kiri) — percakapan terakhir, dengan lencana pesan
 *    belum dibaca.
 * 2. **Riwayat pesan** (tengah) — gelembung pesan masuk (kontak) dan
 *    pesan keluar (admin).
 * 3. **Kotak tulis** (bawah) — mengirim balasan lewat gateway OpenWA.
 *
 * Realtime: koneksi Socket.IO ke room `marketing-chat` menerima event
 * pesan baru. Event untuk thread yang sedang dibuka langsung ditambahkan
 * ke daftar; event untuk thread lain cukup memperbarui daftar thread.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCheck,
  CircleAlert,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge, EmptyState, Panel, btn, inputClass } from "@/components/admin/ui";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  getMarketingChatMessages,
  getMarketingChatThreads,
  markAllMarketingChatRead,
  sendMarketingChatMessage,
} from "@/lib/marketingChatClient";
import {
  useMarketingChatSocket,
  type MarketingChatEventPayload,
} from "@/lib/marketingChatSocket";
import type {
  MarketingChatMessage,
  MarketingChatThread,
} from "@/lib/marketingChatResources";

/** Format waktu singkat untuk daftar thread. */
function formatRelative(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return "Baru saja";
  if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
  if (diffMinutes < 1440) return `${Math.floor(diffMinutes / 60)} jam lalu`;
  if (diffMinutes < 10080) return `${Math.floor(diffMinutes / 1440)} hari lalu`;

  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

/** Format jam pesan. */
function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function MarketingChatPanel({
  initialThreads,
  initialThreadId,
}: {
  initialThreads: MarketingChatThread[];
  initialThreadId?: string;
}) {
  const [threads, setThreads] = useState<MarketingChatThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialThreadId ?? initialThreads[0]?.id ?? null
  );
  const [messages, setMessages] = useState<MarketingChatMessage[]>([]);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeThreadIdRef = useRef<string | null>(activeThreadId);
  activeThreadIdRef.current = activeThreadId;

  /** Muat ulang daftar thread. */
  const refreshThreads = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await getMarketingChatThreads({ limit: 50 });
      setThreads(res.data);
    } catch (err) {
      setError(formatAdminError(err, "Gagal memuat daftar percakapan."));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  /** Terapkan event realtime dari Socket.IO. */
  const handleRealtimeMessage = useCallback((payload: MarketingChatEventPayload) => {
    const isActive = payload.threadId === activeThreadIdRef.current;

    // Perbarui daftar thread: thread baru ikut muncul, thread aktif
    // dipindahkan ke atas karena pesannya baru.
    setThreads((prev) => {
      const existing = prev.find((thread) => thread.id === payload.threadId);
      const preview = payload.preview ?? payload.body.slice(0, 140);

      if (existing) {
        return [
          {
            ...existing,
            lastMessagePreview: preview,
            lastMessageAt: payload.createdAt,
            unreadCount:
              isActive || payload.direction === "OUTBOUND"
                ? existing.unreadCount
                : existing.unreadCount + 1,
          },
          ...prev.filter((thread) => thread.id !== payload.threadId),
        ];
      }

      const created: MarketingChatThread = {
        id: payload.threadId,
        contactId: payload.contactId,
        contactName: payload.contactName,
        contactCompany: null,
        contactEmail: null,
        channel: "WHATSAPP",
        phone: null,
        waChatId: null,
        lastMessagePreview: preview,
        lastMessageAt: payload.createdAt,
        unreadCount: payload.direction === "INBOUND" ? 1 : 0,
      };
      return [created, ...prev];
    });

    // Kalau thread yang sedang dibuka, tambahkan pesannya ke riwayat.
    if (isActive) {
      setMessages((prev) => {
        // Hindari duplikat: pesan yang sama bisa terkirim lewat event
        // realtime DAN hasil fetch daftar (mis. admin membuka thread
        // tepat saat pesan masuk).
        const already = prev.some(
          (message) =>
            (payload.messageId !== undefined && message.id === payload.messageId) ||
            (message.createdAt === payload.createdAt &&
              message.direction === payload.direction &&
              message.body === payload.body)
        );
        if (already) return prev;

        const message: MarketingChatMessage = {
          id: payload.messageId ?? `pending-${payload.createdAt}-${payload.threadId}`,
          direction: payload.direction,
          body: payload.body,
          messageType: "text",
          status: payload.status ?? "SENT",
          externalId: null,
          errorMessage: payload.errorMessage ?? null,
          sentAt: payload.direction === "OUTBOUND" ? payload.createdAt : null,
          createdAt: payload.createdAt,
        };
        return [...prev, message];
      });
    }
  }, []);

  const { isConnected } = useMarketingChatSocket(handleRealtimeMessage);

  /** Muat riwayat pesan thread yang dipilih. */
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setIsLoadingMessages(true);

    getMarketingChatMessages(activeThreadId, { limit: 200 })
      .then((res) => {
        if (cancelled) return;
        setMessages(res.data);
        // Tandai thread sudah dibaca di sisi server.
        setThreads((prev) =>
          prev.map((thread) =>
            thread.id === activeThreadId ? { ...thread, unreadCount: 0 } : thread
          )
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(formatAdminError(err, "Gagal memuat riwayat percakapan."));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeThreadId]);

  /** Gulir ke pesan terakhir setiap kali riwayat berubah. */
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, activeThreadId]);

  /** Kirim pesan ke kontak. */
  const handleSend = useCallback(async () => {
    const body = draft.trim();
    if (!body || !activeThreadId || isSending) return;

    setIsSending(true);
    setError(null);

    // Tampilkan pesan secara optimistis supaya admin langsung melihat
    // apa yang diketik, walau gateway masih memproses.
    const optimistic: MarketingChatMessage = {
      id: `local-${Date.now()}`,
      direction: "OUTBOUND",
      body,
      messageType: "text",
      status: "PENDING",
      externalId: null,
      errorMessage: null,
      sentAt: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");

    try {
      const result = await sendMarketingChatMessage(activeThreadId, body);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === optimistic.id
            ? {
                ...message,
                id: result.id,
                status: "SENT",
                sentAt: result.createdAt,
              }
            : message
        )
      );
    } catch (err) {
      const message = formatAdminError(err, "Gagal mengirim pesan WhatsApp.");
      setError(message);
      setMessages((prev) =>
        prev.map((item) =>
          item.id === optimistic.id
            ? { ...item, status: "FAILED", errorMessage: message }
            : item
        )
      );
    } finally {
      setIsSending(false);
    }
  }, [activeThreadId, draft, isSending]);

  /** Filter thread berdasarkan pencarian nama. */
  const visibleThreads = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return threads;
    return threads.filter(
      (thread) =>
        thread.contactName.toLowerCase().includes(keyword) ||
        (thread.contactCompany ?? "").toLowerCase().includes(keyword) ||
        (thread.lastMessagePreview ?? "").toLowerCase().includes(keyword)
    );
  }, [threads, search]);

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <CircleAlert size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* ---------------- Daftar thread ---------------- */}
        <Panel
          title="Percakapan"
          description={`${threads.length} thread WhatsApp`}
          actions={
            <>
              <button
                type="button"
                onClick={refreshThreads}
                className={btn("ghost", "sm")}
                disabled={isRefreshing}
              >
                <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
                Muat ulang
              </button>
              <button
                type="button"
                onClick={() => {
                  markAllMarketingChatRead()
                    .then(() => {
                      setThreads((prev) =>
                        prev.map((thread) => ({ ...thread, unreadCount: 0 }))
                      );
                    })
                    .catch((err) =>
                      setError(formatAdminError(err, "Gagal menandai percakapan."))
                    );
                }}
                className={btn("ghost", "sm")}
              >
                Tandai dibaca
              </button>
            </>
          }
          bodyClassName="p-0"
        >
          <div className="border-b border-white/[0.07] p-3">
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
              />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari kontak atau isi pesan..."
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          <div className="max-h-[560px] overflow-y-auto">
            {visibleThreads.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<MessageSquare size={20} />}
                  title={search ? "Tidak ada yang cocok" : "Belum ada percakapan"}
                  description={
                    search
                      ? "Coba kata kunci lain."
                      : "Percakapan muncul otomatis saat kontak mengirim pesan WhatsApp."
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {visibleThreads.map((thread) => {
                  const isActive = thread.id === activeThreadId;
                  return (
                    <li key={thread.id}>
                      <button
                        type="button"
                        onClick={() => setActiveThreadId(thread.id)}
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-charcoal-700/30 ${
                          isActive ? "bg-charcoal-700/50" : ""
                        }`}
                      >
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-desert-400/15 text-xs font-semibold text-desert-200">
                          {thread.contactName.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-charcoal-50">
                              {thread.contactName}
                            </span>
                            <span className="shrink-0 text-[11px] text-charcoal-500">
                              {formatRelative(thread.lastMessageAt)}
                            </span>
                          </span>
                          <span className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="truncate text-xs text-charcoal-400">
                              {thread.lastMessagePreview ?? "Belum ada pesan"}
                            </span>
                            {thread.unreadCount > 0 && (
                              <Badge tone="info">{thread.unreadCount}</Badge>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Panel>

        {/* ---------------- Isi percakapan ---------------- */}
        <Panel
          title={
            activeThread
              ? activeThread.contactName
              : "Pilih percakapan"
          }
          description={
            activeThread
              ? [
                  activeThread.contactCompany,
                  activeThread.phone,
                  activeThread.contactEmail,
                ]
                  .filter(Boolean)
                  .join(" · ") ||
                // Nomor telepon tidak selalu bisa diketahui — WhatsApp modern
                // memakai LID (privacy id). Tetap tampilkan identitas chat
                // supaya admin tahu sedang talked dengan siapa.
                activeThread.waChatId ||
                undefined
              : "Pilih salah satu thread di sebelah kiri."
          }
          actions={
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${
                isConnected
                  ? "border-emerald-400/25 bg-emerald-500/12 text-emerald-200"
                  : "border-white/10 bg-charcoal-700/60 text-charcoal-400"
              }`}
            >
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isConnected ? "Realtime aktif" : "Terputus"}
            </span>
          }
          bodyClassName="flex h-[620px] flex-col p-0"
        >
          {!activeThreadId ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState
                icon={<MessageSquare size={20} />}
                title="Belum ada percakapan dipilih"
                description="Pilih thread di daftar untuk melihat riwayat pesan."
              />
            </div>
          ) : (
            <>
              <div
                ref={scrollRef}
                className="flex-1 space-y-3 overflow-y-auto px-5 py-4"
              >
                {isLoadingMessages ? (
                  <p className="py-6 text-center text-sm text-charcoal-500">
                    Memuat riwayat...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-charcoal-500">
                    Belum ada pesan pada percakapan ini.
                  </p>
                ) : (
                  messages.map((message) => {
                    const isOutbound = message.direction === "OUTBOUND";
                    return (
                      <div
                        key={message.id}
                        className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isOutbound
                              ? "rounded-br-sm bg-desert-400/15 text-desert-50"
                              : "rounded-bl-sm bg-charcoal-700/60 text-charcoal-100"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.body}</p>
                          <p className="mt-1 flex items-center justify-end gap-1.5 text-[10px] uppercase tracking-[0.12em] text-charcoal-500">
                            {formatClock(message.createdAt)}
                            {isOutbound &&
                              (message.status === "SENT" ? (
                                <CheckCheck size={11} />
                              ) : message.status === "FAILED" ? (
                                <CircleAlert size={11} className="text-red-300" />
                              ) : (
                                <Check size={11} />
                              ))}
                          </p>
                          {message.errorMessage && (
                            <p className="mt-1 text-[11px] text-red-300">
                              {message.errorMessage}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-t border-white/[0.07] p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      // Enter mengirim; Shift+Enter membuat baris baru.
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void handleSend();
                      }
                    }}
                    rows={2}
                    placeholder="Tulis balasan... (Enter untuk kirim, Shift+Enter untuk baris baru)"
                    className={`${inputClass} min-h-[64px] resize-none`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!draft.trim() || isSending}
                    className={btn("primary", "md")}
                  >
                    <Send size={14} />
                    {isSending ? "Mengirim" : "Kirim"}
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-charcoal-500">
                  Pesan dikirim lewat perangkat WhatsApp yang tertaut. Bila perangkat
                  belum terhubung, status pesan menjadi &quot;Gagal&quot;.
                </p>
              </div>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
