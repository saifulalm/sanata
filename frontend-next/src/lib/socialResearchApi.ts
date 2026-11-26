/**
 * Server-side API client untuk riset topik konstruksi.
 *
 * Pasangan server-side dari `socialResearchClient.ts`:
 *
 * | Konteks            | Berkas                   | Lapisan auth           |
 * |--------------------|--------------------------|------------------------|
 * | Server Component   | `socialResearchApi.ts`   | `adminApi` (cookie JWT)|
 * | Client Component   | `socialResearchClient.ts`| `adminApi.client`      |
 *
 * Pemisahan ini WAJIB: `adminApi.client` membaca `document.cookie`, dan
 * `document` tidak ada di server. Bila Server Component memakai client
 * browser, request terkirim tanpa header Authorization → backend membalas
 * 401 → halaman gagal dimuat.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import {
  buildResearchSearchPayload,
  type ResearchResult,
  type ResearchSearchInput,
  type ResearchSourceRecord,
} from "@/lib/socialResearchResources";

/** Daftar sumber terkonfigurasi. */
export async function getResearchSources(): Promise<ResearchSourceRecord[]> {
  const res = await adminFetch<{ data: ResearchSourceRecord[] }>(
    "/social-topics/research/sources"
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
