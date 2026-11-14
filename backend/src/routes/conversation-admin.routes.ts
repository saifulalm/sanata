/**
 * Conversation Routes — sisi ADMIN / Project Manager.
 *
 * Dipisah dari `conversation.routes.ts` karena file itu di-mount dua kali.
 * Ketika route admin ikut berada di file yang sama, Express registering
 * `/admin/conversations` di router yang di-mount sebagai `/client` juga, dan
 * route tersebut tidak punya middleware — sehingga endpoint admin bocor ke
 * jalur publik `/api/client/admin/...`.
 *
 * Semua endpoint di sini hanya boleh diakses pengguna internal yang sudah
 * login dengan role ADMIN atau EDITOR.
 */

import { Router } from "express";
import * as conversationController from "@/controllers/conversation.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

// Percakapan memuat data klien (nama, proyek, nomor) — hanya internal.
router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

// Get all conversations (admin dashboard)
router.get("/", conversationController.getAllConversationsAdmin);

// Get a specific conversation
router.get("/:convId", conversationController.getConversationAdmin);

// Get messages (admin view)
router.get("/:convId/messages", conversationController.getMessagesAdmin);

// Send message from admin/PM
router.post("/:convId/messages", conversationController.sendMessageAdmin);

// Mark as read (admin)
router.patch("/:convId/read", conversationController.markReadAdmin);

export default router;
