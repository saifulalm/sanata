/**
 * Service Jadwal Scraping Harga
 *
 * Mengelola konfigurasi scraping terjadwal: CRUD jadwal, eksekusi manual,
 * dan penjadwalan otomatis via cron.
 *
 * Pemisahan tanggung jawab:
 * - `scrapeSchedule.service.ts` — CRUD jadwal + log eksekusi (data layer).
 * - `scrapeScheduler.service.ts` — sisi runtime: mendaftarkan task cron,
 *   menjalankan jadwal, dan menulis hasilnya ke harga referensi.
 *
 * Pemisahan ini penting supaya CRUD jadwal bisa diuji tanpa menjalankan
 * scraper sungguhan, dan supaya scheduler bisa di-restart tanpa kehilangan
 * konfigurasi.
 */

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money } from "@/utils/money";
import { getSourceConfig, getAllSourceEntries } from "@/services/hargaScraper.service";

// ============================================================================
// Types
// ============================================================================

export type ScrapeRunStatus = "SUCCESS" | "FAILED";

export interface ScrapeScheduleInput {
  name: string;
  description?: string | null;
  sourceKey: string;
  itemName: string;
  itemCode?: string | null;
  regionId: string;
  url?: string | null;
  priceSelector?: string | null;
  unitSelector?: string | null;
  cronExpression: string;
  timezone?: string | null;
  isActive?: boolean;
}

export interface ScrapeScheduleUpdateInput {
  name?: string;
  description?: string | null;
  sourceKey?: string;
  itemName?: string;
  itemCode?: string | null;
  regionId?: string;
  url?: string | null;
  priceSelector?: string | null;
  unitSelector?: string | null;
  cronExpression?: string;
  timezone?: string | null;
  isActive?: boolean;
}

const SCHEDULE_INCLUDE = {
  region: true,
} as const;

// ============================================================================
// Helpers
// ============================================================================

/**
 * Pastikan sumber yang dirujuk benar-benar ada di konfigurasi scraping.
 *
 * Tanpa validasi ini, jadwal dengan `sourceKey` ngawur akan tetap tersimpan
 * dan diam-diam gagal setiap kali berjalan — user tidak pernah tahu sampai
 * membuka log.
 */
function assertSourceExists(sourceKey: string) {
  if (!getSourceConfig(sourceKey)) {
    const available = getAllSourceEntries().map((s) => s.key).join(", ");
    throw new ApiError(
      422,
      `Sumber "${sourceKey}" tidak dikenal. Sumber tersedia: ${available}`
    );
  }
}

/**
 * Pastikan daerah tujuan benar-benar ada.
 *
 * Sama seperti pembuatan harga referensi: foreign key violation yang
 * tidak tertangani berakhir sebagai 500, padahal ini kesalahan input (422).
 */
async function assertRegionExists(regionId: string) {
  const region = await prisma.region.findUnique({ where: { id: regionId } });
  if (!region) {
    throw new ApiError(422, `Daerah "${regionId}" tidak ditemukan`);
  }
  return region;
}

/**
 * Hitung waktu eksekusi berikutnya dari ekspresi cron.
 *
 * Mengembalikan `null` kalau ekspresinya tidak valid supaya pemanggil bisa
 * menandai jadwal sebagai bermasalah alih-alih menjadwalkannya diam-diam.
 */
export function computeNextRun(
  cronExpression: string,
  from: Date = new Date()
): Date | null {
  // Import dinamis supaya modul cron tidak ikut termuat saat service ini
  // dipakai di konteks non-runtime (mis. seeding / unit test).
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cron = require("node-cron");
    if (!cron.validate(cronExpression)) return null;

    const task = cron.createTask(cronExpression, async () => {});
    task.start();
    const next = task.getNextRun();
    task.destroy();
    return next ?? null;
  } catch {
    void from;
    return null;
  }
}

// ============================================================================
// CRUD
// ============================================================================

export async function listSchedules(options?: {
  includeInactive?: boolean;
  regionId?: string;
}) {
  return prisma.scrapeSchedule.findMany({
    where: {
      ...(options?.includeInactive ? {} : { isActive: true }),
      ...(options?.regionId ? { regionId: options.regionId } : {}),
    },
    include: SCHEDULE_INCLUDE,
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

export async function getScheduleById(id: string) {
  const schedule = await prisma.scrapeSchedule.findUnique({
    where: { id },
    include: SCHEDULE_INCLUDE,
  });
  if (!schedule) throw ApiError.notFound("Jadwal scraping tidak ditemukan");
  return schedule;
}

export async function createSchedule(
  input: ScrapeScheduleInput,
  options?: { createdById?: string | null }
) {
  assertSourceExists(input.sourceKey);
  await assertRegionExists(input.regionId);

  const nextRunAt = computeNextRun(input.cronExpression);

  return prisma.scrapeSchedule.create({
    data: {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      sourceKey: input.sourceKey,
      itemName: input.itemName.trim(),
      itemCode: input.itemCode?.trim() || null,
      regionId: input.regionId,
      url: input.url?.trim() || null,
      priceSelector: input.priceSelector?.trim() || null,
      unitSelector: input.unitSelector?.trim() || null,
      cronExpression: input.cronExpression.trim(),
      timezone: input.timezone?.trim() || "Asia/Jakarta",
      isActive: input.isActive ?? true,
      nextRunAt,
      createdById: options?.createdById ?? null,
    },
    include: SCHEDULE_INCLUDE,
  });
}

export async function updateSchedule(
  id: string,
  input: ScrapeScheduleUpdateInput,
  options?: { createdById?: string | null }
) {
  const existing = await getScheduleById(id);

  if (input.sourceKey !== undefined) assertSourceExists(input.sourceKey);
  if (input.regionId !== undefined) await assertRegionExists(input.regionId);

  // `nextRunAt` dihitung ulang hanya kalau ekspresi cron atau zona waktu
  // berubah. Menghitung ulang setiap update lain (mis. ubah nama) tidak
  // hurts, tapi tidak perlu juga.
  const cronChanged =
    (input.cronExpression !== undefined &&
      input.cronExpression.trim() !== existing.cronExpression) ||
    (input.timezone !== undefined &&
      (input.timezone?.trim() || "Asia/Jakarta") !== existing.timezone);

  const nextRunAt = cronChanged
    ? computeNextRun(
        (input.cronExpression ?? existing.cronExpression).trim()
      )
    : existing.nextRunAt;

  return prisma.scrapeSchedule.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description?.trim() || null }
        : {}),
      ...(input.sourceKey !== undefined ? { sourceKey: input.sourceKey } : {}),
      ...(input.itemName !== undefined ? { itemName: input.itemName.trim() } : {}),
      ...(input.itemCode !== undefined
        ? { itemCode: input.itemCode?.trim() || null }
        : {}),
      ...(input.regionId !== undefined ? { regionId: input.regionId } : {}),
      ...(input.url !== undefined ? { url: input.url?.trim() || null } : {}),
      ...(input.priceSelector !== undefined
        ? { priceSelector: input.priceSelector?.trim() || null }
        : {}),
      ...(input.unitSelector !== undefined
        ? { unitSelector: input.unitSelector?.trim() || null }
        : {}),
      ...(input.cronExpression !== undefined
        ? { cronExpression: input.cronExpression.trim() }
        : {}),
      ...(input.timezone !== undefined
        ? { timezone: input.timezone?.trim() || "Asia/Jakarta" }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(cronChanged ? { nextRunAt } : {}),
    },
    include: SCHEDULE_INCLUDE,
  });
}

export async function deleteSchedule(id: string) {
  await getScheduleById(id);
  await prisma.scrapeSchedule.delete({ where: { id } });
}

// ============================================================================
// Log Eksekusi
// ============================================================================

export async function recordRun(params: {
  scheduleId?: string | null;
  status: ScrapeRunStatus;
  price?: number | null;
  unit?: string | null;
  sourceUrl?: string | null;
  message?: string | null;
  startedAt?: Date;
  finishedAt?: Date;
}) {
  return prisma.scrapeRun.create({
    data: {
      scheduleId: params.scheduleId ?? null,
      status: params.status,
      price: params.price === null || params.price === undefined ? null : money(params.price),
      unit: params.unit ?? null,
      sourceUrl: params.sourceUrl ?? null,
      message: params.message ?? null,
      startedAt: params.startedAt ?? new Date(),
      finishedAt: params.finishedAt ?? new Date(),
    },
  });
}

export async function listRuns(options?: {
  scheduleId?: string;
  limit?: number;
}) {
  return prisma.scrapeRun.findMany({
    where: options?.scheduleId ? { scheduleId: options.scheduleId } : {},
    orderBy: { startedAt: "desc" },
    take: Math.min(options?.limit ?? 50, 200),
  });
}

/**
 * Ringkasan kesehatan seluruh jadwal.
 *
 * Dipakai panel untuk menampilkan angka tanpa perlu memuat semua baris.
 */
export async function getScheduleSummary() {
  const [total, active, failed, runs] = await Promise.all([
    prisma.scrapeSchedule.count(),
    prisma.scrapeSchedule.count({ where: { isActive: true } }),
    prisma.scrapeSchedule.count({ where: { lastStatus: "FAILED" } }),
    prisma.scrapeRun.count({ where: { startedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
  ]);

  return { total, active, failed, runsLast24h: runs };
}
