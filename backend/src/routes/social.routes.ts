/**
 * Routes media sosial opensource (Instagram / Threads / Facebook).
 *
 * Semua endpoint berada di bawah /api/social dan dijaga JWT + role
 * ADMIN/EDITOR, sama seperti modul broadcast.
 */

import { Router } from "express";
import * as socialController from "@/controllers/social.controller";
import * as socialMetricsController from "@/controllers/socialMetrics.controller";
import * as socialCallbackController from "@/controllers/socialCallback.controller";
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

/**
 * Metrik traffic pencarian untuk satu post milik Sanata sendiri.
 *
 * Angka berasal dari analytics native platform yang diisi manual admin.
 * `searchShare` selalu dihitung server — tidak bisa dipalsukan dari payload.
 */
router.patch("/posts/:id/metrics", socialMetricsController.updatePostMetrics);

/** Scraping halaman publik on-the-fly. */
router.post("/scrape", socialController.scrapeUrl);

/**
 * Scrapping profil + post berdasarkan handle.
 *
 * Berbeda dari `/scrape` (yang menerima URL bebas), endpoint ini menerima
 * `platform` + `username` dan memakai pembaca halaman publik Meta.
 */
router.post("/scrape/handle", socialController.scrapeByHandle);

/** Scrapping detail satu halaman post (caption, like, komentar, tanggal). */
router.post("/scrape/post", socialController.scrapePostDetail);

/**
 * Papan konfigurasi callback (webhook) per kanal.
 *
 * Admin butuh tahu URL mana yang harus didaftarkan di Meta/Telegram/OpenWA
 * dan apakah secret-nya sudah dikonfigurasi di server.
 */
router.get("/callbacks", socialCallbackController.listCallbacks);

/** Jejak pesan masuk dari kanal media sosial. */
router.get("/inbound-events", socialCallbackController.listInbound);

export default router;
