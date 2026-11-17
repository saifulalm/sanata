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
