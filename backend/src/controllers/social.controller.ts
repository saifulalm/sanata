/**
 * Controller media sosial opensource.
 *
 * Mengelola akun Instagram/Threads/Facebook, sinkronisasi post, scraping
 * halaman publik, dan publish post. Semua endpoint dilindungi JWT + RBAC.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as socialService from "@/services/social.service";
import {
  socialAccountCreateSchema,
  socialAccountListSchema,
  socialAccountUpdateSchema,
  socialPostListSchema,
  socialPublishSchema,
  socialScrapeHandleSchema,
  socialScrapePostSchema,
  socialScrapeSchema,
  socialSyncSchema,
} from "@/validators/social.validator";

/**
 * GET /api/social/accounts
 * Daftar akun media sosial yang terdaftar.
 */
export const listAccounts = asyncHandler(async (req: Request, res: Response) => {
  const query = socialAccountListSchema.parse(req.query);
  const result = await socialService.listAccounts(query);
  res.json({ success: true, data: result.data, meta: result.meta });
});

/**
 * GET /api/social/accounts/:id
 * Detail satu akun media sosial.
 */
export const getAccount = asyncHandler(async (req: Request, res: Response) => {
  const account = await socialService.getAccount(req.params.id);
  res.json({ success: true, data: account });
});

/**
 * POST /api/social/accounts
 * Mendaftarkan akun media sosial baru.
 */
export const createAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = socialAccountCreateSchema.parse(req.body);
  const account = await socialService.createAccount(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.status(201).json({ success: true, data: account });
});

/**
 * PATCH /api/social/accounts/:id
 * Memperbarui akun (password baru, status aktif, label).
 */
export const updateAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = socialAccountUpdateSchema.parse(req.body);
  const account = await socialService.updateAccount(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "SocialAccount",
    entityId: account.id,
    meta: { platform: account.platform, username: account.username },
  });

  res.json({ success: true, data: account });
});

/**
 * DELETE /api/social/accounts/:id
 * Menghapus akun dan (opsional) seluruh post yang diimpor.
 */
export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const account = await socialService.deleteAccount(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "SocialAccount",
    entityId: account.id,
    meta: { deletedPosts: account.deletedPosts },
  });

  res.json({ success: true, data: account });
});

/**
 * POST /api/social/accounts/:id/login
 * Menjalankan (atau mengulang) proses login untuk platform yang butuh sesi.
 */
export const loginAccount = asyncHandler(async (req: Request, res: Response) => {
  const result = await socialService.loginAccount(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "SocialAccount",
    entityId: result.account.id,
    meta: { platform: result.account.platform, status: result.account.sessionStatus },
  });

  res.json({ success: true, data: result });
});

/**
 * POST /api/social/accounts/:id/logout
 * Menghapus sesi login yang tersimpan.
 */
export const logoutAccount = asyncHandler(async (req: Request, res: Response) => {
  const account = await socialService.logoutAccount(req.params.id);
  res.json({ success: true, data: account });
});

/**
 * POST /api/social/accounts/:id/sync
 * Menarik post terbaru dari platform dan menyimpannya ke database.
 */
export const syncAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = socialSyncSchema.parse(req.body ?? {});
  const result = await socialService.syncAccountPosts(req.params.id, input.limit);
  res.json({ success: true, data: result });
});

/**
 * GET /api/social/posts
 * Daftar post yang tersimpan dari semua platform.
 */
export const listPosts = asyncHandler(async (req: Request, res: Response) => {
  const query = socialPostListSchema.parse(req.query);
  const result = await socialService.listPosts(query);
  res.json({ success: true, data: result.data, meta: result.meta });
});

/**
 * POST /api/social/accounts/:id/publish
 * Mempublikasikan post ke akun media sosial yang dipilih.
 */
export const publishPost = asyncHandler(async (req: Request, res: Response) => {
  const input = socialPublishSchema.parse(req.body);
  const result = await socialService.publishPost(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialPost",
    entityId: result.externalId,
    meta: { platform: result.platform, url: result.url },
  });

  res.status(201).json({ success: true, data: result });
});

/**
 * POST /api/social/scrape
 * Scraping satu URL halaman publik (Instagram/Threads/Facebook).
 */
export const scrapeUrl = asyncHandler(async (req: Request, res: Response) => {
  const input = socialScrapeSchema.parse(req.body);
  const result = await socialService.scrapeUrl(input);
  res.json({ success: true, data: result });
});

/**
 * POST /api/social/scrape/handle
 * Scrapping profil + daftar post berdasarkan handle platform.
 *
 * Tidak memerlukan akun `SocialAccount` — cukup handle. Hasil bisa langsung
 * disimpan ke `SocialPost` dengan `persist: true`.
 */
export const scrapeByHandle = asyncHandler(async (req: Request, res: Response) => {
  const input = socialScrapeHandleSchema.parse(req.body);
  const result = await socialService.scrapeByHandle(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialPost",
    entityId: `${input.platform}/${input.username}`,
    meta: {
      platform: input.platform,
      username: input.username,
      postCount: result.posts.length,
      persisted: result.persisted,
    },
  });

  res.json({ success: true, data: result });
});

/**
 * POST /api/social/scrape/post
 * Scrapping detail satu halaman post (caption, like, komentar, tanggal, media).
 */
export const scrapePostDetail = asyncHandler(async (req: Request, res: Response) => {
  const input = socialScrapePostSchema.parse(req.body);
  const result = await socialService.scrapePostDetail(input);
  res.json({ success: true, data: result });
});

/**
 * GET /api/social/platforms
 * Daftar platform yang didukung beserta kapabilitasnya.
 */
export const listPlatforms = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: socialService.listPlatforms() });
});
