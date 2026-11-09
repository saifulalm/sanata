/**
 * Routes media sosial opensource (Instagram / Threads / Facebook).
 *
 * Semua endpoint berada di bawah /api/social dan dijaga JWT + role
 * ADMIN/EDITOR, sama seperti modul broadcast.
 */

import { Router } from "express";
import * as socialController from "@/controllers/social.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/** Daftar platform & kapabilitasnya. */
router.get("/platforms", socialController.listPlatforms);

/** Akun media sosial. */
router.get("/accounts", socialController.listAccounts);
router.post("/accounts", socialController.createAccount);
router.get("/accounts/:id", socialController.getAccount);
router.patch("/accounts/:id", socialController.updateAccount);
router.delete("/accounts/:id", socialController.deleteAccount);
router.post("/accounts/:id/login", socialController.loginAccount);
router.post("/accounts/:id/logout", socialController.logoutAccount);
router.post("/accounts/:id/sync", socialController.syncAccount);
router.post("/accounts/:id/publish", socialController.publishPost);

/** Post yang tersimpan dari semua platform. */
router.get("/posts", socialController.listPosts);

/** Scraping halaman publik on-the-fly. */
router.post("/scrape", socialController.scrapeUrl);

export default router;
