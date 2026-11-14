/**
 * Layanan data jadwal scraping topik media sosial.
 *
 * Sisi data dari fitur jadwal scraping topik: CRUD konfigurasi jadwal +
 * pencatatan log eksekusi.
 *
 * Dipisah dari `scrapeSchedule.service.ts` (jadwal scraping harga) karena
 * domainnya berbeda — jadwal ini berbasis **kata kunci + sumber riset**,
 * bukan **item + daerah acuan**. Satu tabel untuk dua domain memaksa kolom
 * foreign key yang tak relevan ada di salah satunya.
 *
 * Sisi runtime (pendaftaran task cron) ada di `socialTopicScheduler.service.ts`.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import type { Prisma } from "@prisma/client";
import type { KeywordSearchSource } from "@/services/socialTopic.service";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Sumber riset yang bisa dijadwalkan. */
export type TopicScheduleSource = KeywordSearchSource;

/** Input pembuatan jadwal. */
export interface TopicScheduleInput {
  name: string;
  description?: string | null;
  keyword: string;
  sources: TopicScheduleSource[];
  limitPerSource?: number;
  cronExpression: string;
  timezone?: string;
  saveTopics?: boolean;
  isActive?: boolean;
}

/** Input pembaruan jadwal (semua field opsional). */
export interface TopicScheduleUpdateInput {
  name?: string;
  description?: string | null;
  keyword?: string;
  sources?: TopicScheduleSource[];
  limitPerSource?: number;
  cronExpression?: string;
  timezone?: string;
  saveTopics?: boolean;
  isActive?: boolean;
}

/** Ringkasan jumlah jadwal — dipakai untuk kartu statistik di panel. */
export interface TopicScheduleSummary {
  total: number;
  active: number;
  failedLastRun: number;
  nextRunAt: Date | null;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** Sumber riset yang sah. */
export const TOPIC_SCHEDULE_SOURCES: TopicScheduleSource[] = [
  "INSTAGRAM",
  "THREADS",
  "GOOGLE_NEWS",
];

/** Zona waktu bawaan. */
export const DEFAULT_TOPIC_TIMEZONE = "Asia/Jakarta";

/**
 * Batas jumlah topik per sumber per eksekusi.
 *
 * Scraping lewat Chromium headless itu mahal (buka browser, render halaman).
 * Batas ini mencegah satu jadwal menguras sumber daya server.
 */
export const MAX_TOPIC_LIMIT_PER_SOURCE = 50;

/** Panjang maksimum nama & kata kunci. */
const MAX_NAME_LENGTH = 120;
const MAX_KEYWORD_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;

/* -------------------------------------------------------------------------
 * Helper
 * ---------------------------------------------------------------------- */

/**
 * Hitung waktu eksekusi berikutnya dari ekspresi cron.
 *
 * Import dinamis supaya modul cron tidak ikut termuat saat service ini
 * dipakai di konteks non-runtime (mis. seeding / unit test).
 */
export function computeNextRun(cronExpression: string): Date | null {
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
    return null;
  }
}

/**
 * Validasi ekspresi cron.
 *
 * Memakai `node-cron.validate` — sama persis dengan parser yang dipakai saat
 * task benar-benar didaftarkan, sehingga config yang lolos di sini pasti
 * bisa dijalankan.
 */
export function isValidCron(cronExpression: string): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cron = require("node-cron");
    return cron.validate(cronExpression);
  } catch {
    return false;
  }
}

/**
 * Normalisasi daftar sumber riset.
 *
 * Sumber di luar daftar yang sah dibuang, lalu duplikat dihapus. Daftar
 * kosong → error, karena jadwal tanpa sumber tak mungkin dieksekusi.
 */
export function normalizeSources(sources: TopicScheduleSource[]): TopicScheduleSource[] {
  const unique = Array.from(
    new Set(sources.filter((source) => TOPIC_SCHEDULE_SOURCES.includes(source)))
  );
  if (unique.length === 0) {
    throw ApiError.badRequest("Pilih minimal satu sumber riset yang valid.");
  }
  return unique;
}

/**
 * Baca daftar sumber dari kolom JSON.
 *
 * Kolom `sources` bertipe JSON (bukan enum array) supaya sumber baru bisa
 * ditambahkan tanpa migration. Data rusak dibaca sebagai array kosong —
 * schedule service akan menolaknya saat runtime, bukan saat ini.
 *
 * Dua bentuk nilai ditangani:
 * 1. Array JSON — bentuk yang benar (disimpan Prisma Client).
 * 2. String berisi JSON — bentuk yang terjadi kalau array diteruskan
 *    lewat `JSON.stringify()`; kolom `Json` Prisma menyimpannya sebagai
 *    JSON *scalar* (string), bukan array. Data lama seperti ini harus
 *    tetap terbaca, kalau tidak jadwal yang sudah ada kehilangan sumbernya.
 */
export function readSources(value: unknown): TopicScheduleSource[] {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is TopicScheduleSource =>
            TOPIC_SCHEDULE_SOURCES.includes(item as TopicScheduleSource)
          )
        : [];
    } catch {
      return [];
    }
  }

  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TopicScheduleSource =>
    TOPIC_SCHEDULE_SOURCES.includes(item as TopicScheduleSource)
  );
}

/**
 * Ubah daftar sumber menjadi nilai siap-simpan untuk kolom JSON.
 *
 * Penting: array diteruskan **langsung**, bukan lewat `JSON.stringify()`.
 * Kolom `Json` di Prisma menyimpan nilai JavaScript apa adanya — kalau
 * argumentnya string, Prisma menyimpannya sebagai JSON *scalar* string,
 * bukan array. Intensinya karena kolom `Json` Prisma menerima
 * `InputJsonValue` — array JavaScript adalah nilai JSON yang valid.
 */
export function toSourcesJson(sources: TopicScheduleSource[]): Prisma.InputJsonValue {
  return sources as unknown as Prisma.InputJsonValue;
}

/** Potong teks panjang agar aman disimpan di kolom `message`. */
function clampMessage(value: string): string {
  return value.slice(0, 500);
}

/* -------------------------------------------------------------------------
 * CRUD
 * ---------------------------------------------------------------------- */

/**
 * Daftar seluruh jadwal.
 *
 * `includeInactive` default `false` supaya panel menampilkan jadwal yang
 * benar-benar berjalan. Admin bisa melihat jadwal mati lewat toggle.
 */
export async function listSchedules(options?: { includeInactive?: boolean }) {
  return prisma.socialTopicSchedule.findMany({
    where: options?.includeInactive ? {} : { isActive: true },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

/** Ambil satu jadwal beserta log eksekusi terakhirnya. */
export async function getScheduleById(id: string) {
  const schedule = await prisma.socialTopicSchedule.findUnique({
    where: { id },
    include: {
      runs: { orderBy: { startedAt: "desc" }, take: 20 },
    },
  });

  if (!schedule) {
    throw ApiError.notFound("Jadwal scraping topik tidak ditemukan.");
  }

  return schedule;
}

/**
 * Buat jadwal baru.
 *
 * Ekspresi cron divalidasi lebih dulu — jadwal yang tak bisa dijalankan
 * akan langsung menggigit saat boot, jauh lebih buruk daripada ditolak
 * saat disimpan.
 */
export async function createSchedule(
  input: TopicScheduleInput,
  options?: { createdById?: string | null }
) {
  const cronExpression = input.cronExpression.trim();
  if (!isValidCron(cronExpression)) {
    throw ApiError.badRequest(
      "Ekspresi cron tidak valid. Contoh: \"0 8 * * *\" (setiap hari pukul 08:00)."
    );
  }

  const sources = normalizeSources(input.sources);
  const limitPerSource = Math.min(
    Math.max(input.limitPerSource ?? 10, 1),
    MAX_TOPIC_LIMIT_PER_SOURCE
  );

  return prisma.socialTopicSchedule.create({
    data: {
      name: input.name.trim().slice(0, MAX_NAME_LENGTH),
      description: input.description?.trim().slice(0, MAX_DESCRIPTION_LENGTH) || null,
      keyword: input.keyword.trim().slice(0, MAX_KEYWORD_LENGTH),
      sources: toSourcesJson(sources),
      limitPerSource,
      cronExpression,
      timezone: input.timezone?.trim() || DEFAULT_TOPIC_TIMEZONE,
      saveTopics: input.saveTopics ?? true,
      isActive: input.isActive ?? true,
      nextRunAt: computeNextRun(cronExpression),
      createdById: options?.createdById ?? null,
    },
  });
}

/**
 * Perbarui jadwal.
 *
 * `undefined` = "jangan ubah field ini", `null` = "kosongkan field ini".
 * Kedua hal itu dibedakan secara eksplisit supaya admin bisa mengosongkan
 * deskripsi yang sudah terisi.
 *
 * `nextRunAt` hanya dihitung ulang bila cron atau zona waktu berubah —
 * mengubah nama saja tidak boleh menggeser jadwal eksekusi.
 */
export async function updateSchedule(
  id: string,
  input: TopicScheduleUpdateInput
) {
  const existing = await prisma.socialTopicSchedule.findUnique({
    where: { id },
  });

  if (!existing) {
    throw ApiError.notFound("Jadwal scraping topik tidak ditemukan.");
  }

  const cronExpression =
    input.cronExpression !== undefined
      ? input.cronExpression.trim()
      : existing.cronExpression;

  if (!isValidCron(cronExpression)) {
    throw ApiError.badRequest(
      "Ekspresi cron tidak valid. Contoh: \"0 8 * * *\" (setiap hari pukul 08:00)."
    );
  }

  const timezone = input.timezone !== undefined ? input.timezone.trim() : existing.timezone;

  const data: Record<string, unknown> = {};

  if (input.name !== undefined) {
    data.name = input.name.trim().slice(0, MAX_NAME_LENGTH);
  }
  if (input.description !== undefined) {
    data.description =
      input.description === null
        ? null
        : input.description.trim().slice(0, MAX_DESCRIPTION_LENGTH) || null;
  }
  if (input.keyword !== undefined) {
    data.keyword = input.keyword.trim().slice(0, MAX_KEYWORD_LENGTH);
  }
  if (input.sources !== undefined) {
    data.sources = toSourcesJson(normalizeSources(input.sources));
  }
  if (input.limitPerSource !== undefined) {
    data.limitPerSource = Math.min(
      Math.max(input.limitPerSource, 1),
      MAX_TOPIC_LIMIT_PER_SOURCE
    );
  }
  if (input.cronExpression !== undefined) {
    data.cronExpression = cronExpression;
  }
  if (input.timezone !== undefined) {
    data.timezone = timezone || DEFAULT_TOPIC_TIMEZONE;
  }
  if (input.saveTopics !== undefined) {
    data.saveTopics = input.saveTopics;
  }
  if (input.isActive !== undefined) {
    data.isActive = input.isActive;
  }

  // Jadwal dinonaktifkan tidak punya waktu eksekusi berikutnya.
  const willBeActive = input.isActive ?? existing.isActive;
  if (!willBeActive) {
    data.nextRunAt = null;
  } else if (
    cronExpression !== existing.cronExpression ||
    timezone !== existing.timezone
  ) {
    data.nextRunAt = computeNextRun(cronExpression);
  }

  return prisma.socialTopicSchedule.update({ where: { id }, data });
}

/**
 * Hapus jadwal.
 *
 * Log eksekusi tidak ikut terhapus — kolom `scheduleId` memakai
 * `ON DELETE SET NULL` supaya riwayat tetap bisa dibaca.
 */
export async function deleteSchedule(id: string): Promise<void> {
  const existing = await prisma.socialTopicSchedule.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existing) {
    throw ApiError.notFound("Jadwal scraping topik tidak ditemukan.");
  }

  await prisma.socialTopicSchedule.delete({ where: { id } });
}

/* -------------------------------------------------------------------------
 * Log eksekusi
 * ---------------------------------------------------------------------- */

/** Catat satu baris log eksekusi. */
export async function recordRun(input: {
  scheduleId: string | null;
  status: "SUCCESS" | "FAILED";
  topicCount?: number | null;
  savedCount?: number | null;
  message?: string | null;
  startedAt: Date;
  finishedAt?: Date | null;
}): Promise<void> {
  try {
    await prisma.socialTopicScheduleRun.create({
      data: {
        scheduleId: input.scheduleId,
        status: input.status,
        topicCount: input.topicCount ?? null,
        savedCount: input.savedCount ?? null,
        message: input.message ? clampMessage(input.message) : null,
        startedAt: input.startedAt,
        finishedAt: input.finishedAt ?? new Date(),
      },
    });
  } catch (error) {
    // Kegagalan pencatatan tidak boleh menutupi akar masalah (yaitu
    // scraping-nya yang gagal). Cukup log, jangan lempar.
    logger.error("[topic-schedule] Gagal mencatat log eksekusi:", error);
  }
}

/** Daftar log eksekusi, terbaru lebih dulu. */
export async function listRuns(options: {
  scheduleId?: string;
  limit?: number;
}) {
  return prisma.socialTopicScheduleRun.findMany({
    where: options.scheduleId ? { scheduleId: options.scheduleId } : {},
    orderBy: { startedAt: "desc" },
    take: options.limit ?? 20,
  });
}

/* -------------------------------------------------------------------------
 * Ringkasan
 * ---------------------------------------------------------------------- */

/** Ringkasan jumlah jadwal untuk kartu statistik di panel admin. */
export async function getScheduleSummary(): Promise<TopicScheduleSummary> {
  const [total, active, failed, next] = await Promise.all([
    prisma.socialTopicSchedule.count(),
    prisma.socialTopicSchedule.count({ where: { isActive: true } }),
    prisma.socialTopicSchedule.count({
      where: { isActive: true, lastStatus: "FAILED" },
    }),
    prisma.socialTopicSchedule.findFirst({
      where: { isActive: true, nextRunAt: { not: null } },
      orderBy: { nextRunAt: "asc" },
      select: { nextRunAt: true },
    }),
  ]);

  return {
    total,
    active,
    failedLastRun: failed,
    nextRunAt: next?.nextRunAt ?? null,
  };
}
