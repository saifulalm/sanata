/**
 * Routes Pantauan Proyek — `/api/project-monitor/*`.
 *
 * Semua endpoint di bawah JWT + role ADMIN/EDITOR, sama seperti modul
 * Growth Engine.
 *
 * | Method | Path | Fungsi |
 * |--------|------|--------|
 * | GET    | /watches | Daftar pantauan |
 * | POST   | /watches | Buat pantauan |
 * | PATCH  | /watches/:id | Ubah pantauan |
 * | DELETE | /watches/:id | Hapus pantauan |
 * | POST   | /watches/:id/run | Jalankan pantauan sekarang |
 * | GET    | /signals | Daftar signal |
 * | POST   | /signals/:id/promote | Jadikan signal prospek |
 * | GET    | /sources/status | Status tiap sumber |
 */

import { Router } from "express";
import * as controller from "@/controllers/projectMonitor.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/* ------------------------------ Pantauan --------------------------------- */

router.get("/watches", controller.listWatches);
router.post("/watches", writeLimiter, controller.createWatch);
router.patch("/watches/:id", writeLimiter, controller.updateWatch);
router.delete("/watches/:id", writeLimiter, controller.deleteWatch);
router.post("/watches/:id/run", writeLimiter, controller.runWatch);

/* ------------------------------- Signal ---------------------------------- */

router.get("/signals", controller.listProjectSignals);
router.post("/signals/:id/promote", writeLimiter, controller.promoteProjectSignal);

/* ------------------------------- Sumber ---------------------------------- */

router.get("/sources/status", controller.listSourceStatus);

export default router;
