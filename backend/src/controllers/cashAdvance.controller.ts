import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as cashAdvanceService from "@/services/cashAdvance.service";
import * as cashAdvanceItemService from "@/services/cashAdvanceItem.service";
import {
  cashAdvanceDisburseSchema,
  cashAdvanceReviewSchema,
  cashAdvanceSchema,
  cashAdvanceUpdateSchema,
} from "@/validators/cashAdvance.validator";
import {
  cashAdvanceDocumentSchema,
  cashAdvanceItemSchema,
} from "@/validators/cashAdvanceItem.validator";
import { renderCashAdvancePdf } from "@/services/cashAdvancePdf.service";

/**
 * Controller HTTP untuk dokumen DBM (Deklarasi Cash Advance / uang muka).
 *
 * Controller ini hanya jadi jembatan HTTP: validasi bentuk payload, pemanggilan
 * service, dan pencatatan jejak audit. Seluruh aturan transisi status tetap
 * milik service — controller tidak boleh deciding atau memvalidasi status
 * sendirian, sebab di sanalah daftar transisi yang otoritatif berada.
 */

/** Daftar DBM dengan filter dan paginasi. */
export const list = asyncHandler(async (req: Request, res: Response) => {
  const { items, meta } = await cashAdvanceService.listCashAdvances(
    req.query as Record<string, string>
  );
  res.json({ success: true, data: items, meta });
});

/** Detail satu DBM. */
export const detail = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await cashAdvanceService.getCashAdvance(req.params.id) });
});

/** Buat DBM baru (draf). */
export const create = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceSchema.parse(req.body);
  const data = await cashAdvanceService.createCashAdvance(input, req.user!.sub);
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, amount: data.amount },
  });
  res.status(201).json({ success: true, data });
});

/** Sunting isi DBM yang masih bisa diubah. */
export const update = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceUpdateSchema.parse(req.body);
  const data = await cashAdvanceService.updateCashAdvance(req.params.id, input, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, amount: data.amount },
  });
  res.json({ success: true, data });
});

/** Hapus DBM yang masih draf. */
export const remove = asyncHandler(async (req: Request, res: Response) => {
  await cashAdvanceService.deleteCashAdvance(req.params.id, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "CashAdvance",
    entityId: req.params.id,
  });
  res.json({ success: true, data: null });
});

/** Kirim DBM ke atasan untuk diperiksa. */
export const submit = asyncHandler(async (req: Request, res: Response) => {
  const data = await cashAdvanceService.submitCashAdvance(req.params.id, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, status: data.status },
  });
  res.json({ success: true, data });
});

/** Keputusan atasan atas DBM (setujui atau tolak). */
export const review = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceReviewSchema.parse(req.body);
  const data = await cashAdvanceService.reviewCashAdvance(req.params.id, input, req.user!.sub);
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, status: data.status, decision: input.decision },
  });
  res.json({ success: true, data });
});

/** Catat pencairan DBM (transfer keluar). */
export const disburse = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceDisburseSchema.parse(req.body);
  const data = await cashAdvanceService.disburseCashAdvance(req.params.id, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, status: data.status, transferRef: input.transferRef },
  });
  res.json({ success: true, data });
});

/** Batalkan DBM. */
export const cancel = asyncHandler(async (req: Request, res: Response) => {
  const data = await cashAdvanceService.cancelCashAdvance(req.params.id, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: data.id,
    meta: { number: data.number, status: data.status },
  });
  res.json({ success: true, data });
});

/**
 * Tambah satu baris rincian item ration.
 *
 * Skema validasi tidak punya field `total`, jadi nilai total dari klien
 * dibuang di sini — total baris dihitung server dari jumlah × harga satuan.
 */
export const createItem = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceItemSchema.parse(req.body);
  const data = await cashAdvanceItemService.createCashAdvanceItem(req.params.id, input, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "CashAdvanceItem",
    entityId: data.id,
    meta: { cashAdvanceId: req.params.id, description: data.description, total: data.total },
  });
  res.status(201).json({ success: true, data });
});

/** Sunting satu baris rincian item ration. */
export const updateItem = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceItemSchema.parse(req.body);
  const data = await cashAdvanceItemService.updateCashAdvanceItem(req.params.itemId, input, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceItem",
    entityId: data.id,
    meta: { cashAdvanceId: req.params.id, description: data.description, total: data.total },
  });
  res.json({ success: true, data });
});

/** Hapus satu baris rincian item ration. */
export const removeItem = asyncHandler(async (req: Request, res: Response) => {
  await cashAdvanceItemService.deleteCashAdvanceItem(req.params.itemId, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "CashAdvanceItem",
    entityId: req.params.itemId,
    meta: { cashAdvanceId: req.params.id },
  });
  res.json({ success: true, data: null });
});

/**
 * Simpan metadata dokumen cetak: nomor PDF, tanggal RM, batas invoice, dan
 * blok tanda tangan.
 */
export const updateDocument = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceDocumentSchema.parse(req.body);
  const data = await cashAdvanceItemService.updateCashAdvanceDocument(req.params.id, input, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvance",
    entityId: req.params.id,
    meta: { documentNumber: data.documentNumber },
  });
  res.json({ success: true, data });
});

/**
 * Unduh PDF deklarasi cash advance.
 *
 * PDF dikirim apa adanya sebagai lampiran unduhan — bukan JSON — supaya
 * peramban bisa langsung menyimpannya.
 */
export const downloadPdf = asyncHandler(async (req: Request, res: Response) => {
  const buffer = await renderCashAdvancePdf(req.params.id);
  const namaBerkas = `DBM-${req.params.id}.pdf`.replace(/[^a-zA-Z0-9-_]/g, "_");

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Length", String(buffer.length));
  res.setHeader("Content-Disposition", `attachment; filename="${namaBerkas}"`);
  res.send(buffer);
});
