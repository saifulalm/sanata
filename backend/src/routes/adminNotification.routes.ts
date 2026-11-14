/**
 * Routes notifikasi admin internal.
 *
 * Terpisah dari `socialTopic.routes.ts` karena dipakai oleh komponen
 * notifikasi yang muncul di beberapa halaman admin (dashboard, inquiry, QC).
 */

import { Router } from "express";
import * as topicController from "@/controllers/socialTopic.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/** Daftar notifikasi admin. */
router.get("/", topicController.listNotifications);
/** Jumlah notifikasi belum dibaca (lencana sidebar). */
router.get("/unread-count", topicController.unreadCount);
/** Tandai semua sebagai dibaca. */
router.post("/read-all", topicController.markAllRead);
/** Tandai satu notifikasi sebagai dibaca. */
router.patch("/:id/read", topicController.markRead);
/** Hapus satu notifikasi. */
router.delete("/:id", topicController.removeNotification);

export default router;
