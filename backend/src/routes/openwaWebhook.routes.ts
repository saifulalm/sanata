/**
 * Route webhook WhatsApp OpenWA.
 *
 * Route ini TIDAK memakai JWT — pemanggilnya adalah gateway OpenWA, bukan
 * admin. Autentikasinya adalah HMAC-SHA256 atas body mentah (header
 * `X-OpenWA-Signature`), persis seperti yang diwajibkan OpenWA.
 *
 * PENTING — router ini harus dipasang SEBELUM `express.json()` di `app.ts`.
 * HMAC harus dihitung atas byte mentah yang diterima; kalau body sudah
 * di-parse lalu di-stringify ulang, urutan kunci bisa berubah dan tanda
 * tangannya tidak akan cocok. Karena itu router memakai `express.raw()`.
 *
 * Kontrak balasan:
 * - `200` → event diterima (atau duplikat yang sengaja diabaikan).
 * - `401` → signature tidak valid / secret belum dikonfigurasi.
 * - `400` → body bukan JSON yang valid.
 * - `500` → gagal memproses; OpenWA akan mencoba ulang sesuai retryCount.
 */

import express, { Router, type Request, type Response } from "express";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import {
  handleOpenwaEvent,
  listInboundEvents,
  OPENWA_HEADERS,
  type OpenwaWebhookEvent,
  verifyOpenwaSignature,
} from "@/services/openwaWebhook.service";
import {
  CREDENTIAL_SLOTS,
  resolveCredential,
} from "@/services/credentialResolver.service";

/**
 * Parser body khusus webhook.
 *
 * `express.raw` dipakai agar `req.body` berisi byte mentah, bukan object
 * yang sudah di-parse. Type `application/json` dipakai supaya content-type
 * lain (mis. teks) tetap diteruskan sebagai string biasa.
 */
const rawJsonBody = express.raw({
  type: ["application/json", "application/*+json"],
  limit: "2mb",
});

export function createOpenwaWebhookRouter(): Router {
  const router = Router();

  /**
   * Menerima event dari OpenWA.
   *
   * POST /api/webhooks/openwa
   */
  router.post(
    "/",
    // Body harus berupa buffer mentah — bukan JSON yang sudah di-parse.
    rawJsonBody,
    async (req: Request, res: Response) => {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === "string" ? req.body : "");

      const signature = req.header(OPENWA_HEADERS.signature);

      // Tanpa secret yang benar, signature tidak bisa diverifikasi. Menolak
      // seluruh delivery lebih aman daripada menerima request palsu.
      //
      // Secret dibaca lewat resolver kredensial terpusat: kredensial panel
      // (slot `openwa.webhook_secret`) lebih diutamakan daripada variabel
      // environment `OPENWA_WEBHOOK_SECRET`.
      const webhookSecret = await resolveCredential(
        CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET
      );

      if (!webhookSecret) {
        logger.error(
          "[OpenWA] OPENWA_WEBHOOK_SECRET belum diisi — delivery webhook ditolak."
        );
        res.status(401).json({
          success: false,
          message: "Webhook OpenWA belum dikonfigurasi di server.",
        });
        return;
      }

      if (!verifyOpenwaSignature(rawBody, signature, webhookSecret)) {
        logger.warn("[OpenWA] Signature webhook tidak valid — delivery ditolak.");
        res.status(401).json({
          success: false,
          message: "Signature webhook tidak valid.",
        });
        return;
      }

      let event: OpenwaWebhookEvent;
      try {
        event = JSON.parse(rawBody.toString("utf8")) as OpenwaWebhookEvent;
      } catch {
        res.status(400).json({
          success: false,
          message: "Body webhook bukan JSON yang valid.",
        });
        return;
      }

      if (!event || typeof event.event !== "string" || !event.sessionId) {
        res.status(400).json({
          success: false,
          message: "Payload webhook tidak lengkap (event / sessionId wajib).",
        });
        return;
      }

      // Idempotensi diambil dari header, bukan dari body — header yang
      // dijamin OpenWA selalu sama antar retry.
      event.idempotencyKey =
        req.header(OPENWA_HEADERS.idempotencyKey) ?? event.idempotencyKey;
      event.deliveryId = req.header(OPENWA_HEADERS.deliveryId) ?? event.deliveryId;

      try {
        const result = await handleOpenwaEvent(event, rawBody);
        res.json({ success: true, data: result });
      } catch (error) {
        logger.error("[OpenWA] Gagal menangani webhook:", error);
        res.status(500).json({
          success: false,
          message:
            error instanceof Error
              ? error.message
              : "Gagal memproses event webhook.",
        });
      }
    }
  );

  return router;
}

/**
 * Daftar event inbound terakhir.
 *
 * GET /api/webhooks/openwa/events
 *
 * Route ini memakai JWT + role ADMIN/EDITOR — hanya untuk membaca jejak
 * event, bukan untuk menerima delivery.
 */
export function createOpenwaEventsRouter(): Router {
  const router = Router();

  router.get("/", async (req: Request, res: Response) => {
    const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId : undefined;
    const limitRaw = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200)
      : 50;

    try {
      const events = await listInboundEvents({ sessionId, limit });
      res.json({ success: true, data: events });
    } catch (error) {
      logger.error("[OpenWA] Gagal membaca daftar event inbound:", error);
      res.status(500).json({
        success: false,
        message: "Gagal membaca daftar event inbound.",
      });
    }
  });

  return router;
}
