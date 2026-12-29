import express, { type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { env } from "@/config/env";
import { createCorsOriginDelegate } from "@/config/cors";
import apiRoutes from "@/routes";
import { errorHandler, notFoundHandler } from "@/middleware/errorHandler";
import { globalApiLimiter } from "@/middleware/rateLimiters";
import { openapiSpec } from "@/config/openapi";
import { createGatewayRouter } from "@/gateway";
import { createMediaServeRouter } from "@/routes/mediaServe.routes";
import {
  createOpenwaEventsRouter,
  createOpenwaWebhookRouter,
} from "@/routes/openwaWebhook.routes";
import {
  createSocialEventsRouter,
  createSocialWebhookRouter,
} from "@/routes/socialWebhook.routes";
import metaOAuthRoutes from "@/routes/metaOAuth.routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  // Origin yang diizinkan ditentukan resolver terpusat (lihat
  // `src/config/cors.ts`) supaya HTTP dan Socket.IO memakai aturan sama.
  app.use(cors({ origin: createCorsOriginDelegate(), credentials: true }));
  app.use(compression());
  app.use(cookieParser());
  // Webhook OpenWA harus menerima body MENTAH — tanda tangan HMAC dihitung
  // atas byte asli yang diterima. Kalau `express.json()` lebih dulu yang
  // jalan, body akan di-parse lalu di-stringify ulang saat dibaca, urutan
  // kunci bisa berubah dan signature tidak akan cocok. Karena itu route
  // webhook dipasang sebelum parser JSON.
  app.use("/api/webhooks/openwa", createOpenwaWebhookRouter());

  // Callback kanal media sosial (Meta Messenger/Instagram + Telegram).
  // Sama seperti webhook OpenWA, route ini memakai `express.raw()` sehingga
  // body mentah tersedia untuk verifikasi tanda tangan HMAC.
  app.use("/api/webhooks/social", createSocialWebhookRouter());

  // OAuth Meta (Facebook Login). Callback-nya datang dari Meta, bukan dari
  // browser admin yang membawa JWT, jadi route ini dipasang sebelum router
  // API utama. Endpoint `start` / `attach` tetap dijaga JWT + role di dalam
  // router itu sendiri.
  app.use("/api/social/meta/oauth", metaOAuthRoutes);

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));
  app.use(morgan(env.isProd ? "combined" : "dev"));

  app.use("/api", globalApiLimiter);

  // Penyajian berkas unggahan memakai handlerproteksi sendiri, bukan
  // `express.static` polos: anti-hotlink (permintaan lintas situs ditolak),
  // header `Cross-Origin-Resource-Policy`, dan `X-Robots-Tag` supaya berkas
  // tidak bisa diambil bebas maupun diindeks mesin pencari.
  //
  // Hanya relevan untuk driver lokal; pada S3/R2 berkas dilayani dari CDN.
  app.use("/uploads", createMediaServeRouter());

  app.get("/health", (_req, res) => res.json({ success: true, data: { status: "ok", brand: "Sanata" } }));

  app.use(
    "/api/docs",
    (_req: Request, res: Response, next: NextFunction) => {
      res.removeHeader("Content-Security-Policy");
      next();
    },
    swaggerUi.serve,
    swaggerUi.setup(openapiSpec, { customSiteTitle: "Sanata Construction API Docs" })
  );

  app.use("/api", apiRoutes);

  // Gateway WhatsApp OpenWA (REST internal, JWT + role ADMIN/EDITOR).
  app.use("/gateway", createGatewayRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
