/**
 * WhatsApp Service (Baileys)
 *
 * Satu-satunya jalur pengiriman WhatsApp di aplikasi ini. Semua permintaan
 * dikirim lewat socket Baileys yang berjalan di dalam proses backend — tidak
 * ada Meta Cloud API, WAHA, maupun Evolution API.
 *
 * Modul ini juga menerjemahkan status internal gateway ke bentuk session yang
 * dipakai panel admin, sehingga UI cukup menampilkan satu tipe data.
 */

import { gateway, type GatewaySession } from "@/gateway/whatsapp";
import { logger } from "@/lib/logger";

export type WhatsappSessionState =
  | "CONNECTED"
  | "QR_READY"
  | "PAIRING"
  | "DISCONNECTED"
  | "ERROR"
  | "UNKNOWN";

export interface WhatsappSession {
  /** Kunci session di gateway — sama dengan accountKey koneksi. */
  sessionKey: string;
  state: WhatsappSessionState;
  /** QR dalam format data URL PNG, siap ditampilkan di browser. */
  qrCodeDataUrl: string | null;
  /** Teks QR mentah — dipakai kalau admin mau renders sendiri. */
  qrCodeText: string | null;
  /** Kode 8 karakter untuk "Tautkan dengan nomor telepon". */
  pairingCode: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  message: string | null;
  canScanQr: boolean;
  /** Perkiraan kedaluwarsa QR, dipakai UI untuk hitung mundur & auto-refresh. */
  qrExpiresAt: string | null;
  lastSyncedAt: string;
}

/**
 * Umur QR WhatsApp sangat pendek (sekitar 20 detik di Baileys). Nilai ini
 * hanya panduan hitung mundur di UI — sumber kebenaran tetap status gateway.
 */
const QR_TTL_SECONDS = 45;

/**
 * Kode pairing yang baru dibuat, disimpan per session key supaya panel admin
 * bisa menampilkannya kembali saat polling status.
 */
const pairingCodes = new Map<string, { code: string; phoneNumber: string }>();

function mapState(state: GatewaySession["state"]): WhatsappSessionState {
  switch (state) {
    case "CONNECTED":
      return "CONNECTED";
    case "QR_READY":
      return "QR_READY";
    case "PAIRING":
      return "PAIRING";
    case "ERROR":
      return "ERROR";
    default:
      return "DISCONNECTED";
  }
}

function toSession(
  sessionKey: string,
  state: GatewaySession
): WhatsappSession {
  return {
    sessionKey,
    state: mapState(state.state),
    qrCodeDataUrl: state.qrCode ?? null,
    qrCodeText: state.qrCodeText ?? null,
    pairingCode: pairingCodes.get(sessionKey)?.code ?? null,
    phoneNumber: state.phoneNumber ?? pairingCodes.get(sessionKey)?.phoneNumber ?? null,
    displayName: state.displayName ?? null,
    message: state.message ?? null,
    canScanQr: state.state === "QR_READY" && Boolean(state.qrCode),
    qrExpiresAt:
      state.state === "QR_READY" && state.qrCode
        ? new Date(Date.now() + QR_TTL_SECONDS * 1000).toISOString()
        : null,
    lastSyncedAt: new Date().toISOString(),
  };
}

/**
 * Memulai (atau mengambil) sesi WhatsApp untuk sebuah kunci session.
 * `phoneNumber` diisi bila admin memilih jalur pairing kode 8 karakter.
 */
export async function startSession(
  sessionKey: string,
  phoneNumber?: string | null
): Promise<WhatsappSession> {
  const state = await gateway.startSession(sessionKey, {
    phoneNumber: phoneNumber ?? undefined,
  });
  return toSession(sessionKey, state);
}

/** Membaca status terkini sesi tanpa memulai ulang socket. */
export async function readSession(sessionKey: string): Promise<WhatsappSession> {
  const state = await gateway.getSession(sessionKey);
  if (!state) {
    return {
      sessionKey,
      state: "DISCONNECTED",
      qrCodeDataUrl: null,
      qrCodeText: null,
      pairingCode: null,
      phoneNumber: null,
      displayName: null,
      message: "Belum ada sesi WhatsApp untuk akun ini.",
      canScanQr: false,
      qrExpiresAt: null,
      lastSyncedAt: new Date().toISOString(),
    };
  }
  return toSession(sessionKey, state);
}

/** Meminta QR baru — socket lama diputus lalu dibuat ulang. */
export async function refreshSession(sessionKey: string): Promise<WhatsappSession> {
  const state = await gateway.refreshQR(sessionKey);
  return toSession(sessionKey, state);
}

/**
 * Meminta kode pairing 8 karakter.
 *
 * Memakai `requestPairingCode()` native Baileys, jadi kode yang dihasilkan
 * benar-benar bisa diketik di WhatsApp › Perangkat Tertaut › Tautkan dengan
 * nomor telepon.
 */
export async function requestPairingCode(
  sessionKey: string,
  phoneNumber: string
): Promise<WhatsappSession> {
  const result = await gateway.requestPairingCode(sessionKey, phoneNumber);
  pairingCodes.set(sessionKey, result);

  const state = await gateway.getSession(sessionKey);
  const session = state
    ? toSession(sessionKey, state)
    : {
        sessionKey,
        state: "PAIRING" as const,
        qrCodeDataUrl: null,
        qrCodeText: null,
        pairingCode: result.code,
        phoneNumber: result.phoneNumber,
        displayName: null,
        message: null,
        canScanQr: false,
        qrExpiresAt: null,
        lastSyncedAt: new Date().toISOString(),
      };

  return {
    ...session,
    pairingCode: result.code,
    phoneNumber: result.phoneNumber,
    message: `Masukkan kode ${result.code} di WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon.`,
  };
}

/** Memutus sesi dan melepas perangkat tertaut dari akun WhatsApp. */
export async function disconnectSession(sessionKey: string): Promise<WhatsappSession> {
  const state = await gateway.disconnectSession(sessionKey);
  pairingCodes.delete(sessionKey);
  return toSession(sessionKey, state);
}

/**
 * Menghapus seluruh jejak session dari disk.
 *
 * Dipakai saat perangkat dihapus, supaya accountKey yang sama bisa dipakai
 * ulang tanpa mewarisi kredensial setengah jadi (yang memicu 401 dari
 * WhatsApp).
 */
export async function purgeSession(sessionKey: string): Promise<void> {
  pairingCodes.delete(sessionKey);
  await gateway.purgeSession(sessionKey);
}

/**
 * Mengirim pesan teks lewat perangkat yang tertaut.
 * Melempar error bila sesi belum CONNECTED agar bisa di-fallback ke akun lain.
 */
export async function sendText(
  sessionKey: string,
  to: string,
  text: string
): Promise<string> {
  return gateway.sendMessage(sessionKey, { to, text });
}

/** Health check gateway — dipakai endpoint /gateway/health. */
export async function healthCheck() {
  return gateway.healthCheck();
}

/** Membuang cache kode pairing saat backend restart. */
export function clearPairingCodes() {
  pairingCodes.clear();
  logger.debug("[WhatsApp] Cache kode pairing dibersihkan.");
}
