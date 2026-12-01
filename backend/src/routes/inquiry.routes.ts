import { Router } from "express";
import * as inquiryController from "@/controllers/inquiry.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { inquiryLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.post("/", inquiryLimiter, inquiryController.create);
router.get("/", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.list);
// Route detail didaftarkan sebelum "/:id/status" dan DELETE "/:id" supaya
// Express mencocokkan path paling spesifik lebih dulu dan tidak menelan
// request perubahan status maupun hapus dengan route detail.
router.get("/:id", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.detail);
router.patch("/:id/status", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.updateStatus);
router.delete("/:id", requireAuth, requireRole("ADMIN"), inquiryController.remove);

export default router;
