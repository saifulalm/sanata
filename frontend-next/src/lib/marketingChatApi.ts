/**
 * Server-side API client untuk percakapan WhatsApp Marketing.
 *
 * Dipakai Server Component (`/admin/marketing/chat`) yang memuat daftar
 * thread awal supaya panel terisi tanpa menunggu fetch di browser.
 *
 * Lapisan auth: `adminFetch` (server-only) yang membaca cookie sesi admin.
 * Untuk Client Component, pakai `marketingChatClient.ts` — bukan berkas ini.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";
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
): Promise<{
  thread: MarketingChatThreadDetail;
  data: MarketingChatMessage[];
}> {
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

/** Ringkasan chat untuk lencana sidebar. */
export async function getMarketingChatSummary(): Promise<MarketingChatSummary> {
  const res = await adminFetch<{ data: MarketingChatSummary }>(
    "/admin/marketing/chat/summary"
  );
  return res.data;
}
