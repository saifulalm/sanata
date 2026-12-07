import { Request, Response } from "express";
import * as expenseService from "@/services/expense.service";
import { recordAudit } from "@/services/auditLog.service";
import { asyncHandler } from "@/utils/asyncHandler";
import { expenseDocumentSchema, expenseItemSchema } from "@/validators/expense.validator";

/**
 * Controller pengeluaran proyek.
 *
 * Setiap mutasi mencatat audit — catatan pengeluaran adalah angka uang yang
 * jadi bahan pertanggungjawaban, jadi jejaknya harus bisa ditelusuri siapa
 * yang menambah, mengubah, dan menghapusnya.
 */

export const listExpense = asyncHandler(async (req: Request, res: Response) => {
  const data = await expenseService.listExpense(req.params.id, {
    ...(req.query.category ? { category: String(req.query.category) } : {}),
  });
  res.json({ success: true, data });
});

export const createExpense = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseDocumentSchema.parse(req.body);
  const data = await expenseService.createExpense(req.params.id, input, req.user!.sub);
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "Expense",
    entityId: data.id,
    meta: { rabId: req.params.id, title: data.title },
  });
  res.status(201).json({ success: true, data });
});

export const updateExpense = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseDocumentSchema.parse(req.body);
  const data = await expenseService.updateExpense(req.params.expenseId, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "Expense",
    entityId: data.id,
    meta: { rabId: req.params.id },
  });
  res.json({ success: true, data });
});

export const removeExpense = asyncHandler(async (req: Request, res: Response) => {
  await expenseService.deleteExpense(req.params.expenseId);
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "Expense",
    entityId: req.params.expenseId,
    meta: { rabId: req.params.id },
  });
  res.json({ success: true, data: { id: req.params.expenseId } });
});

export const createExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseItemSchema.parse(req.body);
  const data = await expenseService.createExpenseItem(req.params.expenseId, input);
  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ExpenseItem",
    entityId: data.id,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId, category: data.category },
  });
  res.status(201).json({ success: true, data });
});

export const updateExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  const input = expenseItemSchema.parse(req.body);
  const data = await expenseService.updateExpenseItem(
    req.params.expenseId,
    req.params.itemId,
    input
  );
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ExpenseItem",
    entityId: data.id,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId, category: data.category },
  });
  res.json({ success: true, data });
});

export const removeExpenseItem = asyncHandler(async (req: Request, res: Response) => {
  await expenseService.deleteExpenseItem(req.params.expenseId, req.params.itemId);
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ExpenseItem",
    entityId: req.params.itemId,
    meta: { rabId: req.params.id, expenseId: req.params.expenseId },
  });
  res.json({ success: true, data: { id: req.params.itemId } });
});
