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
import { logger } from "@/lib/logger";
import {
  CREDENTIAL_SLOTS,
  resolveCredential,
} from "@/services/credentialResolver.service";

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
 * `OPENWA_WEBHOOK_URL` berisi URL callback LENGKAP untuk kanal WhatsApp
 * (mis. `http://host:5000/api/webhooks/openwa`) — bukan origin polos.
 * Karena itu path-nya harus dibuang dulu sebelum origin dipakai untuk
 * menyusun URL kanal lain. Sebelumnya path itu tidak dibuang, sehingga
 * URL WhatsApp tampil ganda:
 * `http://host:5000/api/webhooks/openwa/api/webhooks/openwa`.
 *
 * Bila env itu kosong, callback tetap bisa dibaca dari `CLIENT_URL` sebagai
 * tebakan untuk pengembangan lokal.
 *
 * Status konfigurasi secret dibaca lewat resolver kredensial terpusat, jadi
 * kredensial yang diisi di panel admin ikut terhitung sebagai "terkonfigurasi"
 * — bukan hanya yang berasal dari environment.
 */
export async function listCallbackEndpoints(): Promise<CallbackEndpoint[]> {
  // Ambil origin saja: skema + host + port. Path pada `OPENWA_WEBHOOK_URL`
  // bukan bagian dari "base" — tiap kanal punya path sendiri.
  // Nilai env bisa rusak (mis. tanpa skema), jadi ditolak dengan aman dan
  // dipakai `CLIENT_URL` sebagai cadangan — halaman admin tak boleh gagal
  // hanya karena satu variabel salah ketik.
  let base = env.clientUrl;
  if (env.openwa.webhookUrl) {
    try {
      base = new URL(env.openwa.webhookUrl).origin;
    } catch {
      logger.warn(
        "[Callback] OPENWA_WEBHOOK_URL bukan URL valid — memakai CLIENT_URL sebagai dasar."
      );
    }
  }
  base = base.replace(/\/+$/, "");

  const [openwaSecret, metaVerifyToken, metaAppSecret, telegramSecret] =
    await Promise.all([
      resolveCredential(CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET),
      resolveCredential(CREDENTIAL_SLOTS.META_VERIFY_TOKEN),
      resolveCredential(CREDENTIAL_SLOTS.META_APP_SECRET),
      resolveCredential(CREDENTIAL_SLOTS.TELEGRAM_WEBHOOK_SECRET),
    ]);

  return [
    {
      channel: "WHATSAPP",
      label: "WhatsApp (OpenWA)",
      url: `${base}/api/webhooks/openwa`,
      registrationHint:
        "Otomatis — backend mendaftarkan webhook ke gateway OpenWA saat sesi dibuat. " +
        "Tidak perlu didaftarkan manual.",
      isConfigured: Boolean(openwaSecret) && openwaSecret!.length >= 16,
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
      isConfigured: Boolean(metaVerifyToken) && Boolean(metaAppSecret),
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
      isConfigured: Boolean(telegramSecret),
      secretEnvVar: "TELEGRAM_WEBHOOK_SECRET",
      events: ["message", "edited_message", "channel_post"],
      notes:
        "Secret token dikirim Telegram di header X-Telegram-Bot-Api-Secret-Token " +
        "dan wajib cocok dengan TELEGRAM_WEBHOOK_SECRET.",
    },
  ];
}
