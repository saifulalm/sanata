import { Router } from "express";
import * as cashAdvance from "@/controllers/cashAdvance.controller";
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

router.post("/:id/review", writeLimiter, requireRole("ADMIN"), cashAdvance.review);
router.post("/:id/disburse", writeLimiter, requireRole("ADMIN"), cashAdvance.disburse);

router.delete("/:id", writeLimiter, cashAdvance.remove);

export default router;
