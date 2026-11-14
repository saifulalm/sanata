/**
 * Registry URL callback (webhook) per kanal.
 *
 * Admin perlu tahu persis URL mana yang harus didaftarkan di tiap
 * platform, dan status konfigurasinya (apakah secret sudah diisi). Tanpa
 * ini, satu-satunya cara discovering URL adalah membaca kode.
 *
 * Kontrak:
 * - `OPENWA_WEBHOOK_URL` → didaftarkan otomatis oleh backend saat sesi
 *   WhatsApp dibuat (lihat `openwaWebhook.service.ts`).
 * - Meta & Telegram → URL-nya tetap, tetapi pendaftaran dilakukan manual
 *   di dashboard masing-masing platform (Meta Developer / @BotFather).
 */

import { env } from "@/config/env";

/** Satu entri URL callback. */
export interface CallbackEndpoint {
  /** Kanal: WHATSAPP | META | TELEGRAM. */
  channel: "WHATSAPP" | "META" | "TELEGRAM";
  /** Nama kanal yang tampil di panel. */
  label: string;
  /** URL yang harus didaftarkan di platform. */
  url: string;
  /** Cara pendaftaran di sisi platform. */
  registrationHint: string;
  /** True bila backend sudah punya secret untuk memverifikasi delivery. */
  isConfigured: boolean;
  /** Nama variabel env yang menyimpan secret-nya (tanpa nilai). */
  secretEnvVar: string | null;
  /** Event yang perlu didaftarkan di sisi platform. */
  events: string[];
  /** Catatan tambahan, mis. whitelist SSRF OpenWA. */
  notes: string | null;
}

/**
 * Susun daftar URL callback yang aktif.
 *
 * Base URL diambil dari `OPENWA_WEBHOOK_URL` supaya hanya ada satu sumber
 * kebenaran. Bila env itu kosong, callback tetap bisa dibaca dari
 * `CLIENT_URL` sebagai tebakan untuk pengembangan lokal.
 */
export function listCallbackEndpoints(): CallbackEndpoint[] {
  const base = (env.openwa.webhookUrl || env.clientUrl).replace(/\/+$/, "");

  return [
    {
      channel: "WHATSAPP",
      label: "WhatsApp (OpenWA)",
      url: `${base}/api/webhooks/openwa`,
      registrationHint:
        "Otomatis — backend mendaftarkan webhook ke gateway OpenWA saat sesi dibuat. " +
        "Tidak perlu didaftarkan manual.",
      isConfigured: Boolean(env.openwa.webhookSecret) && env.openwa.webhookSecret.length >= 16,
      secretEnvVar: "OPENWA_WEBHOOK_SECRET",
      events: ["message.received", "session.status"],
      notes:
        "Host tujuan WAJIB di-whitelist di sisi OpenWA lewat " +
        "`SSRF_ALLOWED_HOSTS` pada /var/www/OpenWA/.env. Tanpa itu pendaftaran ditolak " +
        "dengan pesan \"Destination address is not allowed\".",
    },
    {
      channel: "META",
      label: "Meta (Messenger + Instagram)",
      url: `${base}/api/webhooks/social/meta`,
      registrationHint:
        "Daftarkan manual di Meta for Developers → App → Webhooks → Callback URL. " +
        "Isi Verify Token dengan META_VERIFY_TOKEN, lalu subscribe event messages dan messaging_postbacks.",
      isConfigured: Boolean(env.social.metaVerifyToken) && Boolean(env.social.metaAppSecret),
      secretEnvVar: "META_VERIFY_TOKEN + META_APP_SECRET",
      events: ["messages", "messaging_postbacks"],
      notes:
        "Verify Token dipakai saat pendaftaran. App Secret dipakai memverifikasi " +
        "tanda tangan X-Hub-Signature-256 pada setiap delivery.",
    },
    {
      channel: "TELEGRAM",
      label: "Telegram (bot)",
      url: `${base}/api/webhooks/social/telegram`,
      registrationHint:
        "Daftarkan manual lewat @BotFather → /setwebhook, atau API: " +
        "POST https://api.telegram.org/bot<TOKEN>/setWebhook?url=<URL>&secret_token=<SECRET>",
      isConfigured: Boolean(env.social.telegramSecret),
      secretEnvVar: "TELEGRAM_WEBHOOK_SECRET",
      events: ["message", "edited_message", "channel_post"],
      notes:
        "Secret token dikirim Telegram di header X-Telegram-Bot-Api-Secret-Token " +
        "dan wajib cocok dengan TELEGRAM_WEBHOOK_SECRET.",
    },
  ];
}
