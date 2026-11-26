/**
 * Client-side API client untuk riset topik konstruksi.
 *
 * Dipakai komponen client (form riset, pengelola sumber) yang butuh
 * interaksi langsung. Autentikasi memakai cookie access token admin yang
 * dibaca `adminFetch` di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildPromoteLeadsPayload,
  buildResearchSearchPayload,
  type PromoteLeadsInput,
  type PromoteLeadsResult,
  type ResearchResult,
  type ResearchSearchInput,
  type ResearchSourceInput,
  type ResearchSourceOutcome,
  type ResearchSourceRecord,
  type ResearchSourceUpdateInput,
} from "@/lib/socialResearchResources";

/**
 * Batas waktu request riset (ms).
 *
 * Harus lebih besar dari batas default `fetchWithTimeout` (15 detik) dan
 * dari deadline backend (45 detik) — supaya pesan yang tampil ke admin
 * berasal dari backend (status per sumber), bukan dari timeout browser.
 */
export const RESEARCH_REQUEST_TIMEOUT_MS = 60_000;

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
      // Batas waktu default browser (15 detik) terlalu pendek: riset
      // multi-sumber + ekspansi keyword bisa memakan waktu jauh lebih
      // lama. Tanpa ini, admin selalu melihat "melebihi batas waktu"
      // padahal riset di backend sebenarnya selesai.
      timeoutMs: RESEARCH_REQUEST_TIMEOUT_MS,
    }
  );
  return res.data;
}

/**
 * Mempromosikan hasil riset menjadi prospek CRM.
 *
 * Server menjalankan risetnya sendiri lalu memetakan hasilnya jadi lead
 * & kontak marketing — frontend tak mengirim daftar item, sehingga item
 * yang diproses tak bisa dimanipulasi dari browser.
 */
export async function promoteResearchLeads(
  input: PromoteLeadsInput
): Promise<PromoteLeadsResult> {
  const res = await adminFetch<{ data: PromoteLeadsResult }>(
    "/social-topics/research/promote-leads",
    {
      method: "POST",
      body: JSON.stringify(buildPromoteLeadsPayload(input)),
      // Promotion menjalankan riset penuh dulu — waktu prosesnya sama
      // dengan pencarian, jadi batas waktunya sama.
      timeoutMs: RESEARCH_REQUEST_TIMEOUT_MS,
    }
  );
  return res.data;
}
