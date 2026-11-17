/**
 * Tipe & sumber kebenaran untuk modul percakapan WhatsApp Marketing.
 *
 * Berkas ini TIDAK mengimpor `server-only` supaya bisa dipakai baik oleh
 * Server Component (`marketingChatApi.ts`) maupun Client Component
 * (`marketingChatClient.ts`) tanpa menduplikasi definisi tipe.
 *
 * Catatan: jangan mendefinisikan tipe domain yang sama di lib lain —
 * duplikasi tipe adalah penyebab paling umum error `not assignable`
 * pada `tsc`/`next build`.
 */

/** Arah pesan: dari kontak (INBOUND) atau dari admin (OUTBOUND). */
export type MarketingChatDirection = "INBOUND" | "OUTBOUND";

/** Status pesan: menunggu kirim, terkirim, atau gagal. */
export type MarketingChatMessageStatus = "PENDING" | "SENT" | "FAILED";

/** Ringkasan sebuah thread percakapan — dipakai daftar di sisi kiri. */
export interface MarketingChatThread {
  id: string;
  contactId: string;
  contactName: string;
  contactCompany: string | null;
  contactEmail: string | null;
  channel: string;
  /**
   * Nomor telepon kontak.
   *
   * Nullable karena WhatsApp modern memakai LID (privacy id) — nomor
   * telepon tidak selalu bisa diketahui.
   */
  phone: string | null;
  /**
   * Alamat chat WhatsApp yang sebenarnya (`<lid>@lid` / `<nomor>@c.us`).
   *
   * Inilah target yang dipakai gateway saat mengirim balasan.
   */
  waChatId: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

/** Detail thread — sama dengan ringkasan plus metadata kontak. */
export interface MarketingChatThreadDetail {
  id: string;
  contactId: string;
  contactName: string;
  contactCompany: string | null;
  contactEmail: string | null;
  channel: string;
  phone: string | null;
  waChatId: string | null;
}

/** Satu pesan dalam percakapan. */
export interface MarketingChatMessage {
  id: string;
  direction: MarketingChatDirection;
  body: string;
  messageType: string;
  status: MarketingChatMessageStatus;
  externalId: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
}

/** Ringkasan chat untuk lencana sidebar. */
export interface MarketingChatSummary {
  totalUnread: number;
  totalThreads: number;
  recentThreads: Array<{
    id: string;
    contactName: string;
    preview: string | null;
    lastMessageAt: string | null;
    unreadCount: number;
  }>;
}

/** Metadata paginasi yang dipakai backend. */
export interface MarketingChatPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * Bangun query string untuk daftar thread.
 *
 * Parameter kosong dibuang supaya URL tetap rapi dan bisa di-cache.
 */
export function buildChatThreadQuery(params: {
  page?: number;
  limit?: number;
  search?: string;
  unreadOnly?: boolean;
}): string {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.search) qs.set("search", params.search);
  if (params.unreadOnly) qs.set("unreadOnly", "true");
  const query = qs.toString();
  return query ? `?${query}` : "";
}
