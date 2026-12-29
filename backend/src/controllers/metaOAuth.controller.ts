/**
 * Controller OAuth Meta (Facebook Login).
 *
 * Empat endpoint:
 *   - `GET  /api/social/meta/oauth/start`         → admin klik tombol, dapat URL Meta
 *   - `GET  /api/social/meta/oauth/callback`      → Meta mengarahkan balik ke sini
 *   - `GET  /api/social/meta/oauth/result/:id`    → daftar halaman hasil login
 *   - `POST /api/social/meta/oauth/attach`        → simpan token ke koneksi pengirim
 *
 * Callback TIDAK memakai JWT — request datang dari Meta, bukan dari browser
 * admin yang membawa token. Keamanannya berasal dari `state` sekali-pakai
 * yang disimpan di database: callback tanpa state yang cocok ditolak, dan
 * state yang sudah dipakai tak bisa dipakai lagi.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { ApiError } from "@/utils/ApiError";
import { logger } from "@/lib/logger";
import * as metaOAuth from "@/services/metaOAuth.service";
import * as broadcastService from "@/services/broadcast.service";
import { env } from "@/config/env";

/**
 * Redirect URI untuk callback Meta.
 *
 * Harus sama persis dengan yang terdaftar di Meta for Developers, kalau tidak
 * Meta menolak dengan `redirect_uri_mismatch`.
 */
function buildRedirectUri(req: Request): string {
  if (env.META_OAUTH_REDIRECT_URI) return env.META_OAUTH_REDIRECT_URI;

  const proto = req.protocol;
  const host = req.get("host") ?? "localhost:5000";
  return `${proto}://${host}/api/social/meta/oauth/callback`;
}

/**
 * GET /api/social/meta/oauth/start
 *
 * Mengembalikan URL Meta yang harus dibuka admin. Dipanggil dari panel
 * lewat fetch, lalu frontend mengarahkan browser ke URL itu.
 */
export const startOAuth = asyncHandler(async (req: Request, res: Response) => {
  const redirectUri = buildRedirectUri(req);

  // Koneksi tujuan opsional — kalau diisi, alurnya jadi satu klik: token
  // langsung ditempel ke koneksi itu setelah admin selesai masuk.
  const connectionId = typeof req.query.connectionId === "string" ? req.query.connectionId : "";
  if (connectionId) {
    const connection = await broadcastService.getConnection(connectionId);
    if (
      connection.provider !== "INSTAGRAM_META" &&
      connection.provider !== "FACEBOOK_META"
    ) {
      throw ApiError.badRequest(
        "Login Meta hanya bisa dipakai pada koneksi Meta Instagram atau Meta Messenger."
      );
    }
  }

  const url = await metaOAuth.buildMetaLoginUrl({
    userId: req.user!.sub,
    redirectUri,
    connectionId: connectionId || null,
  });
  res.json({ success: true, data: { url, redirectUri } });
});

/**
 * GET /api/social/meta/oauth/callback
 *
 * Dipanggil Meta setelah admin selesai masuk. Tanpa JWT — autentikasi lewat
 * `state` sekali-pakai.
 *
 * Query: `code`, `state`, `error`, `error_description`.
 */
export const handleCallback = asyncHandler(async (req: Request, res: Response) => {
  const redirectUri = buildRedirectUri(req);

  // Meta mengirim `error` kalau admin menolak atau app belum disetujui.
  const oauthError = req.query.error;
  if (typeof oauthError === "string" && oauthError) {
    const description =
      typeof req.query.error_description === "string"
        ? req.query.error_description
        : "Admin membatalkan login Meta.";
    logger.warn(`Login Meta ditolak: ${oauthError} — ${description}`);
    res.redirect(
      303,
      `/admin/devices?metaError=${encodeURIComponent(description.slice(0, 200))}`
    );
    return;
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!code || !state) {
    res.redirect(303, "/admin/devices?metaError=Kode+login+Meta+tidak+diterima.");
    return;
  }

  try {
    const result = await metaOAuth.exchangeMetaCode({
      code,
      state,
      expectedRedirectUri: redirectUri,
    });

    const resultId = await metaOAuth.storeMetaOAuthResult({
      state,
      result,
    });

    // Alur satu klik: kalau admin memulai login dari sebuah koneksi dan
    // hanya ada satu halaman, token langsung ditempel ke koneksi itu —
    // admin tak perlu membuka dialog pilihan halaman.
    if (result.connectionId && result.pages.length === 1) {
      const page = result.pages[0];
      const connection = await broadcastService.getConnection(result.connectionId);
      if (
        connection.provider === "INSTAGRAM_META" ||
        connection.provider === "FACEBOOK_META"
      ) {
        await metaOAuth.attachMetaTokenToConnection({
          connectionId: result.connectionId,
          pageId: page.id,
          pageAccessToken: result.pageTokens[page.id] ?? result.pageAccessToken,
          userAccessToken: result.userAccessToken,
          provider: connection.provider,
        });
        await metaOAuth.markMetaOAuthResultAttached(resultId);
        res.redirect(
          303,
          `/admin/devices?metaConnected=1&connectionId=${encodeURIComponent(result.connectionId)}`,
        );
        return;
      }
    }

    // Token tak pernah masuk URL browser — frontend membacanya lewat
    // endpoint `result/:id` yang hanya mengembalikan daftar halaman.
    // `resultId` di query aman karena hanya penunjuk ke baris DB, bukan
    // tokennya; token Meta sendiri tetap di server.
    //
    // `connectionId` ikut dibawa supaya panel bisa membuka dialog yang
    // tepat — setelah redirect, state React di browser hilang, jadi tanpa
    // ini admin harus klik tombol "Hubungkan Meta" lagi.
    const target = result.connectionId
      ? `&connectionId=${encodeURIComponent(result.connectionId)}`
      : "";
    res.redirect(
      303,
      `/admin/devices?metaResult=${encodeURIComponent(resultId)}${target}`,
    );
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : "Login Meta gagal. Coba lagi atau periksa App ID / App Secret.";
    logger.warn(`Login Meta gagal: ${message}`);
    res.redirect(
      303,
      `/admin/devices?metaError=${encodeURIComponent(message.slice(0, 200))}`
    );
  }
});

/**
 * GET /api/social/meta/oauth/result/:resultId
 *
 * Membaca daftar halaman hasil login Meta supaya admin bisa memilih halaman
 * mana yang dipakai. Token TIDAK dikembalikan di sini — hanya metadata.
 */
export const readOAuthResult = asyncHandler(async (req: Request, res: Response) => {
  const { pages } = await metaOAuth.readMetaOAuthResult(req.params.resultId, {
    userId: req.user!.sub,
  });
  res.json({ success: true, data: { pages } });
});

/**
 * POST /api/social/meta/oauth/attach
 *
 * Menempelkan token hasil OAuth ke koneksi pengirim yang dipilih admin.
 * Body: `{ connectionId, resultId, pageId? }`.
 */
export const attachOAuth = asyncHandler(async (req: Request, res: Response) => {
  const resultId = String(req.body?.resultId ?? "");
  if (!resultId) {
    throw ApiError.badRequest("resultId wajib diisi.");
  }

  const { pages, payload } = await metaOAuth.readMetaOAuthResult(resultId, {
    userId: req.user!.sub,
  });

  // Koneksi bisa datang dari body, atau dari state OAuth kalau admin memulai
  // login langsung dari kartu koneksi.
  const connectionId =
    String(req.body?.connectionId ?? "") || String(payload.connectionId ?? "");
  if (!connectionId) {
    throw ApiError.badRequest("connectionId wajib diisi.");
  }

  const pageId = String(req.body?.pageId ?? pages[0]?.id ?? "");
  const page = pages.find((item) => item.id === pageId);
  if (!page) {
    throw ApiError.badRequest("Halaman yang dipilih tidak ada di hasil login Meta.");
  }

  const connection = await broadcastService.getConnection(connectionId);
  const provider = connection.provider;
  if (provider !== "INSTAGRAM_META" && provider !== "FACEBOOK_META") {
    throw ApiError.badRequest(
      "Login Meta hanya bisa dipakai pada koneksi Meta Instagram atau Meta Messenger."
    );
  }

  await metaOAuth.attachMetaTokenToConnection({
    connectionId,
    pageId: page.id,
    pageAccessToken: payload.pageTokens?.[page.id] ?? payload.pageAccessToken,
    userAccessToken: payload.userAccessToken,
    provider,
  });

  await metaOAuth.markMetaOAuthResultAttached(resultId);

  res.json({ success: true, data: { pageId: page.id, pageName: page.name } });
});
