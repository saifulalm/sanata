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
import { GROWTH_ENGINE_ROOM, GROWTH_ENGINE_PROGRESS_EVENT } from "@/services/socialRadar/constants";
import { MARKETING_CHAT_ROOM } from "@/services/marketingChat/constants";

// Types
type SenderType = "CLIENT" | "PROJECT_MANAGER" | "ADMIN" | "USER";

/**
 * Petakan payload JWT menjadi tipe pengguna socket.
 *
 * Token klien selalu membawa `type: "client"` (lihat
 * `issueClientTokens` di `clientPortal.service.ts`), sedangkan token admin
 * membawa `role`. Role `USER` dipetakan ke tipe `USER` — tipe ini TIDAK
 * diberi akses ke room proyek, sehingga kanal realtime tidak lebih longgar
 * daripada jalur REST (`requireRole("ADMIN", "EDITOR")`).
 */
function resolveSenderType(payload: {
  type?: string;
  role?: string;
}): SenderType {
  if (payload.type === "client" || payload.role === "CLIENT") return "CLIENT";
  switch (payload.role) {
    case "ADMIN":
      return "ADMIN";
    case "EDITOR":
      return "PROJECT_MANAGER";
    default:
      return "USER";
  }
}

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

      // Tentukan tipe pengguna dari token.
      //
      // Sebelumnya kode ini hanya memeriksa `payload.type === "client"`, dan
      // semua token lainnya dianggap `PROJECT_MANAGER`. Akibatnya user dengan
      // role `USER` (staff tanpa akses panel admin) lolos ke room proyek
      // mana pun lewat kanal realtime — lebih longgar dari jalur REST yang
      // memakai `requireRole("ADMIN", "EDITOR")`.
      //
      // Pemetaan sekarang mengikuti role nyata:
      // - `CLIENT`  → portal klien (client token selalu punya `type: "client"`)
      // - `ADMIN`   → admin penuh
      // - `EDITOR`  → Setara PM untuk akses room proyek
      // - `USER`    → staff tanpa akses proyek (tak boleh masuk room)
      const userType: SenderType = resolveSenderType(payload);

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

/**
 * Room percakapan marketing hanya boleh dimasuki ADMIN dan EDITOR.
 *
 * Jalur REST-nya memakai `requireRole("ADMIN", "EDITOR")`, jadi kanal realtime
 * tidak boleh lebih longgar. Tanpa penjagaan ini, token portal klien bisa
 * bergabung dan membaca seluruh percakapan prospek marketing — nama, nomor,
 * dan isi pesan.
 */
function canJoinMarketingChat(userType: SenderType | undefined): boolean {
  return userType === "ADMIN" || userType === "PROJECT_MANAGER";
}

/**
 * Cek apakah pengguna berhak mengakses room proyek.
 *
 * - CLIENT: wajib punya `ClientProjectAccess` berstatus ACTIVE. Tanpa cek
 *   ini, klien bisa masuk room proyek mana saja hanya dengan mengetahui
 *   `rabId` (misalnya lewat URL atau tebakan).
 * - PROJECT_MANAGER / ADMIN: bebas — jalur REST mereka sudah dilindungi
 *   `requireAuth` + `requireRole`.
 */
async function assertProjectAccess(
  userId: string,
  userType: SenderType | undefined,
  rabId: string
): Promise<boolean> {
  // Tipe `undefined` secara praktis tidak terjadi (middleware auth selalu
  // mengisinya), tapi bila terjadi perlakukan sebagai pihak yang belum
  // terotorisasi — jangan beri akses.
  if (userType !== "CLIENT") {
    if (userType === "PROJECT_MANAGER" || userType === "ADMIN") return true;
    return false;
  }

  const access = await prisma.clientProjectAccess.findUnique({
    where: { clientId_rabId: { clientId: userId, rabId } },
    select: { status: true, expiresAt: true },
  });

  if (access?.status !== "ACTIVE") return false;

  // Akses yang sudah kedaluwarsa tidak boleh dipakai. Tanpa cek ini,
  // kanal realtime lebih longgar dari jalur REST: `getClientProjects`
  // memfilter `expiresAt: null OR expiresAt > now`, sementara socket hanya
  // melihat `status === "ACTIVE"`. Klien dengan akses kedaluwarsa masih
  // bisa join room, kirim pesan, dan menerima broadcast.
  if (access.expiresAt && access.expiresAt.getTime() <= Date.now()) {
    return false;
  }

  return true;
}

/**
 * Ambil `rabId` dari sebuah percakapan.
 *
 * Room proyek memakai `project:<rabId>`, bukan `project:<convId>`. Karena
 * itu broadcast typing indicator harus memakai `rabId` — kalau memakai
 * `convId`, room tujuan tidak pernah ada dan indikator tidak pernah sampai.
 */
async function resolveRabIdFromConversation(convId: string): Promise<string | null> {
  const conv = await prisma.conversation.findUnique({
    where: { id: convId },
    select: { rabId: true },
  });
  return conv?.rabId ?? null;
}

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

      // Klien hanya boleh masuk room proyek yang memang di-access-nya.
      // Tanpa guard ini, siapa pun yang mengetahui `rabId` bisa ikut
      // menyimak (dan mengirim pesan ke) percakapan proyek tersebut.
      const allowed = await assertProjectAccess(userId!, userType, data.rabId);
      if (!allowed) {
        logger.warn(
          `Socket.IO: ${userType} ${userId} ditolak join room project:${data.rabId} (tanpa akses)`
        );
        socket.emit("error", {
          code: "FORBIDDEN",
          message: "Akses ditolak. Anda tidak memiliki akses ke proyek ini.",
        });
        return;
      }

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

        // Klien hanya boleh mengirim pesan ke percakapan proyek yang
        // di-access-nya. Conversation yang ada saja tidak cukup — tanpa cek
        // ini, `convId` yang bocor cukup untuk menyuntik pesan ke
        // percakapan orang lain.
        const allowed = await assertProjectAccess(userId!, userType, conv.rabId);
        if (!allowed) {
          logger.warn(
            `Socket.IO: ${userType} ${userId} ditolak kirim pesan ke conv ${data.convId} (tanpa akses)`
          );
          socket.emit("error", {
            code: "FORBIDDEN",
            message: "Akses ditolak. Anda tidak memiliki akses ke percakapan ini.",
          });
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

        // Update unread count.
        //
        // Nilai counter dibaca SETELAH increment supaya payload broadcast
        // tidak lagi off-by-one (sebelumnya broadcast memakai nilai lama
        // yang dibaca sebelum increment).
        const counterField =
          userType === "CLIENT" ? "unreadPMCount" : "unreadClientCount";
        //
        // `update` mengembalikan baris SETELAH perubahan, jadi tidak perlu
        // query kedua (`findUnique`) untuk membaca counter terbaru. Dua query
        // sebelumnya menambah beban DB per pesan dan membuka celah skew
        // counter saat pengiriman paralel.
        const updatedConv = await prisma.conversation.update({
          where: { id: data.convId },
          data: { [counterField]: { increment: 1 } },
          select: {
            id: true,
            rabId: true,
            unreadClientCount: true,
            unreadPMCount: true,
          },
        });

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
            id: updatedConv?.id ?? conv.id,
            rabId: updatedConv?.rabId ?? conv.rabId,
            unreadClientCount: updatedConv?.unreadClientCount ?? 0,
            unreadPMCount: updatedConv?.unreadPMCount ?? 0,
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
        } else {
          // PM/Admin yang mengirim lewat SOCKET harus membuat notifikasi
          // klien yang sama seperti jalur REST (`sendAdminMessage`).
          // Tanpa ini, jalur socket dan REST tidak konsisten: klien yang
          // pesananya dikirim via socket tidak punya baris notifikasi dan
          // loncengnya tidak pernah naik.
          await notifyClientsOfNewMessage({
            rabId: conv.rabId,
            senderName: userName!,
            content: data.content.substring(0, 100),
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

        // Guard akses: klien hanya boleh menandai pesan di percakapan
        // proyek yang memang di-access-nya. Tanpa cek ini, klien yang
        // mengetahui `messageId` milik orang lain bisa:
        // - menandai pesan itu dibaca,
        // - menurunkan counter unread percakapan yang bukan miliknya,
        // - memicu broadcast `message:read` ke room proyek asing.
        const allowed = await assertProjectAccess(
          userId!,
          userType,
          message.conv.rab.id
        );
        if (!allowed) {
          logger.warn(
            `Socket.IO: ${userType} ${userId} ditolak message:read untuk percakapan ${message.convId} (tanpa akses)`
          );
          socket.emit("error", {
            code: "FORBIDDEN",
            message: "Akses ditolak. Anda tidak memiliki akses ke percakapan ini.",
          });
          return;
        }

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

        // Update unread count.
        //
        // Counter yang diturunkan adalah counter milik pihak yang SEDANG
        // membaca. Klien yang membaca pesan PM menurunkan `unreadClientCount`
        // (pesan untuk klien); PM yang membaca pesan klien menurunkan
        // `unreadPMCount` (pesan untuk PM).
        if (userType === "CLIENT" && !message.isReadClient) {
          await prisma.conversation.update({
            where: { id: message.convId },
            data: { unreadClientCount: { decrement: 1 } },
          });
        } else if (userType !== "CLIENT" && !message.isReadPM) {
          await prisma.conversation.update({
            where: { id: message.convId },
            data: { unreadPMCount: { decrement: 1 } },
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

        // Guard akses: sama seperti `message:read` — klien hanya boleh
        // menandai pesan dibaca pada percakapan proyek yang di-access-nya.
        const allowed = await assertProjectAccess(userId!, userType, conv.rabId);
        if (!allowed) {
          logger.warn(
            `Socket.IO: ${userType} ${userId} ditolak messages:read-all untuk percakapan ${data.convId} (tanpa akses)`
          );
          socket.emit("error", {
            code: "FORBIDDEN",
            message: "Akses ditolak. Anda tidak memiliki akses ke percakapan ini.",
          });
          return;
        }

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
     *
     * Broadcast dikirim ke `project:<rabId>` — room proyek memakai rabId,
     * bukan convId. Kalau memakai convId, room tujuan tidak pernah ada dan
     * indikator "s sedang mengetik" tidak pernah sampai ke lawan bicara.
     */
    socket.on("typing:start", async (data: { convId: string }) => {
      if (!data?.convId) return;
      const rabId = await resolveRabIdFromConversation(data.convId);
      if (!rabId) return;

      // Guard akses: tanpa cek ini, klien yang mengetahui `convId` milik
      // orang lain bisa menyuntik indikator "s sedang mengetik" ke room
      // proyek yang bukan haknya — event itu sampai ke PM/admin di sana.
      const allowed = await assertProjectAccess(userId!, userType, rabId);
      if (!allowed) {
        logger.warn(
          `Socket.IO: ${userType} ${userId} ditolak typing:start untuk percakapan ${data.convId} (tanpa akses)`
        );
        socket.emit("error", {
          code: "FORBIDDEN",
          message: "Akses ditolak. Anda tidak memiliki akses ke percakapan ini.",
        });
        return;
      }

      socket.to(`project:${rabId}`).emit("typing:update", {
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
    socket.on("typing:stop", async (data: { convId: string }) => {
      if (!data?.convId) return;
      const rabId = await resolveRabIdFromConversation(data.convId);
      if (!rabId) return;

      // Guard akses: sama seperti `typing:start`.
      const allowed = await assertProjectAccess(userId!, userType, rabId);
      if (!allowed) {
        logger.warn(
          `Socket.IO: ${userType} ${userId} ditolak typing:stop untuk percakapan ${data.convId} (tanpa akses)`
        );
        return;
      }

      socket.to(`project:${rabId}`).emit("typing:update", {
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

    // ============================================================
    // GROWTH ENGINE
    // ============================================================

    // Room khusus Growth Engine untuk memantau progres scraping &
    // broadcast secara real-time. Klien bergabung dengan emit
    // `growth-engine:join`.
    socket.on("growth-engine:join", () => {
      void socket.join(GROWTH_ENGINE_ROOM);
      logger.debug(
        `Socket.IO: ${userType} ${userId} joined room ${GROWTH_ENGINE_ROOM}`
      );
    });

    socket.on("growth-engine:leave", () => {
      void socket.leave(GROWTH_ENGINE_ROOM);
    });

    // ============================================================
    // MARKETING CHAT
    // ============================================================

    // Room percakapan WhatsApp marketing. Semua admin/editor yang
    // membuka panel chat bergabung ke sini supaya pesan masuk dari
    // gateway OpenWA langsung terlihat tanpa refresh.
    //
    // PENJAGAAN ROLE: room ini hanya untuk ADMIN dan EDITOR. Tanpa
    // penjagaan, token klien (portal klien) bisa bergabung dan membaca
    // seluruh percakapan prospek marketing — termasuk nama, nomor, dan
    // isi pesan. Jalur REST-nya sudah memakai `requireRole("ADMIN",
    // "EDITOR")`, jadi kanal realtime tidak boleh lebih longgar.
    socket.on("marketing-chat:join", () => {
      // Penjagaan role WAJIB aktif. Tanpa ini, token portal klien bisa
      // bergabung dan membaca seluruh percakapan prospek marketing.
      if (!canJoinMarketingChat(userType)) {
        logger.warn(
          `Socket.IO: ${userType} ${userId} ditolak join room ${MARKETING_CHAT_ROOM}`
        );
        return;
      }

      void socket.join(MARKETING_CHAT_ROOM);
      logger.debug(
        `Socket.IO: ${userType} ${userId} joined room ${MARKETING_CHAT_ROOM}`
      );
    });

    socket.on("marketing-chat:leave", () => {
      void socket.leave(MARKETING_CHAT_ROOM);
    });

    // ============================================================
    // ROOM NOTIFIKASI KLIEN
    // ============================================================

    /**
     * Klien bergabung ke room notifikasi pribadinya.
     *
     * Room bersifat privat per klien (format `client:<clientId>`), sehingga
     * notifikasi milik satu klien tidak pernah bocor ke klien lain.
     */
    socket.on("client:notifications:join", () => {
      if (userType !== "CLIENT") return;
      void socket.join(`client:${userId}`);
      logger.debug(
        `Socket.IO: CLIENT ${userId} joined room client:${userId}`
      );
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
 * Memancarkan progres pantauan proyek ke room Growth Engine.
 *
 * Memakai event `growth-engine:progress` yang SAMA dengan broadcast,
 * dengan `phase` berbeda — supaya frontend tak perlu listener
 * Socket.IO baru (hook `useGrowthEngineSocket` sudah mendaftarkan
 * listener untuk event itu).
 *
 * `getIO()` bisa `null` bila socket belum di-init — itu kondisi normal
 * saat boot, bukan error.
 */
export function emitProjectMonitorProgress(payload: {
  phase: "project-watch-started" | "project-watch-finished";
  watchId?: string;
  watchName?: string;
  message?: string;
  signalCount?: number;
  leadCount?: number;
}): void {
  const io = getIO();
  if (!io) return;

  io.to(GROWTH_ENGINE_ROOM).emit(GROWTH_ENGINE_PROGRESS_EVENT, payload);
}

/**
 * Pancarkan notifikasi ke room klien tertentu.
 *
 * Room notifikasi bersifat privat per klien (`client:<clientId>`) — hanya
 * klien itu yang menjadi anggota, sehingga isi notifikasi tidak bocor ke
 * klien lain. Dipanggil dari service setiap kali `ClientNotification`
 * dibuat.
 */
export function emitClientNotification(
  clientId: string,
  payload: {
    id: string;
    type: string;
    title: string;
    message: string;
    link?: string | null;
    rabId?: string | null;
    createdAt: Date | string;
  }
) {
  if (!io) return;
  io.to(`client:${clientId}`).emit("client:notification", payload);
}

/**
 * Buat notifikasi klien untuk pesan baru dari PM/Admin.
 *
 * Dipakai oleh jalur socket (`message:send`) agar konsisten dengan jalur
 * REST di `conversation.service.ts` — keduanya membuat baris
 * `ClientNotification` dan memancarkan event realtime ke room klien.
 */
async function notifyClientsOfNewMessage(params: {
  rabId: string;
  senderName: string;
  content: string;
}) {
  try {
    const access = await prisma.clientProjectAccess.findMany({
      where: { rabId: params.rabId, status: "ACTIVE" },
      select: {
        clientId: true,
        expiresAt: true,
        client: { select: { notifyMessages: true } },
      },
    });

    for (const a of access) {
      if (!a.client.notifyMessages) continue;

      // Akses kedaluwarsa tidak boleh menerima notifikasi proyek ini.
      if (a.expiresAt && a.expiresAt.getTime() <= Date.now()) continue;

      const notification = await prisma.clientNotification.create({
        data: {
          clientId: a.clientId,
          type: "MESSAGE",
          title: `Pesan dari ${params.senderName}`,
          message: params.content,
          link: `/client/project/${params.rabId}?tab=chat`,
          rabId: params.rabId,
        },
      });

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
  } catch (err) {
    logger.error("notifyClientsOfNewMessage error:", err);
  }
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

    // Notifikasi untuk klien yang berwenang di proyek ini.
    //
    // Hanya dibuat bila klien sedang OFFLINE. Jalur "klien kirim pesan" tidak
    // membuat notifikasi untuk klien lain — yang perlu diberi tahu saat itu
    // adalah PM, bukan klien.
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
