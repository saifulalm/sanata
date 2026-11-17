/**
 * Routes Growth Engine — `/api/growth-engine/*`.
 *
 * Semua endpoint berada di bawah JWT + role ADMIN/EDITOR, sama seperti modul
 * broadcast dan media sosial yang sudah ada di aplikasi ini.
 *
 * Peta endpoint:
 *
 * | Method | Path | Fungsi |
 * |--------|------|--------|
 * | GET    | /accounts | Daftar akun Growth Engine |
 * | GET    | /accounts/whatsapp-status | Status koneksi WhatsApp (OpenWA) |
 * | GET    | /accounts/:id | Detail akun |
 * | POST   | /accounts | Buat akun |
 * | PATCH  | /accounts/:id | Update akun |
 * | DELETE | /accounts/:id | Hapus akun |
 * | POST   | /radar/scrape | Trigger pencarian tren + lead profiler |
 * | GET    | /radar/trends | Daftar tren viral |
 * | GET    | /radar/leads | Daftar prospek |
 * | PATCH  | /radar/leads/:id | Update status follow-up lead |
 * | POST   | /broadcast/campaigns | Buat kampanye |
 * | GET    | /broadcast/campaigns | Daftar kampanye |
 * | GET    | /broadcast/campaigns/:id | Detail kampanye + log |
 * | POST   | /broadcast/campaigns/:id/run | Jalankan kampanye |
 * | DELETE | /broadcast/campaigns/:id | Hapus kampanye |
 * | GET    | /broadcast/logs | Metrik + log broadcast |
 * | POST   | /broadcast/template-preview | Preview render template |
 */

import { Router } from "express";
import * as controller from "@/controllers/growthEngine.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

/* ----------------------------- Akun ------------------------------------- */

// Route statis harus didaftarkan SEBELUM route dengan parameter `:id`,
// supaya `/accounts/whatsapp-status` tidak tertangkap sebagai `:id`.
router.get("/accounts/whatsapp-status", controller.whatsappStatus);
router.get("/accounts", controller.listAccounts);
router.post("/accounts", writeLimiter, controller.createAccount);
router.get("/accounts/:id", controller.getAccount);
router.patch("/accounts/:id", writeLimiter, controller.updateAccount);
router.delete("/accounts/:id", writeLimiter, controller.deleteAccount);

/* --------------------------- Social Radar ------------------------------- */

router.post("/radar/scrape", writeLimiter, controller.scrapeTrends);
router.get("/radar/trends", controller.listTrends);
router.get("/radar/leads", controller.listLeads);
router.patch("/radar/leads/:id", writeLimiter, controller.updateLead);

/* --------------------------- Broadcast ---------------------------------- */

router.post("/broadcast/campaigns", writeLimiter, controller.createCampaign);
router.get("/broadcast/campaigns", controller.listCampaigns);
router.get("/broadcast/campaigns/:id", controller.getCampaign);
router.post("/broadcast/campaigns/:id/run", writeLimiter, controller.runCampaign);
router.delete("/broadcast/campaigns/:id", writeLimiter, controller.deleteCampaign);
router.get("/broadcast/logs", controller.listLogs);
router.post("/broadcast/template-preview", writeLimiter, controller.previewTemplate);

export default router;
