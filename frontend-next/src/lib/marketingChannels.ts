import { Facebook, Instagram, Mail, MessageSquare, Megaphone, Send, type LucideIcon } from "lucide-react";

/**
 * Sumber kebenaran tunggal untuk kanal modul Marketing di sisi klien.
 *
 * **Penting — daftar kanal harus sama persis dengan enum
 * `MarketingCampaignType` di database.** Kanal yang tidak ada di enum akan
 * ditolak validator backend (HTTP 400) atau Prisma (HTTP 500), jadi
 * menambah kanal baru berarti menambah enum + migrasi dulu.
 *
 * Duchess: label, ikon, dan warna tone dikumpulkan di satu tempat supaya
 * tidak ada halaman yang menampilkan kanal berbeda dari yang lain.
 */

export type MarketingChannelKey =
  | "WHATSAPP"
  | "EMAIL"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TELEGRAM"
  | "THREADS";

export interface MarketingChannelMeta {
  label: string;
  icon: LucideIcon;
  /** Kelas warna Tailwind untuk ikon pada tabel dan kartu. */
  tone: string;
  /** Petunjuk singkat untuk admin tentang cara pengiriman kanal ini. */
  hint: string;
}

/** Metadata lengkap tiap kanal. */
export const MARKETING_CHANNELS: Record<MarketingChannelKey, MarketingChannelMeta> = {
  WHATSAPP: {
    label: "WhatsApp",
    icon: MessageSquare,
    tone: "text-emerald-300",
    hint: "Kirim lewat perangkat WhatsApp yang tertaut",
  },
  EMAIL: {
    label: "Email",
    icon: Mail,
    tone: "text-sky-300",
    hint: "Kirim lewat SMTP — memerlukan subjek",
  },
  INSTAGRAM: {
    label: "Instagram",
    icon: Instagram,
    tone: "text-pink-300",
    hint: "Via Instagram Messaging",
  },
  FACEBOOK: {
    label: "Facebook",
    icon: Facebook,
    tone: "text-blue-300",
    hint: "Via Facebook Messenger",
  },
  TELEGRAM: {
    label: "Telegram",
    icon: Send,
    tone: "text-cyan-300",
    hint: "Kirim lewat bot Telegram",
  },
  THREADS: {
    label: "Threads",
    icon: Megaphone,
    tone: "text-charcoal-400",
    hint: "Terbitkan post ke akun Threads tertaut",
  },
};

/** Kanal yang punya akun pengirim dan bisa dipakai berkampanye. */
export const MARKETING_CHANNEL_KEYS = Object.keys(
  MARKETING_CHANNELS
) as MarketingChannelKey[];

/** Label kanal — fallback ke nilai mentah untuk kanal yang belum dikenal. */
export function marketingChannelLabel(channel: string): string {
  const meta = MARKETING_CHANNELS[channel as MarketingChannelKey];
  return meta?.label ?? channel;
}
