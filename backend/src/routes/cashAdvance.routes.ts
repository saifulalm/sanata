import { Router } from "express";
import * as cashAdvance from "@/controllers/cashAdvance.controller";
import * as cashAdvanceAdjustment from "@/controllers/cashAdvanceAdjustment.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

/**
 * Dokumen DBM (Deklarasi Cash Advance / uang muka).
 *
 * Pembagian perannya mengikuti rantai wewenang di proyek: editor mewakili site
 * engineer yang mengajukan, admin mewakili atasan yang memeriksa dan mencatat
 * pencairan. Karena itu pemeriksaan (`review`) dan pencairan (`disburse`) hanya
 * terbuka untuk admin — bukan sekadar disembunyikan tombolnya di panel, tetapi
 * ditutup di lapisan yang benar-benar menjaga.
 *
 * Catatan urutan: rute statis/prefix didaftarkan lebih dulu agar tidak tertangkap
 * oleh rute ber-parameter `/:id`.
 *
 * Catatan pembatalan: `/:id/cancel` sengaja TIDAK dibatasi `requireRole("ADMIN")`
 * di sini, sebab Editor tetap boleh membatalkan DBM miliknya sendiri selama
 * masih berstatus draf, dikirim, atau ditolak. Pembatalan DBM yang sudah
 * disetujui atasan hanya boleh oleh Admin — aturan itu ditegakkan di service
 * (`cancelCashAdvance`), karena hanya di sana status dokumen dan peran pelaku
 * diketahui bersamaan.
 */
const router = Router();

router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

router.get("/", cashAdvance.list);

// Penyesuaian DBM (koreksi nominal uang muka).
//
// URUTAN WAJIB: blok ini di atas blok `/:id`. `/adjustments` adalah segmen
// statis — kalau didaftarkan setelah `/:id`, Express menganggap
// "adjustments" sebagai `id` dan seluruh permintaan penyesuaian mendarat
// di handler detail DBM.
router.get("/adjustments", cashAdvanceAdjustment.list);
// Peringatan penyesuaian yang belum terpikul termin.
//
// Segmen `pending-adjustments` sengaja terpisah dari `/adjustments/:adjId`
// supaya tak pernah bisa tertangkap sebagai `adjId` — bukan denganurutan
// pendaftaran, tapi dengan nama segmen yang memang berbeda.
router.get("/pending-adjustments", cashAdvanceAdjustment.listPending);
router.get("/adjustments/:adjId", cashAdvanceAdjustment.detail);
router.put("/adjustments/:adjId", writeLimiter, cashAdvanceAdjustment.update);
router.delete("/adjustments/:adjId", writeLimiter, cashAdvanceAdjustment.remove);
router.post("/adjustments/:adjId/submit", writeLimiter, cashAdvanceAdjustment.submit);
router.post("/adjustments/:adjId/cancel", writeLimiter, cashAdvanceAdjustment.cancel);
router.post("/adjustments/:adjId/review", writeLimiter, requireRole("ADMIN"), cashAdvanceAdjustment.review);
router.post("/adjustments/:adjId/disburse", writeLimiter, requireRole("ADMIN"), cashAdvanceAdjustment.disburse);

router.get("/:id", cashAdvance.detail);

router.post("/", writeLimiter, cashAdvance.create);
router.put("/:id", writeLimiter, cashAdvance.update);
router.post("/:id/submit", writeLimiter, cashAdvance.submit);
router.post("/:id/cancel", writeLimiter, cashAdvance.cancel);

// Rincian item ration & metadata dokumen cetak.
//
// Segmen `items`, `document`, dan `pdf` adalah dua atau tiga segmen, jadi
// tidak akan tertangkap oleh `/:id`. Pennyusunannya tetap dikelompokkan agar
// urutannya jelas.
router.post("/:id/items", writeLimiter, cashAdvance.createItem);
router.put("/:id/items/:itemId", writeLimiter, cashAdvance.updateItem);
router.delete("/:id/items/:itemId", writeLimiter, cashAdvance.removeItem);
router.put("/:id/document", writeLimiter, cashAdvance.updateDocument);
router.get("/:id/pdf", cashAdvance.downloadPdf);

// Penyesuaian di bawah DBM. `/:id/adjustments` aman meski di bawah `/:id`:
// Express mencocokkan segmen per segmen, jadi rute dua segmen tak akan
// tertangkap rute satu segmen.
router.get("/:id/adjustments", cashAdvanceAdjustment.listByCashAdvance);
router.post("/:id/adjustments", writeLimiter, cashAdvanceAdjustment.create);

router.post("/:id/review", writeLimiter, requireRole("ADMIN"), cashAdvance.review);
router.post("/:id/disburse", writeLimiter, requireRole("ADMIN"), cashAdvance.disburse);

router.delete("/:id", writeLimiter, cashAdvance.remove);

export default router;
