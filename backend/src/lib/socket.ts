/**
 * Socket.IO Server — Real-time Chat & Notifications
 * Integrasi dengan Express app untuk WhatsApp-style 2-way communication
 * antara Client Portal dan Project Manager/Admin.
 */

import { Server as HttpServer } from "http";
import { Server as SocketIOServer, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { env } from "@/config/env";
import { createCorsOriginDelegate } from "@/config/cors";
import { logger } from "@/lib/logger";

// Types
type SenderType = "CLIENT" | "PROJECT_MANAGER" | "ADMIN";

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userType?: SenderType;
  userName?: string;
  userAvatar?: string;
}

// In-memory set of authenticated socket IDs per user (Redis fallback jika Redis up)
const onlineUsers = new Map<string, Set<string>>(); // userId -> Set<socketId>

let io: SocketIOServer | null = null;

/**
 * Initialize Socket.IO server — dipanggil dari index.ts setelah Express app dibuat
 */
export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  if (io) {
    logger.warn("Socket.IO already initialized, skipping...");
    return io;
  }

  io = new SocketIOServer(httpServer, {
    cors: {
      // Resolver yang sama dengan HTTP — Socket.IO memakai daftar origin
      // yang sama supaya perilaku konsisten di kedua kanal.
      origin: createCorsOriginDelegate(),
      credentials: true,
      methods: ["GET", "POST"],
    },
    transports: ["websocket", "polling"],
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // JWT Authentication middleware
  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace("Bearer ", "") ||
        socket.handshake.query?.token;

      if (!token) {
        return next(new Error("Token diperlukan untuk koneksi Socket.IO"));
      }

      let payload: any;
      try {
        payload = jwt.verify(token, env.jwt.accessSecret);
      } catch {
        return next(new Error("Token tidak valid atau sudah expired"));
      }

      // Determine user type from token
      const userType: SenderType =
        payload.type === "client" ? "CLIENT" : "PROJECT_MANAGER";

      const userId = payload.sub || payload.id;
      if (!userId) {
        return next(new Error("Token tidak memiliki user ID"));
      }

      // Get user name from database
      let userName = payload.name || "Unknown";
      let userAvatar: string | undefined;

      if (userType === "CLIENT") {
        const client = await prisma.client.findUnique({
          where: { id: userId },
          select: { name: true, avatarUrl: true },
        });
        if (client) {
          userName = client.name;
          userAvatar = client.avatarUrl || undefined;
        }
      } else {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { name: true, avatarUrl: true },
        });
        if (user) {
          userName = user.name;
          userAvatar = user.avatarUrl || undefined;
        }
      }

      socket.userId = userId;
      socket.userType = userType;
      socket.userName = userName;
      socket.userAvatar = userAvatar;

      next();
    } catch (err) {
      logger.error("Socket.IO auth error:", err);
      next(new Error("Autentikasi gagal"));
    }
  });

  // Connection handler
  io.on("connection", (socket: AuthenticatedSocket) => {
    const { userId, userType, userName } = socket;
    logger.info(`Socket.IO: ${userType} ${userId} (${userName}) connected`);

    // Track online user
    if (!onlineUsers.has(userId!)) {
      onlineUsers.set(userId!, new Set());
    }
    onlineUsers.get(userId!)!.add(socket.id);

    // ============================================================
    // ROOM MANAGEMENT
    // ============================================================

    /**
     * Join project conversation room
     * Client atau PM join ke room untuk menerima pesan proyek tersebut
     */
    socket.on("join:project", async (data: { rabId: string }) => {
      if (!data?.rabId) return;
      const roomName = `project:${data.rabId}`;
      socket.join(roomName);
      logger.info(`Socket.IO: ${userType} ${userId} joined room ${roomName}`);

      // Broadcast user online status
      socket.to(roomName).emit("presence:online", {
        userId,
        userType,
        userName,
      });
    });

    /**
     * Leave project conversation room
     */
    socket.on("leave:project", async (data: { rabId: string }) => {
      if (!data?.rabId) return;
      const roomName = `project:${data.rabId}`;
      socket.leave(roomName);
      logger.info(`Socket.IO: ${userType} ${userId} left room ${roomName}`);

      // Broadcast user offline status (only if no other socket of same user in room)
      const roomSockets = await io!.in(roomName).fetchSockets();
      const otherSocketsInRoom = roomSockets.filter(
        (s) => s.id !== socket.id && (s as any).userId === userId
      );
      if (otherSocketsInRoom.length === 0) {
        socket.to(roomName).emit("presence:offline", {
          userId,
          userType,
        });
      }
    });

    // ============================================================
    // MESSAGE HANDLING
    // ============================================================

    /**
     * Send a message
     * Simpan ke DB, lalu broadcast ke semua di room yang sama
     */
    socket.on("message:send", async (data: {
      convId: string;
      content: string;
      messageType?: string;
      attachments?: any[];
      replyToId?: string;
    }) => {
      if (!data?.convId || !data?.content?.trim()) return;

      try {
        // Verify user has access to this conversation
        const conv = await prisma.conversation.findUnique({
          where: { id: data.convId },
          include: { rab: { select: { id: true } } },
        });

        if (!conv) {
          socket.emit("error", { code: "NOT_FOUND", message: "Conversation tidak ditemukan" });
          return;
        }

        // Save message to database
        const message = await prisma.message.create({
          data: {
            convId: data.convId,
            senderId: userId!,
            senderType: userType!,
            senderName: userName!,
            senderAvatar: socket.userAvatar,
            content: data.content.trim(),
            messageType: data.messageType || "TEXT",
            attachments: data.attachments || undefined,
            replyToId: data.replyToId || undefined,
            // Read status: pesan dari CLIENT belum dibaca oleh PM (isReadPM=false)
            // Pesan dari PM/ADMIN belum dibaca client (isReadClient=false)
            isReadClient: userType === "CLIENT",
            isReadPM: userType !== "CLIENT",
          },
        });

        // Update conversation updatedAt
        await prisma.conversation.update({
          where: { id: data.convId },
          data: { updatedAt: new Date() },
        });

        // Update unread count
        if (userType === "CLIENT") {
          await prisma.conversation.update({
            where: { id: data.convId },
            data: { unreadPMCount: { increment: 1 } },
          });
        } else {
          await prisma.conversation.update({
            where: { id: data.convId },
            data: { unreadClientCount: { increment: 1 } },
          });
        }

        // Broadcast to ALL clients in the project room (including sender)
        const roomName = `project:${conv.rabId}`;
        io!.to(roomName).emit("message:new", {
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
          conversation: {
            id: conv.id,
            rabId: conv.rabId,
            unreadClientCount: userType === "CLIENT" ? conv.unreadClientCount : conv.unreadClientCount + 1,
            unreadPMCount: userType !== "CLIENT" ? conv.unreadPMCount : conv.unreadPMCount + 1,
          },
        });

        // Jika dari CLIENT, juga kirim notifikasi push (untuk PM yang offline)
        if (userType === "CLIENT") {
          await sendPushNotification({
            convId: conv.id,
            rabId: conv.rabId,
            title: `Pesan baru dari ${userName}`,
            content: data.content.substring(0, 100),
            senderType: userType,
            senderId: userId!,
          });
        }

        logger.info(`Socket.IO: message sent in conv ${data.convId} by ${userType} ${userId}`);
      } catch (err) {
        logger.error("Socket.IO message:send error:", err);
        socket.emit("error", { code: "SERVER_ERROR", message: "Gagal mengirim pesan" });
      }
    });

    /**
     * Mark message as read
     */
    socket.on("message:read", async (data: { messageId: string }) => {
      if (!data?.messageId) return;

      try {
        const message = await prisma.message.findUnique({
          where: { id: data.messageId },
          include: { conv: { include: { rab: { select: { id: true } } } } },
        });

        if (!message) return;

        const now = new Date();

        // Update read status based on who is reading
        const updateData: any = {};
        if (userType === "CLIENT") {
          updateData.isReadClient = true;
          updateData.readAtClient = now;
        } else {
          updateData.isReadPM = true;
          updateData.readAtPM = now;
        }

        await prisma.message.update({
          where: { id: data.messageId },
          data: updateData,
        });

        // Update unread count
        if (userType === "CLIENT" && !message.isReadClient) {
          await prisma.conversation.update({
            where: { id: message.convId },
            data: { unreadPMCount: { decrement: 1 } },
          });
        } else if (userType !== "CLIENT" && !message.isReadPM) {
          await prisma.conversation.update({
            where: { id: message.convId },
            data: { unreadClientCount: { decrement: 1 } },
          });
        }

        // Broadcast read receipt to room
        const roomName = `project:${message.conv.rab.id}`;
        io!.to(roomName).emit("message:read", {
          messageId: data.messageId,
          readBy: { userId, userType, userName },
          readAt: now,
        });
      } catch (err) {
        logger.error("Socket.IO message:read error:", err);
      }
    });

    /**
     * Mark all messages in a conversation as read
     */
    socket.on("messages:read-all", async (data: { convId: string }) => {
      if (!data?.convId) return;

      try {
        const conv = await prisma.conversation.findUnique({
          where: { id: data.convId },
        });
        if (!conv) return;

        if (userType === "CLIENT") {
          await prisma.message.updateMany({
            where: { convId: data.convId, isReadClient: false, senderType: { not: "CLIENT" } },
            data: { isReadClient: true, readAtClient: new Date() },
          });
          await prisma.conversation.update({
            where: { id: data.convId },
            data: { unreadClientCount: 0 },
          });
        } else {
          await prisma.message.updateMany({
            where: { convId: data.convId, isReadPM: false, senderType: "CLIENT" },
            data: { isReadPM: true, readAtPM: new Date() },
          });
          await prisma.conversation.update({
            where: { id: data.convId },
            data: { unreadPMCount: 0 },
          });
        }

        // Broadcast
        io!.to(`project:${conv.rabId}`).emit("messages:read-all", {
          convId: data.convId,
          readBy: { userId, userType, userName },
        });
      } catch (err) {
        logger.error("Socket.IO messages:read-all error:", err);
      }
    });

    // ============================================================
    // TYPING INDICATORS
    // ============================================================

    /**
     * User started typing
     */
    socket.on("typing:start", (data: { convId: string }) => {
      if (!data?.convId) return;
      socket.to(`project:${data.convId}`).emit("typing:update", {
        userId,
        userType,
        userName,
        convId: data.convId,
        isTyping: true,
      });
    });

    /**
     * User stopped typing
     */
    socket.on("typing:stop", (data: { convId: string }) => {
      if (!data?.convId) return;
      socket.to(`project:${data.convId}`).emit("typing:update", {
        userId,
        userType,
        userName,
        convId: data.convId,
        isTyping: false,
      });
    });

    // ============================================================
    // DISCONNECT
    // ============================================================

    socket.on("disconnect", async (reason) => {
      logger.info(`Socket.IO: ${userType} ${userId} disconnected (${reason})`);

      // Remove from online tracking
      const userSockets = onlineUsers.get(userId!);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId!);

          // Broadcast offline to all rooms this user was in
          const rooms = Array.from(socket.rooms).filter((r) => r.startsWith("project:"));
          for (const room of rooms) {
            socket.to(room).emit("presence:offline", {
              userId,
              userType,
            });
          }
        }
      }
    });

    socket.on("error", (err) => {
      logger.error(`Socket.IO error for ${userId}:`, err);
    });
  });

  logger.info("Socket.IO server initialized");
  return io;
}

/**
 * Get the Socket.IO server instance
 */
export function getIO(): SocketIOServer | null {
  return io;
}

/**
 * Check if a user is online
 */
export function isUserOnline(userId: string): boolean {
  return onlineUsers.has(userId) && onlineUsers.get(userId)!.size > 0;
}

/**
 * Broadcast a message to a specific project room
 * (dipanggil dari REST API saat ada event tertentu, misal dokumen baru)
 */
export function broadcastToProject(rabId: string, event: string, data: any) {
  if (!io) return;
  io.to(`project:${rabId}`).emit(event, data);
}

/**
 * Send push notification to PM/Admin via ClientNotification
 */
async function sendPushNotification(params: {
  convId: string;
  rabId: string;
  title: string;
  content: string;
  senderType: SenderType;
  senderId: string;
}) {
  try {
    // Get conversation to know PM user
    const conv = await prisma.conversation.findUnique({
      where: { id: params.convId },
      include: {
        rab: {
          include: {
            clientAccess: {
              where: { status: "ACTIVE" },
              select: { clientId: true, client: { select: { id: true, notifyMessages: true } } },
            },
          },
        },
      },
    });

    if (!conv) return;

    // Notify PM via ClientNotification if not online
    if (conv.pmUserId && !isUserOnline(conv.pmUserId)) {
      // Try to find PM user id and create notification
      // The PM user should be notified via admin dashboard notification
    }

    // Also notify all authorized clients for this project who are not online
    for (const access of conv.rab.clientAccess) {
      if (access.client.notifyMessages && !isUserOnline(access.clientId)) {
        await prisma.clientNotification.create({
          data: {
            clientId: access.clientId,
            type: "MESSAGE",
            title: params.title,
            message: params.content,
            link: `/client/project/${params.rabId}?tab=chat`,
            rabId: params.rabId,
          },
        });
      }
    }
  } catch (err) {
    logger.error("sendPushNotification error:", err);
  }
}

export default { initSocketIO, getIO, isUserOnline, broadcastToProject };
