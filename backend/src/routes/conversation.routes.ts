/**
 * Conversation Routes
 * REST API + Socket.IO events for WhatsApp-style 2-way chat
 */

import { Router } from "express";
import * as conversationController from "@/controllers/conversation.controller";
import { requireClientAuth } from "@/middleware/clientAuth";

const router = Router();

// ============================================================
// CLIENT-SIDE ROUTES
// ============================================================

// Get all conversations for the logged-in client
router.get("/conversations", requireClientAuth, conversationController.getConversations);

// Get or create conversation for a project
router.get("/projects/:rabId/conversation", requireClientAuth, conversationController.getOrCreateConversation);

// Get messages in a conversation
router.get("/conversations/:convId/messages", requireClientAuth, conversationController.getMessages);

// Send a message (REST fallback — Socket.IO preferred)
router.post("/conversations/:convId/messages", requireClientAuth, conversationController.sendMessage);

// Mark all messages as read
router.patch("/conversations/:convId/read", requireClientAuth, conversationController.markRead);

// Delete a message (soft delete)
router.delete("/messages/:messageId", requireClientAuth, conversationController.deleteMessage);

// Get unread count for all conversations
router.get("/conversations/unread/count", requireClientAuth, conversationController.getUnreadCount);

// ============================================================
// ADMIN/PM-SIDE ROUTES
// ============================================================

// Get all conversations (admin dashboard)
router.get("/admin/conversations", conversationController.getAllConversationsAdmin);

// Get a specific conversation
router.get("/admin/conversations/:convId", conversationController.getConversationAdmin);

// Get messages (admin view)
router.get("/admin/conversations/:convId/messages", conversationController.getMessagesAdmin);

// Send message from admin/PM
router.post("/admin/conversations/:convId/messages", conversationController.sendMessageAdmin);

// Mark as read (admin)
router.patch("/admin/conversations/:convId/read", conversationController.markReadAdmin);

export default router;
