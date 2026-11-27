/**
 * Client-side API client untuk percakapan WhatsApp Marketing.
 *
 * Dipakai Client Component (panel chat realtime) yang butuh:
 * - mengirim pesan,
 * - mengambil riwayat,
 * - menandai sudah dibaca.
 *
 * Lapisan auth: `adminFetch` dari `@/lib/adminApi.client` yang membaca
 * cookie `admin_access` lewat `document.cookie`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import {
  buildChatThreadQuery,
  type MarketingChatMessage,
  type MarketingChatPagination,
  type MarketingChatSummary,
  type MarketingChatThread,
  type MarketingChatThreadDetail,
} from "@/lib/marketingChatResources";

/** Daftar thread percakapan. */
export async function getMarketingChatThreads(
  params: { page?: number; limit?: number; search?: string; unreadOnly?: boolean } = {}
): Promise<{ data: MarketingChatThread[]; pagination: MarketingChatPagination }> {
  const res = await adminFetch<{
    data: MarketingChatThread[];
    pagination: MarketingChatPagination;
  }>(`/admin/marketing/chat/threads${buildChatThreadQuery(params)}`);
  return res;
}

/** Riwayat pesan sebuah thread. */
export async function getMarketingChatMessages(
  threadId: string,
  params: { limit?: number; markAsRead?: boolean } = {}
): Promise<{ thread: MarketingChatThreadDetail; data: MarketingChatMessage[] }> {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.markAsRead !== undefined) {
    qs.set("markAsRead", params.markAsRead ? "true" : "false");
  }
  const query = qs.toString();

  const res = await adminFetch<{
    data: MarketingChatMessage[];
    thread: MarketingChatThreadDetail;
  }>(`/admin/marketing/chat/threads/${threadId}/messages${query ? `?${query}` : ""}`);
  return res;
}

/**
 * Kirim pesan ke kontak.
 *
 * Pesan yang gagal terkirim tetap dikembalikan backend dengan status
 * FAILED — jadi UI bisa menampilkan alasannya, bukan sekadar "gagal".
 */
export async function sendMarketingChatMessage(
  threadId: string,
  body: string
): Promise<{ id: string; status: string; externalId: string | null; createdAt: string }> {
  const res = await adminFetch<{
    data: { id: string; status: string; externalId: string | null; createdAt: string };
  }>(`/admin/marketing/chat/threads/${threadId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return res.data;
}

/**
 * Arsipkan (hapus dari daftar panel) sebuah percakapan.
 *
 * Penghapusan bersifat soft delete di sisi server — riwayat tetap ada di
 * database, tapi thread langsung hilang dari daftar panel.
 */
export async function archiveMarketingChatThread(
  threadId: string
): Promise<{ threadId: string; contactId: string; contactName: string }> {
  const res = await adminFetch<{
    data: { threadId: string; contactId: string; contactName: string };
  }>(`/admin/marketing/chat/threads/${threadId}`, { method: "DELETE" });
  return res.data;
}

/** Tandai semua percakapan sudah dibaca. */
export async function markAllMarketingChatRead(): Promise<number> {
  const res = await adminFetch<{ data: { count: number } }>(
    "/admin/marketing/chat/threads/read-all",
    { method: "POST" }
  );
  return res.data.count;
}

/** Ringkasan chat untuk lencana sidebar. */
export async function getMarketingChatSummary(): Promise<MarketingChatSummary> {
  const res = await adminFetch<{ data: MarketingChatSummary }>(
    "/admin/marketing/chat/summary"
  );
  return res.data;
}
