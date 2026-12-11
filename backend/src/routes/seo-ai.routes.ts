/**
 * SEO AI Routes
 * 
 * Endpoints for SEO analysis, content optimization, and social media posting
 */

import { Router, Request, Response } from "express";
import { z } from "zod";
import { seoAIService } from "@/services/seo-ai.service";
import { ApiError } from "@/utils/ApiError";
import { asyncHandler } from "@/utils/asyncHandler";
import { requireAuth, requireRole } from "@/middleware/auth";
import * as socialSeoController from "@/controllers/socialSeo.controller";

const router = Router();

/**
 * Seluruh endpoint di router ini memakai API AI berbayar dan hanya relevan
 * untuk editor di panel admin. Tanpa penjaga, siapa pun yang tahu alamatnya
 * bisa memanggilnya dan menghabiskan kuota — jadi dijaga di level router,
 * bukan per-endpoint.
 */
router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

// Schema definitions
const analyzeSEOSchema = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
  excerpt: z.string().optional(),
  url: z.string().url().optional(),
  keywords: z.array(z.string()).optional(),
});

const optimizeContentSchema = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
  excerpt: z.string().optional(),
  url: z.string().url().optional(),
  keywords: z.array(z.string()).optional(),
});

const generatePostSchema = z.object({
  platform: z.enum(["instagram", "linkedin", "twitter", "facebook"]),
  title: z.string().min(1),
  content: z.string().min(1),
  imageUrl: z.string().url().optional(),
  tone: z.enum(["professional", "casual", "technical"]).optional(),
});

/**
 * GET /api/ai/seo/status
 * Check SEO AI service status
 */
// Catatan: router ini di-mount di "/ai/seo", jadi path di bawah ini adalah
// relatif — "/status" menjadi "/api/ai/seo/status" (sesuai panggilan frontend).
router.get("/status", asyncHandler(async (_req: Request, res: Response) => {
  // `isEnabled()` async karena sumber kredensialnya bisa database
  // (kredensial panel admin), bukan hanya environment.
  const aiEnabled = await seoAIService.isEnabled();

  res.json({
    success: true,
    data: {
      aiEnabled,
      provider: "sanata-ai",
      features: {
        seoAnalysis: true,
        contentOptimization: aiEnabled,
        socialPostGeneration: true,
      },
    },
  });
}));

/**
 * POST /api/ai/seo/analyze
 * Analyze content for SEO
 */
router.post("/analyze", asyncHandler(async (req: Request, res: Response) => {
  try {
    const validation = analyzeSEOSchema.safeParse(req.body);
    if (!validation.success) {
      throw ApiError.badRequest(`Invalid request: ${validation.error.message}`);
    }

    const result = await seoAIService.analyzeSEO(validation.data);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("[SEO AI] Analysis error:", error);
    throw ApiError.internal("Gagal menganalisis SEO");
  }
}));

/**
 * POST /api/ai/seo/optimize
 * Get AI-powered content optimization suggestions
 */
router.post("/optimize", asyncHandler(async (req: Request, res: Response) => {
  try {
    const validation = optimizeContentSchema.safeParse(req.body);
    if (!validation.success) {
      throw ApiError.badRequest(`Invalid request: ${validation.error.message}`);
    }

    const result = await seoAIService.optimizeContent(validation.data);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("[SEO AI] Optimization error:", error);
    throw ApiError.internal("Gagal mengoptimalkan konten");
  }
}));

/**
 * POST /api/ai/seo/social/generate
 * Generate social media post with AI
 */
router.post("/social/generate", asyncHandler(async (req: Request, res: Response) => {
  try {
    const validation = generatePostSchema.safeParse(req.body);
    if (!validation.success) {
      throw ApiError.badRequest(`Invalid request: ${validation.error.message}`);
    }

    const result = await seoAIService.generateSocialPost(validation.data);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("[SEO AI] Social post error:", error);
    throw ApiError.internal("Gagal membuat post sosial media");
  }
}));

/**
 * POST /api/ai/seo/social/bulk-generate
 * Generate posts for multiple platforms at once
 */
router.post("/social/bulk-generate", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { title, content, platforms, tone } = req.body;

    if (!title || !content || !platforms || !Array.isArray(platforms)) {
      throw ApiError.badRequest("title, content, and platforms are required");
    }

    const results = await Promise.all(
      platforms.map(async (platform: string) => {
        try {
          const result = await seoAIService.generateSocialPost({
            platform,
            title,
            content,
            tone: tone || "professional",
          });
          return { platform, success: true, ...result };
        } catch (error) {
          return { 
            platform, 
            success: false, 
            error: error instanceof Error ? error.message : "Failed" 
          };
        }
      })
    );

    res.json({
      success: true,
      data: { posts: results },
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("[SEO AI] Bulk generate error:", error);
    throw ApiError.internal("Gagal membuat post bulk");
  }
}));

/**
 * GET /api/ai/seo/hashtags
 * Get suggested hashtags for construction/renovation industry
 */
router.get("/hashtags", (_req: Request, res: Response) => {
  const hashtags = {
    general: [
      "#SanataConstruction",
      "#KonstruksiIndonesia",
      "#RenovasiRumah",
      "#RumahIdaman",
      "#ProyekBerkualitas",
    ],
    construction: [
      "#KonstruksiRumah",
      "#BangunRumah",
      "#JasaKonstruksi",
      "#RenovasiRumah",
      "#Pembangunan",
    ],
    renovation: [
      "#RenovasiRumah",
      "#RumahBaru",
      "#InteriorRumah",
      "#DesainRumah",
      "#RumahMinimalis",
    ],
    business: [
      "#KontraktorProfesional",
      "#UsahaKonstruksi",
      "#IndustriKonstruksi",
      "#ProyekIndonesia",
    ],
  };

  res.json({
    success: true,
    data: hashtags,
  });
});

/**
 * POST /api/ai/seo/social/analyze
 * Analisis Social SEO caption untuk satu platform.
 *
 * Analyzer deterministik — tidak memakai API AI berbayar, jadi tidak
 * menambah tagihan kuota. Endpoint ini memakai daftar platform sendiri
 * (enam platform checker) dan sengaja TIDAK digabung dengan
 * `generatePostSchema` milik endpoint generate-post di atas.
 */
router.post("/social/analyze", socialSeoController.analyze);

/**
 * GET /api/ai/seo/social/platforms
 * Metadata field yang wajib diperiksa per platform.
 */
router.get("/social/platforms", socialSeoController.platforms);

export default router;
