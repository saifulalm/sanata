/**
 * Conversation Controller
 * REST API endpoints untuk chat conversation
 */

import { Request, Response, NextFunction } from "express";
import * as conversationService from "@/services/conversation.service";
import { ApiError } from "@/utils/ApiError";

// ============================================================
// CLIENT-SIDE ENDPOINTS
// ============================================================

export async function getConversations(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const result = await conversationService.getClientConversations(clientId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getOrCreateConversation(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const { rabId } = req.params;
    const result = await conversationService.getOrCreateConversation(clientId, rabId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getMessages(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const { convId } = req.params;
    const { limit, cursor } = req.query;
    const result = await conversationService.getMessages(clientId, convId, {
      limit: limit ? Number(limit) : 50,
      cursor: cursor as string | undefined,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendMessage(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const { convId } = req.params;
    const { content, messageType, attachments, replyToId } = req.body;

    const result = await conversationService.createMessage(clientId, convId, {
      content,
      messageType,
      attachments,
      replyToId,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markRead(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const { convId } = req.params;
    const result = await conversationService.markAllAsRead(clientId, convId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function deleteMessage(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const { messageId } = req.params;
    const result = await conversationService.deleteMessage(clientId, messageId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getUnreadCount(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const clientId = (req as any).user.sub;
    const result = await conversationService.getUnreadCount(clientId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// ADMIN/PM-SIDE ENDPOINTS
// ============================================================

export async function getAllConversationsAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { limit, offset, status } = req.query;
    const result = await conversationService.getAllConversationsForAdmin({
      limit: limit ? Number(limit) : 20,
      offset: offset ? Number(offset) : 0,
      status: status as string | undefined,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getConversationAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { convId } = req.params;
    // `convId` di jalur admin adalah ID conversation — bukan ID RAB.
    // Fungsi `getOrCreateConversation()` mengharapkan `(clientId, rabId)`
    // dan memvalidasi `ClientProjectAccess`, jadi tidak boleh dipakai di sini.
    const conv = await conversationService.getConversationForAdmin(convId);
    res.json({ success: true, data: conv });
  } catch (err) {
    next(err);
  }
}

export async function getMessagesAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { convId } = req.params;
    const { limit, cursor } = req.query;
    const result = await conversationService.getMessagesForAdmin(convId, {
      limit: limit ? Number(limit) : 50,
      cursor: cursor as string | undefined,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendMessageAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const user = (req as any).user;
    const { convId } = req.params;
    const { content, messageType, attachments, replyToId } = req.body;

    const result = await conversationService.createMessageFromAdmin(
      user.sub,
      user.name,
      convId,
      { content, messageType, attachments, replyToId }
    );

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markReadAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { convId } = req.params;

    // Tandai semua pesan dari klien sebagai sudah dibaca sisi PM/Admin.
    // Perulasan pesan dari klien dibuat eksplisit di sini supaya endpoint ini
    // tidak bergantung pada efek samping `getMessagesForAdmin()`.
    const { prisma } = await import("@/lib/prisma");

    await prisma.message.updateMany({
      where: { convId, isReadPM: false, senderType: "CLIENT" },
      data: { isReadPM: true, readAtPM: new Date() },
    });

    await prisma.conversation.update({
      where: { id: convId },
      data: { unreadPMCount: 0 },
    });

    res.json({ success: true, data: { success: true } });
  } catch (err) {
    next(err);
  }
}
