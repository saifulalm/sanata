import { Router } from "express";
import * as inquiryController from "@/controllers/inquiry.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { inquiryLimiter } from "@/middleware/rateLimiters";
import { asyncHandler } from "@/utils/asyncHandler";

const router = Router();

router.post("/", inquiryLimiter, inquiryController.create);
router.get("/", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.list);
// Route detail registration placed BEFORE "/:id/status" and DELETE "/:id",
// so that Express matches the most specific path first and does not swallow
// status updates / deletions with the detail route.
router.get("/:id", requireAuth, requireRole("ADMIN", "EDITOR"), asyncHandler(inquiryController.detail));
router.patch("/:id/status", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.updateStatus);
router.delete("/:id", requireAuth, requireRole("ADMIN"), inquiryController.remove);

export default router;
