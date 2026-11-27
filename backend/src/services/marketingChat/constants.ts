/**
 * Konstanta modul percakapan Marketing.
 *
 * Dipisah ke modul sendiri supaya `lib/socket.ts` dan
 * `services/marketingChat.service.ts` tidak saling mengimpor — circular
 * import bisa membuat `MARKETING_CHAT_ROOM` bernilai `undefined` saat modul
 * dimuat.
 */

/** Room Socket.IO untuk realtime percakapan WhatsApp marketing. */
export const MARKETING_CHAT_ROOM = "marketing-chat";

/** Event Socket.IO untuk pesan baru pada percakapan. */
export const MARKETING_CHAT_MESSAGE_EVENT = "marketing-chat:message";

/** Event Socket.IO untuk penandaan semua percakapan sudah dibaca. */
export const MARKETING_CHAT_READ_ALL_EVENT = "marketing-chat:read-all";

/**
 * Event Socket.IO untuk thread yang diarsipkan (dihapus admin).
 *
 * Tanpa event ini, panel admin yang sedang terbuka milik admin lain masih
 * menampilkan thread yang sudah dihapus sampai halaman di-refresh.
 */
export const MARKETING_CHAT_THREAD_ARCHIVED_EVENT = "marketing-chat:thread-archived";
