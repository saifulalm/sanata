/**
 * Tipe & label registry akun terpadu untuk panel admin.
 *
 * Berkas ini murni tipe — aman dipakai di Server Component maupun
 * Client Component.
 *
 * Nilainya (platform & status) dijaga sama dengan enum
 * `ChannelPlatform` & `ChannelAccountStatus` di `schema.prisma` serta
 * enum Zod di `backend/src/validators/accountRegistry.validator.ts`.
 */

/** Platform akun kanal. */
export type ChannelPlatform =
  | "INSTAGRAM"
  | "THREADS"
  | "FACEBOOK"
  | "WHATSAPP"
  | "TELEGRAM"
  | "EMAIL";

/** Status gabungan sebuah akun kanal. */
export type ChannelAccountStatus = "ACTIVE" | "DEGRADED" | "DISCONNECTED";

/** Kemampuan yang bisa dilakukan sebuah akun. */
export interface ChannelCapabilities {
  canScrape: boolean;
  canPublish: boolean;
  canBroadcast: boolean;
  canSendWhatsapp: boolean;
}

/** Satu akun dalam registry. */
export interface ChannelAccount {
  id: string;
  platform: ChannelPlatform;
  username: string;
  displayName: string | null;
  label: string | null;
  /** Status gabungan — dihitung ulang di server saat baca. */
  status: ChannelAccountStatus;
  origin: string;
  notes: string | null;
  /** Nilai status yang tersimpan di kolom (hanya untuk debug). */
  storedStatus: ChannelAccountStatus;
  capabilities: ChannelCapabilities;
  socialAccountId: string | null;
  automationAccountId: string | null;
  broadcastConnections: Array<{
    id: string;
    channel: string;
    label: string;
    status: string;
    isEnabled: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

/** Ringkasan registry. */
export interface ChannelAccountSummary {
  total: number;
  byStatus: Record<ChannelAccountStatus, number>;
  byPlatform: Record<string, number>;
  capabilityCounts: {
    canScrape: number;
    canPublish: number;
    canBroadcast: number;
    canSendWhatsapp: number;
  };
}

/** Label platform untuk ditampilkan di UI. */
export const CHANNEL_PLATFORM_LABELS: Record<ChannelPlatform, string> = {
  INSTAGRAM: "Instagram",
  THREADS: "Threads",
  FACEBOOK: "Facebook",
  WHATSAPP: "WhatsApp",
  TELEGRAM: "Telegram",
  EMAIL: "Email",
};

/** Label status gabungan untuk ditampilkan di UI. */
export const CHANNEL_STATUS_LABELS: Record<ChannelAccountStatus, string> = {
  ACTIVE: "Aktif",
  DEGRADED: "Perlu Perhatian",
  DISCONNECTED: "Terputus",
};

/** Label kapabilitas untuk ditampilkan di UI. */
export const CAPABILITY_LABELS: Record<keyof ChannelCapabilities, string> = {
  canScrape: "Scraping",
  canPublish: "Publish",
  canBroadcast: "Broadcast",
  canSendWhatsapp: "Kirim WhatsApp",
};

/** Warna badge per status. */
export type ChannelStatusTone = "success" | "warning" | "danger";

/**
 * Memetakan status registry ke warna badge.
 *
 * `DEGRADED` memakai `warning` — kondisi itu adalah temuan utama dokumen
 * ini (publish sehat tapi scraping bermasalah), jadi harus menonjol dan
 * tak boleh terlihat seperti kondisi sehat.
 */
export function channelStatusTone(status: ChannelAccountStatus): ChannelStatusTone {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "DEGRADED":
      return "warning";
    default:
      return "danger";
  }
}
