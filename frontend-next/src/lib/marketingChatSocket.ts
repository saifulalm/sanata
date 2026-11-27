"use client";

/**
 * Koneksi Socket.IO khusus panel percakapan Marketing.
 *
 * Berbeda dengan `contexts/SocketContext.tsx` (portal klien) yang
 * menyambung ke host halaman, koneksi ini langsung menuju origin backend
 * (`NEXT_PUBLIC_API_URL` tanpa suffix `/api`). Alasannya: Next.js hanya
 * mem-proxy path `/api/*`, sedangkan handshake Socket.IO memakai
 * `/socket.io/*` — kalau disambungkan ke host Next.js, permintaannya
 * tidak pernah sampai ke server Socket.IO.
 *
 * CORS Socket.IO di backend memakai resolver yang sama dengan HTTP
 * (`createCorsOriginDelegate`), jadi origin panel admin tetap diizinkan.
 */

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ACCESS_COOKIE } from "@/lib/adminAuth";

/** Room Socket.IO untuk percakapan marketing. */
export const MARKETING_CHAT_ROOM = "marketing-chat";

/** Event pesan baru (masuk maupun keluar). */
export const MARKETING_CHAT_MESSAGE_EVENT = "marketing-chat:message";

/** Event penandaan semua percakapan sudah dibaca. */
export const MARKETING_CHAT_READ_ALL_EVENT = "marketing-chat:read-all";

/**
 * Event thread yang diarsipkan (dihapus admin).
 *
 * Tanpa event ini, panel admin lain yang sedang terbuka masih menampilkan
 * thread yang sudah dihapus sampai halaman di-refresh.
 */
export const MARKETING_CHAT_THREAD_ARCHIVED_EVENT = "marketing-chat:thread-archived";

/** Bentuk payload event pesan. */
export interface MarketingChatEventPayload {
  threadId: string;
  contactId: string;
  contactName: string;
  /** Id pesan di database — dipakai untuk mencegah duplikat di UI. */
  messageId?: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  status?: "PENDING" | "SENT" | "FAILED";
  errorMessage?: string;
  createdAt: string;
  preview?: string;
}

/** Bentuk payload event thread diarsipkan. */
export interface MarketingChatThreadArchivedPayload {
  threadId: string;
  contactId: string;
  contactName: string;
  archivedAt: string;
}

/**
 * Ambil origin backend dari env API.
 *
 * `NEXT_PUBLIC_API_URL` bernilai `http://localhost:5000/api`, sedangkan
 * Socket.IO berada di root origin (`http://localhost:5000`).
 */
function resolveSocketOrigin(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}

/**
 * Hook koneksi realtime untuk panel chat marketing.
 *
 * Mengembalikan status koneksi supaya UI bisa menampilkan indikator
 * "terhubung" / "terputus" — penting karena admin harus tahu apakah
 * pesan yang dikirim benar-benar sampai ke perangkat tertaut.
 *
 * Callback bersifat opsional: panel boleh subscribing ke event pesan saja,
 * ke event arsip saja, atau keduanya.
 */
export function useMarketingChatSocket(
  onMessage?: (payload: MarketingChatEventPayload) => void,
  onThreadArchived?: (payload: MarketingChatThreadArchivedPayload) => void,
  onReadAll?: (payload: { count: number }) => void
) {
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  // Simpan callback di ref supaya perubahan fungsi tidak memicu
  // reconnect berulang.
  //
  // Ref diperbarui di dalam `useEffect`, bukan langsung saat render —
  // menulis `.current` saat render melanggar aturan React dan bisa
  // membuat komponen tidak ter-update dengan benar.
  const handlerRef = useRef(onMessage);
  const archivedRef = useRef(onThreadArchived);
  const readAllRef = useRef(onReadAll);

  useEffect(() => {
    handlerRef.current = onMessage;
    archivedRef.current = onThreadArchived;
    readAllRef.current = onReadAll;
  }, [onMessage, onThreadArchived, onReadAll]);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
    const token = match ? match[1] : null;
    if (!token) return;

    const socket = io(resolveSocketOrigin(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      setIsConnected(true);
      socket.emit("marketing-chat:join");
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("connect_error", () => {
      setIsConnected(false);
    });

    socket.on(MARKETING_CHAT_MESSAGE_EVENT, (payload: MarketingChatEventPayload) => {
      handlerRef.current?.(payload);
    });

    socket.on(
      MARKETING_CHAT_THREAD_ARCHIVED_EVENT,
      (payload: MarketingChatThreadArchivedPayload) => {
        archivedRef.current?.(payload);
      }
    );

    socket.on(MARKETING_CHAT_READ_ALL_EVENT, (payload: { count: number }) => {
      readAllRef.current?.(payload);
    });

    socketRef.current = socket;

    return () => {
      socket.emit("marketing-chat:leave");
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, []);

  return { isConnected };
}
