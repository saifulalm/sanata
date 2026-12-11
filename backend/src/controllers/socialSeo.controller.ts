import { Request, Response } from "express";
import { analyzeSocialSeo, socialSeoAllPlatforms, socialSeoPlatformSpecs } from "@/services/socialSeo.service";
import { socialSeoAnalyzeSchema } from "@/validators/socialSeo.validator";
import { asyncHandler } from "@/utils/asyncHandler";

/**
 * Controller Social SEO.
 *
 * Analyzer bersifat deterministik dan murni — tidak memanggil layanan AI
 * berbayar dan tidak menyentuh database. Jadi controller ini cukup:
 * validasi payload → panggil analyzer → kirim hasil.
 *
 * Galat validasi (ZodError) sengaja dibiarkan apa adanya supaya middleware
 * error existing mengubahnya jadi 422 bad request — sesuai konvensi route
 * lain, tanpa stack trace atau data provider yang bocor ke klien.
 */

/**
 * POST /api/ai/seo/social/analyze
 * Analisis caption satu platform (skor, grade, checks, slop, needsAiLabel).
 */
export const analyze = asyncHandler(async (req: Request, res: Response) => {
  const input = socialSeoAnalyzeSchema.parse(req.body);
  const result = analyzeSocialSeo(input);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * GET /api/ai/seo/social/platforms
 * Metadata field yang wajib diperiksa untuk tiap platform.
 */
export const platforms = asyncHandler(async (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: socialSeoAllPlatforms().map((platform) => ({
      platform,
      fields: socialSeoPlatformSpecs(platform),
    })),
  });
});
