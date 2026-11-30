/**
 * Server-side API client registry akun terpadu.
 *
 * Pasangan server-side dari `accountRegistryClient.ts`:
 *
 * | Konteks            | Berkas                    | Lapisan auth            |
 * |--------------------|---------------------------|-------------------------|
 * | Server Component   | `accountRegistryApi.ts`   | `adminApi` (cookie JWT) |
 * | Client Component   | `accountRegistryClient.ts`| `adminApi.client`       |
 *
 * Pemisahan ini WAJIB: `adminApi.client` membaca `document.cookie`, dan
 * `document` tidak ada di server.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type {
  ChannelAccount,
  ChannelAccountSummary,
} from "@/lib/accountRegistryResources";

/** Daftar registry akun. */
export async function getChannelAccounts(): Promise<ChannelAccount[]> {
  const res = await adminFetch<{ data: ChannelAccount[] }>("/accounts");
  return res.data;
}

/** Ringkasan registry akun. */
export async function getChannelAccountSummary(): Promise<ChannelAccountSummary> {
  const res = await adminFetch<{ data: ChannelAccountSummary }>("/accounts/summary");
  return res.data;
}
