/**
 * Client-side API untuk percakapan klien dari sisi admin panel.
 *
 * Autentikasi memakai cookie access token admin yang dibaca `adminFetch`
 * di `@/lib/adminApi.client`. Berkas ini hanya dipakai komponen client
 * (interaksi kirim pesan, tandai dibaca).
 */

import { adminFetch } from "@/lib/adminApi.client";
import type {
  AdminConversationDetail,
  AdminConversationListResult,
  AdminMessage,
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
export async function getAdminConversation(convId: string): Promise<AdminConversationDetail> {
  const res = await adminFetch<{ data: AdminConversationDetail }>(
    `/admin/conversations/${convId}`
  );
  return res.data;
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

/**
 * Kirim pesan sebagai admin/PM.
 *
 * Backend mengembalikan objek pesan yang baru dibuat (bukan daftar pesan),
 * jadi bentuk tipe di sini adalah satu pesan.
 */
export async function sendAdminMessage(
  convId: string,
  content: string
): Promise<AdminMessage> {
  const res = await adminFetch<{ data: AdminMessage }>(
    `/admin/conversations/${convId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ content, messageType: "TEXT" }),
    }
  );
  return res.data;
}

/** Tandai semua pesan klien sebagai sudah dibaca. */
export async function markAdminConversationRead(convId: string): Promise<void> {
  await adminFetch(`/admin/conversations/${convId}/read`, { method: "PATCH" });
}
