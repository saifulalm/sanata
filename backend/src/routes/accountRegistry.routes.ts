/**
 * Routes registry akun terpadu — `/api/accounts/*`.
 *
 * Prefix: JWT + role ADMIN/EDITOR (sama seperti modul Growth Engine dan
 * media sosial yang sudah ada).
 *
 * PENTING — urutan route wajib seperti ini:
 * route statis `/summary` harus DI ATAS route ber-parameter `/:id`.
 * Express mencocokkan path berurutan, jadi `GET /accounts/summary` yang
 * didaftarkan setelah `GET /accounts/:id` akan tertangkap sebagai
 * `id = "summary"` dan membalas 404.
 *
 * | Method | Path | Fungsi |
 * |--------|------|--------|
 * | GET    | /summary | Ringkasan per platform & kapabilitas |
 * | GET    | /        | Daftar registry + status gabungan |
 * | GET    | /:id     | Detail satu akun registry |
 * | POST   | /        | Buat akun registry manual |
 * | PATCH  | /:id     | Ubah label/displayName/notes + attach/detach |
 * | DELETE | /:id     | Hapus baris registry (tabel legacy utuh) |
 */

import { Router } from "express";
import * as controller from "@/controllers/accountRegistry.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/** Ringkasan registry (statis — wajib di atas `/:id`). */
router.get("/summary", controller.getSummary);
/** Daftar registry akun. */
router.get("/", controller.listAccounts);
/** Detail satu akun registry. */
router.get("/:id", controller.getAccount);
/** Buat akun registry manual. */
router.post("/", writeLimiter, controller.createAccount);
/** Ubah akun registry (label, catatan, tautan). */
router.patch("/:id", writeLimiter, controller.updateAccount);
/** Hapus baris registry. */
router.delete("/:id", writeLimiter, controller.deleteAccount);

export default router;
