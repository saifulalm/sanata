/**
 * Routes kredensial API (Admin).
 *
 * Hanya ADMIN dan EDITOR yang boleh menambah atau mengubah API key —
 * nilai di sini granting akses ke layanan berbayar.
 */

import { Router } from "express";
import * as controller from "@/controllers/apiCredential.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

router.get("/", controller.listCredentials);
/**
 * Status konfigurasi seluruh slot kredensial.
 *
 * Route iniDiletakkan SEBELUM `/:id` supaya path `/status` tidak ikut
 * tertangkap sebagai id kredensial.
 */
router.get("/status", controller.listCredentialStatus);
router.get("/:id", controller.getCredential);
router.post("/", controller.createCredential);
router.put("/:id", controller.updateCredential);
router.delete("/:id", controller.deleteCredential);

export default router;
