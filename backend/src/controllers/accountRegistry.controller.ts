/**
 * Controller registry akun terpadu.
 *
 * Semua handler memakai `asyncHandler` sehingga error otomatis diteruskan
 * ke middleware error handler. Mutasi selalu dicatat lewat
 * `recordAudit` — kegagalan audit tak menggagalkan operasi utama.
 *
 * Hasil setiap endpoint dibungkus `{ success: true, data }` sesuai
 * konvensi API yang dipakai modul lain (lihat `growthEngine.controller.ts`).
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import {
  channelAccountCreateSchema,
  channelAccountListSchema,
  channelAccountUpdateSchema,
} from "@/validators/accountRegistry.validator";
import * as registryService from "@/services/accountRegistry/service";

/**
 * GET /api/accounts
 * Daftar registry akun dengan status gabungan & kapabilitas.
 */
export const listAccounts = asyncHandler(async (req: Request, res: Response) => {
  const query = channelAccountListSchema.parse(req.query);
  const data = await registryService.listChannelAccounts({
    platform: query.platform ?? null,
    status: query.status ?? null,
  });
  res.json({ success: true, data });
});

/**
 * GET /api/accounts/summary
 * Ringkasan jumlah akun per status, per platform, dan per kapabilitas.
 */
export const getSummary = asyncHandler(async (_req: Request, res: Response) => {
  const data = await registryService.getChannelAccountSummary();
  res.json({ success: true, data });
});

/**
 * GET /api/accounts/:id
 * Detail satu akun registry.
 */
export const getAccount = asyncHandler(async (req: Request, res: Response) => {
  const data = await registryService.getChannelAccount(req.params.id);
  res.json({ success: true, data });
});

/**
 * POST /api/accounts
 * Membuat akun registry manual.
 */
export const createAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = channelAccountCreateSchema.parse(req.body);
  const account = await registryService.createChannelAccount(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ChannelAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.status(201).json({ success: true, data: account });
});

/**
 * PATCH /api/accounts/:id
 * Ubah label/displayName/notes dan pasang atau lepas tautan ke tabel legacy.
 */
export const updateAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = channelAccountUpdateSchema.parse(req.body);
  const account = await registryService.updateChannelAccount(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ChannelAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.json({ success: true, data: account });
});

/**
 * DELETE /api/accounts/:id
 * Hapus baris registry. Tabel legacy tetap utuh — FK-nya jadi NULL.
 */
export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const result = await registryService.deleteChannelAccount(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ChannelAccount",
    entityId: result.id,
  });

  res.json({ success: true, data: result });
});
