import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { ApiError } from "@/utils/ApiError";
import { recordAudit } from "@/services/auditLog.service";
import * as cashAdvanceAdjustmentService from "@/services/cashAdvanceAdjustment.service";
import {
  cashAdvanceAdjustmentDisburseSchema,
  cashAdvanceAdjustmentReviewSchema,
  cashAdvanceAdjustmentSchema,
  cashAdvanceAdjustmentUpdateSchema,
} from "@/validators/cashAdvanceAdjustment.validator";

/**
 * Controller penyesuaian DBM (koreksi nominal uang muka).
 *
 * Semua mutasi menulis jejak audit dengan `entity: "CashAdvanceAdjustment"`,
 * mengikuti pola modul DBM — supaya siapa pun yang mengubah nominal uang
 * muka bisa ditelusuri kembali.
 */

/** Daftar penyesuaian satu DBM. */
export const listByCashAdvance = asyncHandler(async (req: Request, res: Response) => {
  const { items, meta } = await cashAdvanceAdjustmentService.listAdjustments({
    cashAdvanceId: req.params.id,
    page: req.query.page,
    pageSize: req.query.pageSize,
  });
  res.json({ success: true, data: items, meta });
});

/**
 * Penyesuaian `CAIR` yang belum ada termin terbit sesudah pencairannya.
 *
 * Ini peringatan, bukan daftar penyesuaian biasa: selisih koreksi yang belum
 * terpikul termin mana pun berarti total tagihan ke klien belum sama dengan
 * nilai pekerjaan. Peringatan harus tampil terbuka di panel proyek.
 */
export const listPending = asyncHandler(async (req: Request, res: Response) => {
  const rabId = typeof req.query.rabId === "string" ? req.query.rabId : "";
  if (!rabId) throw ApiError.badRequest("Parameter rabId wajib diisi");
  res.json({
    success: true,
    data: await cashAdvanceAdjustmentService.listPendingAdjustments(rabId),
  });
});

/** Buat proposal penyesuaian (draf). */
export const create = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceAdjustmentSchema.parse(req.body);
  const data = await cashAdvanceAdjustmentService.createAdjustment(
    input,
    req.user!.sub,
    req.params.id
  );
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: {
      number: data.number,
      cashAdvanceId: data.cashAdvanceId,
      direction: data.direction,
      amount: data.amount,
    },
  });
  res.status(201).json({ success: true, data });
});

/** Daftar penyesuaian lintas proyek — kotak masuk atasan. */
export const list = asyncHandler(async (req: Request, res: Response) => {
  const { items, meta } = await cashAdvanceAdjustmentService.listAdjustments({
    page: req.query.page,
    pageSize: req.query.pageSize,
    rabId: typeof req.query.rabId === "string" ? req.query.rabId : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    search: typeof req.query.search === "string" ? req.query.search : undefined,
  });
  res.json({ success: true, data: items, meta });
});

/** Detail satu penyesuaian. */
export const detail = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await cashAdvanceAdjustmentService.getAdjustment(req.params.adjId) });
});

/** Sunting isi proposal yang masih bisa diubah. */
export const update = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceAdjustmentUpdateSchema.parse(req.body);
  const data = await cashAdvanceAdjustmentService.updateAdjustment(req.params.adjId, input, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, direction: data.direction, amount: data.amount },
  });
  res.json({ success: true, data });
});

/** Hapus proposal yang masih draf. */
export const remove = asyncHandler(async (req: Request, res: Response) => {
  await cashAdvanceAdjustmentService.deleteAdjustment(req.params.adjId, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "CashAdvanceAdjustment",
    entityId: req.params.adjId,
  });
  res.json({ success: true, data: null });
});

/** Kirim proposal ke atasan. */
export const submit = asyncHandler(async (req: Request, res: Response) => {
  const data = await cashAdvanceAdjustmentService.submitAdjustment(req.params.adjId, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, status: data.status },
  });
  res.json({ success: true, data });
});

/** Keputusan atasan atas proposal penyesuaian. */
export const review = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceAdjustmentReviewSchema.parse(req.body);
  const data = await cashAdvanceAdjustmentService.reviewAdjustment(
    req.params.adjId,
    input,
    req.user!.sub
  );
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, status: data.status, decision: input.decision },
  });
  res.json({ success: true, data });
});

/** Catat pencairan koreksi. */
export const disburse = asyncHandler(async (req: Request, res: Response) => {
  const input = cashAdvanceAdjustmentDisburseSchema.parse(req.body);
  const data = await cashAdvanceAdjustmentService.disburseAdjustment(req.params.adjId, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, status: data.status, transferRef: data.transferRef },
  });
  res.json({ success: true, data });
});

/** Batalkan proposal penyesuaian. */
export const cancel = asyncHandler(async (req: Request, res: Response) => {
  const data = await cashAdvanceAdjustmentService.cancelAdjustment(req.params.adjId, {
    id: req.user!.sub,
    role: req.user!.role,
  });
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, status: data.status },
  });
  res.json({ success: true, data });
});
