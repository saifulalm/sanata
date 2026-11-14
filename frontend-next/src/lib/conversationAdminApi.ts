/**
 * Server-side API untuk daftar percakapan klien di panel admin.
 *
 * Dipakai Server Component (`/admin/conversations`). Autentikasi memakai
 * cookie JWT admin yang dibaca `adminFetch` di `@/lib/adminApi`.
 *
 * Berkas ini pasangan server-side dari `conversationAdminClient.ts`:
 *
 * | Konteks            | Berkas                        | Lapisan auth                  |
 * |--------------------|-------------------------------|-------------------------------|
 * | Server Component   | `conversationAdminApi.ts`     | `adminApi` (cookie JWT)       |
 * | Client Component   | `conversationAdminClient.ts`  | `adminApi.client` (cookie+header) |
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type {
  AdminConversation,
  AdminConversationDetail,
  AdminConversationListResult,
  AdminMessageListResult,
} from "@/lib/conversationAdminResources";

/** Daftar percakapan klien. */
export async function getAdminConversations(params: {
  limit?: number;
  offset?: number;
  status?: string;
} = {}): Promise<AdminConversationListResult> {
  const search = new URLSearchParams();
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  if (params.status) search.set("status", params.status);
  const query = search.toString();

  const res = await adminFetch<{ data: AdminConversationListResult }>(
    `/admin/conversations${query ? `?${query}` : ""}`
  );
  return res.data;
}

/** Detail satu percakapan. */
export async function getAdminConversation(
  convId: string
): Promise<AdminConversationDetail | null> {
  try {
    const res = await adminFetch<{ data: AdminConversationDetail }>(
      `/admin/conversations/${convId}`
    );
    return res.data;
  } catch {
    return null;
  }
}

/** Pesan dalam satu percakapan. */
export async function getAdminMessages(
  convId: string,
  params: { limit?: number; cursor?: string } = {}
): Promise<AdminMessageListResult> {
  const search = new URLSearchParams();
  if (params.limit) search.set("limit", String(params.limit));
  if (params.cursor) search.set("cursor", params.cursor);
  const query = search.toString();

  const res = await adminFetch<{ data: AdminMessageListResult }>(
    `/admin/conversations/${convId}/messages${query ? `?${query}` : ""}`
  );
  return res.data;
}

/** Re-export tipe agar halaman cukup mengimpor dari satu berkas. */
export type { AdminConversation, AdminConversationDetail };
