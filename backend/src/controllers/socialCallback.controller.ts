/**
 * Controller registry callback & jejak event inbound kanal media sosial.
 *
 * Dipisah dari `social.controller.ts` karena concerns-nya berbeda:
 * yang ini untuk "papan konfigurasi callback" (URL mana yang harus
 * didaftarkan di tiap platform) dan log pesan masuk.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { listCallbackEndpoints } from "@/services/callbackRegistry.service";
import { listInboundEvents } from "@/services/socialInbound.service";

/**
 * GET /api/social/callbacks
 * Daftar URL callback per kanal beserta status konfigurasinya.
 */
export const listCallbacks = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: await listCallbackEndpoints() });
});

/**
 * GET /api/social/inbound-events
 * Jejak pesan masuk dari kanal media sosial.
 */
export const listInbound = asyncHandler(async (req: Request, res: Response) => {
  const platformRaw = typeof req.query.platform === "string" ? req.query.platform : undefined;
  const limitRaw = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200)
    : 50;

  const allowed = ["INSTAGRAM", "THREADS", "FACEBOOK", "TELEGRAM"];
  const platform =
    platformRaw && allowed.includes(platformRaw)
      ? (platformRaw as "INSTAGRAM" | "THREADS" | "FACEBOOK" | "TELEGRAM")
      : undefined;

  const events = await listInboundEvents({ platform, limit });
  res.json({ success: true, data: events });
});
