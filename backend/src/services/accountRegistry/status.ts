/**
 * Perhitungan status gabungan & kapabilitas sebuah akun kanal.
 *
 * Fungsi-fungsi di sini **murni** (tanpa I/O) dan menjadi satu-satunya
 * sumber kebenaran tentang sehat/tidaknya sebuah akun.
 *
 * Kenapa dihitung, bukan disimpan: status child (`sessionStatus`, `status`
 * automation, `status` koneksi) berubah di banyak tempat — login/logout
 * media sosial, `markRateLimited`/`markHealthy`, sinkronisasi sesi OpenWA.
 * Kalau status registry ikut disimpan tanpa diperbarui, registry akan
 * menampilkan kondisi yang sudah basi — persis celah yang jadi tujuan
 * dokumen ini (publish sehat tapi cookie scraping expired).
 */

/**
 * Platform akun kanal.
 *
 * Diambil sebagai **type-only** dari Prisma Client supaya nilainya tak
 * pernah menyimpang dari enum di skema. `import type` dihapus saat
 * kompilasi, jadi modul ini tetap murni tanpa memuat runtime Prisma.
 */
import type {
  BroadcastChannel,
  BroadcastConnectionStatus,
  ChannelAccountStatus,
  ChannelPlatform,
  SocialAutomationAccountStatus,
  SocialAutomationAuthType,
  SocialSessionStatus,
} from "@prisma/client";

export type {
  BroadcastChannel,
  BroadcastConnectionStatus,
  ChannelAccountStatus,
  ChannelPlatform,
  SocialAutomationAccountStatus,
  SocialAutomationAuthType,
  SocialSessionStatus,
};

/**
 * Enum legacy yang dipakai child registry.
 *
 * Semua diambil type-only dari Prisma Client supaya tak ada salinan
 * nilai string yang bisa menyimpang dari skema.
 */

/** Data child yang dibutuhkan untuk menghitung status & kapabilitas. */
export interface ChannelAccountChild {
  /** Platform akun kanal — kapabilitas WA hanya berlaku di sini. */
  platform: ChannelPlatform;
  socialAccount: {
    sessionStatus: SocialSessionStatus;
    isEnabled: boolean;
    /** Ringkasan ada/tidak kredensial — nilainya tak pernah dikirim ke klien. */
    hasCredentials: boolean;
  } | null;
  automationAccount: {
    status: SocialAutomationAccountStatus;
    authType: SocialAutomationAuthType;
    hasCredentials: boolean;
    hasWaSessionKey: boolean;
  } | null;
  broadcastConnections: Array<{
    channel: BroadcastChannel;
    status: BroadcastConnectionStatus;
    isEnabled: boolean;
  }>;
}

/** Kemampuan yang bisa dilakukan sebuah akun. */
export interface ChannelCapabilities {
  /** Bisa dipakai untuk scraping tren/prospek. */
  canScrape: boolean;
  /** Bisa dipakai untuk menerbitkan konten. */
  canPublish: boolean;
  /** Punya koneksi pengiriman yang aktif. */
  canBroadcast: boolean;
  /** Bisa mengirim WhatsApp. */
  canSendWhatsapp: boolean;
}

/**
 * Status publish dari `SocialAccount` sehat hanya bila sesi terhubung
 * DAN akun diaktifkan.
 */
function isPublishHealthy(child: ChannelAccountChild["socialAccount"]): boolean {
  if (!child) return false;
  return child.sessionStatus === "CONNECTED" && child.isEnabled;
}

/**
 * Status scraping dari `SocialAutomationAccount` sehat bila statusnya
 * ACTIVE (RATE_LIMITED masih punya kredensial tapi tak boleh dipakai
 * sampai cooldown lewat) dan kredensialnya ada.
 */
function isScrapeHealthy(child: ChannelAccountChild["automationAccount"]): boolean {
  if (!child) return false;
  return child.status === "ACTIVE" && child.hasCredentials;
}

/** Koneksi broadcast dianggap siap bila CONNECTED dan diaktifkan. */
function isConnectionHealthy(
  connection: ChannelAccountChild["broadcastConnections"][number]
): boolean {
  return connection.status === "CONNECTED" && connection.isEnabled;
}

/**
 * Menghitung status gabungan sebuah akun.
 *
 * Survivorship rule:
 * - tak ada tautan yang usable → `DISCONNECTED`
 * - semua tautan usable sehat → `ACTIVE`
 * - ada tautan usable tapi minimal satu bermasalah → `DEGRADED`
 *
 * "Tautan usable" berarti child-nya benar-benar ada **dan** punya
 * kredensial. Child tanpa kredensial bukan tautan yang bisa dipakai —
 * menghitungnya sebagai tautan bermasalah akan membuat akun tanpa
 * kredensial terlihat `DEGRADED` padahal memang tak pernah terhubung.
 */
export function computeChannelAccountStatus(
  child: ChannelAccountChild
): ChannelAccountStatus {
  const tautan: boolean[] = [];

  if (child.socialAccount?.hasCredentials) {
    tautan.push(isPublishHealthy(child.socialAccount));
  }
  if (child.automationAccount?.hasCredentials) {
    tautan.push(isScrapeHealthy(child.automationAccount));
  }
  for (const connection of child.broadcastConnections) {
    tautan.push(isConnectionHealthy(connection));
  }

  if (tautan.length === 0) return "DISCONNECTED";
  if (tautan.every((value) => value)) return "ACTIVE";
  return "DEGRADED";
}

/**
 * Menghitung kapabilitas sebuah akun.
 *
 * Kapabilitas WhatsApp hanya berlaku untuk akun berplatform `WHATSAPP` —
 * jadi platform ikut jadi bagian dari perhitungan, bukan dicek terpisah
 * di pemanggil (supaya tak ada pemanggil yang lupa mindedcheck).
 */
export function computeChannelCapabilities(
  child: ChannelAccountChild
): ChannelCapabilities {
  const canScrape = isScrapeHealthy(child.automationAccount);
  const canPublish = isPublishHealthy(child.socialAccount);
  const canBroadcast = child.broadcastConnections.some(isConnectionHealthy);

  const isWhatsappPlatform = child.platform === "WHATSAPP";
  const canSendWhatsapp =
    isWhatsappPlatform &&
    (child.broadcastConnections.some(
      (connection) =>
        connection.channel === "WHATSAPP" && isConnectionHealthy(connection)
    ) ||
      Boolean(
        child.automationAccount?.authType === "WA_SESSION" &&
          child.automationAccount.hasWaSessionKey
      ));

  return { canScrape, canPublish, canBroadcast, canSendWhatsapp };
}

/**
 * Menghitung status + kapabilitas sekaligus.
 *
 * Dipakai service baca registry supaya status dan kapabilitas selalu
 * berasal dari snapshot child yang sama.
 */
export function computeChannelAccountState(child: ChannelAccountChild): {
  status: ChannelAccountStatus;
  capabilities: ChannelCapabilities;
} {
  return {
    status: computeChannelAccountStatus(child),
    capabilities: computeChannelCapabilities(child),
  };
}
