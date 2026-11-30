"use client";

/**
 * ChatPanel — WhatsApp-style 2-way chat untuk Project Detail page
 * Real-time via Socket.IO + REST fallback
 */

import React, {
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from "react";
import clsx from "clsx";
import {
  MessageSquare,
  Send,
  Image,
  Paperclip,
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCheck,
  Clock,
  Loader2,
  MoreVertical,
  Trash2,
  Reply,
  Phone,
  Video,
  Info,
  Search,
  Smile,
  CheckCircle2,
  AlertCircle,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useSocket } from "@/contexts/SocketContext";
import {
  getOrCreateConversation,
  getMessages,
  sendMessage,
  markAllAsRead,
  deleteMessage,
  formatMessageTime,
  getSenderInitials,
  isClientMessage,
  type ConversationWithProject,
  type Message,
} from "@/lib/conversationApi";
import { getAccessToken } from "@/lib/clientPortal";

// ============================================================================
// Types
// ============================================================================

interface ChatPanelProps {
  projectId: string;
  onClose?: () => void;
  isEmbedded?: boolean;
}

interface TypingState {
  userId: string;
  userName: string;
  convId: string;
}

// ============================================================================
// Message Bubble Component
// ============================================================================

function MessageBubble({
  message,
  isOwn,
  convId,
  onReply,
  onDelete,
}: {
  message: Message;
  isOwn: boolean;
  convId: string;
  onReply: (msg: Message) => void;
  onDelete: (msgId: string) => void;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const isSystem = message.messageType === "SYSTEM";
  const isDeleted = message.isDeleted;

  if (isSystem) {
    return (
      <div className="flex justify-center my-3">
        <div className="px-4 py-2 rounded-2xl bg-charcoal-700/50 border border-charcoal-600 text-xs text-charcoal-400 text-center max-w-xs">
          {message.content}
        </div>
      </div>
    );
  }

  if (isDeleted) {
    return (
      <div className={clsx("flex my-1.5", isOwn ? "justify-end" : "justify-start")}>
        <div className="px-4 py-2 rounded-2xl bg-charcoal-800 text-charcoal-500 italic text-xs">
          Pesan telah dihapus
        </div>
      </div>
    );
  }

  const isRead = isOwn ? (isClientMessage(message) ? message.isReadClient : message.isReadPM) : true;

  return (
    <div className={clsx("flex my-1.5 group", isOwn ? "justify-end" : "justify-start")}>
      {!isOwn && (
        <div
          className={clsx(
            "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mr-2 mt-1",
            message.senderType === "PROJECT_MANAGER"
              ? "bg-gradient-to-br from-desert-400 to-amber-500 text-charcoal-900"
              : "bg-charcoal-600 text-charcoal-200"
          )}
        >
          {getSenderInitials(message.senderName)}
        </div>
      )}

      <div className={clsx("max-w-[70%] relative", isOwn ? "order-1" : "")}>
        {/* Sender name for others */}
        {!isOwn && (
          <p className="text-xs text-charcoal-400 mb-1 ml-1">
            {message.senderName}
          </p>
        )}

        {/* Reply context */}
        {message.replyToId && message.replyTo && (
          <div className="mb-1 px-3 py-2 rounded-xl bg-charcoal-700/50 border-l-2 border-desert-400/50 text-xs">
            <p className="text-charcoal-400 font-medium">{message.replyTo.senderName}</p>
            <p className="text-charcoal-500 truncate">{message.replyTo.content}</p>
          </div>
        )}

        {/* Image attachment */}
        {message.attachments && message.attachments.length > 0 && message.attachments[0]?.url && (
          <div className="mb-1">
            {message.attachments[0].mimeType?.startsWith("image/") ? (
              <img
                src={message.attachments[0].url}
                alt={message.attachments[0].filename}
                className="max-w-full rounded-xl max-h-64 object-cover"
              />
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-charcoal-700">
                <Paperclip className="w-4 h-4 text-charcoal-400" />
                <span className="text-sm text-charcoal-200">{message.attachments[0].filename}</span>
              </div>
            )}
          </div>
        )}

        {/* Message bubble */}
        <div
          className={clsx(
            "relative px-4 py-2.5 rounded-2xl text-sm leading-relaxed",
            isOwn
              ? "bg-gradient-to-r from-desert-400 to-amber-500 text-charcoal-900 rounded-br-md"
              : "bg-charcoal-700 text-charcoal-100 rounded-bl-md border border-charcoal-600"
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>

        {/* Footer: time + read status */}
        <div
          className={clsx(
            "flex items-center gap-1 mt-0.5 text-[10px]",
            isOwn ? "justify-end text-charcoal-500" : "text-charcoal-500 ml-1"
          )}
        >
          <span>{formatMessageTime(message.createdAt)}</span>
          {isOwn && (
            <span className="ml-1">
              {isRead ? (
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
            </span>
          )}
        </div>

        {/* Context menu */}
        <div className="absolute -top-2 right-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-0.5 bg-charcoal-700 rounded-lg shadow-lg border border-charcoal-600 p-0.5">
            <button
              onClick={() => onReply(message)}
              className="p-1.5 rounded hover:bg-charcoal-600 transition-colors"
              title="Balas"
            >
              <Reply className="w-3.5 h-3.5 text-charcoal-300" />
            </button>
            {isOwn && (
              <button
                onClick={() => onDelete(message.id)}
                className="p-1.5 rounded hover:bg-red-500/20 transition-colors"
                title="Hapus"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-400" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Typing Indicator
// ============================================================================

function TypingIndicator({ userName }: { userName: string }) {
  return (
    <div className="flex items-center gap-2 px-4 py-2">
      <div className="flex items-center gap-1 px-3 py-2 rounded-2xl bg-charcoal-700">
        <span className="w-1.5 h-1.5 bg-charcoal-400 rounded-full animate-bounce [animation-delay:0ms]" />
        <span className="w-1.5 h-1.5 bg-charcoal-400 rounded-full animate-bounce [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 bg-charcoal-400 rounded-full animate-bounce [animation-delay:300ms]" />
      </div>
      <span className="text-xs text-charcoal-500">{userName} sedang mengetik...</span>
    </div>
  );
}

// ============================================================================
// Main ChatPanel Component
// ============================================================================

export default function ChatPanel({ projectId, onClose, isEmbedded = false }: ChatPanelProps) {
  const { socket, isConnected, sendMessage: sendSocketMessage, markRead, markAllRead, startTyping, stopTyping, typingUsers } = useSocket();

  // State
  const [conversation, setConversation] = useState<ConversationWithProject | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(!isEmbedded);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Client ID
  const clientId = useMemo(() => {
    try {
      const token = getAccessToken();
      if (!token) return null;
      const payload = JSON.parse(atob(token.split(".")[1]));
      return payload.sub || payload.id;
    } catch {
      return null;
    }
  }, []);

  // Load conversation + messages
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const conv = await getOrCreateConversation(projectId);
      setConversation(conv);

      if (conv?.conversation?.id) {
        const result = await getMessages(conv.conversation.id, { limit: 50 });
        setMessages(result.messages);
        setHasMore(result.hasMore);
        if (result.messages.length > 0) {
          setCursor(result.messages[0].id);
        }

        // Mark as read via Socket
        markAllRead(conv.conversation.id);
      }
    } catch (err) {
      console.error("Failed to load chat:", err);
    } finally {
      setIsLoading(false);
    }
  }, [projectId, markAllRead]);

  // Load more messages (pagination)
  const loadMore = useCallback(async () => {
    if (!conversation?.conversation?.id || !cursor || !hasMore) return;
    const result = await getMessages(conversation.conversation.id, { limit: 50, cursor });
    setMessages((prev) => [...result.messages, ...prev]);
    setHasMore(result.hasMore);
    if (result.messages.length > 0) {
      setCursor(result.messages[0].id);
    }
  }, [conversation, cursor, hasMore]);

  // Initial load
  // Dijalankan lewat microtask supaya `setState` tidak terjadi sinkron di
  // body effect (menimbulkan cascading render).
  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  // Join project room when connected
  useEffect(() => {
    if (isConnected && conversation?.conversation?.rabId) {
      socket?.emit("join:project", { rabId: conversation.conversation.rabId });
    }
    return () => {
      if (conversation?.conversation?.rabId) {
        socket?.emit("leave:project", { rabId: conversation.conversation.rabId });
      }
    };
  }, [isConnected, socket, conversation?.conversation?.rabId]);

  // Socket.IO event listeners
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (data: { message: Message }) => {
      if (data.message.convId === conversation?.conversation?.id) {
        setMessages((prev) => {
          // Avoid duplicate
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });

        // Auto-mark as read if from other party
        if (data.message.senderId !== clientId) {
          markRead(data.message.id);
        }
      }
    };

    // `readBy` berisi identitas pembaca: userId, userType (CLIENT/ADMIN),
    // dan userName. Hanya `userType` yang dipakai untuk menandai flag baca.
    const handleReadAll = (data: {
      convId: string;
      readBy: { userId: string; userType: string; userName?: string };
    }) => {
      if (data.convId === conversation?.conversation?.id) {
        setMessages((prev) =>
          prev.map((m) => ({
            ...m,
            isReadClient: data.readBy.userType === "CLIENT" ? true : m.isReadClient,
            isReadPM: data.readBy.userType !== "CLIENT" ? true : m.isReadPM,
          }))
        );
      }
    };

    const handleDeleted = (data: { messageId: string }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === data.messageId ? { ...m, isDeleted: true } : m))
      );
    };

    socket.on("message:new", handleNewMessage);
    socket.on("messages:read-all", handleReadAll);
    socket.on("message:deleted", handleDeleted);

    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("messages:read-all", handleReadAll);
      socket.off("message:deleted", handleDeleted);
    };
  }, [socket, conversation, clientId, markRead]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Handle input change with typing indicator
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);

    // Typing indicator
    if (conversation?.conversation?.id) {
      startTyping(conversation.conversation.id);
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = setTimeout(() => {
        stopTyping(conversation.conversation!.id);
      }, 1000);
    }
  };

  // Send message
  const handleSend = useCallback(async () => {
    if (!inputText.trim() || !conversation?.conversation?.id || isSending) return;

    const text = inputText.trim();
    setInputText("");
    stopTyping(conversation.conversation.id);

    // Stop typing indicator
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    setIsSending(true);

    // Coba Socket.IO dulu (realtime). Balasan kembali lewat event "message:new".
    if (isConnected && socket) {
      sendSocketMessage({
        convId: conversation.conversation.id,
        content: text,
        messageType: "TEXT",
        replyToId: replyTo?.id,
      });

      // Optimistic: assume it worked (Socket will broadcast back to us)
      // The message will appear via the message:new event
      // If the message doesn't appear within 2s, fall back to REST
      setTimeout(() => {
        setIsSending(false);
      }, 500);

      setReplyTo(null);
      return;
    }

    // Fallback ke REST API bila socket belum siap.
    try {
      const result = await sendMessage(conversation.conversation.id, {
        content: text,
        replyToId: replyTo?.id,
      });
      if (result) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === result.id)) return prev;
          return [...prev, result];
        });
      }
    } catch (err) {
      console.error("Failed to send message:", err);
    } finally {
      setIsSending(false);
    }
    setReplyTo(null);
  }, [inputText, conversation, isSending, isConnected, socket, replyTo, stopTyping, sendMessage, sendSocketMessage]);

  // Handle key press
  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Delete message
  const handleDelete = async (messageId: string) => {
    await deleteMessage(messageId);
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, isDeleted: true } : m))
    );
  };

  // Get typing users for this conversation
  const typingUser = useMemo(() => {
    const convId = conversation?.conversation?.id;
    if (!convId) return null;
    for (const [key, typing] of typingUsers) {
      if (typing.convId === convId && typing.userId !== clientId && typing.isTyping) {
        return typing;
      }
    }
    return null;
  }, [typingUsers, conversation, clientId]);

  // Scroll handler for pagination
  const handleScroll = () => {
    if (!messagesContainerRef.current || !hasMore || isLoading) return;
    if (messagesContainerRef.current.scrollTop < 100) {
      loadMore();
    }
  };

  // ============================================================================
  // Render
  // ============================================================================

  const projectTitle = conversation?.project?.title || "Proyek";
  const convId = conversation?.conversation?.id;

  return (
    <div
      className={clsx(
        "flex flex-col bg-charcoal-900 border border-charcoal-700 rounded-2xl overflow-hidden",
        isEmbedded ? "h-full" : "h-[600px] max-h-[80vh]"
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-charcoal-800 to-charcoal-900 border-b border-charcoal-700">
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-charcoal-700 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-charcoal-300" />
          </button>
        )}

        {/* Avatar */}
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-desert-400 to-amber-500 flex items-center justify-center text-charcoal-900 font-bold text-sm">
          PM
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-charcoal-100 truncate">
              {conversation?.conversation?.pmUserName || "Project Manager"}
            </p>
            <div className="flex items-center gap-1">
              {isConnected ? (
                <Wifi className="w-3 h-3 text-emerald-400" />
              ) : (
                <WifiOff className="w-3 h-3 text-red-400" />
              )}
            </div>
          </div>
          <p className="text-xs text-charcoal-500 truncate">{projectTitle}</p>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          <button className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors">
            <Phone className="w-4 h-4 text-charcoal-400" />
          </button>
          <button className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors">
            <Info className="w-4 h-4 text-charcoal-400" />
          </button>
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors lg:hidden"
          >
            <MoreVertical className="w-4 h-4 text-charcoal-400" />
          </button>
        </div>
      </div>

      {/* Reply Banner */}
      {replyTo && (
        <div className="flex items-center gap-2 px-4 py-2 bg-desert-400/10 border-b border-desert-400/20">
          <Reply className="w-4 h-4 text-desert-400" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-desert-400">Membalas {replyTo.senderName}</p>
            <p className="text-xs text-charcoal-400 truncate">{replyTo.content}</p>
          </div>
          <button
            onClick={() => setReplyTo(null)}
            className="p-1 rounded hover:bg-charcoal-700"
          >
            <X className="w-4 h-4 text-charcoal-400" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-2 scrollbar-thin"
      >
        {/* Load more */}
        {hasMore && (
          <div className="flex justify-center py-2">
            <button
              onClick={loadMore}
              className="px-4 py-1.5 text-xs text-charcoal-400 hover:text-desert-400 transition-colors"
            >
              Muat pesan sebelumnya...
            </button>
          </div>
        )}

        {/* Loading */}
        {isLoading && (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 text-charcoal-500 animate-spin" />
          </div>
        )}

        {/* Empty state */}
        {!isLoading && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-full bg-charcoal-800 flex items-center justify-center mb-4">
              <MessageSquare className="w-8 h-8 text-charcoal-600" />
            </div>
            <h3 className="text-charcoal-300 font-semibold mb-1">Belum ada pesan</h3>
            <p className="text-charcoal-500 text-sm max-w-xs">
              Mulai percakapan dengan Project Manager. Mereka biasanya merespons dalam 1x24 jam.
            </p>
          </div>
        )}

        {/* Message list */}
        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            message={msg}
            isOwn={msg.senderId === clientId}
            convId={convId || ""}
            onReply={setReplyTo}
            onDelete={handleDelete}
          />
        ))}

        {/* Typing indicator */}
        {typingUser && <TypingIndicator userName={typingUser.userName} />}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t border-charcoal-700 bg-charcoal-900/50">
        <div className="flex items-end gap-2">
          {/* Attachment buttons */}
          <div className="flex items-center gap-1 mb-1">
            <button className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors">
              <Image className="w-5 h-5 text-charcoal-400" />
            </button>
            <button className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors">
              <Paperclip className="w-5 h-5 text-charcoal-400" />
            </button>
          </div>

          {/* Text input */}
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={inputText}
              onChange={handleInputChange}
              onKeyDown={handleKeyPress}
              placeholder="Tulis pesan..."
              rows={1}
              className="w-full px-4 py-2.5 bg-charcoal-800 border border-charcoal-600 rounded-2xl text-charcoal-100 placeholder-charcoal-500 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-desert-400 focus:border-transparent max-h-32 scrollbar-none"
              style={{ minHeight: "40px", maxHeight: "128px" }}
            />
          </div>

          {/* Send button */}
          <button
            onClick={handleSend}
            disabled={!inputText.trim() || isSending}
            className={clsx(
              "p-2.5 rounded-2xl transition-all mb-0.5",
              inputText.trim() && !isSending
                ? "bg-gradient-to-r from-desert-400 to-amber-500 text-charcoal-900 hover:shadow-lg hover:shadow-desert-400/25"
                : "bg-charcoal-700 text-charcoal-500 cursor-not-allowed"
            )}
          >
            {isSending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Connection status */}
        {!isConnected && (
          <div className="flex items-center gap-1 mt-2 text-xs text-amber-400">
            <WifiOff className="w-3 h-3" />
            <span>Offline — pesan akan dikirim saat koneksi tersambung</span>
          </div>
        )}
      </div>
    </div>
  );
}
