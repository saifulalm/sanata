/**
 * Metadata bersama untuk panel Broadcast.
 *
 * Halaman broadcast sebelumnya menumpuk semua isi dalam satu file dan satu
 * halaman panjang: kartu akun, form kampanye, antrean, template, dan daftar
 * kontak saling berdesakan. Berkas ini adalah sumber tunggal untuk hal-hal
 * yang dipakai lintas panel:
 *
 * - label & ikon per kanal,
 * - label & warna status koneksi,
 * - label status kampanye & pengiriman,
 * - penjelasan singkat provider opensource per kanal.
 *
 * Tidak ada akses jaringan di sini — aman dipakai di server maupun sisi klien.
 */

import {
  AtSign,
  Facebook,
  Instagram,
  Mail,
  Megaphone,
  MessageCircle,
  Rss,
  Send,
  type LucideIcon,
} from "lucide-react";
import type {
  BroadcastCampaignStatus,
  BroadcastChannel,
  BroadcastConnectionStatus,
  BroadcastDeliveryStatus,
  BroadcastProvider,
} from "@/lib/adminResources";

/** Ikon per kanal broadcast. */
export const CHANNEL_ICONS: Record<BroadcastChannel, LucideIcon> = {
  EMAIL: Mail,
  TELEGRAM: Send,
  WHATSAPP: MessageCircle,
  INSTAGRAM: Instagram,
  FACEBOOK: Facebook,
  THREADS: Rss,
};

/**
 * Label kanal dalam bahasa manusia.
 *
 * Kanal ditampilkan sebagai nama produk ("WhatsApp"), bukan nama enum
 * ("WHATSAPP"), supaya admin awam tidak perlu menerjemahkan.
 */
export const CHANNEL_LABELS: Record<BroadcastChannel, string> = {
  EMAIL: "Email",
  TELEGRAM: "Telegram",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  THREADS: "Threads",
};

/**
 * Urutan kanal saat ditampilkan.
 *
 * Urutan mengikuti kanal yang paling sering dipakai operasionally lebih dulu,
 * lalu kanal media sosial. Kanal dengan tanpa akun tetap ditampilkan supaya
 * admin tahu kanal itu tersedia.
 */
export const CHANNEL_ORDER: BroadcastChannel[] = [
  "WHATSAPP",
  "EMAIL",
  "TELEGRAM",
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
];

/**
 * Provider yang memakai modul media sosial opensource.
 *
 * Provider ini mempublikasikan post ke feed akun sendiri (bukan DM per
 * kontak) dan butuh akun yang sudah ditautkan lewat menu Media Sosial.
 */
export const OPEN_SOURCE_PROVIDERS: BroadcastProvider[] = [
  "INSTAGRAM_PRIVATE_API",
  "THREADS_API",
];

/** Label provider — ditampilkan di badge, bukan di jargon internal. */
export const PROVIDER_LABELS: Record<BroadcastProvider, string> = {
  EMAIL_SMTP: "SMTP",
  TELEGRAM_BOT: "Telegram Bot",
  WHATSAPP_OPENWA: "OpenWA (self-hosted)",
  INSTAGRAM_META: "Meta Instagram",
  INSTAGRAM_PRIVATE_API: "Instagram (modul opensource)",
  THREADS_API: "Threads (modul opensource)",
  FACEBOOK_META: "Meta Messenger",
};

/** Petunjuk singkat per provider — menjelaskan apa yang perlu diisi admin. */
export const PROVIDER_HINTS: Record<BroadcastProvider, string> = {
  EMAIL_SMTP: "Menggunakan SMTP backend. JSON bisa dibiarkan minimal.",
  TELEGRAM_BOT: "Isi botToken dan opsional parseMode.",
  WHATSAPP_OPENWA:
    "Perangkat opensource — tautkan lewat QR, tidak perlu konfigurasi JSON.",
  INSTAGRAM_META: "Isi pageId, accessToken, dan apiVersion.",
  INSTAGRAM_PRIVATE_API:
    "Publikasi foto lewat modul opensource. Pilih akun media sosial yang sudah login.",
  THREADS_API:
    "Publikasi post Threads lewat modul opensource. Pilih akun yang sudah login.",
  FACEBOOK_META: "Isi pageId, accessToken, apiVersion, dan tag opsional.",
};

/** Opsi provider per kanal. */
export const PROVIDER_OPTIONS: Record<
  BroadcastChannel,
  Array<{ value: BroadcastProvider; label: string }>
> = {
  EMAIL: [{ value: "EMAIL_SMTP", label: "SMTP" }],
  TELEGRAM: [{ value: "TELEGRAM_BOT", label: "Telegram Bot" }],
  WHATSAPP: [{ value: "WHATSAPP_OPENWA", label: "OpenWA (self-hosted)" }],
  INSTAGRAM: [
    { value: "INSTAGRAM_PRIVATE_API", label: "Instagram (modul opensource)" },
    { value: "INSTAGRAM_META", label: "Meta Instagram" },
  ],
  FACEBOOK: [{ value: "FACEBOOK_META", label: "Meta Messenger" }],
  THREADS: [{ value: "THREADS_API", label: "Threads (modul opensource)" }],
};

/** Label mode koneksi. */
export const MODE_LABELS: Record<"PRODUCTION" | "EXPERIMENTAL", string> = {
  PRODUCTION: "Production",
  EXPERIMENTAL: "Experimental",
};

/**
 * Warna badge status koneksi.
 *
 * Peta terpisah dari komponen supaya gaya badge tidak perlu diulang di
 * setiap file panel.
 */
export const CONNECTION_STATUS_TONES: Record<
  BroadcastConnectionStatus,
  { badge: string; dot: string; label: string }
> = {
  CONNECTED: {
    badge: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200",
    dot: "bg-emerald-400",
    label: "Terhubung",
  },
  DISCONNECTED: {
    badge: "border-white/10 bg-white/[0.05] text-charcoal-300",
    dot: "bg-charcoal-500",
    label: "Belum tertaut",
  },
  ERROR: {
    badge: "border-red-400/25 bg-red-500/12 text-red-200",
    dot: "bg-red-400",
    label: "Perlu perhatian",
  },
};

/** Warna badge status kampanye. */
export const CAMPAIGN_STATUS_TONES: Record<
  BroadcastCampaignStatus,
  { badge: string; label: string }
> = {
  DRAFT: { badge: "border-white/10 bg-white/[0.05] text-charcoal-300", label: "Draft" },
  SENDING: {
    badge: "border-amber-400/25 bg-amber-500/12 text-amber-200",
    label: "Mengirim",
  },
  SENT: { badge: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200", label: "Terkirim" },
  PARTIAL: {
    badge: "border-amber-400/25 bg-amber-500/12 text-amber-200",
    label: "Sebagian",
  },
  FAILED: { badge: "border-red-400/25 bg-red-500/12 text-red-200", label: "Gagal" },
  CANCELLED: {
    badge: "border-white/10 bg-white/[0.05] text-charcoal-400",
    label: "Dibatalkan",
  },
};

/** Warna badge status pengiriman (delivery). */
export const DELIVERY_STATUS_TONES: Record<
  BroadcastDeliveryStatus,
  { badge: string; label: string }
> = {
  PENDING: {
    badge: "border-amber-400/25 bg-amber-500/12 text-amber-200",
    label: "Menunggu",
  },
  SENT: { badge: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200", label: "Terkirim" },
  FAILED: { badge: "border-red-400/25 bg-red-500/12 text-red-200", label: "Gagal" },
  SKIPPED: {
    badge: "border-white/10 bg-white/[0.05] text-charcoal-400",
    label: "Dilewati",
  },
};

/** Label status pengiriman dalam bahasa manusia. */
export const DELIVERY_STATUS_LABELS: Record<BroadcastDeliveryStatus, string> = {
  PENDING: "Menunggu",
  SENT: "Terkirim",
  FAILED: "Gagal",
  SKIPPED: "Dilewati",
};

/**
 * Label audiens kampanye.
 *
 * "Consented Only" diverjemahkan karena perbedaanConsent menentukan siapa
 * yang boleh dikirimi pesan — hal yang tidak boleh disalahi admin.
 */
export const AUDIENCE_LABELS: Record<string, string> = {
  CONSENTED_ONLY: "Hanya yang menyetujui",
  ALL_CONTACTS: "Semua kontak",
  TAGGED: "Kontak bertag",
};

/** Format tanggal waktu lokal Indonesia. */
export function formatDateTime(value: string | null | undefined) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleString("id-ID");
}

/** Format tanggal lokal Indonesia (tanpa jam). */
export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("id-ID");
}
