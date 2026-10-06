/**
 * Conversation API Client
 * Frontend API client untuk WhatsApp-style 2-way chat
 */

import { authFetch } from "./clientPortal";

// Types
export interface Conversation {
  id: string;
  rabId: string;
  title: string;
  status: string;
  unreadCount: number;
  pmUserName: string | null;
  project?: {
    id: string;
    number: string;
    title: string;
    status: string;
  } | null;
  lastMessage?: {
    id: string;
    content: string;
    senderType: string;
    senderName: string;
    createdAt: string;
  } | null;
  updatedAt: string;
}

export interface Message {
  id: string;
  convId: string;
  senderId: string;
  senderType: "CLIENT" | "PROJECT_MANAGER" | "ADMIN" | "SYSTEM";
  senderName: string;
  senderAvatar: string | null;
  content: string;
  messageType: "TEXT" | "IMAGE" | "FILE" | "SYSTEM";
  attachments: MessageAttachment[] | null;
  replyToId: string | null;
  replyTo?: Message | null;
  isReadClient: boolean;
  isReadPM: boolean;
  readAtClient: string | null;
  readAtPM: string | null;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MessageAttachment {
  url: string;
  filename: string;
  size: number;
  mimeType: string;
  thumbnailUrl?: string;
}

export interface ConversationWithProject {
  conversation: {
    id: string;
    rabId: string;
    title: string;
    status: string;
    unreadClientCount: number;
    unreadPMCount: number;
    pmUserId: string | null;
    pmUserName: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  project: {
    id: string;
    number: string;
    title: string;
    clientName: string | null;
    status: string;
  } | null;
  isParticipant: boolean;
}

// ============================================================
// API FUNCTIONS
// ============================================================

/**
 * Get all conversations for the logged-in client
 */
export async function getConversations(): Promise<Conversation[]> {
  try {
    const res = await authFetch<{ success: boolean; data: Conversation[] }>(
      "/client/conversations"
    );
    return res.success ? res.data : [];
  } catch {
    return [];
  }
}

/**
 * Get or create conversation for a specific project
 */
export async function getOrCreateConversation(
  rabId: string
): Promise<ConversationWithProject | null> {
  try {
    const res = await authFetch<{
      success: boolean;
      data: ConversationWithProject;
    }>(`/client/projects/${rabId}/conversation`);
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

/**
 * Get messages in a conversation
 */
export async function getMessages(
  convId: string,
  options?: { limit?: number; cursor?: string }
): Promise<{ messages: Message[]; total: number; hasMore: boolean }> {
  try {
    const params = new URLSearchParams();
    if (options?.limit) params.set("limit", String(options.limit));
    if (options?.cursor) params.set("cursor", options.cursor);

    const res = await authFetch<{
      success: boolean;
      data: { messages: Message[]; total: number; hasMore: boolean };
    }>(`/client/conversations/${convId}/messages?${params}`);
    return res.success
      ? res.data
      : { messages: [], total: 0, hasMore: false };
  } catch {
    return { messages: [], total: 0, hasMore: false };
  }
}

/**
 * Send a message (REST fallback)
 */
export async function sendMessage(
  convId: string,
  data: {
    content: string;
    messageType?: string;
    attachments?: MessageAttachment[];
    replyToId?: string;
  }
): Promise<Message | null> {
  try {
    const res = await authFetch<{ success: boolean; data: Message }>(
      `/client/conversations/${convId}/messages`,
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

/**
 * Mark all messages as read
 */
export async function markAllAsRead(convId: string): Promise<boolean> {
  try {
    const res = await authFetch<{ success: boolean }>(
      `/client/conversations/${convId}/read`,
      { method: "PATCH" }
    );
    return res.success;
  } catch {
    return false;
  }
}

/**
 * Delete a message (soft delete)
 */
export async function deleteMessage(messageId: string): Promise<boolean> {
  try {
    const res = await authFetch<{ success: boolean }>(
      `/client/messages/${messageId}`,
      { method: "DELETE" }
    );
    return res.success;
  } catch {
    return false;
  }
}

/**
 * Get unread count
 */
export async function getUnreadCount(): Promise<{ total: number; byProject: Record<string, number> }> {
  try {
    const res = await authFetch<{
      success: boolean;
      data: { total: number; byProject: Record<string, number> };
    }>("/client/conversations/unread/count");
    return res.success ? res.data : { total: 0, byProject: {} };
  } catch {
    return { total: 0, byProject: {} };
  }
}

// ============================================================
// HELPERS
// ============================================================

export function formatMessageTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } else if (diffDays === 1) {
    return "Kemarin " + date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  } else if (diffDays < 7) {
    return date.toLocaleDateString("id-ID", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  } else {
    return date.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
}

export function getSenderInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();
}

export function isClientMessage(msg: Message): boolean {
  return msg.senderType === "CLIENT";
}

export function isOwnMessage(msg: Message, clientId?: string): boolean {
  return msg.senderId === clientId;
}
