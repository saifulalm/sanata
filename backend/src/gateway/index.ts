/**
 * Modul Gateway WhatsApp OpenWA.
 *
 * OpenWA adalah gateway self-hosted (REST API + webhook) yang menggantikan
 * socket Baileys embedded di generasi sebelumnya.
 */

export { gateway, default } from "./whatsapp";
export type { GatewaySession, SendMessageParams } from "./whatsapp";
export { createGatewayRouter } from "./routes";
