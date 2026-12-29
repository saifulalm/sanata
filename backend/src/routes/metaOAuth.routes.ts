/**
 * Routes OAuth Meta (Facebook Login).
 *
 * Dipasang DI LUAR router utama (app.ts) karena endpoint callback tidak
 * boleh memakai JWT: request-nya datang dari Meta, bukan dari browser admin
 * yang membawa access token.
 *
 * Keamanannya:
 *   - endpoint `start` & `attach` tetap dijaga JWT + role ADMIN/EDITOR,
 *   - endpoint `callback` dijaga `state` sekali-pakai yang disimpan di
 *     database — callback tanpa state yang cocok akan ditolak.
 */

import { Router } from "express";
import * as metaOAuthController from "@/controllers/metaOAuth.controller";
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

/**
 * GET /api/social/meta/oauth/callback
 *
 * Redirect dari Meta. Publik — autentikasi lewat `state` sekali-pakai.
 */
router.get("/callback", metaOAuthController.handleCallback);

/**
 * GET /api/social/meta/oauth/start
 *
 * Membuka URL login Meta. Admin (JWT + role).
 */
router.get(
  "/start",
  requireAuth,
  requireRole("ADMIN", "EDITOR"),
  metaOAuthController.startOAuth
);

/**
 * GET /api/social/meta/oauth/result/:resultId
 *
 * Daftar halaman hasil login Meta (tanpa token). Admin (JWT + role).
 */
router.get(
  "/result/:resultId",
  requireAuth,
  requireRole("ADMIN", "EDITOR"),
  metaOAuthController.readOAuthResult
);

/**
 * POST /api/social/meta/oauth/attach
 *
 * Menempelkan token ke koneksi pengirim. Admin (JWT + role).
 */
router.post(
  "/attach",
  requireAuth,
  requireRole("ADMIN", "EDITOR"),
  metaOAuthController.attachOAuth
);

export default router;
