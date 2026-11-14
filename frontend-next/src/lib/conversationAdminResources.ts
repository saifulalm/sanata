/**
 * Tipe & helper untuk percakapan klien yang dilihat dari sisi admin.
 *
 * Berkas ini murni tipe — fungsi fetch ada di `conversationAdminClient.ts`.
 * Dipisah mengikuti konvensi proyek: fungsi di `*Client.ts`, tipe di
 * `*Resources.ts`.
 */

/** Ringkasan percakapan untuk daftar di panel admin. */
export interface AdminConversation {
  id: string;
  rabId: string;
  title: string;
  status: string;
  unreadPMCount: number;
  pmUserId: string | null;
  pmUserName: string | null;
  project: {
    id: string;
    number: string;
    title: string;
    clientName: string | null;
    status: string;
    createdBy: { id: string; name: string } | null;
  } | null;
  lastMessage: {
    content: string;
    senderType: string;
    senderName: string;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

/** Detail satu percakapan. */
export interface AdminConversationDetail {
  conversation: {
    id: string;
    rabId: string;
    title: string;
    status: string;
    unreadClientCount: number;
    unreadPMCount: number;
    pmUserId: string | null;
    pmUserName: string | null;
    createdAt: string;
    updatedAt: string;
  };
  project: {
    id: string;
    number: string;
    title: string;
    clientName: string | null;
    status: string;
    createdBy: { id: string; name: string } | null;
  } | null;
  lastMessage: {
    content: string;
    senderType: string;
    senderName: string;
    createdAt: string;
  } | null;
}

/** Pesan di dalam percakapan (sisi admin). */
export interface AdminMessage {
  id: string;
  convId: string;
  senderId: string;
  senderType: string;
  senderName: string;
  senderAvatar: string | null;
  content: string;
  messageType: string;
  attachments: unknown[] | null;
  replyToId: string | null;
  isReadClient: boolean;
  isReadPM: boolean;
  readAtClient: string | null;
  readAtPM: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Hasil daftar percakapan + paginasi. */
export interface AdminConversationListResult {
  conversations: AdminConversation[];
  total: number;
  hasMore: boolean;
}

/** Hasil daftar pesan. */
export interface AdminMessageListResult {
  messages: AdminMessage[];
  hasMore: boolean;
}
