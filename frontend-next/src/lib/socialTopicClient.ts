/**
 * Client-side API client untuk riset topik & notifikasi admin.
 *
 * Dipakai komponen client (panel admin) yang butuh interaksi langsung
 * tanpa lewat Server Action. Autentikasi memakai cookie access token admin
 * yang dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildTopicQuery,
  type AdminNotification,
  type MetaSessionStatus,
  type Topic,
  type TopicSaveResult,
  type TopicSchedule,
  type TopicScheduleInput,
  type TopicScheduleListResult,
  type TopicScheduleRun,
  type TopicScheduleUpdateInput,
  type TopicSearchResult,
  type TopicSearchSource,
  type TopicSourceInfo,
  type TopicStats,
} from "@/lib/socialTopicResources";

/* ------------------------------ Topik ------------------------------ */

/**
 * Timeout khusus pencarian topik.
 *
 * Timeout default `adminFetch` adalah 15 detik, tapi scraping hashtag
 * Instagram & Threads lewat Chromium headless butuh 10–40 detik (dua
 * sumber dibuka berurutan + render + scroll). Tanpa timeout khusus,
 * request diputus di tengah jalan dan admin melihat "Permintaan ke server
 * melebihi batas waktu" padahal backend-nya sebenarnya masih bekerja.
 */
const TOPIC_SEARCH_TIMEOUT_MS = 120_000;

/** Daftar sumber riset beserta kemampuannya. */
export async function getTopicSources(): Promise<TopicSourceInfo[]> {
  const res = await adminFetch<{ data: TopicSourceInfo[] }>("/social-topics/sources");
  return res.data;
}

/**
 * Statistik topik tersimpan.
 *
 * Berbeda dari `getStoredTopics` yang mengembalikan daftar berlimit —
 * endpoint ini menghitung SELURUH data, sehingga kartu "Topik per Platform"
 * menampilkan angka yang benar.
 */
export async function getTopicStats(): Promise<TopicStats> {
  const res = await adminFetch<{ data: TopicStats }>("/social-topics/stats");
  return res.data;
}

/** Cari topik pada beberapa sumber sekaligus. */
export async function searchTopics(input: {
  keyword: string;
  sources: TopicSearchSource[];
  limit?: number;
  save?: boolean;
}): Promise<TopicSearchResult> {
  const res = await adminFetch<{ data: TopicSearchResult }>("/social-topics/search", {
    method: "POST",
    body: JSON.stringify({
      keyword: input.keyword,
      sources: input.sources,
      limit: input.limit ?? 20,
      save: input.save ?? false,
    }),
    timeoutMs: TOPIC_SEARCH_TIMEOUT_MS,
  });

  // `outcomes` mungkin tak ada kalau backend versi lama — defaultkan
  // supaya panel tak crash saat accessing `.outcomes`.
  return { ...res.data, outcomes: res.data.outcomes ?? [] };
}

/**
 * Status sesi Meta per platform.
 *
 * Endpoint ini menjawab "kenapa hasilnya 0?" — admin bisa melihat akun
 * mana yang sudah terhubung tanpa harus menebak dari output scraping.
 */
export async function getTopicSessionStatus(): Promise<MetaSessionStatus[]> {
  const res = await adminFetch<{ data: MetaSessionStatus[] }>(
    "/social-topics/session-status"
  );
  return res.data ?? [];
}

/** Scrape satu URL halaman publik. */
export async function scrapeTopic(input: {
  url: string;
  keyword?: string;
  limit?: number;
  save?: boolean;
}): Promise<{ items: Topic[]; saved: TopicSaveResult }> {
  const res = await adminFetch<{ data: { items: Topic[]; saved: TopicSaveResult } }>(
    "/social-topics/scrape",
    {
      method: "POST",
      body: JSON.stringify({
        url: input.url,
        keyword: input.keyword,
        limit: input.limit ?? 20,
        save: input.save ?? false,
      }),
    }
  );
  return res.data;
}

/** Daftar topik tersimpan. */
export async function getStoredTopics(params: {
  platform?: string;
  keyword?: string;
  search?: string;
  limit?: number;
} = {}): Promise<Topic[]> {
  const res = await adminFetch<{ data: Topic[] }>(
    `/social-topics${buildTopicQuery(params as Record<string, unknown>)}`
  );
  return res.data;
}

/** Hapus topik tersimpan. */
export async function deleteStoredTopic(id: string): Promise<void> {
  await adminFetch(`/social-topics/${id}`, { method: "DELETE" });
}

/* --------------------------- Jadwal scraping topik --------------------------- */

/**
 * Daftar jadwal scraping topik + ringkasan + status runtime scheduler.
 */
export async function getTopicSchedules(params: {
  includeInactive?: boolean;
} = {}): Promise<TopicScheduleListResult> {
  const res = await adminFetch<{
    data: TopicSchedule[];
    meta: { summary: TopicScheduleListResult["summary"]; scheduler: TopicScheduleListResult["scheduler"] };
  }>(`/social-topics/schedules${buildTopicQuery(params as Record<string, unknown>)}`);

  return {
    schedules: res.data,
    summary: res.meta?.summary ?? {
      total: 0,
      active: 0,
      failedLastRun: 0,
      nextRunAt: null,
    },
    scheduler: res.meta?.scheduler ?? {
      registeredTasks: 0,
      runningSchedules: 0,
      minRunGapMinutes: 0,
    },
  };
}

/** Detail satu jadwal beserta log eksekusi terakhir. */
export async function getTopicSchedule(id: string): Promise<TopicSchedule> {
  const res = await adminFetch<{ data: TopicSchedule }>(`/social-topics/schedules/${id}`);
  return res.data;
}

/** Buat jadwal baru. */
export async function createTopicSchedule(
  input: TopicScheduleInput
): Promise<TopicSchedule> {
  const res = await adminFetch<{ data: TopicSchedule }>("/social-topics/schedules", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Perbarui jadwal. */
export async function updateTopicSchedule(
  id: string,
  input: TopicScheduleUpdateInput
): Promise<TopicSchedule> {
  const res = await adminFetch<{ data: TopicSchedule }>(`/social-topics/schedules/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Hapus jadwal. */
export async function deleteTopicSchedule(id: string): Promise<void> {
  await adminFetch(`/social-topics/schedules/${id}`, { method: "DELETE" });
}

/**
 * Jalankan jadwal sekarang (manual), terlepas dari jadwal cron.
 *
 * Mengembalikan jadwal terbaru (status & pesan eksekusi terakhir) beserta
 * baris log eksekusi yang baru dibuat.
 */
export async function runTopicSchedule(id: string): Promise<{
  schedule: TopicSchedule;
  lastRun: TopicScheduleRun | null;
}> {
  const res = await adminFetch<{
    data: TopicSchedule;
    meta: { lastRun: TopicScheduleRun | null };
  }>(`/social-topics/schedules/${id}/run`, { method: "POST" });

  return { schedule: res.data, lastRun: res.meta?.lastRun ?? null };
}

/** Log eksekusi jadwal. */
export async function getTopicScheduleRuns(params: {
  scheduleId?: string;
  limit?: number;
} = {}): Promise<TopicScheduleRun[]> {
  const res = await adminFetch<{ data: TopicScheduleRun[] }>(
    `/social-topics/schedules/runs${buildTopicQuery(params as Record<string, unknown>)}`
  );
  return res.data;
}

/* -------------------------- Notifikasi ---------------------------- */

/** Daftar notifikasi admin. */
export async function getAdminNotifications(params: {
  unreadOnly?: boolean;
  type?: string;
  limit?: number;
} = {}): Promise<{ notifications: AdminNotification[]; unreadCount: number }> {
  const res = await adminFetch<{
    data: AdminNotification[];
    meta: { unreadCount: number };
  }>(`/admin-notifications${buildTopicQuery(params as Record<string, unknown>)}`);
  return { notifications: res.data, unreadCount: res.meta?.unreadCount ?? 0 };
}

/** Jumlah notifikasi belum dibaca. */
export async function getUnreadAdminNotificationCount(): Promise<number> {
  const res = await adminFetch<{ data: { count: number } }>("/admin-notifications/unread-count");
  return res.data.count;
}

/** Tandai satu notifikasi sebagai dibaca. */
export async function markAdminNotificationRead(id: string): Promise<void> {
  await adminFetch(`/admin-notifications/${id}/read`, { method: "PATCH" });
}

/** Tandai semua notifikasi sebagai dibaca. */
export async function markAllAdminNotificationsRead(): Promise<number> {
  const res = await adminFetch<{ data: { count: number } }>("/admin-notifications/read-all", {
    method: "POST",
  });
  return res.data.count;
}

/** Hapus satu notifikasi. */
export async function deleteAdminNotification(id: string): Promise<void> {
  await adminFetch(`/admin-notifications/${id}`, { method: "DELETE" });
}
