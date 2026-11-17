/**
 * Route callback (webhook) kanal media sosial.
 *
 * Route ini TIDAK memakai JWT — pemanggilnya adalah Meta dan Telegram, bukan
 * admin. Autentikasinya:
 *
 * | Kanal    | Mekanisme                                                          |
 * |----------|--------------------------------------------------------------------|
 * | Meta     | `X-Hub-Signature-256` = HMAC-SHA256(app secret, body mentah)        |
 * | Telegram | header `X-Telegram-Bot-Api-Secret-Token`                          |
 *
 * PENTING — router ini harus dipasang SEBELUM `express.json()` di `app.ts`.
 * Tanda tangan Meta dihitung atas byte mentah yang diterima; kalau body
 * sudah di-parse lalu di-stringify ulang, urutan kunci berubah dan signature
 * tidak akan cocok. Karena itu router memakai `express.raw()`.
 *
 * Kontrak balasan:
 * - `200` → event diterima (atau duplikat yang sengaja diabaikan).
 * - `401` → tanda tangan tidak valid / secret belum dikonfigurasi.
 * - `400` → body bukan JSON yang valid.
 * - `500` → gagal memproses; platform akan mencoba ulang.
 */

import express, { Router, type Request, type Response } from "express";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import {
  listInboundEvents,
  normalizeMetaPayload,
  normalizeTelegramPayload,
  recordInboundEvent,
  SOCIAL_WEBHOOK_HEADERS,
  verifyMetaSignature,
  verifyTelegramSecret,
} from "@/services/socialInbound.service";
import {
  CREDENTIAL_SLOTS,
  resolveCredential,
} from "@/services/credentialResolver.service";

/**
 * Parser body khusus callback.
 *
 * `express.raw` dipakai agar `req.body` berisi byte mentah, bukan object
 * yang sudah di-parse.
 */
const rawJsonBody = express.raw({
  type: ["application/json", "application/*+json"],
  limit: "2mb",
});

/** Baca body mentah sebagai Buffer, apa pun bentuknya. */
function readRawBody(req: Request): Buffer {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body);
  return Buffer.alloc(0);
}

export function createSocialWebhookRouter(): Router {
  const router = Router();

  /* ------------------------------------------------------------------
   * Meta (Messenger + Instagram messaging)
   * ------------------------------------------------------------------ */

  /**
   * Verifikasi callback Meta.
   *
   * GET /api/webhooks/social/meta
   *
   * Meta mengirim query `hub.mode=subscribe`, `hub.verify_token=<token>`,
   * dan `hub.challenge=<angka>`. Server harus membalas challenge apa adanya.
   * Kalau verify token tidak cocok → 403.
   */
  router.get("/meta", async (req: Request, res: Response) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode !== "subscribe") {
      res.status(400).json({
        success: false,
        message: "Mode verifikasi Meta tidak dikenali.",
      });
      return;
    }

    const verifyToken = await resolveCredential(CREDENTIAL_SLOTS.META_VERIFY_TOKEN);

    if (!verifyToken) {
      logger.error(
        "[Meta] META_VERIFY_TOKEN belum diisi — verifikasi callback ditolak."
      );
      res.status(403).json({
        success: false,
        message: "Callback Meta belum dikonfigurasi di server.",
      });
      return;
    }

    if (token !== verifyToken) {
      logger.warn("[Meta] Verify token tidak cocok — verifikasi callback ditolak.");
      res.status(403).json({
        success: false,
        message: "Verify token tidak cocok.",
      });
      return;
    }

    // Meta angka adalah string yang wajib dibalas persis apa adanya.
    res.status(200).send(String(challenge ?? ""));
  });

  /**
   * Menerima delivery event dari Meta.
   *
   * POST /api/webhooks/social/meta
   */
  router.post("/meta", rawJsonBody, async (req: Request, res: Response) => {
    const rawBody = readRawBody(req);
    const signature = req.header(SOCIAL_WEBHOOK_HEADERS.metaSignature);

    const appSecret = await resolveCredential(CREDENTIAL_SLOTS.META_APP_SECRET);

    if (!appSecret) {
      logger.error(
        "[Meta] META_APP_SECRET belum diisi — delivery callback ditolak."
      );
      res.status(401).json({
        success: false,
        message: "Callback Meta belum dikonfigurasi di server.",
      });
      return;
    }

    if (!verifyMetaSignature(rawBody, signature, appSecret)) {
      logger.warn("[Meta] Signature callback tidak valid — delivery ditolak.");
      res.status(401).json({
        success: false,
        message: "Signature callback tidak valid.",
      });
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.status(400).json({
        success: false,
        message: "Body callback bukan JSON yang valid.",
      });
      return;
    }

    try {
      const events = normalizeMetaPayload(payload);

      if (events.length === 0) {
        // Payloads lain (mis. `page` changes) tetap dijawab 200 supaya Meta
        // tidak mengulang, tapi tidak dicatat sebagai pesan masuk.
        res.json({ success: true, data: { status: "IGNORED", count: 0 } });
        return;
      }

      const results = [];
      for (const event of events) {
        results.push(await recordInboundEvent(event));
      }

      const duplicates = results.filter((r) => r.status === "DUPLICATE").length;

      res.json({
        success: true,
        data: {
          status: duplicates === results.length ? "DUPLICATE" : "HANDLED",
          count: results.length,
        },
      });
    } catch (error) {
      logger.error("[Meta] Gagal menangani callback:", error);
      res.status(500).json({
        success: false,
        message:
          error instanceof Error ? error.message : "Gagal memproses callback Meta.",
      });
    }
  });

  /* ------------------------------------------------------------------
   * Telegram
   * ------------------------------------------------------------------ */

  /**
   * Menerima update dari bot Telegram.
   *
   * POST /api/webhooks/social/telegram
   */
  router.post("/telegram", rawJsonBody, async (req: Request, res: Response) => {
    const rawBody = readRawBody(req);
    const secret = req.header(SOCIAL_WEBHOOK_HEADERS.telegramSecret);

    const telegramSecret = await resolveCredential(
      CREDENTIAL_SLOTS.TELEGRAM_WEBHOOK_SECRET
    );

    if (!telegramSecret) {
      logger.error(
        "[Telegram] TELEGRAM_WEBHOOK_SECRET belum diisi — delivery ditolak."
      );
      res.status(401).json({
        success: false,
        message: "Callback Telegram belum dikonfigurasi di server.",
      });
      return;
    }

    if (!verifyTelegramSecret(secret, telegramSecret)) {
      logger.warn(
        "[Telegram] Secret token tidak valid — delivery ditolak."
      );
      res.status(401).json({
        success: false,
        message: "Secret token tidak valid.",
      });
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.status(400).json({
        success: false,
        message: "Body callback bukan JSON yang valid.",
      });
      return;
    }

    try {
      const events = normalizeTelegramPayload(payload);

      if (events.length === 0) {
        res.json({ success: true, data: { status: "IGNORED", count: 0 } });
        return;
      }

      const results = [];
      for (const event of events) {
        results.push(await recordInboundEvent(event));
      }

      const duplicates = results.filter((r) => r.status === "DUPLICATE").length;

      res.json({
        success: true,
        data: {
          status: duplicates === results.length ? "DUPLICATE" : "HANDLED",
          count: results.length,
        },
      });
    } catch (error) {
      logger.error("[Telegram] Gagal menangani callback:", error);
      res.status(500).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Gagal memproses callback Telegram.",
      });
    }
  });

  return router;
}

/**
 * Daftar event inbound terbaru untuk kanal media sosial.
 *
 * GET /api/webhooks/social/events
 *
 * Route ini memakai JWT + role ADMIN/EDITOR — hanya untuk membaca jejak
 * event, bukan untuk menerima delivery.
 */
export function createSocialEventsRouter(): Router {
  const router = Router();

  router.get("/", async (req: Request, res: Response) => {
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

    try {
      const events = await listInboundEvents({ platform, limit });
      res.json({ success: true, data: events });
    } catch (error) {
      logger.error("[Social] Gagal membaca daftar event inbound:", error);
      res.status(500).json({
        success: false,
        message: "Gagal membaca daftar event inbound.",
      });
    }
  });

  return router;
}
