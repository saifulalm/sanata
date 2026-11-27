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
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge, EmptyState, Panel, btn, inputClass } from "@/components/admin/ui";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { useToast } from "@/components/admin/ToastProviderWrapper";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  archiveMarketingChatThread,
  getMarketingChatMessages,
  getMarketingChatThreads,
  markAllMarketingChatRead,
  sendMarketingChatMessage,
} from "@/lib/marketingChatClient";
import {
  useMarketingChatSocket,
  type MarketingChatEventPayload,
  type MarketingChatThreadArchivedPayload,
} from "@/lib/marketingChatSocket";
import {
  createOptimisticMessageId,
  dedupeMessages,
  hasMessage,
  replaceOptimisticMessage,
} from "@/lib/marketingChatMessages";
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
  /**
   * Riwayat pesan hanya berlaku untuk thread yang sedang dibuka.
   *
   * Id thread pemilik riwayat disimpan bersama datanya supaya pergantian
   * thread bisa cleans up saat render (bukan di dalam `useEffect`) —
   * pemanggilan `setState` sinkron di dalam effect memicu render
   * berlapis.
   */
  const [messages, setMessages] = useState<MarketingChatMessage[]>([]);
  const [messagesThreadId, setMessagesThreadId] = useState<string | null>(
    activeThreadId
  );
  if (messagesThreadId !== activeThreadId) {
    setMessagesThreadId(activeThreadId);
    setMessages([]);
  }
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  /**
   * Id thread whose riwayat pesan sudah selesai dimuat.
   *
   * Status "memuat" diturunkan dari perbandingan id ini dengan thread
   * aktif, bukan disimpan lewat `setState` di dalam `useEffect` —
   * pemanggilan `setState` sinkron di dalam effect memicu render berlapis.
   */
  const [loadedThreadId, setLoadedThreadId] = useState<string | null>(null);
  const isLoadingMessages =
    activeThreadId !== null && activeThreadId !== loadedThreadId;
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MarketingChatThread | null>(null);
  const { toast } = useToast();

  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Ref thread aktif disimpan agar callback realtime (yang dibuat ulang
  // tiap render) tetap bisa membaca thread yang sedang dibuka tanpa
  // harus membuat ulang listener socket.
  //
  // Nilai ref diperbarui di dalam `useEffect`, bukan saat render —
  // menulis `.current` saat render melanggar aturan React.
  const activeThreadIdRef = useRef<string | null>(activeThreadId);
  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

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

  /**
   * Sinkronkan daftar thread lokal dengan prop dari server.
   *
   * Tanpa ini, `threads` hanya pernah berubah lewat event realtime atau
   * aksi manual. Setelah `router.refresh()` atau navigasi, server bisa
   * mengembalikan data yang lebih baru (percakapan baru, thread yang sudah
   * dihapus admin lain) — tapi state lokal tetap menampilkan versi lama.
   *
   * Penyesuaian dilakukan saat render (bukan di dalam `useEffect`) supaya
   * tidak memicu render berlapis. Kunci pembanding hanya berisi id thread,
   * karena urutan/isi daftar boleh berubah akibat event realtime tanpa
   * boleh menimpa state lokal.
   */
  const serverThreadsKey = initialThreads.map((thread) => thread.id).join(",");
  const [lastServerThreadsKey, setLastServerThreadsKey] = useState(serverThreadsKey);
  if (lastServerThreadsKey !== serverThreadsKey) {
    setLastServerThreadsKey(serverThreadsKey);
    setThreads(initialThreads);
  }

  /**
   * Terapkan event realtime dari Socket.IO.
   */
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
        if (
          hasMessage(prev, {
            id: payload.messageId,
            createdAt: payload.createdAt,
            direction: payload.direction,
            body: payload.body,
          })
        ) {
          return prev;
        }

        const message: MarketingChatMessage = {
          // Event realtime tanpa `messageId` memakai id sementara. Penanda
          // monotonik menjaga id ini tetap unik walau dua pesan datang
          // pada milidetik yang sama.
          id:
            payload.messageId ??
            `pending-${createOptimisticMessageId()}-${payload.threadId}`,
          direction: payload.direction,
          body: payload.body,
          messageType: "text",
          status: payload.status ?? "SENT",
          externalId: null,
          errorMessage: payload.errorMessage ?? null,
          sentAt: payload.direction === "OUTBOUND" ? payload.createdAt : null,
          createdAt: payload.createdAt,
        };
        return dedupeMessages([...prev, message]);
      });
    }
  }, []);

  /**
   * Hilangkan thread yang diarsipkan dari daftar.
   *
   * Dipakai untuk dua sumber: aksi hapus oleh admin sendiri, dan event
   * realtime dari admin lain. Keduanya harus menghapus baris yang sama
   * supaya daftar tetap sinkron di semua panel yang terbuka.
   */
  const removeThreadFromList = useCallback((threadId: string) => {
    setThreads((prev) => prev.filter((thread) => thread.id !== threadId));
    // Kalau thread yang diarsipkan sedang dibuka, panel ikut dikosongkan.
    if (activeThreadIdRef.current === threadId) {
      setActiveThreadId(null);
      setMessages([]);
    }
  }, []);

  /** Event realtime: percakapan diarsipkan oleh admin lain. */
  const handleThreadArchived = useCallback(
    (payload: MarketingChatThreadArchivedPayload) => {
      removeThreadFromList(payload.threadId);
    },
    [removeThreadFromList]
  );

  /** Event realtime: semua percakapan ditandai sudah dibaca. */
  const handleReadAll = useCallback(() => {
    setThreads((prev) => prev.map((thread) => ({ ...thread, unreadCount: 0 })));
  }, []);

  const { isConnected } = useMarketingChatSocket(
    handleRealtimeMessage,
    handleThreadArchived,
    handleReadAll
  );

  /**
   * Arsipkan percakapan yang dipilih admin.
   *
   * Penghapusan memakai soft delete di server, jadi riwayat tetap bisa
   * ditelusuri. Thread langsung hilang dari daftar — tanpa perlu reload.
   */
  const handleArchive = useCallback(async () => {
    const target = archiveTarget;
    if (!target) return;

    setPendingArchiveId(target.id);
    setError(null);

    try {
      await archiveMarketingChatThread(target.id);
      removeThreadFromList(target.id);
      setArchiveTarget(null);
      toast(`Percakapan "${target.contactName}" dihapus.`, "success");
    } catch (err) {
      const message = formatAdminError(err, "Gagal menghapus percakapan.");
      setError(message);
      toast(message, "error");
    } finally {
      setPendingArchiveId(null);
    }
  }, [archiveTarget, removeThreadFromList, toast]);

  /** Muat riwayat pesan thread yang dipilih. */
  useEffect(() => {
    if (!activeThreadId) return;

    let cancelled = false;

    getMarketingChatMessages(activeThreadId, { limit: 200 })
      .then((res) => {
        if (cancelled) return;
        setMessages(dedupeMessages(res.data));
        setLoadedThreadId(activeThreadId);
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
        // Tandai sudah selesai dimuat supaya spinner tidak berputar
        // tanpa henti saat permintaan gagal.
        setLoadedThreadId(activeThreadId);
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
    //
    // Id lokal memakai penanda monotonik — `Date.now()` saja bisa
    // menghasilkan id yang sama untuk dua pesan pada milidetik yang sama.
    const optimisticId = createOptimisticMessageId();
    const optimistic: MarketingChatMessage = {
      id: optimisticId,
      direction: "OUTBOUND",
      body,
      messageType: "text",
      status: "PENDING",
      externalId: null,
      errorMessage: null,
      sentAt: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => dedupeMessages([...prev, optimistic]));
    setDraft("");

    try {
      const result = await sendMarketingChatMessage(activeThreadId, body);
      setMessages((prev) =>
        replaceOptimisticMessage(prev, optimisticId, result.id, {
          status: "SENT",
          sentAt: result.createdAt,
        })
      );
    } catch (err) {
      const message = formatAdminError(err, "Gagal mengirim pesan WhatsApp.");
      setError(message);
      setMessages((prev) =>
        prev.map((item) =>
          item.id === optimisticId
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
                  const isArchiving = pendingArchiveId === thread.id;
                  return (
                    <li
                      key={thread.id}
                      className={`flex items-stretch transition hover:bg-charcoal-700/30 ${
                        isActive ? "bg-charcoal-700/50" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveThreadId(thread.id)}
                        className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left"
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
                      {/* Tombol hapus berdiri sendiri (bukan di dalam <button>
                          pemilih thread) supaya markup tetap valid dan
                          klik hapus tidak ikut membuka percakapan. */}
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(thread)}
                        disabled={isArchiving}
                        className="shrink-0 px-3 text-charcoal-500 transition hover:text-red-300 disabled:opacity-40"
                        title={`Hapus percakapan ${thread.contactName}`}
                        aria-label={`Hapus percakapan ${thread.contactName}`}
                      >
                        {isArchiving ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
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

      {/* Konfirmasi hapus percakapan. */}
      <ConfirmDialog
        open={archiveTarget !== null}
        title={`Hapus percakapan dengan ${archiveTarget?.contactName ?? ""}?`}
        description="Percakapan ini akan dihapus dari daftar panel. Riwayat pesannya tetap tersimpan di database dan akan muncul kembali bila kontak mengirim pesan lagi."
        confirmLabel="Hapus"
        pending={pendingArchiveId !== null}
        onConfirm={() => void handleArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
