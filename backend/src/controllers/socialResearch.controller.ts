/**
 * Controller riset topik konstruksi.
 *
 * Terpisah dari `socialTopic.controller.ts` karena modul ini punya sumber
 * dan status sendiri; flow Riset Topik lama tidak boleh berubah.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as researchService from "@/services/socialResearch/research.service";
import * as sourceService from "@/services/socialResearch/source.service";
import * as leadBridgeService from "@/services/socialResearch/leadBridge/service";
import {
  researchPromoteSchema,
  researchSearchSchema,
  researchSourceCreateSchema,
  researchSourceUpdateSchema,
} from "@/validators/socialResearch.validator";

/** GET /api/social-topics/research/sources */
export const listSources = asyncHandler(async (_req: Request, res: Response) => {
  const data = await sourceService.listResearchSources();
  res.json({ success: true, data });
});

/** POST /api/social-topics/research/sources */
export const createSource = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSourceCreateSchema.parse(req.body);
  const data = await sourceService.createResearchSource(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ResearchSource",
    entityId: data.id,
    meta: { kind: data.kind, identifier: data.identifier },
  });

  res.status(201).json({ success: true, data });
});

/** PUT /api/social-topics/research/sources/:id */
export const updateSource = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSourceUpdateSchema.parse(req.body);
  const data = await sourceService.updateResearchSource(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ResearchSource",
    entityId: data.id,
    meta: { kind: data.kind, identifier: data.identifier },
  });

  res.json({ success: true, data });
});

/** DELETE /api/social-topics/research/sources/:id */
export const deleteSource = asyncHandler(async (req: Request, res: Response) => {
  await sourceService.deleteResearchSource(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ResearchSource",
    entityId: req.params.id,
  });

  res.json({ success: true });
});

/** POST /api/social-topics/research/sources/:id/probe */
export const probeSource = asyncHandler(async (req: Request, res: Response) => {
  const data = await sourceService.probeResearchSource(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ResearchSource",
    entityId: req.params.id,
    meta: { status: data.status, itemCount: data.itemCount },
  });

  res.json({ success: true, data });
});

/** POST /api/social-topics/research/search */
export const searchResearch = asyncHandler(async (req: Request, res: Response) => {
  const input = researchSearchSchema.parse(req.body);
  const result = await researchService.runResearch({
    keyword: input.keyword,
    sourceIds: input.sourceIds,
    expand: input.expand,
    limitPerSource: input.limitPerSource,
    limit: input.limit,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialTopic",
    entityId: `research:${input.keyword}`,
    meta: {
      keyword: input.keyword,
      found: result.items.length,
      sources: result.sources.length,
    },
  });

  res.json({ success: true, data: result });
});

/**
 * POST /api/social-topics/research/promote-leads
 *
 * Menjalankan riset lalu mengubah hasilnya jadi prospek CRM.
 *
 * Hanya sumber yang author-nya benar-benar identitas orang yang
 * dipromosikan (Mastodon & penulis RSS). Item lain **tidak** hilang
 * diam-diam — jumlahnya dikembalikan per alasan.
 */
export const promoteLeads = asyncHandler(async (req: Request, res: Response) => {
  const input = researchPromoteSchema.parse(req.body);

  const riset = await researchService.runResearch({
    keyword: input.keyword,
    sourceIds: input.sourceIds,
    expand: input.expand,
    limitPerSource: input.limitPerSource,
    limit: input.limit,
  });

  const hasil = await leadBridgeService.promoteResearchLeads({
    items: riset.items,
    keyword: input.keyword,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "ScrapedLeadProfile",
    entityId: `promote:${input.keyword}`,
    meta: {
      keyword: input.keyword,
      promoted: hasil.promoted,
      contactsCreated: hasil.contactsCreated,
      skipped: hasil.skipped,
    },
  });

  res.json({ success: true, data: hasil });
});
