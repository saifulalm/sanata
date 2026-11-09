import { Router } from "express";
import * as controller from "@/controllers/whatsappTemplate.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

router.get("/", controller.listTemplates);
router.get("/:id", controller.getTemplate);
router.post("/", controller.createTemplate);
router.put("/:id", controller.updateTemplate);
router.delete("/:id", controller.deleteTemplate);

export default router;
