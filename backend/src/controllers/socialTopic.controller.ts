/**
 * Controller riset topik & notifikasi admin.
 *
 * Semua endpoint dilindungi JWT + role ADMIN/EDITOR.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/services/auditLog.service";
import * as topicService from "@/services/socialTopic.service";
import { listMetaSessionStatuses } from "@/services/socialTopic/session.service";
import * as topicScheduleService from "@/services/socialTopicSchedule.service";
import * as topicScheduler from "@/services/socialTopicScheduler.service";
import * as notificationService from "@/services/adminNotification.service";
import {
  adminNotificationListSchema,
  topicListSchema,
  topicScrapeSchema,
  topicScheduleCreateSchema,
  topicScheduleListSchema,
  topicScheduleRunListSchema,
  topicScheduleUpdateSchema,
  topicSearchSchema,
} from "@/validators/socialTopic.validator";

/**
 * GET /api/social-topics/sources
 * Daftar sumber riset beserta kemampuannya.
 */
export const listSources = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: topicService.TOPIC_SOURCES });
});

/**
 * POST /api/social-topics/search
 * Cari topik pada beberapa sumber sekaligus.
 */
export const searchTopics = asyncHandler(async (req: Request, res: Response) => {
  const input = topicSearchSchema.parse(req.body);
  const result = await topicService.searchTopics({
    keyword: input.keyword,
    sources: input.sources,
    limit: input.limit,
  });

  let saved = { created: 0, updated: 0, failed: [] as Array<{ url: string; message: string }> };
  if (input.save && result.items.length > 0) {
    saved = await topicService.persistTopics(result.items, input.keyword);
  }

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialTopic",
    entityId: `search:${input.keyword}`,
    meta: { keyword: input.keyword, sources: input.sources, found: result.items.length },
  });

  res.json({
    success: true,
    data: {
      items: result.items,
      errors: result.errors,
      // Status per sumber — panel menampilkan ini supaya admin tahu
      // sumber mana yang error, butuh login, atau memang sepi.
      //
      // `items` per sumber sengaja TIDAK ikut dikirim: outcome cuma
      // butuh status + jumlah. Mengirimnya berarti menggandakan isi
      // payload (item yang sama sudah ada di `items`).
      outcomes: result.outcomes.map((o) => ({
        source: o.source,
        label: o.label,
        status: o.status,
        count: o.count,
        message: o.message,
        degraded: o.degraded,
      })),
      saved,
    },
  });
});

/**
 * GET /api/social-topics/session-status
 * Status sesi Meta (Instagram / Threads / Facebook).
 *
 * Endpoint ini menjawab pertanyaan "kenapa hasilnya 0?" — admin bisa
 * lihat akun mana yang sudah terhubung dan mana yang belum, tanpa harus
 * menebak dari output scraping.
 */
export const listSessionStatus = asyncHandler(
  async (_req: Request, res: Response) => {
    const statuses = await listMetaSessionStatuses();
    res.json({ success: true, data: statuses });
  }
);

/**
 * POST /api/social-topics/scrape
 * Scrape satu URL halaman publik (web umum atau halaman Facebook).
 */
export const scrapeTopic = asyncHandler(async (req: Request, res: Response) => {
  const input = topicScrapeSchema.parse(req.body);

  const items = req.body.url.includes("facebook.com")
    ? await topicService.fetchFacebookTopics(input.url, input.limit)
    : await topicService.fetchWebTopics(input.url, input.keyword ?? "", input.limit);

  let saved = { created: 0, updated: 0, failed: [] as Array<{ url: string; message: string }> };
  if (input.save && items.length > 0) {
    saved = await topicService.persistTopics(items, input.keyword ?? null);
  }

  res.json({ success: true, data: { items, saved } });
});

/**
 * GET /api/social-topics
 * Daftar topik yang tersimpan di database.
 */
export const listTopics = asyncHandler(async (req: Request, res: Response) => {
  const query = topicListSchema.parse(req.query);
  const topics = await topicService.listStoredTopics(query);
  res.json({ success: true, data: topics });
});

/**
 * GET /api/social-topics/stats
 * Jumlah topik tersimpan per platform.
 *
 * Terpisah dari `GET /api/social-topics` karena daftar diambil dengan
 * batas (limit 50) sedangkan kartu statistik butuh hitungan TOTAL.
 */
export const topicStats = asyncHandler(async (_req: Request, res: Response) => {
  const [byPlatform, total, relevant] = await Promise.all([
    topicService.countTopicsByPlatform(),
    prisma.socialTopic.count(),
    prisma.socialTopic.count({ where: { relevance: { gte: 60 } } }),
  ]);
  res.json({ success: true, data: { byPlatform, total, relevant } });
});

/**
 * DELETE /api/social-topics/:id
 * Hapus satu topik tersimpan.
 */
export const deleteTopic = asyncHandler(async (req: Request, res: Response) => {
  await topicService.deleteStoredTopic(req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});

/* -------------------------- Jadwal scraping topik ------------------------ */

/**
 * GET /api/social-topics/schedules
 * Daftar jadwal scraping topik + ringkasan + status runtime scheduler.
 */
export const listSchedules = asyncHandler(async (req: Request, res: Response) => {
  const query = topicScheduleListSchema.parse(req.query);
  const [schedules, summary, schedulerStatus] = await Promise.all([
    topicScheduleService.listSchedules({ includeInactive: query.includeInactive }),
    topicScheduleService.getScheduleSummary(),
    Promise.resolve(topicScheduler.getSchedulerStatus()),
  ]);

  res.json({
    success: true,
    data: schedules.map((schedule) => ({
      ...schedule,
      sources: topicScheduleService.readSources(schedule.sources),
    })),
    meta: { summary, scheduler: schedulerStatus },
  });
});

/**
 * GET /api/social-topics/schedules/:id
 * Detail satu jadwal beserta log eksekusi terakhir.
 */
export const getSchedule = asyncHandler(async (req: Request, res: Response) => {
  const schedule = await topicScheduleService.getScheduleById(req.params.id);
  res.json({
    success: true,
    data: {
      ...schedule,
      sources: topicScheduleService.readSources(schedule.sources),
    },
  });
});

/**
 * POST /api/social-topics/schedules
 * Buat jadwal baru.
 */
export const createSchedule = asyncHandler(async (req: Request, res: Response) => {
  const input = topicScheduleCreateSchema.parse(req.body);

  const schedule = await topicScheduleService.createSchedule(input, {
    createdById: req.user?.sub ?? null,
  });

  // Daftarkan task cron supaya jadwal langsung aktif.
  await topicScheduler.registerScheduleTask(schedule.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "SocialTopicSchedule",
    entityId: schedule.id,
    meta: {
      keyword: schedule.keyword,
      sources: topicScheduleService.readSources(schedule.sources),
      cronExpression: schedule.cronExpression,
    },
  });

  res.status(201).json({
    success: true,
    data: {
      ...schedule,
      sources: topicScheduleService.readSources(schedule.sources),
    },
  });
});

/**
 * PUT /api/social-topics/schedules/:id
 * Perbarui jadwal.
 */
export const updateSchedule = asyncHandler(async (req: Request, res: Response) => {
  const input = topicScheduleUpdateSchema.parse(req.body);

  const schedule = await topicScheduleService.updateSchedule(req.params.id, input);

  // Lepas + daftarkan ulang task cron supaya konfigurasi baru berlaku.
  // Jadwal yang dinonaktifkan tak didaftarkan ulang.
  topicScheduler.unregisterScheduleTask(schedule.id);
  await topicScheduler.registerScheduleTask(schedule.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "SocialTopicSchedule",
    entityId: schedule.id,
    meta: { isActive: schedule.isActive },
  });

  res.json({
    success: true,
    data: {
      ...schedule,
      sources: topicScheduleService.readSources(schedule.sources),
    },
  });
});

/**
 * DELETE /api/social-topics/schedules/:id
 * Hapus jadwal. Log eksekusi tetap tersimpan (ON DELETE SET NULL).
 */
export const deleteSchedule = asyncHandler(async (req: Request, res: Response) => {
  await topicScheduleService.deleteSchedule(req.params.id);
  topicScheduler.unregisterScheduleTask(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "SocialTopicSchedule",
    entityId: req.params.id,
  });

  res.json({ success: true, data: { id: req.params.id } });
});

/**
 * POST /api/social-topics/schedules/:id/run
 * Jalankan jadwal sekarang (manual), terlepas dari jadwal cron.
 */
export const runSchedule = asyncHandler(async (req: Request, res: Response) => {
  // Pastikan jadwal ada — kalau tidak, balas 404, bukan diam-diam 200.
  await topicScheduleService.getScheduleById(req.params.id);

  await topicScheduler.runSchedule(req.params.id, { manual: true });

  const schedule = await topicScheduleService.getScheduleById(req.params.id);
  const runs = await topicScheduleService.listRuns({
    scheduleId: schedule.id,
    limit: 1,
  });

  res.json({
    success: true,
    data: {
      ...schedule,
      sources: topicScheduleService.readSources(schedule.sources),
    },
    meta: { lastRun: runs[0] ?? null },
  });
});

/**
 * GET /api/social-topics/schedules/runs
 * Log eksekusi jadwal (terbaru lebih dulu).
 */
export const listScheduleRuns = asyncHandler(async (req: Request, res: Response) => {
  const query = topicScheduleRunListSchema.parse(req.query);
  const runs = await topicScheduleService.listRuns(query);
  res.json({ success: true, data: runs });
});

/**
 * GET /api/admin-notifications
 * Daftar notifikasi untuk staf internal admin.
 */
export const listNotifications = asyncHandler(async (req: Request, res: Response) => {
  const query = adminNotificationListSchema.parse(req.query);
  const result = await notificationService.listAdminNotifications(query);
  res.json({ success: true, data: result.notifications, meta: { unreadCount: result.unreadCount } });
});

/**
 * GET /api/admin-notifications/unread-count
 * Jumlah notifikasi belum dibaca — untuk lencana sidebar.
 */
export const unreadCount = asyncHandler(async (_req: Request, res: Response) => {
  const count = await notificationService.countUnreadAdminNotifications();
  res.json({ success: true, data: { count } });
});

/**
 * PATCH /api/admin-notifications/:id/read
 * Tandai satu notifikasi sebagai dibaca.
 */
export const markRead = asyncHandler(async (req: Request, res: Response) => {
  await notificationService.markAdminNotificationRead(req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});

/**
 * POST /api/admin-notifications/read-all
 * Tandai semua notifikasi sebagai dibaca.
 */
export const markAllRead = asyncHandler(async (_req: Request, res: Response) => {
  const count = await notificationService.markAllAdminNotificationsRead();
  res.json({ success: true, data: { count } });
});

/**
 * DELETE /api/admin-notifications/:id
 * Hapus satu notifikasi.
 */
export const removeNotification = asyncHandler(async (req: Request, res: Response) => {
  await notificationService.deleteAdminNotification(req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});
