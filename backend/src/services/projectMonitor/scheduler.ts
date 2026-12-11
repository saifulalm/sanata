/**
 * Scheduler pantauan proyek — menjalankan watch secara harian.
 *
 * Pola mengikuti `socialTopicScheduler.service.ts`: `node-cron` dengan
 * `noOverlap: true`, zona waktu IANA, dan `nextRunAt` yang dihitung
 * server lalu disimpan agar UI konsisten.
 *
 * Jeda antar permintaan handled di lapis discovery
 * (`discovery/hostThrottle.ts`), bukan di sini — supaya pemanggilan
 * manual dari panel juga aman terhadap rate limit Meta.
 */

import * as cron from "node-cron";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_RUN_DEADLINE_MS,
  collectSourceOutcomes,
} from "@/services/projectMonitor/discovery";
import { persistDiscoveredItems, type PersistResult } from "@/services/projectMonitor/service";
import { purgeStaleSignals } from "@/services/projectMonitor/retention.service";
import { deriveTags } from "@/services/projectMonitor/signals";
import { emitProjectMonitorProgress } from "@/lib/socket";
import type { ProjectSourceOutcome } from "@/services/projectMonitor/types";

/** Task cron yang sedang aktif, kunci = watchId. */
const activeTasks = new Map<string, cron.ScheduledTask>();

/**
 * Jumlah item per sumber per eksekusi.
 *
 * Default 4 (sebelumnya 10). Dengan gerbang jeda 20 detik per request
 * Meta, limit 10 menjanjikan run belasan menit — admin tak perlu
 * menunggu itu. Admin tetap bisa menaikkan limit manual bila punya waktu.
 */
const DEFAULT_LIMIT = 4;

/** Jumlah komentar per post. */
const DEFAULT_MAX_COMMENTS = 8;

/**
 * Memeriksa apakah ekspresi cron valid.
 *
 * Mengungkus `cron.validate` supaya seluruh pemakaian konsisten.
 */
export function isValidProjectCron(expression: string): boolean {
  if (!expression || !expression.trim()) return false;
  return cron.validate(expression);
}

/**
 * Menjalankan satu siklus pantauan.
 *
 * Dipakai oleh scheduler maupun pemanggilan manual dari panel — sehingga
 * keduanya punya perilaku identik (termasuk pembersihan retensi).
 */
export interface ProjectWatchRunResult {
  /** Jumlah signal baru yang tersimpan. */
  signals: number;
  /** Jumlah prospek baru yang dibuat. */
  leads: number;
  /** Rincian persistensi (diperbarui/dilewati). */
  persist: PersistResult;
  /** Status tiap sumber yang dijalankan. */
  outcomes: ProjectSourceOutcome[];
}

/**
 * Menjalankan satu siklus pantauan.
 *
 * Dipakai oleh scheduler maupun pemanggilan manual dari panel — sehingga
 * keduanya punya perilaku identik (termasuk pembersihan retensi).
 */
export async function runProjectWatch(
  watchId: string,
  options?: {
    limit?: number;
    maxComments?: number;
    includeOpenSources?: boolean;
    /** Batas waktu keseluruhan run (ms). */
    deadlineMs?: number;
  }
): Promise<ProjectWatchRunResult> {
  const watch = await prisma.projectWatch.findUnique({ where: { id: watchId } });
  if (!watch) {
    throw new Error("Pantauan tidak ditemukan.");
  }

  const tags = Array.isArray(watch.tags)
    ? (watch.tags as string[])
    : deriveTags(watch.keyword);
  const handles = Array.isArray(watch.instagramHandles)
    ? (watch.instagramHandles as string[])
    : [];

  emitProjectMonitorProgress({
    phase: "project-watch-started",
    watchId: watch.id,
    watchName: watch.name,
    message: "Pencarian orang yang sedang membangun dimulai.",
  });

  const { items, outcomes } = await collectSourceOutcomes({
    keyword: watch.keyword,
    tags,
    instagramHandles: handles,
    limit: options?.limit ?? DEFAULT_LIMIT,
    maxComments: options?.maxComments ?? DEFAULT_MAX_COMMENTS,
    // Sumber open sengaja tidak dijalankan otomatis — ia lambat
    // (6 sumber × beberapa detik) dan hasilnya jarang jadi signal.
    includeOpenSources: options?.includeOpenSources ?? false,
    // Batas waktu keseluruhan run — sumber yang belum selesai saat
    // deadline tiba berstatus ERROR, hasil parsial tetap disimpan.
    deadlineMs: options?.deadlineMs ?? DEFAULT_RUN_DEADLINE_MS,
  });

  const persist = await persistDiscoveredItems({ watchId: watch.id, items });

  const hasError = outcomes.some((row) => row.status === "ERROR");
  const hasOk = outcomes.some((row) => row.status === "OK");
  const status = hasError ? (hasOk ? "PARTIAL" : "FAILED") : "SUCCESS";

  await prisma.projectWatch.update({
    where: { id: watch.id },
    data: {
      lastRunAt: new Date(),
      lastStatus: status,
      lastMessage: `${persist.signalCreated} signal baru, ${persist.leadCreated} prospek baru`,
      lastSignalCount: persist.signalCreated,
      // Outcome tiap sumber disimpan supaya panel admin bisa menampilkan
      // status sumber AKTIF (Threads/Instagram) — bukan hanya sumber
      // yang diblokir robots.txt.
      lastOutcomes: outcomes as unknown as object,
    },
  });

  // Bersihkan signal lama setelah siklus selesai — bukan sebelum,
  // supaya signal yang baru saja ditemukan tak terhapus.
  await purgeStaleSignals().catch((error) => {
    logger.warn(`[project-monitor] Pembersihan signal lama gagal:`, error);
  });

  emitProjectMonitorProgress({
    phase: "project-watch-finished",
    watchId: watch.id,
    watchName: watch.name,
    signalCount: persist.signalCreated,
    leadCount: persist.leadCreated,
    message: `${persist.signalCreated} signal baru, ${persist.leadCreated} prospek baru`,
  });

  return {
    signals: persist.signalCreated,
    leads: persist.leadCreated,
    persist,
    outcomes,
  };
}

/**
 * Mendaftarkan satu pantauan sebagai task cron.
 *
 * Task yang sudah terdaftar untuk id yang sama dilepas dulu, supaya
 * perubahan konfigurasi cron benar-benar berlaku.
 */
export async function registerProjectWatchTask(watchId: string): Promise<void> {
  const existing = activeTasks.get(watchId);
  if (existing) {
    existing.destroy();
    activeTasks.delete(watchId);
  }

  const watch = await prisma.projectWatch.findUnique({ where: { id: watchId } });
  if (!watch || !watch.isActive) return;

  if (!isValidProjectCron(watch.cronExpression)) {
    logger.warn(
      `[project-monitor] Ekspresi cron tidak valid pada pantauan "${watch.name}": ${watch.cronExpression}`
    );
    return;
  }

  const task = cron.schedule(
    watch.cronExpression,
    async () => {
      try {
        const result = await runProjectWatch(watchId);
        logger.info(
          `[project-monitor] Pantauan "${watch.name}" selesai: ${result.signals} signal, ${result.leads} prospek.`
        );
      } catch (error) {
        logger.error(`[project-monitor] Pantauan "${watch.name}" gagal:`, error);
      }
    },
    {
      name: `project-watch-${watch.id}`,
      timezone: watch.timezone || "Asia/Jakarta",
      // Cegah dua eksekusi tumpang tindih untuk jadwal yang sama.
      noOverlap: true,
    }
  );

  activeTasks.set(watchId, task);

  const next = task.getNextRun();
  if (next) {
    await prisma.projectWatch
      .update({ where: { id: watchId }, data: { nextRunAt: next } })
      .catch(() => undefined);
  }

  logger.info(
    `[project-monitor] Pantauan "${watch.name}" terdaftar (${watch.cronExpression}, ${watch.timezone})`
  );
}

/** Melepas task cron sebuah pantauan. */
export function unregisterProjectWatchTask(watchId: string): void {
  const task = activeTasks.get(watchId);
  if (task) {
    task.destroy();
    activeTasks.delete(watchId);
  }
}

/**
 * Jalankan ulang seluruh task cron dari database.
 *
 * Dipanggil saat backend start supaya jadwal aktif kembali berjalan
 * tanpa perlu restart manual tiap kali server dinyalakan.
 */
export async function reloadAllProjectWatchTasks(): Promise<void> {
  const watches = await prisma.projectWatch.findMany({ where: { isActive: true } });

  for (const watch of watches) {
    try {
      await registerProjectWatchTask(watch.id);
    } catch (error) {
      logger.error(
        `[project-monitor] Gagal mendaftarkan pantauan "${watch.name}":`,
        error
      );
    }
  }

  logger.info(`[project-monitor] ${watches.length} pantauan terdaftar sebagai jadwal.`);
}

/** Melepas seluruh task cron pantauan. */
export function stopAllProjectWatchTasks(): void {
  for (const task of activeTasks.values()) {
    task.destroy();
  }
  activeTasks.clear();
}
