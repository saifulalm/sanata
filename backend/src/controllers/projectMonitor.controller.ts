/**
 * Controller pantauan proyek konstruksi.
 *
 * Terpisah dari `growthEngine.controller.ts` karena domainnya berbeda:
 * Growth Engine = tren viral + broadcast; Project Monitor = orang yang
 * sedang membangun + prospek CRM.
 */

import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { asyncHandler } from "@/utils/asyncHandler";
import { ApiError } from "@/utils/ApiError";
import { recordAudit } from "@/services/auditLog.service";
import { logger } from "@/lib/logger";
import {
  listSignals,
  promoteSignal,
} from "@/services/projectMonitor/service";
import {
  registerProjectWatchTask,
  runProjectWatch,
  unregisterProjectWatchTask,
} from "@/services/projectMonitor/scheduler";
import { deriveTags, normalizeHandle } from "@/services/projectMonitor/signals";
import {
  projectSignalListSchema,
  projectWatchCreateSchema,
  projectWatchRunSchema,
  projectWatchUpdateSchema,
} from "@/validators/projectMonitor.validator";
import { prisma } from "@/lib/prisma";

/**
 * Menormalkan daftar handle Instagram menjadi bentuk kanonik.
 *
 * Handle disimpan tanpa "@" dan lowercase, supaya dedup antar watch
 * konsisten (lihat `normalizeHandle`).
 */
function normalizeHandles(handles: string[]): string[] {
  return Array.from(
    new Set(
      handles
        .map((handle) => normalizeHandle(handle))
        .filter((handle): handle is string => Boolean(handle))
    )
  );
}

/** GET /api/project-monitor/watches */
export const listWatches = asyncHandler(async (_req: Request, res: Response) => {
  const data = await prisma.projectWatch.findMany({ orderBy: { createdAt: "desc" } });
  res.json({ success: true, data });
});

/** POST /api/project-monitor/watches */
export const createWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchCreateSchema.parse(req.body);
  const tags = deriveTags(input.keyword);
  const handles = normalizeHandles(input.instagramHandles);

  const data = await prisma.projectWatch.create({
    data: {
      name: input.name,
      keyword: input.keyword,
      tags,
      instagramHandles: handles,
      cronExpression: input.cronExpression ?? "17 6 * * *",
      timezone: input.timezone ?? "Asia/Jakarta",
      createdById: req.user!.sub,
    },
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ProjectWatch",
    entityId: data.id,
    meta: { keyword: input.keyword, tags, instagramHandles: handles },
  });

  // Daftarkan jadwal cron-nya supaya pantauan berjalan otomatis —
  // tanpa restart backend.
  await registerProjectWatchTask(data.id).catch((error) => {
    logger.warn(
      `[project-monitor] Gagal mendaftarkan jadwal pantauan "${data.name}":`,
      error
    );
  });

  res.status(201).json({ success: true, data });
});

/** PATCH /api/project-monitor/watches/:id */
export const updateWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchUpdateSchema.parse(req.body);

  const existing = await prisma.projectWatch.findUnique({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!existing) {
    throw ApiError.notFound("Pantauan tidak ditemukan.");
  }

  const data = await prisma.projectWatch.update({
    where: { id: req.params.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.keyword !== undefined
        ? { keyword: input.keyword, tags: deriveTags(input.keyword) }
        : {}),
      ...(input.instagramHandles !== undefined
        ? { instagramHandles: normalizeHandles(input.instagramHandles) }
        : {}),
      ...(input.cronExpression !== undefined ? { cronExpression: input.cronExpression } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
    },
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ProjectWatch",
    entityId: data.id,
  });

  // Konfigurasi cron bisa berubah — daftar ulang task-nya.
  await registerProjectWatchTask(data.id).catch((error) => {
    logger.warn(
      `[project-monitor] Gagal memperbarui jadwal pantauan "${data.name}":`,
      error
    );
  });

  res.json({ success: true, data });
});

/** DELETE /api/project-monitor/watches/:id */
export const deleteWatch = asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.projectWatch.findUnique({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!existing) {
    throw ApiError.notFound("Pantauan tidak ditemukan.");
  }

  await prisma.projectWatch.delete({ where: { id: req.params.id } });

  // Lepas task cron-nya — watch yang sudah tak ada tak boleh tetap
  // terjadwal.
  unregisterProjectWatchTask(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ProjectWatch",
    entityId: req.params.id,
  });

  res.json({ success: true });
});

/**
 * POST /api/project-monitor/watches/:id/run
 *
 * Menjalankan satu siklus pantauan: discovery → persistensi.
 */
export const runWatch = asyncHandler(async (req: Request, res: Response) => {
  const input = projectWatchRunSchema.parse(req.body);

  const watch = await prisma.projectWatch.findUnique({ where: { id: req.params.id } });
  if (!watch) {
    throw ApiError.notFound("Pantauan tidak ditemukan.");
  }

  // Jalur manual & jalur terjadwal memakai fungsi yang SAMA — sehingga
  // perilakunya identik (termasuk pembersihan retensi).
  const hasil = await runProjectWatch(watch.id, {
    limit: input.limit,
    maxComments: input.maxComments,
    includeOpenSources: input.includeOpenSources,
    deadlineMs: input.deadlineMs,
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ProjectWatchRun",
    entityId: watch.id,
    meta: { keyword: watch.keyword, ...hasil.persist },
  });

  res.json({ success: true, data: hasil });
});

/** GET /api/project-monitor/signals */
export const listProjectSignals = asyncHandler(async (req: Request, res: Response) => {
  const query = projectSignalListSchema.parse(req.query);
  const result = await listSignals(query);
  res.json({
    success: true,
    data: result.data,
    meta: { total: result.total, limit: query.limit, offset: query.offset },
  });
});

/** POST /api/project-monitor/signals/:id/promote */
export const promoteProjectSignal = asyncHandler(async (req: Request, res: Response) => {
  const result = await promoteSignal(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "ScrapedLeadProfile",
    entityId: result.leadId,
    meta: { signalId: req.params.id },
  });

  res.json({ success: true, data: result });
});

/**
 * GET /api/project-monitor/sources/status
 *
 * Status tiap sumber — termasuk yang ditolak robots.txt DAN yang aktif.
 *
 * Sumber aktif diambil dari `ProjectWatch.lastOutcomes` (run terakhir),
 * lalu digabung dengan daftar sumber yang diblokir. Sumber aktif yang
 * belum pernah dijalankan tampil dengan status "BELUM_DIJALANKAN" —
 * bukan "0 hasil" yang menyesatkan.
 */
export const listSourceStatus = asyncHandler(async (_req: Request, res: Response) => {
  const { mergeSourceOutcomes } = await import("@/services/projectMonitor/sourceStatus");

  // Ambil outcome run terakhir dari seluruh pantauan. Watch terbaru
  // yang punya outcome menang — itu run paling baru.
  const watches = await prisma.projectWatch.findMany({
    where: { lastOutcomes: { not: Prisma.DbNull } },
    select: { lastOutcomes: true, lastRunAt: true },
    orderBy: { lastRunAt: "desc" },
  });

  const merged = mergeSourceOutcomes(watches[0]?.lastOutcomes ?? null);

  res.json({ success: true, data: merged });
});
