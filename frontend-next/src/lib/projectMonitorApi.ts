/**
 * Server-side API client untuk pantauan proyek konstruksi.
 *
 * Server Component WAJIB memakai berkas ini — `adminApi.client` membaca
 * `document.cookie` yang tak ada di server (request tanpa header
 * Authorization → backend balas 401).
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type {
  ProjectSignalView,
  ProjectSourceOutcome,
  ProjectWatchRecord,
} from "@/lib/projectMonitorResources";

/** Daftar pantauan. */
export async function getWatches(): Promise<ProjectWatchRecord[]> {
  const res = await adminFetch<{ data: ProjectWatchRecord[] }>("/project-monitor/watches");
  return res.data;
}

/** Daftar signal. */
export async function getSignals(params?: {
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

/** Status tiap sumber. */
export async function getSourceStatus(): Promise<ProjectSourceOutcome[]> {
  const res = await adminFetch<{ data: ProjectSourceOutcome[] }>(
    "/project-monitor/sources/status"
  );
  return res.data;
}
