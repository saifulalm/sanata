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
import { getAccessToken, isAuthenticated } from "@/lib/clientPortal";
import type { Message } from "@/lib/conversationApi";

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
    attachments?: any[];
    replyToId?: string;
  }) => void;
  markRead: (messageId: string) => void;
  markAllRead: (convId: string) => void;
  startTyping: (convId: string) => void;
  stopTyping: (convId: string) => void;
  typingUsers: Map<string, TypingUser>;
  onlineUsers: Map<string, PresenceUser>;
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
});

export function useSocket() {
  return useContext(SocketContext);
}

interface SocketProviderProps {
  children: React.ReactNode;
}

export function SocketProvider({ children }: SocketProviderProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Map<string, TypingUser>>(new Map());
  const [onlineUsers, setOnlineUsers] = useState<Map<string, PresenceUser>>(new Map());
  const typingTimersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  useEffect(() => {
    // Only connect if authenticated
    if (!isAuthenticated()) return;

    const token = getAccessToken();
    if (!token) return;

    setIsConnecting(true);

    // Determine API URL (same host as current page)
    const apiUrl = typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.host}`
      : "http://localhost:5000";

    const newSocket = io(apiUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    newSocket.on("connect", () => {
      setIsConnected(true);
      setIsConnecting(false);
    });

    newSocket.on("disconnect", (reason) => {
      setIsConnected(false);
      setIsConnecting(false);
    });

    newSocket.on("connect_error", (err) => {
      setIsConnected(false);
      setIsConnecting(false);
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

    setSocket(newSocket);

    return () => {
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
      attachments?: any[];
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
    [socket, isConnected]
  );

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
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export default SocketContext;
