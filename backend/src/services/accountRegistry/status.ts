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

export type { ChannelAccountStatus, ChannelPlatform };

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
 *
 * Syarat kredensial sengaja TIDAK ikut di sini — spec §5.1.1 menetapkan
 * `canPublish` = `sessionStatus = CONNECTED` **dan** `isEnabled = true`.
 * Kelayakan publish dievaluasi service publish yang sudah memeriksa
 * kredensial saat eksekusi; di sini cukup mencerminkan kondisi sesi.
 */
function isPublishHealthy(child: ChannelAccountChild["socialAccount"]): boolean {
  if (!child) return false;
  return child.sessionStatus === "CONNECTED" && child.isEnabled;
}

/**
 * Apakah akun automation berada dalam kondisi yang mengizinkan scraping.
 *
 * Selaras dengan `pickUsableAccount` di `socialRadar/account.service.ts`:
 * akun berstatus `ACTIVE` **atau** `RATE_LIMITED` masih bisa dipakai
 * (sisa cooldown untuk `RATE_LIMITED` dicek terpisah saat eksekusi),
 * sedangkan `CHECKPOINT` dan `EXPIRED` adalah penghadang mutlak.
 *
 * Fungsi ini dipakai untuk **kapabilitas** (bisa dipakai sekarang),
 * sedangkan status gabungan memakai definisi lebih ketat — lihat
 * `isScrapeHealthyForStatus`.
 */
function isScrapeUsable(child: ChannelAccountChild["automationAccount"]): boolean {
  if (!child) return false;
  if (!child.hasCredentials) return false;
  return child.status === "ACTIVE" || child.status === "RATE_LIMITED";
}

/**
 * Apakah akun automation berada dalam kondisi yang benar-benar sehat.
 *
 * Dipakai untuk **status gabungan** — `RATE_LIMITED` berarti "sedang
 * dibatasi, harus menunggu cooldown", jadi akunnya degraded walau
 * kapabilitasnya masih `true`.
 */
function isScrapeHealthyForStatus(
  child: ChannelAccountChild["automationAccount"]
): boolean {
  if (!child) return false;
  return child.status === "ACTIVE" && child.hasCredentials;
}

/**
 * Koneksi broadcast dianggap siap bila CONNECTED dan diaktifkan.
 *
 * Dipakai untuk **status gabungan**. Koneksi yang dinonaktifkan admin
 * (`isEnabled = false`) sama sekali bukan tautan — lihat
 * `isConnectionUsable`.
 */
function isConnectionHealthy(
  connection: ChannelAccountChild["broadcastConnections"][number]
): boolean {
  return connection.status === "CONNECTED" && connection.isEnabled;
}

/**
 * Apakah sebuah koneksi broadcast bisa dipakai untuk mengirim.
 *
 * Selaras dengan `listEligibleConnections` di `broadcast.service.ts`:
 * hanya `isEnabled` yang dicek, kolom `status` bukan penghadang mutlak
 * (koneksi yang belum pernah ditandai CONNECTED tetap bisa dipakai —
 * hasil pengiriman sendirilah yang menentukan).
 */
function isConnectionUsable(
  connection: ChannelAccountChild["broadcastConnections"][number]
): boolean {
  return connection.isEnabled;
}

/**
 * Koneksi broadcast yang milik platform akun tersebut.
 *
 * `BroadcastChannel` dan `ChannelPlatform` punya himpunan nilai identik, dan
 * tautan sebuah koneksi ke baris registry mensyaratkan platform-nya cocok
 * (lihat validasi attach di `service.ts`). Penyaringan di sini mencegah
 * koneksi kanal lain memengaruhi status akun — akun INSTAGRAM tak boleh
 * terhitung ACTIVE karena koneksi TELEGRAM-nya sehat.
 */
function connectionsForPlatform(child: ChannelAccountChild) {
  return child.broadcastConnections.filter(
    (connection) => connection.channel === child.platform
  );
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
 *
 * Broadcast connection yang dinonaktifkan admin (`isEnabled = false`) juga
 * bukan tautan — dimatikan berarti tak sengaja dipakai, bukan "koneksi
 * bermasalah".
 */
export function computeChannelAccountStatus(
  child: ChannelAccountChild
): ChannelAccountStatus {
  const tautan: boolean[] = [];

  if (child.socialAccount?.hasCredentials) {
    tautan.push(isPublishHealthy(child.socialAccount));
  }
  if (child.automationAccount?.hasCredentials) {
    tautan.push(isScrapeHealthyForStatus(child.automationAccount));
  }
  for (const connection of connectionsForPlatform(child)) {
    if (!connection.isEnabled) continue;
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
 * di pemanggil (supaya tak ada pemanggil yang lupa mengecek).
 *
 * Kapabilitas menjawab "bisa dipakai sekarang?", jadi batasnya mengikuti
 * perilaku modul yang memakainya: `pickUsableAccount` (scraping) dan
 * `listEligibleConnections` (broadcast). Sementara status gabungan memakai
 * definisi lebih ketat — RATE_LIMITED tetap bikin status `DEGRADED`
 * walau kapabilitasnya masih `true`.
 */
export function computeChannelCapabilities(
  child: ChannelAccountChild
): ChannelCapabilities {
  const connections = connectionsForPlatform(child);

  const canScrape = isScrapeUsable(child.automationAccount);
  const canPublish = isPublishHealthy(child.socialAccount);
  const canBroadcast = connections.some(isConnectionUsable);

  const isWhatsappPlatform = child.platform === "WHATSAPP";
  const canSendWhatsapp =
    isWhatsappPlatform &&
    (connections.some(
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
