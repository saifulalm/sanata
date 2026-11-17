/**
 * Konstanta Growth Engine.
 *
 * Dipisah ke modul sendiri supaya `lib/socket.ts` dan
 * `services/socialRadar/radar.service.ts` tidak saling mengimpor
 * (circular import yang bisa membuat `GROWTH_ENGINE_ROOM` bernilai
 * `undefined` saat modul dimuat).
 */

/** Room Socket.IO untuk memantau progres Growth Engine. */
export const GROWTH_ENGINE_ROOM = "growth-engine";

/** Event Socket.IO yang dipancarkan untuk progres Growth Engine. */
export const GROWTH_ENGINE_PROGRESS_EVENT = "growth-engine:progress";
