/**
 * Conversation Routes
 * REST API + Socket.IO events for WhatsApp-style 2-way chat
 *
 * File ini hanya berisi endpoint sisi KLIEN. Endpoint sisi admin/PM hidup di
 * `conversation-admin.routes.ts` — sebelumnya semuanya diletakkan di satu
 * file yang sama, lalu file itu di-mount dua kali (`/client` dan
 * `/admin/conversations`). Akibatnya route admin ikut terpasang di bawah
 * `/api/client/...` TANPA middleware admin, sehingga siapa pun tanpa token
 * bisa membaca seluruh percakapan klien lewat
 * `GET /api/client/admin/conversations`.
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

export default router;
