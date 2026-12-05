/**
 * Runtime Jadwal Scraping Topik Media Sosial.
 *
 * Sisi runtime dari fitur jadwal scraping topik: mendaftarkan task cron
 * untuk setiap jadwal aktif, menjalankan pencarian topik, lalu menyimpan
 * hasilnya ke tabel `SocialTopic` dan mencatat log eksekusi.
 *
 * Service ini bisa hidup-mati tanpa merusak data — status jadwal ada di
 * database, task cron hanya cermin dari database. Setelah backend restart,
 * `startTopicScheduler()` membaca ulang seluruh jadwal aktif dari database.
 *
 * Terpisah dari `scrapeScheduler.service.ts` (jadwal scraping harga):
 * kegagalan satu scheduler tidak boleh mematikan yang lain.
 */

import * as cron from "node-cron";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { searchTopics, persistTopics } from "@/services/socialTopic.service";
import {
  computeNextRun,
  readSources,
  recordRun,
} from "@/services/socialTopicSchedule.service";

/* -------------------------------------------------------------------------
 * State
 * ---------------------------------------------------------------------- */

/**
 * Task cron yang sedang terdaftar, dipetakan lewat id jadwal.
 *
 * Dipakai supaya jadwal yang diubah/dinonaktifkan bisa dilepas tanpa
 * mengganggu task lain.
 */
const activeTasks = new Map<string, cron.ScheduledTask>();

/** Jadwal yang sedang dieksekusi — mencegah tumpang tindih. */
const runningSchedules = new Set<string>();

/**
 * Waktu eksekusi terakhir per jadwal (epoch ms).
 *
 * Scraping topik memakai Chromium headless — itu mahal. Dua eksekusi yang
 * tumpang tindih ke host yang sama bisa memicu rate limit atau blokir IP.
 * `noOverlap` pada node-cron hanya mencegah tumpang tindih untuk SATU
 * jadwal — tidak antar jadwal.
 */
const lastRunAtMap = new Map<string, number>();

/**
 * Ambang minimum jeda antar eksekusi (menit).
 *
 * Lebih longgar daripada scheduler harga (2 menit) karena sumber topik
 * (Instagram / Threads) lebih tolerant terhadap polling berkala, tapi tetap
 * perlu jeda supaya tidak membebani Chromium.
 */
const MIN_RUN_GAP_MINUTES = 10;

/* -------------------------------------------------------------------------
 * Eksekusi
 * ---------------------------------------------------------------------- */

/**
 * Menjalankan satu jadwal scraping topik.
 *
 * Alur:
 * 1. Ambil konfigurasi jadwal dari database.
 * 2. Cari topik pada sumber yang dipilih.
 * 3. Simpan hasilnya ke `SocialTopic` bila `saveTopics` aktif.
 * 4. Perbarui status jadwal + tulis log eksekusi.
 *
 * Kegagalan di langkah mana pun TIDAK melempar keluar — status gagal
 * dicatat di database supaya user bisa melihat sendiri apa yang salah.
 */
export async function runSchedule(
  scheduleId: string,
  options?: { manual?: boolean }
): Promise<void> {
  // Cegah eksekusi tumpang tindih untuk jadwal yang sama.
  if (runningSchedules.has(scheduleId)) {
    logger.warn(`[topic-scheduler] Jadwal ${scheduleId} masih berjalan — dilewati`);
    return;
  }

  // Jeda minimum antar eksekusi otomatis.
  //
  // Berlaku hanya untuk pemicu cron. Eksekusi manual (tombol "Jalankan
  // sekarang") harus selalu bisa jalan — kalau tidak, user tidak pernah
  // bisa mencoba ulang jadwal yang gagal.
  if (!options?.manual) {
    const lastRun = lastRunAtMap.get(scheduleId);
    if (lastRun !== undefined) {
      const gapMs = Date.now() - lastRun;
      if (gapMs < MIN_RUN_GAP_MINUTES * 60 * 1000) {
        logger.warn(
          `[topic-scheduler] Jadwal ${scheduleId} dilewati — jeda minimum ${MIN_RUN_GAP_MINUTES} menit belum terpenuhi`
        );
        return;
      }
    }
  }

  runningSchedules.add(scheduleId);
  lastRunAtMap.set(scheduleId, Date.now());

  const startedAt = new Date();

  try {
    const schedule = await prisma.socialTopicSchedule.findUnique({
      where: { id: scheduleId },
    });

    if (!schedule) {
      await recordRun({
        scheduleId: null,
        status: "FAILED",
        message: "Jadwal tidak ditemukan di database",
        startedAt,
      });
      return;
    }

    if (!schedule.isActive) {
      await recordRun({
        scheduleId: schedule.id,
        status: "FAILED",
        message: "Jadwal dinonaktifkan — eksekusi dilewati",
        startedAt,
      });
      return;
    }

    const sources = readSources(schedule.sources);
    if (sources.length === 0) {
      await failSchedule(
        schedule.id,
        startedAt,
        "Tidak ada sumber riset valid pada jadwal ini"
      );
      return;
    }

    // -----------------------------------------------------------------
    // 1. Cari topik
    // -----------------------------------------------------------------
    const result = await searchTopics({
      keyword: schedule.keyword,
      sources,
      limit: schedule.limitPerSource,
    });

    if (result.items.length === 0) {
      const sourceErrors = result.errors.map((e) => `${e.source}: ${e.message}`);
      await failSchedule(
        schedule.id,
        startedAt,
        sourceErrors.length > 0
          ? `Tidak ada topik ditemukan. ${sourceErrors.join("; ")}`
          : `Tidak ada topik ditemukan untuk "${schedule.keyword}"`
      );
      return;
    }

    // -----------------------------------------------------------------
    // 2. Simpan ke SocialTopic
    // -----------------------------------------------------------------
    let savedCount = 0;
    let failedCount = 0;
    if (schedule.saveTopics) {
      const saved = await persistTopics(result.items, schedule.keyword);
      savedCount = saved.created + saved.updated;
      failedCount = saved.failed.length;
    }

    // -----------------------------------------------------------------
    // 3. Perbarui status jadwal + log
    // -----------------------------------------------------------------
    const topicCount = result.items.length;
    const summary = [
      `${topicCount} topik ditemukan`,
      schedule.saveTopics ? `${savedCount} tersimpan` : "tidak disimpan",
    ];
    if (result.errors.length > 0) {
      summary.push(`${result.errors.length} sumber bermasalah`);
    }
    // Topik yang gagal disimpan dilaporkan, bukan disembunyikan — kalau
    // tidak, jadwal terlihat sukses padahal ada data yang hilang.
    if (failedCount > 0) {
      summary.push(`${failedCount} gagal disimpan`);
    }

    await prisma.socialTopicSchedule.update({
      where: { id: schedule.id },
      data: {
        lastRunAt: new Date(),
        lastStatus: "SUCCESS",
        lastMessage: summary.join(" — "),
        lastTopicCount: topicCount,
        nextRunAt: computeNextRun(schedule.cronExpression),
      },
    });

    await recordRun({
      scheduleId: schedule.id,
      status: "SUCCESS",
      topicCount,
      savedCount: schedule.saveTopics ? savedCount : 0,
      message: summary.join(" — "),
      startedAt,
    });

    logger.info(
      `[topic-scheduler] Jadwal "${schedule.name}" sukses: ${topicCount} topik`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error(`[topic-scheduler] Jadwal ${scheduleId} gagal:`, error);
    await failSchedule(scheduleId, startedAt, message);
  } finally {
    runningSchedules.delete(scheduleId);
  }
}

/**
 * Tandai jadwal gagal dan catat lognya.
 *
 * Fungsi ini tidak melempar error — kegagalan pencatatan tidak boleh
 * menutupi akar masalah (yaitu scraping-nya yang gagal).
 */
async function failSchedule(
  scheduleId: string,
  startedAt: Date,
  message: string
): Promise<void> {
  try {
    await prisma.socialTopicSchedule.update({
      where: { id: scheduleId },
      data: {
        lastRunAt: new Date(),
        lastStatus: "FAILED",
        lastMessage: message.slice(0, 500),
      },
    });

    await recordRun({
      scheduleId,
      status: "FAILED",
      message: message.slice(0, 500),
      startedAt,
    });
  } catch (error) {
    logger.error("[topic-scheduler] Gagal mencatat status gagal:", error);
  }
}

/* -------------------------------------------------------------------------
 * Registrasi cron
 * ---------------------------------------------------------------------- */

/**
 * Daftarkan satu jadwal sebagai task cron.
 *
 * Task yang sudah terdaftar untuk id yang sama dilepas dulu supaya
 * perubahan konfigurasi (cron, kata kunci, sumber) benar-benar berlaku —
 * kalau tidak, task lama masih berjalan dengan konfigurasi lama.
 */
export async function registerScheduleTask(scheduleId: string): Promise<void> {
  const existing = activeTasks.get(scheduleId);
  if (existing) {
    existing.destroy();
    activeTasks.delete(scheduleId);
  }

  const schedule = await prisma.socialTopicSchedule.findUnique({
    where: { id: scheduleId },
  });

  if (!schedule || !schedule.isActive) return;

  if (!cron.validate(schedule.cronExpression)) {
    logger.warn(
      `[topic-scheduler] Ekspresi cron tidak valid pada jadwal "${schedule.name}": ${schedule.cronExpression}`
    );
    return;
  }

  const task = cron.schedule(
    schedule.cronExpression,
    async () => {
      await runSchedule(scheduleId);
    },
    {
      name: `topic-scrape-${schedule.id}`,
      timezone: schedule.timezone || "Asia/Jakarta",
      // Cegah dua eksekusi tumpang tindih untuk jadwal yang sama.
      noOverlap: true,
    }
  );

  activeTasks.set(scheduleId, task);

  // Simpan waktu eksekusi berikutnya supaya UI bisa menampilkannya
  // tanpa perlu menghitung ulang di frontend.
  const next = task.getNextRun();
  if (next) {
    await prisma.socialTopicSchedule
      .update({ where: { id: scheduleId }, data: { nextRunAt: next } })
      .catch(() => undefined);
  }

  logger.info(
    `[topic-scheduler] Jadwal "${schedule.name}" terdaftar (${schedule.cronExpression}, ${schedule.timezone})`
  );
}

/**
 * Lepaskan task cron sebuah jadwal (dipakai saat jadwal dinonaktifkan
 * atau dihapus).
 */
export function unregisterScheduleTask(scheduleId: string): void {
  const task = activeTasks.get(scheduleId);
  if (task) {
    task.destroy();
    activeTasks.delete(scheduleId);
  }
  lastRunAtMap.delete(scheduleId);
}

/**
 * Jalankan ulang seluruh task cron dari database.
 *
 * Dipanggil saat backend start supaya jadwal aktif kembali berjalan tanpa
 * perlu restart manual setiap kali server dinyalakan.
 */
export async function reloadAllScheduleTasks(): Promise<void> {
  const schedules = await prisma.socialTopicSchedule.findMany({
    where: { isActive: true },
  });

  for (const schedule of schedules) {
    await registerScheduleTask(schedule.id);
  }

  logger.info(
    `[topic-scheduler] ${schedules.length} jadwal aktif terdaftar dari database`
  );
}

/**
 * Hentikan seluruh task cron (dipanggil saat proses backend shutting down).
 */
export function stopAllScheduleTasks(): void {
  for (const [, task] of activeTasks) {
    task.destroy();
  }
  activeTasks.clear();
  lastRunAtMap.clear();
}

/**
 * Status runtime scheduler — dipakai endpoint kesehatan.
 */
export function getSchedulerStatus() {
  return {
    registeredTasks: activeTasks.size,
    runningSchedules: runningSchedules.size,
    minRunGapMinutes: MIN_RUN_GAP_MINUTES,
  };
}
