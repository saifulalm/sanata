/**
 * Runtime Jadwal Scraping Harga
 *
 * Sisi runtime dari fitur scraping terjadwal: mendaftarkan task cron untuk
 * setiap jadwal aktif, menjalankan scraping, lalu menyimpan hasilnya ke
 * `HargaReferensi` dan mencatat log eksekusi.
 *
 * Service ini bisa hidup-mati tanpa merusak data — status jadwal ada di
 * database, task cron hanya cermin dari database. Setelah backend restart,
 * `startScrapeScheduler()` membaca ulang seluruh jadwal aktif dari database.
 */

import * as cron from "node-cron";
import { logger } from "@/lib/logger";
import {
  searchAndScrapePrices,
  scrapeFromUrl,
  generateSearchUrl,
} from "@/services/hargaScraper.service";
import {
  bulkCreateHargaReferensi,
  recordHargaHistory,
} from "@/services/hargaReferensi.service";
import {
  computeNextRun,
  recordRun,
} from "@/services/scrapeSchedule.service";
import { prisma } from "@/lib/prisma";

/**
 * Normalkan satuan hasil scraping.
 *
 * Satuan dari `scrapeFromUrl` sudah dinormalkan oleh scraper, tapi satuan
 * dari `searchAndScrapePrices` belum tentu. Guard ini memastikan tidak ada
 * string panjang berisi noise halaman yang tersimpan ke database.
 */
function normalizeScrapedUnit(unit: string | null | undefined): string {
  if (!unit) return "unit";
  const trimmed = unit.trim();
  if (!trimmed) return "unit";
  // Satuan valid adalah satu kata pendek.
  if (trimmed.length > 20) return "unit";
  return trimmed.toLowerCase();
}

// ============================================================================
// State
// ============================================================================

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
 * Dipakai untuk jeda minimum antar eksekusi. Scraping adalah operasi
 * jaringan berat yang mengarah ke host yang sama; dua jadwal yang tumpang
 * tindih bisa memicu rate limit atau blokir IP. `noOverlap` pada node-cron
 * hanya mencegah tumpang tindih untuk SATU jadwal — tidak antar jadwal.
 */
const lastRunAtMap = new Map<string, number>();

/**
 * Ambang minimum jeda antar eksekusi (menit).
 */
const MIN_RUN_GAP_MINUTES = 2;

// ============================================================================
// Eksekusi
// ============================================================================

/**
 * Menjalankan satu jadwal scraping.
 *
 * Alur:
 * 1. Ambil konfigurasi jadwal dari database.
 * 2. Scrape sumber (URL kustom bila ada, searching bila tidak).
 * 3. Simpan hasil ke `HargaReferensi` untuk daerah tujuan.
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
    logger.warn(`[scrape-scheduler] Jadwal ${scheduleId} masih berjalan — dilewati`);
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
          `[scrape-scheduler] Jadwal ${scheduleId} dilewati — jeda minimum ${MIN_RUN_GAP_MINUTES} menit belum terpenuhi`
        );
        return;
      }
    }
  }

  runningSchedules.add(scheduleId);
  lastRunAtMap.set(scheduleId, Date.now());

  const startedAt = new Date();

  try {
    const schedule = await prisma.scrapeSchedule.findUnique({
      where: { id: scheduleId },
      include: { region: true },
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

    // -----------------------------------------------------------------
    // 1. Scrape
    // -----------------------------------------------------------------
    let price: number | null = null;
    let unit: string | null = null;
    let sourceUrl: string | null = schedule.url;
    let itemLabel = schedule.itemName;

    if (schedule.url) {
      // Mode URL kustom: satu halaman produk spesifik.
      const result = await scrapeFromUrl({
        url: schedule.url,
        priceSelector: schedule.priceSelector ?? undefined,
        unitSelector: schedule.unitSelector ?? undefined,
      });
      if (!result.success || !result.data) {
        await failSchedule(schedule.id, startedAt, result.error ?? "Scraping gagal");
        return;
      }
      price = result.data.price;
      unit = result.data.unit;
      itemLabel = result.data.name || schedule.itemName;
    } else {
      // Mode searching: cari item di katalog sumber.
      const results = await searchAndScrapePrices(
        schedule.sourceKey,
        schedule.itemName,
        5
      );
      const success = results.find((r) => r.success && r.price > 0);
      if (!success) {
        const failed = results.find((r) => !r.success);
        await failSchedule(
          schedule.id,
          startedAt,
          failed?.error ?? `Tidak ada hasil untuk "${schedule.itemName}"`
        );
        return;
      }
      price = success.price;
      unit = success.unit;
      sourceUrl = success.url || generateSearchUrl(schedule.sourceKey, schedule.itemName);
    }

    if (price === null || price <= 0) {
      await failSchedule(schedule.id, startedAt, "Harga hasil scraping tidak valid");
      return;
    }

    // Satuan hasil tebakan bisa saja tidak bermakna kalau situsnya tidak punya
    // elemen satuan yang jelas. Memakai satuan "unit" lebih baik daripada
    // menyimpan string panjang berisi noise halaman.
    const safeUnit = normalizeScrapedUnit(unit);

    // -----------------------------------------------------------------
    // 2. Simpan ke harga referensi
    // -----------------------------------------------------------------
    const sourceName = `SCRAPED - ${schedule.sourceKey}`;

    // `bulkCreate` dipakai (bukan `create`) karena baris yang sama bisa
    // sudah ada dari eksekusi sebelumnya. Fungsi itu melakukan update
    // in-place dan hanya menulis riwayat kalau harga benar-benar berubah.
    const result = await bulkCreateHargaReferensi(
      {
        items: [
          {
            itemName: schedule.itemName,
            itemCode: schedule.itemCode,
            unit: safeUnit,
            price: String(price),
            sourceUrl: sourceUrl ?? undefined,
          },
        ],
        regionId: schedule.regionId,
        source: sourceName,
        sourceType: "SCRAPED",
      },
      { changedById: null }
    );

    if (result.failed > 0) {
      await failSchedule(
        schedule.id,
        startedAt,
        result.errors[0] ?? "Gagal menyimpan hasil scraping"
      );
      return;
    }

    // -----------------------------------------------------------------
    // 3. Perbarui status jadwal + log
    // -----------------------------------------------------------------
    await prisma.scrapeSchedule.update({
      where: { id: schedule.id },
      data: {
        lastRunAt: new Date(),
        lastStatus: "SUCCESS",
        lastMessage: `Harga ${price} ${safeUnit}`.trim(),
        lastPrice: price,
        nextRunAt: computeNextRun(schedule.cronExpression),
      },
    });

    await recordRun({
      scheduleId: schedule.id,
      status: "SUCCESS",
      price,
      unit: safeUnit,
      sourceUrl,
      message: `Item "${itemLabel}" disimpan ke ${schedule.region.name}`,
      startedAt,
    });

    logger.info(
      `[scrape-scheduler] Jadwal "${schedule.name}" sukses: ${price} ${unit ?? ""}`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error(`[scrape-scheduler] Jadwal ${scheduleId} gagal:`, error);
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
    await prisma.scrapeSchedule.update({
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
    logger.error("[scrape-scheduler] Gagal mencatat status gagal:", error);
  }
}

// ============================================================================
// Registrasi cron
// ============================================================================

/**
 * Daftarkan satu jadwal sebagai task cron.
 *
 * Task yang sudah terdaftar untuk id yang sama dilepas dulu supaya
 * perubahan konfigurasi (cron expression, item, daerah) benar-benar
 * berlaku — kalau tidak, task lama masih berjalan dengan konfigurasi lama.
 */
export async function registerScheduleTask(scheduleId: string): Promise<void> {
  const existing = activeTasks.get(scheduleId);
  if (existing) {
    existing.destroy();
    activeTasks.delete(scheduleId);
  }

  const schedule = await prisma.scrapeSchedule.findUnique({
    where: { id: scheduleId },
  });

  if (!schedule || !schedule.isActive) return;

  if (!cron.validate(schedule.cronExpression)) {
    logger.warn(
      `[scrape-scheduler] Ekspresi cron tidak valid pada jadwal "${schedule.name}": ${schedule.cronExpression}`
    );
    return;
  }

  const task = cron.schedule(
    schedule.cronExpression,
    async () => {
      await runSchedule(scheduleId);
    },
    {
      name: `scrape-${schedule.id}`,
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
    await prisma.scrapeSchedule
      .update({ where: { id: scheduleId }, data: { nextRunAt: next } })
      .catch(() => undefined);
  }

  logger.info(
    `[scrape-scheduler] Jadwal "${schedule.name}" terdaftar (${schedule.cronExpression}, ${schedule.timezone})`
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
  const schedules = await prisma.scrapeSchedule.findMany({
    where: { isActive: true },
  });

  for (const schedule of schedules) {
    await registerScheduleTask(schedule.id);
  }

  logger.info(
    `[scrape-scheduler] ${schedules.length} jadwal aktif terdaftar dari database`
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

/**
 * Re-export `recordHargaHistory` supaya service ini bisa dipakai sebagai
 * pintu masuk tunggal oleh lapisan lain yang butuh mencatat jejak harga.
 */
export { recordHargaHistory };
