"use client";

/**
 * Koneksi Socket.IO untuk panel percakapan klien di admin panel.
 *
 * Pola diambil dari `marketingChatSocket.ts` yang sudah terbukti bekerja:
 * sambung ke ORIGIN BACKEND (bukan host halaman Next.js) karena Next.js
 * hanya mem-proxy path `/api/*`, sedangkan handshake Socket.IO memakai
 * `/socket.io/*`.
 *
 * Admin/PM bergabung ke room `project:<rabId>` untuk setiap proyek yang
 * sedang ditampilkan. Dengan begitu pesan baru dari klien langsung masuk
 * tanpa perlu refresh halaman.
 */

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ACCESS_COOKIE, refreshAdminAccessToken } from "@/lib/adminAuth";
import { resolveSocketOrigin } from "@/lib/clientSocket";
import type { AdminMessage } from "@/lib/conversationAdminResources";

/** Payload event `message:new` yang diterima admin. */
export interface AdminConversationMessageEvent {
  message: AdminMessage;
  conversation?: {
    id: string;
    rabId: string;
    unreadClientCount: number;
    unreadPMCount: number;
  };
}

/** Payload event penandaan pesan sudah dibaca. */
export interface AdminConversationReadEvent {
  messageId: string;
  readBy?: { userId: string; userType: string; userName: string };
  readAt?: string;
}

interface UseAdminConversationSocketOptions {
  /** Daftar `rabId` proyek yang sedang dibuka admin. */
  rabIds: string[];
  /** Pesan baru masuk (dari klien). */
  onMessage?: (payload: AdminConversationMessageEvent) => void;
  /** Satu pesan ditandai dibaca. */
  onRead?: (payload: AdminConversationReadEvent) => void;
  /** Semua pesan dalam percakapan ditandai dibaca. */
  onReadAll?: (payload: { convId: string }) => void;
  /** Pesan dihapus. */
  onDeleted?: (payload: { messageId?: string; convId?: string }) => void;
}

/**
 * Jeda minimal antar percobaan refresh access token admin.
 */
const REFRESH_THROTTLE_MS = 30_000;

/**
 * Hook realtime untuk panel percakapan admin.
 *
 * Callback disimpan di ref supaya perubahan identitas fungsi tidak memicu
 * reinstall listener (yang akan memutus event di tengah percakapan).
 */
export function useAdminConversationSocket({
  rabIds,
  onMessage,
  onRead,
  onReadAll,
  onDeleted,
}: UseAdminConversationSocketOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const joinedRoomsRef = useRef<Set<string>>(new Set());
  // Penjaga refresh token: mencegah refresh paralel saat koneksi gagal
  // berulang. Disimpan di ref karena harus bertahan antar callback.
  const refreshGuardRef = useRef({ isRefreshing: false, lastRefreshAttemptAt: 0 });

  // Penugasan handler ke ref dilakukan di dalam effect — React melarang
  // menulis nilai ref saat render.
  const handlersRef = useRef({ onMessage, onRead, onReadAll, onDeleted });
  useEffect(() => {
    handlersRef.current = { onMessage, onRead, onReadAll, onDeleted };
  }, [onMessage, onRead, onReadAll, onDeleted]);

  // Kunci daftar rabId agar array baru dengan isi sama tidak memicu
  // leave/join berulang.
  const rabIdsKey = rabIds.slice().sort().join("|");

  useEffect(() => {
    if (typeof document === "undefined") return;

    const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
    const token = match ? match[1] : null;
    if (!token) return;

    const socket = io(resolveSocketOrigin(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      // Tak terbatas: admin yang sedang membuka panel percakapan tak boleh
      // kehilangan koneksi hanya karena backend sempat restart.
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      setIsConnected(true);
      // Join ulang room yang sempat terhubung sebelum reconnect.
      for (const rabId of joinedRoomsRef.current) {
        socket.emit("join:project", { rabId });
      }
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("connect_error", async (err: Error) => {
      setIsConnected(false);

      // Handshake ditolak karena access token kedaluwarsa → refresh sekali
      // lalu sambungkan ulang. Tanpa ini, `reconnectionAttempts: Infinity`
      // membuat admin terjebak looping handshake gagal dan badge
      // "Realtime terputus" tampil permanen.
      //
      // Throttle 30 detik agar koneksi gagal berulang tidak menembak
      // endpoint refresh tanpa jeda.
      // Status percobaan refresh disimpan di ref (bukan variabel biasa)
      // supaya tetap terbaca antar pemanggilan handler socket.
      const now = Date.now();
      if (refreshGuardRef.current.isRefreshing || now - refreshGuardRef.current.lastRefreshAttemptAt < REFRESH_THROTTLE_MS) {
        return;
      }
      refreshGuardRef.current.lastRefreshAttemptAt = now;
      refreshGuardRef.current.isRefreshing = true;

      const fresh = await refreshAdminAccessToken();
      refreshGuardRef.current.isRefreshing = false;

      if (!fresh) return;
      socket.auth = { token: fresh };
      socket.connect();
    });

    socket.on("message:new", (payload: AdminConversationMessageEvent) => {
      handlersRef.current.onMessage?.(payload);
    });

    socket.on("message:read", (payload: AdminConversationReadEvent) => {
      handlersRef.current.onRead?.(payload);
    });

    socket.on("messages:read-all", (payload: { convId: string }) => {
      handlersRef.current.onReadAll?.(payload);
    });

    socket.on("message:deleted", (payload: { messageId?: string; convId?: string }) => {
      handlersRef.current.onDeleted?.(payload);
    });

    socketRef.current = socket;

    return () => {
      for (const rabId of joinedRoomsRef.current) {
        socket.emit("leave:project", { rabId });
      }
      joinedRoomsRef.current.clear();
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, []);

  // Sinkronkan room dengan daftar rabId aktif.
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const wanted = new Set(rabIdsKey ? rabIdsKey.split("|") : []);
    const joined = joinedRoomsRef.current;

    for (const rabId of joined) {
      if (!wanted.has(rabId)) {
        socket.emit("leave:project", { rabId });
        joined.delete(rabId);
      }
    }

    for (const rabId of wanted) {
      if (!joined.has(rabId)) {
        socket.emit("join:project", { rabId });
        joined.add(rabId);
      }
    }
  }, [rabIdsKey]);

  return { isConnected };
}
