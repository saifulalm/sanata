/**
 * Routes for Harga Referensi
 *
 * API endpoints untuk referensi harga multi-daerah dan web scraping
 */

import { Router } from "express";
import multer from "multer";
import * as controller from "@/controllers/hargaReferensi.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

// Configure multer for Excel upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Hanya file Excel yang diizinkan"));
    }
  },
});

// All routes require authentication
router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

// Harga Referensi CRUD
router.get("/", controller.list);
router.get("/statistics", controller.statistics);
router.get("/compare", controller.compare);
router.get("/aggregate", controller.aggregate);
router.get("/template", controller.downloadTemplate);
router.get("/template/comprehensive", controller.downloadComprehensiveTemplate);

// Agregasi & tren harga.
//
// Route ini harus didaftarkan SEBELUM "/:id" — kalau tidak, Express
// menganggap "/trend" sebagai id dan never sampai ke handler-nya.
router.get("/trend", controller.priceTrend);
router.get("/price-stats", controller.priceStats);
router.get("/suggest", controller.suggestPrice);
router.get("/resolve", controller.resolvePrice);
router.get("/report", controller.comparisonReport);
router.get("/history", controller.listHistory);

// Jadwal Scraping Otomatis
//
// Route ini harus didaftarkan SEBELUM "/:id" — kalau tidak, Express
// menganggap "/schedules" sebagai id dan never sampai ke handler-nya.
router.get("/schedules", controller.listSchedules);
router.get("/schedules/status", controller.schedulerStatus);
router.get("/schedules/runs", controller.listScheduleRuns);
router.get("/schedules/:id", controller.scheduleDetail);
router.post("/schedules", writeLimiter, controller.createSchedule);
router.put("/schedules/:id", writeLimiter, controller.updateSchedule);
router.post("/schedules/:id/run", writeLimiter, controller.runScheduleNow);
router.delete("/schedules/:id", requireRole("ADMIN"), controller.removeSchedule);

router.get("/:id", controller.detail);
router.post("/", writeLimiter, controller.create);
router.post("/bulk", writeLimiter, controller.bulkCreate);
router.post("/import", upload.single("file"), controller.importExcel);
router.put("/:id", writeLimiter, controller.update);
router.delete("/:id", requireRole("ADMIN"), controller.remove);

// Region Management
router.get("/regions/list", controller.listRegions);
router.post("/regions", writeLimiter, controller.createRegion);
router.put("/regions/:id", writeLimiter, controller.updateRegion);
router.delete("/regions/:id", requireRole("ADMIN"), controller.deleteRegion);

// Source Management
router.get("/sources/list", controller.listSources);
router.post("/sources", writeLimiter, controller.createSource);
router.put("/sources/:id", writeLimiter, controller.updateSource);
router.delete("/sources/:id", requireRole("ADMIN"), controller.deleteSource);

// Scraper
router.get("/scrape/preview", controller.previewScrape);
router.post("/scrape", writeLimiter, controller.scrapePrice);
router.post("/scrape/batch", writeLimiter, controller.batchScrape);

// Online Price Scraping & Comparison
router.get("/online/sources", controller.getOnlineSources);
router.post("/online/search", writeLimiter, controller.onlineSearch);
router.post("/online/scrape", writeLimiter, controller.onlineScrape);
router.post("/online/compare", writeLimiter, controller.onlineCompare);

export default router;
