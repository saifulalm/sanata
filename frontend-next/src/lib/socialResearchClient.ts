/**
 * Client-side API client untuk riset topik konstruksi.
 *
 * Dipakai komponen client (form riset, pengelola sumber) yang butuh
 * interaksi langsung. Autentikasi memakai cookie access token admin yang
 * dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildResearchSearchPayload,
  type ResearchResult,
  type ResearchSearchInput,
  type ResearchSourceInput,
  type ResearchSourceOutcome,
  type ResearchSourceRecord,
  type ResearchSourceUpdateInput,
} from "@/lib/socialResearchResources";

/** Daftar sumber terkonfigurasi. */
export async function getResearchSources(): Promise<ResearchSourceRecord[]> {
  const res = await adminFetch<{ data: ResearchSourceRecord[] }>(
    "/social-topics/research/sources"
  );
  return res.data;
}

/** Menambah sumber baru. */
export async function createResearchSource(
  input: ResearchSourceInput
): Promise<ResearchSourceRecord> {
  const res = await adminFetch<{ data: ResearchSourceRecord }>(
    "/social-topics/research/sources",
    { method: "POST", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Memperbarui sumber. */
export async function updateResearchSource(
  id: string,
  input: ResearchSourceUpdateInput
): Promise<ResearchSourceRecord> {
  const res = await adminFetch<{ data: ResearchSourceRecord }>(
    `/social-topics/research/sources/${id}`,
    { method: "PUT", body: JSON.stringify(input) }
  );
  return res.data;
}

/** Menghapus sumber. */
export async function deleteResearchSource(id: string): Promise<void> {
  await adminFetch(`/social-topics/research/sources/${id}`, { method: "DELETE" });
}

/** Menguji satu sumber. */
export async function probeResearchSource(
  id: string
): Promise<ResearchSourceOutcome> {
  const res = await adminFetch<{ data: ResearchSourceOutcome }>(
    `/social-topics/research/sources/${id}/probe`,
    { method: "POST" }
  );
  return res.data;
}

/** Menjalankan riset lintas sumber. */
export async function runResearch(
  input: ResearchSearchInput
): Promise<ResearchResult> {
  const res = await adminFetch<{ data: ResearchResult }>(
    "/social-topics/research/search",
    {
      method: "POST",
      body: JSON.stringify(buildResearchSearchPayload(input)),
    }
  );
  return res.data;
}
