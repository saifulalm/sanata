"use client";

/**
 * Socket.IO Context & Hook
 * Provides real-time connection for WhatsApp-style chat
 * Must be used within a <SocketProvider>
 */

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import { io, Socket } from "socket.io-client";
import {
  getAccessToken,
  refreshAccessToken,
  clearAccessToken,
  startAccessTokenRefreshScheduler,
} from "@/lib/clientPortal";
import { resolveSocketOrigin } from "@/lib/clientSocket";
import type { Message, MessageAttachment } from "@/lib/conversationApi";

// Types
interface TypingUser {
  userId: string;
  userType: string;
  userName: string;
  convId: string;
  isTyping: boolean;
}

interface PresenceUser {
  userId: string;
  userType: string;
  userName?: string;
  isOnline: boolean;
}

/**
 * Notifikasi yang dipancarkan server ke room klien.
 *
 * Bentuknya sengaja sama dengan `ClientNotification` di `@/lib/clientPortal`
 * agar UI tidak perlu melakukan normalisasi tambahan.
 */
export interface ClientNotificationEvent {
  id: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  rabId?: string | null;
  createdAt: string;
}

interface SocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
  isConnecting: boolean;
  joinProject: (rabId: string) => void;
  leaveProject: (rabId: string) => void;
  /** Kirim pesan lewat socket (realtime). Fallback REST ada di pemanggil. */
  sendMessage: (data: {
    convId: string;
    content: string;
    messageType?: string;
    attachments?: MessageAttachment[];
    replyToId?: string;
  }) => void;
  markRead: (messageId: string) => void;
  markAllRead: (convId: string) => void;
  startTyping: (convId: string) => void;
  stopTyping: (convId: string) => void;
  typingUsers: Map<string, TypingUser>;
  onlineUsers: Map<string, PresenceUser>;
  /** Notifikasi terbaru yang diterima realtime. */
  notifications: ClientNotificationEvent[];
  /** Jumlah notifikasi belum dibaca — sumber badge lonceng. */
  unreadCount: number;
  /**
   * Set unread count dari data awal (mis. hasil fetch REST).
   *
   * Menerima angka langsung ATAU fungsi updater —NOTIFIKASI yang ditandai
   * terbaca perlu menurunkan angka relatif terhadap state saat ini, bukan
   * nilai absolut.
   */
  setUnreadCount: (count: number | ((prev: number) => number)) => void;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  isConnected: false,
  isConnecting: false,
  joinProject: () => {},
  leaveProject: () => {},
  sendMessage: () => {},
  markRead: () => {},
  markAllRead: () => {},
  startTyping: () => {},
  stopTyping: () => {},
  typingUsers: new Map(),
  onlineUsers: new Map(),
  notifications: [],
  unreadCount: 0,
  setUnreadCount: () => {},
});

export function useSocket() {
  return useContext(SocketContext);
}

interface SocketProviderProps {
  children: React.ReactNode;
}

/**
 * Jeda minimal antar percobaan refresh access token.
 *
 * Tanpa throttle, koneksi socket yang gagal berulang (backend restart,
 * jaringan putus) menembak POST /client/refresh tiap percobaan —
 * refresh loop yang justru memperlambat pemulihan.
 */
const REFRESH_THROTTLE_MS = 30_000;

export function SocketProvider({ children }: SocketProviderProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Map<string, TypingUser>>(new Map());
  const [onlineUsers, setOnlineUsers] = useState<Map<string, PresenceUser>>(new Map());
  // Notifikasi realtime yang diterima lewat event `client:notification`.
  const [notifications, setNotifications] = useState<ClientNotificationEvent[]>([]);
  // Badge lonceng — sumber kebenaran: REST saat mount, event realtime setelahnya.
  const [unreadCount, setUnreadCountState] = useState(0);

  // Setter yang menerima angka atau updater — dipakai halaman notifikasi
  // untuk menurunkan badge tanpa perlu tahu nilai absolut saat ini.
  const setUnreadCount = useCallback(
    (count: number | ((prev: number) => number)) => {
      setUnreadCountState((prev) =>
        typeof count === "function" ? count(prev) : count
      );
    },
    []
  );
  const typingTimersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  useEffect(() => {
    // Hanya sambung bila ada token.
    //
    // PENTING: jangan pakai `isAuthenticated()` sebagai gerbang di sini.
    // Fungsi itu menolak token yang sudah kedaluwarsa — padahal token
    // kedaluwarsa justru kondisi yang paling perlu ditangani: user kembali
    // ke tab setelah 15 menit, socket tak pernah tersambung, dan tidak ada
    // yang memaksa refresh. Efeknya realtime mati total sampai reload.
    // Biarkan handshake yang menolak token basi; handler `connect_error`
    // di bawah yang melakukan refresh lalu menyambung ulang.
    const token = getAccessToken();
    if (!token) return;

    // Penandaan "menghubungkan" dijadwalkan lewat microtask supaya
    // setState tidak dipanggil sinkron di dalam badan effect
    // (React Compiler menandainya sebagai cascading render).
    void Promise.resolve().then(() => setIsConnecting(true));

    // Koneksi harus menuju ORIGIN BACKEND, bukan host halaman.
    //
    // Next.js hanya mem-proxy path `/api/*`. Handshake Socket.IO memakai
    // `/socket.io/*` — kalau disambungkan ke host Next.js, permintaannya
    // tidak pernah sampai ke server Socket.IO (308 → 404) sehingga
    // realtime tidak pernah hidup sama sekali.
    const apiUrl = resolveSocketOrigin();

    const newSocket = io(apiUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      // Tak terbatas: selama token masih bisa di-refresh, socket tidak
      // boleh menyerah permanen.
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    // Cegah beberapa percobaan refresh Paralel ketika koneksi gagal
    // berulang (misalnya backend sedang restart).
    let isRefreshing = false;
    // Timestamp percobaan refresh terakhir — dipakai sebagai throttle.
    let lastRefreshAttemptAt = 0;

    newSocket.on("connect", () => {
      setIsConnected(true);
      setIsConnecting(false);

      // Sinkronkan token handshake dengan token terbaru.
      //
      // Scheduler refresh di `clientPortal.ts` memperbarui token di
      // localStorage, tapi socket masih memegang token lama di `auth`.
      // Tanpa sinkronisasi ini, reconnect berikutnya memakai token basi
      // dan ditolak backend.
      const freshToken = getAccessToken();
      if (freshToken) newSocket.auth = { token: freshToken };

      // Klien bergabung ke room notifikasi pribadhanya supaya lonceng
      // notifikasi ter-update tanpa reload halaman.
      newSocket.emit("client:notifications:join");
    });

    newSocket.on("disconnect", (reason) => {
      setIsConnected(false);
      setIsConnecting(false);
    });

    newSocket.on("connect_error", (err: Error) => {
      setIsConnected(false);
      setIsConnecting(false);

      // Bedakan dua penyebab kegagalan handshake:
      //
      // 1. Token ditolak (kedaluwarsa / tidak valid) → memang perlu refresh
      //    token, dan kalau refresh juga gagal berarti sesi memang habis.
      // 2. Jaringan/backend sedang gangguan → token bisa saja masih valid.
      //    Mematikan token di kasus ini memaksa user logout bahkan
      //    refresh token-nya masih valid, dan tiap percobaan reconnect
      //    menembak POST /client/refresh (refresh loop saat backend mati).
      const message = String(err?.message ?? "").toLowerCase();
      const isAuthError =
        message.includes("token") ||
        message.includes("expired") ||
        message.includes("jwt") ||
        message.includes("authentication") ||
        message.includes("unauthorized");

      // Backend tak terjangkau — jangan sentuh token, tunggu reconnect.
      if (!isAuthError) {
        return;
      }

      // Throttle: satu percobaan refresh dalam 30 detik. Tanpa ini, koneksi
      // yang gagal berulang menembak endpoint refresh tanpa jeda.
      const now = Date.now();
      if (isRefreshing || now - lastRefreshAttemptAt < REFRESH_THROTTLE_MS) {
        return;
      }
      lastRefreshAttemptAt = now;
      isRefreshing = true;

      void refreshAccessToken().then((ok) => {
        isRefreshing = false;

        if (!ok) {
          // Refresh gagal DAN handshake ditolak karena token → sesi benar-benar
          // habis. Baru di titik ini token dibersihkan.
          clearAccessToken();
          if (typeof window !== "undefined") {
            window.location.href = "/client/login";
          }
          return;
        }

        const freshToken = getAccessToken();
        if (!freshToken) return;
        newSocket.auth = { token: freshToken };
        newSocket.connect();
      });
    });

    // Typing indicators
    newSocket.on("typing:update", (data: TypingUser) => {
      setTypingUsers((prev) => {
        const next = new Map(prev);
        if (data.isTyping) {
          next.set(`${data.userId}:${data.convId}`, data);
        } else {
          next.delete(`${data.userId}:${data.convId}`);
        }
        return next;
      });
    });

    // Presence
    newSocket.on("presence:online", (data: PresenceUser) => {
      setOnlineUsers((prev) => {
        const next = new Map(prev);
        next.set(data.userId, { ...data, isOnline: true });
        return next;
      });
    });

    newSocket.on("presence:offline", (data: PresenceUser) => {
      setOnlineUsers((prev) => {
        const next = new Map(prev);
        next.set(data.userId, { ...data, isOnline: false });
        return next;
      });
    });

    // Notifikasi realtime klien (badge lonceng + toast).
    newSocket.on("client:notification", (data: ClientNotificationEvent) => {
      setNotifications((prev) => [data, ...prev].slice(0, 20));
      setUnreadCount((prev) => prev + 1);
    });

    // Penyimpanan socket ke state dijadwalkan lewat microtask supaya
    // setState tidak dipanggil sinkron di dalam badan effect
    // (React Compiler menandainya sebagai cascading render).
    void Promise.resolve().then(() => setSocket(newSocket));

    // Refresh access token secara proaktif agar socket yang reconnect
    // tidak ditolak karena token kedaluwarsa.
    const stopScheduler = startAccessTokenRefreshScheduler();

    return () => {
      stopScheduler();
      // Bersihkan timer auto-stop typing — kalau tidak, timer tetap hidup
      // setelah komponen dilepas.
      for (const timer of typingTimersRef.current.values()) {
        clearTimeout(timer);
      }
      typingTimersRef.current.clear();
      newSocket.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, []);

  const joinProject = useCallback(
    (rabId: string) => {
      if (socket && isConnected) {
        socket.emit("join:project", { rabId });
      }
    },
    [socket, isConnected]
  );

  const leaveProject = useCallback(
    (rabId: string) => {
      if (socket) {
        socket.emit("leave:project", { rabId });
      }
    },
    [socket]
  );

  const sendMessage = useCallback(
    (data: {
      convId: string;
      content: string;
      messageType?: string;
      attachments?: MessageAttachment[];
      replyToId?: string;
    }) => {
      if (socket && isConnected) {
        socket.emit("message:send", data);
      }
    },
    [socket, isConnected]
  );

  const markRead = useCallback(
    (messageId: string) => {
      if (socket && isConnected) {
        socket.emit("message:read", { messageId });
      }
    },
    [socket, isConnected]
  );

  const markAllRead = useCallback(
    (convId: string) => {
      if (socket && isConnected) {
        socket.emit("messages:read-all", { convId });
      }
    },
    [socket, isConnected]
  );

  // `stopTyping` dideklarasikan lebih dulu karena `startTyping`
  // memanggilnya dari dalam timer auto-stop.
  const stopTyping = useCallback(
    (convId: string) => {
      if (socket && isConnected) {
        socket.emit("typing:stop", { convId });
        const key = convId;
        if (typingTimersRef.current.has(key)) {
          clearTimeout(typingTimersRef.current.get(key)!);
          typingTimersRef.current.delete(key);
        }
      }
    },
    [socket, isConnected]
  );

  const startTyping = useCallback(
    (convId: string) => {
      if (socket && isConnected) {
        socket.emit("typing:start", { convId });
        // Auto-stop after 3 seconds
        const key = convId;
        if (typingTimersRef.current.has(key)) {
          clearTimeout(typingTimersRef.current.get(key)!);
        }
        typingTimersRef.current.set(
          key,
          setTimeout(() => {
            stopTyping(convId);
          }, 3000)
        );
      }
    },
    [socket, isConnected, stopTyping]
  );

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        isConnecting,
        joinProject,
        leaveProject,
        sendMessage,
        markRead,
        markAllRead,
        startTyping,
        stopTyping,
        typingUsers,
        onlineUsers,
        notifications,
        unreadCount,
        setUnreadCount,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export default SocketContext;
