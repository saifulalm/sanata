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
import { requireAuth, requireRole } from "@/middleware/auth";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/* ------------------------------ Topik ------------------------------ */

/** Daftar sumber riset beserta kemampuannya. */
router.get("/sources", topicController.listSources);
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

/* ------------------------------ Topik (lanjutan) ------------------------------ */

/** Hapus satu topik tersimpan. */
router.delete("/:id", topicController.deleteTopic);

export default router;
