/**
 * Browser client untuk pantauan proyek konstruksi.
 *
 * Pasangan browser dari `projectMonitorApi.ts`:
 *
 * | Konteks            | Berkas                   | Lapisan auth           |
 * |--------------------|--------------------------|------------------------|
 * | Server Component   | `projectMonitorApi.ts`   | `adminApi` (cookie JWT) |
 * | Client Component   | `projectMonitorClient.ts`| `adminApi.client`      |
 *
 * PENTING: `adminApi.client` hanya mengekspor satu fungsi —
 * `adminFetch(path, init)`. Tak ada `adminApi.post` / `.delete`.
 * Semua pemanggilan wajib lewat `adminFetch` dengan `method` + `body`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildWatchPayload,
  type ProjectSignalView,
  type ProjectSourceOutcome,
  type ProjectWatchInput,
} from "@/lib/projectMonitorResources";

/** Buat pantauan baru. */
export async function createWatch(input: ProjectWatchInput) {
  const res = await adminFetch<{ data: unknown }>("/project-monitor/watches", {
    method: "POST",
    body: JSON.stringify(buildWatchPayload(input)),
  });
  return res.data;
}

/** Hapus pantauan. */
export async function deleteWatch(id: string) {
  const res = await adminFetch<{ data: unknown }>(`/project-monitor/watches/${id}`, {
    method: "DELETE",
  });
  return res.data;
}

/**
 * Default jumlah post yang diproses per siklus.
 *
 * WAJIB sama dengan default backend (`projectMonitor.validator.ts`, `limit`
 * default 4). Kalau frontend mengirim angka sendiri yang berbeda, default
 * backend tak pernah berlaku — dan run tetap memproses 10 post, cukup untuk
 * melewati deadline 180 detik.
 */
const DEFAULT_LIMIT = 4;

/** Jalankan satu siklus pantauan. */
export async function runWatch(
  id: string,
  options?: { limit?: number; maxComments?: number; includeOpenSources?: boolean }
) {
  const res = await adminFetch<{ data: unknown }>(`/project-monitor/watches/${id}/run`, {
    method: "POST",
    body: JSON.stringify({
      limit: options?.limit ?? DEFAULT_LIMIT,
      maxComments: options?.maxComments ?? 8,
      includeOpenSources: options?.includeOpenSources ?? false,
    }),
    // Siklus pantauan memakai Puppeteer per post — bisa memakan waktu
    // belasan menit. Timeout default `adminFetch` tak cukup.
    timeoutMs: 30 * 60 * 1000,
  });
  return res.data;
}

/** Jadikan signal prospek. */
export async function promoteSignal(id: string) {
  const res = await adminFetch<{ data: { leadId: string } }>(
    `/project-monitor/signals/${id}/promote`,
    { method: "POST" }
  );
  return res.data;
}

/** Daftar signal (browser). */
export async function fetchSignals(params?: {
  platform?: string;
  intentLabel?: string;
  limit?: number;
}): Promise<ProjectSignalView[]> {
  const query = new URLSearchParams();
  if (params?.platform) query.set("platform", params.platform);
  if (params?.intentLabel) query.set("intentLabel", params.intentLabel);
  query.set("limit", String(params?.limit ?? 50));

  const res = await adminFetch<{ data: ProjectSignalView[] }>(
    `/project-monitor/signals?${query.toString()}`
  );
  return res.data;
}

/** Daftar pantauan (browser). */
export async function fetchWatches() {
  const res = await adminFetch<{ data: unknown }>("/project-monitor/watches");
  return res.data;
}

/**
 * Status tiap sumber (browser).
 *
 * Dipakai setelah menjalankan pantauan — supaya panel "Status Sumber"
 * langsung menampilkan status terbaru (Threads/Instagram aktif) tanpa
 * perlu reload halaman.
 */
export async function fetchSourceStatus(): Promise<ProjectSourceOutcome[]> {
  const res = await adminFetch<{ data: ProjectSourceOutcome[] }>(
    "/project-monitor/sources/status"
  );
  return res.data;
}
