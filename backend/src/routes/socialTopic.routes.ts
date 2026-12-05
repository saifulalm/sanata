/**
 * Routes riset topik & notifikasi admin.
 *
 * Dipisah dari `social.routes.ts` karena uris berbeda: yang ini untuk
 * pencarian topik (panel admin) dan notifikasi internal, sedangkan
 * `social.routes.ts` untuk kelola akun media sosial.
 *
 * Semua endpoint dilindungi JWT + role ADMIN/EDITOR.
 */

import { Router } from "express";
import * as topicController from "@/controllers/socialTopic.controller";
import * as researchController from "@/controllers/socialResearch.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/* ------------------------------ Topik ------------------------------ */

/** Daftar sumber riset beserta kemampuannya. */
router.get("/sources", topicController.listSources);
/** Jumlah topik tersimpan per platform (statistik dashboard). */
router.get("/stats", topicController.topicStats);
/**
 * Status sesi Meta per platform.
 *
 * PENTING — route statis, harus DI ATAS `/:id` (kalau tidak, ia tertangkap
 * oleh parameter dan membalas 404).
 */
router.get("/session-status", topicController.listSessionStatus);
/** Cari topik pada beberapa sumber sekaligus. */
router.post("/search", topicController.searchTopics);
/** Scrape satu URL halaman publik. */
router.post("/scrape", topicController.scrapeTopic);
/** Daftar topik tersimpan. */
router.get("/", topicController.listTopics);

/* ----------------------- Jadwal scraping topik ----------------------- */

/**
 * PENTING — urutan route di bawah ini wajib seperti ini.
 *
 * Express mencocokkan path berurutan. Route `GET /schedules/runs` yang
 * didaftarkan SETELAH `GET /schedules/:id` akan tertangkap oleh `:id`
 * dan membalas 404 — persis seperti kasus route `/trend` & `/schedules`
 * di modul harga. Route statis/prefix selalu di atas route ber-parameter.
 */

/** Log eksekusi jadwal (statis — harus di atas `/:id`). */
router.get("/schedules/runs", topicController.listScheduleRuns);
/** Daftar jadwal scraping topik. */
router.get("/schedules", topicController.listSchedules);
/** Buat jadwal baru. */
router.post("/schedules", topicController.createSchedule);
/** Detail satu jadwal + log eksekusi terakhir. */
router.get("/schedules/:id", topicController.getSchedule);
/** Perbarui jadwal. */
router.put("/schedules/:id", topicController.updateSchedule);
/** Jalankan jadwal sekarang (manual). */
router.post("/schedules/:id/run", topicController.runSchedule);
/** Hapus jadwal. */
router.delete("/schedules/:id", topicController.deleteSchedule);

/* ---------------------- Riset topik konstruksi ---------------------- */

/**
 * PENTING — blok ini wajib DI ATAS `router.delete("/:id", ...)`.
 *
 * Express mencocokkan path berurutan. Route `/research/sources` akan
 * tertangkap `/:id` bila didaftarkan belakangan dan membalas 404.
 */
router.get("/research/sources", researchController.listSources);
router.post("/research/sources", writeLimiter, researchController.createSource);
router.put("/research/sources/:id", writeLimiter, researchController.updateSource);
router.delete("/research/sources/:id", writeLimiter, researchController.deleteSource);
router.post("/research/sources/:id/probe", writeLimiter, researchController.probeSource);
router.post("/research/search", writeLimiter, researchController.searchResearch);
/**
 * Ubah hasil riset jadi prospek CRM.
 *
 * Route statis — wajib DI ATAS `router.delete("/:id", ...)` di bawah,
 * sama seperti blok `/research/*` lainnya.
 */
router.post(
  "/research/promote-leads",
  writeLimiter,
  researchController.promoteLeads
);

/* ------------------------------ Topik (lanjutan) ------------------------------ */

/** Hapus satu topik tersimpan. */
router.delete("/:id", topicController.deleteTopic);

export default router;
