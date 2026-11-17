/**
 * Conversation Service — WhatsApp-style 2-way chat
 * Backend service untuk CRUD operation chat conversation
 */

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { broadcastToProject, emitClientNotification } from "@/lib/socket";

// ============================================================
// CONVERSATION
// ============================================================

export interface GetConversationResult {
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

/**
 * Get or create conversation for a project
 * Jika client, verify access dulu
 */
export async function getOrCreateConversation(
  clientId: string,
  rabId: string
): Promise<GetConversationResult> {
  // Verify client has access to this project
  const access = await prisma.clientProjectAccess.findUnique({
    where: { clientId_rabId: { clientId, rabId } },
  });

  const isParticipant = !!access;

  // Get or create conversation
  let conversation = await prisma.conversation.findUnique({
    where: { rabId },
  });

  if (!conversation) {
    // Create conversation (should not happen normally but safe fallback)
    const rab = await prisma.rab.findUnique({
      where: { id: rabId },
      include: { createdBy: { select: { id: true, name: true } } },
    });

    conversation = await prisma.conversation.create({
      data: {
        rabId,
        title: rab?.title || "",
        pmUserId: rab?.createdBy?.id,
        pmUserName: rab?.createdBy?.name,
      },
    });
  }

  // Update PM info if not set
  if (!conversation.pmUserId) {
    const rab = await prisma.rab.findUnique({
      where: { id: rabId },
      include: { createdBy: { select: { id: true, name: true } } },
    });

    if (rab?.createdBy) {
      conversation = await prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          pmUserId: rab.createdBy.id,
          pmUserName: rab.createdBy.name,
        },
      });
    }
  }

  const project = await prisma.rab.findUnique({
    where: { id: rabId },
    select: {
      id: true,
      number: true,
      title: true,
      clientName: true,
      status: true,
    },
  });

  return {
    conversation: conversation
      ? {
          id: conversation.id,
          rabId: conversation.rabId,
          title: conversation.title,
          status: conversation.status,
          unreadClientCount: conversation.unreadClientCount,
          unreadPMCount: conversation.unreadPMCount,
          pmUserId: conversation.pmUserId,
          pmUserName: conversation.pmUserName,
          createdAt: conversation.createdAt.toISOString(),
          updatedAt: conversation.updatedAt.toISOString(),
        }
      : null,
    project: project
      ? {
          id: project.id,
          number: project.number,
          title: project.title,
          clientName: project.clientName,
          status: project.status,
        }
      : null,
    isParticipant,
  };
}

/**
 * Get all conversations accessible by a client
 */
export async function getClientConversations(clientId: string) {
  const accesses = await prisma.clientProjectAccess.findMany({
    where: { clientId, status: "ACTIVE" },
    include: {
      rab: {
        select: {
          id: true,
          number: true,
          title: true,
          clientName: true,
          status: true,
        },
      },
    },
  });

  const conversations = await prisma.conversation.findMany({
    where: {
      rabId: { in: accesses.map((a) => a.rabId) },
    },
    orderBy: { updatedAt: "desc" },
  });

  // Get last message for each conversation
  const lastMessages = await Promise.all(
    conversations.map(async (conv) => {
      const lastMsg = await prisma.message.findFirst({
        where: { convId: conv.id, isDeleted: false },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          content: true,
          senderType: true,
          senderName: true,
          createdAt: true,
          messageType: true,
        },
      });
      return { convId: conv.id, lastMessage: lastMsg };
    })
  );

  const lastMsgMap = new Map(lastMessages.map((m) => [m.convId, m.lastMessage]));

  return conversations.map((conv) => {
    const access = accesses.find((a) => a.rabId === conv.rabId);
    const lastMsg = lastMsgMap.get(conv.id);
    const rab = access?.rab;

    return {
      id: conv.id,
      rabId: conv.rabId,
      title: conv.title || rab?.title || "",
      status: conv.status,
      unreadCount: conv.unreadClientCount,
      pmUserName: conv.pmUserName,
      project: rab
        ? {
            id: rab.id,
            number: rab.number,
            title: rab.title,
            status: rab.status,
          }
        : null,
      lastMessage: lastMsg
        ? {
            id: lastMsg.id,
            content:
              lastMsg.messageType === "SYSTEM"
                ? lastMsg.content
                : lastMsg.content.length > 60
                ? lastMsg.content.substring(0, 60) + "..."
                : lastMsg.content,
            senderType: lastMsg.senderType,
            senderName: lastMsg.senderName,
            createdAt: lastMsg.createdAt.toISOString(),
          }
        : null,
      updatedAt: conv.updatedAt.toISOString(),
    };
  });
}

// ============================================================
// MESSAGES
// ============================================================

export interface MessageListResult {
  messages: Array<{
    id: string;
    convId: string;
    senderId: string;
    senderType: string;
    senderName: string;
    senderAvatar: string | null;
    content: string;
    messageType: string;
    attachments: any | null;
    replyToId: string | null;
    isReadClient: boolean;
    isReadPM: boolean;
    readAtClient: string | null;
    readAtPM: string | null;
    isDeleted: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
  total: number;
  hasMore: boolean;
}

/**
 * Get messages for a conversation (paginated)
 */
export async function getMessages(
  clientId: string,
  convId: string,
  options?: { limit?: number; cursor?: string; before?: string }
) {
  const limit = options?.limit || 50;

  // Verify client has access to this conversation's project
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
    include: {
      rab: {
        include: {
          clientAccess: {
            where: { clientId, status: "ACTIVE" },
            select: { id: true },
          },
        },
      },
    },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  const hasAccess =
    conv.rab.clientAccess.length > 0 ||
    conv.pmUserId; // PM has access

  if (!hasAccess) {
    throw ApiError.forbidden("Anda tidak memiliki akses ke percakapan ini");
  }

  // Build query
  const where: any = {
    convId,
    isDeleted: false,
  };

  if (options?.cursor) {
    where.id = { lt: options.cursor };
  }

  const messages = await prisma.message.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    select: {
      id: true,
      convId: true,
      senderId: true,
      senderType: true,
      senderName: true,
      senderAvatar: true,
      content: true,
      messageType: true,
      attachments: true,
      replyToId: true,
      isReadClient: true,
      isReadPM: true,
      readAtClient: true,
      readAtPM: true,
      isDeleted: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const hasMore = messages.length > limit;
  if (hasMore) messages.pop();

  // Mark messages from PM/Admin as read by client
  const unreadPMMessages = messages.filter(
    (m) => m.senderType !== "CLIENT" && !m.isReadClient
  );
  if (unreadPMMessages.length > 0) {
    await prisma.message.updateMany({
      where: {
        id: { in: unreadPMMessages.map((m) => m.id) },
        isReadClient: false,
      },
      data: { isReadClient: true, readAtClient: new Date() },
    });

    await prisma.conversation.update({
      where: { id: convId },
      data: { unreadClientCount: 0 },
    });

    // Broadcast read status
    broadcastToProject(conv.rabId, "messages:read-all", {
      convId,
      readBy: { userId: clientId, userType: "CLIENT" },
    });
  }

  return {
    messages: messages
      .map((m) => ({
        id: m.id,
        convId: m.convId,
        senderId: m.senderId,
        senderType: m.senderType,
        senderName: m.senderName,
        senderAvatar: m.senderAvatar,
        content: m.messageType === "SYSTEM" ? m.content : m.content,
        messageType: m.messageType,
        attachments: m.attachments,
        replyToId: m.replyToId,
        isReadClient: m.isReadClient,
        isReadPM: m.isReadPM,
        readAtClient: m.readAtClient?.toISOString() || null,
        readAtPM: m.readAtPM?.toISOString() || null,
        isDeleted: m.isDeleted,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      }))
      .reverse(), // chronological order for UI
    total: messages.length,
    hasMore,
  };
}

/**
 * Get a single message with reply context
 */
export async function getMessageWithContext(messageId: string, clientId: string) {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: {
      conv: {
        include: {
          rab: {
            include: {
              clientAccess: {
                where: { clientId, status: "ACTIVE" },
                select: { id: true },
              },
            },
          },
        },
      },
      replies: {
        where: { isDeleted: false },
        orderBy: { createdAt: "asc" },
        take: 5,
      },
    },
  });

  if (!message) throw ApiError.notFound("Pesan tidak ditemukan");

  const hasAccess =
    message.conv.rab.clientAccess.length > 0 ||
    message.conv.pmUserId;

  if (!hasAccess) throw ApiError.forbidden("Anda tidak memiliki akses");

  // Get reply-to message if exists
  let replyTo: any = null;
  if (message.replyToId) {
    replyTo = await prisma.message.findUnique({
      where: { id: message.replyToId },
      select: {
        id: true,
        content: true,
        senderName: true,
        senderType: true,
        createdAt: true,
      },
    });
  }

  return {
    message: {
      id: message.id,
      convId: message.convId,
      senderId: message.senderId,
      senderType: message.senderType,
      senderName: message.senderName,
      senderAvatar: message.senderAvatar,
      content: message.content,
      messageType: message.messageType,
      attachments: message.attachments,
      replyToId: message.replyToId,
      replyTo,
      isReadClient: message.isReadClient,
      isReadPM: message.isReadPM,
      createdAt: message.createdAt.toISOString(),
      updatedAt: message.updatedAt.toISOString(),
    },
    replies: message.replies.map((r) => ({
      id: r.id,
      content: r.content,
      senderName: r.senderName,
      senderType: r.senderType,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/**
 * Get unread count for all conversations of a client
 */
export async function getUnreadCount(clientId: string) {
  const accesses = await prisma.clientProjectAccess.findMany({
    where: { clientId, status: "ACTIVE" },
    select: { rabId: true },
  });

  const rabIds = accesses.map((a) => a.rabId);

  const conversations = await prisma.conversation.findMany({
    where: { rabId: { in: rabIds } },
    select: { unreadClientCount: true },
  });

  const total = conversations.reduce((sum, c) => sum + c.unreadClientCount, 0);
  const byProject = conversations.reduce(
    (acc, c) => ({ ...acc, [c.unreadClientCount]: c.unreadClientCount }),
    {} as Record<string, number>
  );

  return { total, byProject };
}

/**
 * Create a new message (REST API fallback — primarily Socket.IO handles this)
 */
export async function createMessage(
  clientId: string,
  convId: string,
  data: {
    content: string;
    messageType?: string;
    attachments?: any[];
    replyToId?: string;
  }
) {
  if (!data.content?.trim()) {
    throw ApiError.badRequest("Isi pesan tidak boleh kosong");
  }

  // Verify access
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
    include: {
      rab: {
        include: {
          clientAccess: {
            where: { clientId, status: "ACTIVE" },
            select: { id: true },
          },
        },
      },
    },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { name: true, avatarUrl: true },
  });

  const message = await prisma.message.create({
    data: {
      convId,
      senderId: clientId,
      senderType: "CLIENT",
      senderName: client?.name || "Client",
      senderAvatar: client?.avatarUrl || null,
      content: data.content.trim(),
      messageType: data.messageType || "TEXT",
      attachments: data.attachments || undefined,
      replyToId: data.replyToId || undefined,
      isReadClient: true,
      isReadPM: false,
    },
  });

  // Update unread count
  await prisma.conversation.update({
    where: { id: convId },
    data: {
      updatedAt: new Date(),
      unreadPMCount: { increment: 1 },
    },
  });

  // Broadcast
  broadcastToProject(conv.rabId, "message:new", {
    message: {
      id: message.id,
      convId: message.convId,
      senderId: message.senderId,
      senderType: message.senderType,
      senderName: message.senderName,
      senderAvatar: message.senderAvatar,
      content: message.content,
      messageType: message.messageType,
      attachments: message.attachments,
      replyToId: message.replyToId,
      isReadClient: message.isReadClient,
      isReadPM: message.isReadPM,
      createdAt: message.createdAt,
    },
  });

  return message;
}

/**
 * Mark all messages as read (REST API)
 */
export async function markAllAsRead(clientId: string, convId: string) {
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
    include: { rab: { select: { id: true } } },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  await prisma.message.updateMany({
    where: { convId, isReadClient: false, senderType: { not: "CLIENT" } },
    data: { isReadClient: true, readAtClient: new Date() },
  });

  await prisma.conversation.update({
    where: { id: convId },
    data: { unreadClientCount: 0 },
  });

  broadcastToProject(conv.rabId, "messages:read-all", {
    convId,
    readBy: { userId: clientId, userType: "CLIENT" },
  });

  return { success: true };
}

/**
 * Delete a message (soft delete)
 */
export async function deleteMessage(clientId: string, messageId: string) {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: {
      conv: { include: { rab: { select: { id: true } } } },
    },
  });

  if (!message) throw ApiError.notFound("Pesan tidak ditemukan");

  // Only sender can delete their own message
  if (message.senderId !== clientId && message.senderType !== "CLIENT") {
    throw ApiError.forbidden("Anda tidak dapat menghapus pesan ini");
  }

  await prisma.message.update({
    where: { id: messageId },
    data: { isDeleted: true, deletedAt: new Date() },
  });

  broadcastToProject(message.conv.rabId, "message:deleted", {
    messageId,
    deletedBy: clientId,
  });

  return { success: true };
}

// ============================================================
// GET CONVERSATIONS FOR ADMIN/PM (Admin Dashboard)
// ============================================================

export async function getAllConversationsForAdmin(options?: {
  limit?: number;
  offset?: number;
  status?: string;
}) {
  const limit = options?.limit || 20;
  const offset = options?.offset || 0;

  const where: any = {};
  if (options?.status) {
    where.status = options.status;
  }

  const [conversations, total] = await Promise.all([
    prisma.conversation.findMany({
      where,
      include: {
        rab: {
          select: {
            id: true,
            number: true,
            title: true,
            clientName: true,
            status: true,
            createdBy: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.conversation.count({ where }),
  ]);

  // Get last message per conversation
  const lastMessages = await Promise.all(
    conversations.map(async (conv) => {
      const msg = await prisma.message.findFirst({
        where: { convId: conv.id, isDeleted: false },
        orderBy: { createdAt: "desc" },
        select: { content: true, senderType: true, senderName: true, createdAt: true },
      });
      return { convId: conv.id, lastMessage: msg };
    })
  );

  const lastMsgMap = new Map(lastMessages.map((m) => [m.convId, m.lastMessage]));

  return {
    conversations: conversations.map((conv) => ({
      id: conv.id,
      rabId: conv.rabId,
      title: conv.title,
      status: conv.status,
      unreadPMCount: conv.unreadPMCount,
      pmUserId: conv.pmUserId,
      pmUserName: conv.pmUserName,
      project: conv.rab
        ? {
            id: conv.rab.id,
            number: conv.rab.number,
            title: conv.rab.title,
            clientName: conv.rab.clientName,
            status: conv.rab.status,
            createdBy: conv.rab.createdBy,
          }
        : null,
      lastMessage: lastMsgMap.get(conv.id)
        ? {
            content: lastMsgMap.get(conv.id)!.content.substring(0, 80),
            senderType: lastMsgMap.get(conv.id)!.senderType,
            senderName: lastMsgMap.get(conv.id)!.senderName,
            createdAt: lastMsgMap.get(conv.id)!.createdAt.toISOString(),
          }
        : null,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    })),
    total,
    hasMore: offset + conversations.length < total,
  };
}

/**
 * Ambil detail satu conversation untuk sisi admin/PM.
 *
 * PENTING — jangan pakai `getOrCreateConversation()` di sini: fungsi itu
 *expects `(clientId, rabId)` dan memvalidasi `ClientProjectAccess`. Admin
 * tidak punya akses klien, jadi pemanggilannya selalu gagal atau, worse,
 * membuat conversation baru untuk RAB yang tidak diminta.
 *
 * Parameter `convId` di route admin adalah ID conversation (bukan RAB id),
 * jadi lookup dilakukan berdasarkan `id`.
 */
export async function getConversationForAdmin(convId: string) {
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
    include: {
      rab: {
        select: {
          id: true,
          number: true,
          title: true,
          clientName: true,
          status: true,
          createdBy: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  const lastMessage = await prisma.message.findFirst({
    where: { convId: conv.id, isDeleted: false },
    orderBy: { createdAt: "desc" },
    select: { content: true, senderType: true, senderName: true, createdAt: true },
  });

  return {
    conversation: {
      id: conv.id,
      rabId: conv.rabId,
      title: conv.title,
      status: conv.status,
      unreadClientCount: conv.unreadClientCount,
      unreadPMCount: conv.unreadPMCount,
      pmUserId: conv.pmUserId,
      pmUserName: conv.pmUserName,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    },
    project: conv.rab
      ? {
          id: conv.rab.id,
          number: conv.rab.number,
          title: conv.rab.title,
          clientName: conv.rab.clientName,
          status: conv.rab.status,
          createdBy: conv.rab.createdBy,
        }
      : null,
    lastMessage: lastMessage
      ? {
          content: lastMessage.content.substring(0, 120),
          senderType: lastMessage.senderType,
          senderName: lastMessage.senderName,
          createdAt: lastMessage.createdAt.toISOString(),
        }
      : null,
  };
}

/**
 * Get messages for admin/PM side
 */
export async function getMessagesForAdmin(
  convId: string,
  options?: { limit?: number; cursor?: string }
) {
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  const limit = options?.limit || 50;

  const where: any = { convId, isDeleted: false };
  if (options?.cursor) {
    where.id = { lt: options.cursor };
  }

  const messages = await prisma.message.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    select: {
      id: true,
      convId: true,
      senderId: true,
      senderType: true,
      senderName: true,
      senderAvatar: true,
      content: true,
      messageType: true,
      attachments: true,
      replyToId: true,
      isReadClient: true,
      isReadPM: true,
      readAtClient: true,
      readAtPM: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const hasMore = messages.length > limit;
  if (hasMore) messages.pop();

  // Mark as read by PM
  const unreadClientMessages = messages.filter(
    (m) => m.senderType === "CLIENT" && !m.isReadPM
  );
  if (unreadClientMessages.length > 0) {
    await prisma.message.updateMany({
      where: {
        id: { in: unreadClientMessages.map((m) => m.id) },
        isReadPM: false,
      },
      data: { isReadPM: true, readAtPM: new Date() },
    });
    await prisma.conversation.update({
      where: { id: convId },
      data: { unreadPMCount: 0 },
    });
    broadcastToProject(conv.rabId, "messages:read-all", {
      convId,
      readBy: { userId: "admin", userType: "ADMIN" },
    });
  }

  return {
    messages: messages
      .map((m) => ({
        id: m.id,
        convId: m.convId,
        senderId: m.senderId,
        senderType: m.senderType,
        senderName: m.senderName,
        senderAvatar: m.senderAvatar,
        content: m.content,
        messageType: m.messageType,
        attachments: m.attachments,
        replyToId: m.replyToId,
        isReadClient: m.isReadClient,
        isReadPM: m.isReadPM,
        readAtClient: m.readAtClient?.toISOString() || null,
        readAtPM: m.readAtPM?.toISOString() || null,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      }))
      .reverse(),
    hasMore,
  };
}

/**
 * Send message from admin/PM
 */
export async function createMessageFromAdmin(
  userId: string,
  userName: string,
  convId: string,
  data: {
    content: string;
    messageType?: string;
    attachments?: any[];
    replyToId?: string;
  }
) {
  if (!data.content?.trim()) {
    throw ApiError.badRequest("Isi pesan tidak boleh kosong");
  }

  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
  });

  if (!conv) throw ApiError.notFound("Conversation tidak ditemukan");

  const message = await prisma.message.create({
    data: {
      convId,
      senderId: userId,
      senderType: "PROJECT_MANAGER",
      senderName: userName,
      content: data.content.trim(),
      messageType: data.messageType || "TEXT",
      attachments: data.attachments || undefined,
      replyToId: data.replyToId || undefined,
      isReadClient: false,
      isReadPM: true,
      readAtPM: new Date(),
    },
  });

  await prisma.conversation.update({
    where: { id: convId },
    data: {
      updatedAt: new Date(),
      unreadClientCount: { increment: 1 },
    },
  });

  broadcastToProject(conv.rabId, "message:new", {
    message: {
      id: message.id,
      convId: message.convId,
      senderId: message.senderId,
      senderType: message.senderType,
      senderName: message.senderName,
      senderAvatar: message.senderAvatar,
      content: message.content,
      messageType: message.messageType,
      attachments: message.attachments,
      replyToId: message.replyToId,
      isReadClient: false,
      isReadPM: true,
      createdAt: message.createdAt,
    },
  });

  // Also create notification for client
  const access = await prisma.clientProjectAccess.findMany({
    where: { rabId: conv.rabId, status: "ACTIVE" },
    select: { clientId: true, client: { select: { notifyMessages: true } } },
  });

  for (const a of access) {
    if (a.client.notifyMessages) {
      const notification = await prisma.clientNotification.create({
        data: {
          clientId: a.clientId,
          type: "MESSAGE",
          title: `Pesan dari ${userName}`,
          message: data.content.substring(0, 100),
          link: `/client/project/${conv.rabId}?tab=chat`,
          rabId: conv.rabId,
        },
      });

      // Notifikasi realtime ke klien yang sedang online di portal.
      // Tanpa ini, lonceng notifikasi hanya ter-update setelah reload halaman.
      emitClientNotification(a.clientId, {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        link: notification.link,
        rabId: notification.rabId,
        createdAt: notification.createdAt,
      });
    }
  }

  return message;
}
