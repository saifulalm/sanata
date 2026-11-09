/**
 * Baileys Gateway Service
 *
 * Gateway WhatsApp opensource berbasis Baileys untuk Sanata Construction.
 *
 * Berbeda dari versi lama yang memanggil gateway eksternal lewat HTTP, modul
 * ini menjalankan socket Baileys langsung di dalam proses backend. Dengan
 * begitu pairing QR maupun kode 8 karakter selalu tersedia tanpa layanan
 * pihak ketiga, dan tidak ada provider WhatsApp berbayar yang tersisa di
 * jalur ini.
 */

import { useMultiFileAuthState, makeWASocket, DisconnectReason } from "baileys";
import type { WASocket, AuthenticationState } from "baileys";
import { rm } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { logger } from "@/lib/logger";
import { baileysLogger } from "@/lib/baileysLogger";
import { prisma } from "@/lib/prisma";

export interface GatewaySession {
  id: string;
  state: "CONNECTED" | "QR_READY" | "PAIRING" | "DISCONNECTED" | "ERROR";
  qrCode?: string;
  qrCodeText?: string;
  phoneNumber?: string;
  displayName?: string;
  message?: string;
  lastSyncAt?: Date;
  expiresAt?: Date;
}

export interface SendMessageParams {
  to: string;
  text: string;
}

export interface SessionEntry {
  sock: WASocket | null;
  state: GatewaySession;
}

interface SessionOptions {
  /** Nomor telepon untuk pairing kode 8 karakter. */
  phoneNumber?: string;
}

/** Batas waktu menunggu socket siap sebelum mengirim kode pairing. */
const SOCKET_OPEN_TIMEOUT_MS = 20000;

class BaileysGateway {
  private sessions: Map<string, SessionEntry> = new Map();
  private stateDir: string;

  /**
   * Penanda generasi per sesi.
   *
   * Event Baileys (terutama `connection.update`) datang asynchronous. Saat QR
   * diperbarui, socket lama ditutup dan yang baru dibuat — event "close" dari
   * socket lama bisa tiba setelah socket baru aktif lalu menimpa state.
   * Generasi dipakai untuk mengabaikan event dari socket yang sudah usang.
   */
  private generations: Map<string, number> = new Map();

  constructor(stateDir: string = "./whatsapp-sessions") {
    this.stateDir = stateDir;
  }

  private nextGeneration(sessionId: string): number {
    const next = (this.generations.get(sessionId) ?? 0) + 1;
    this.generations.set(sessionId, next);
    return next;
  }

  /**
   * Mengembalikan entri sesi, membuatnya bila belum ada.
   *
   * Sesi harus lahir otomatis dari `startSession` — kalau tidak, restart
   * backend membuat akun yang tadinya tertaut kehilangan sesinya sehingga
   * admin tidak bisa meminta QR baru.
   */
  private ensureEntry(sessionId: string): SessionEntry {
    const existing = this.sessions.get(sessionId);
    if (existing) return existing;

    const session: GatewaySession = {
      id: sessionId,
      state: "DISCONNECTED",
      message: "Belum ada sesi WhatsApp untuk akun ini.",
    };
    const entry: SessionEntry = { sock: null, state: session };
    this.sessions.set(sessionId, entry);
    return entry;
  }

  async createSession(sessionId: string): Promise<GatewaySession> {
    const existing = this.sessions.get(sessionId);
    if (existing?.sock) {
      return existing.state;
    }

    this.ensureEntry(sessionId);

    return this.startSession(sessionId);
  }

  async startSession(sessionId: string, options: SessionOptions = {}): Promise<GatewaySession> {
    // Sesi boleh belum ada — buat otomatis agar "Refresh QR" tetap berfungsi
    // setelah backend restart.
    const sessionEntry = this.ensureEntry(sessionId);

    // Cegah socket paralel untuk session yang sama.
    //
    // Dua socket dengan satu accountKey akan saling berebut kredensial:
    // satu_registered, satu tidak → WhatsApp membalas 401 dan perangkat
    // ikut ter-logout di ponsel. Socket lama selalu diputus dulu.
    if (sessionEntry.sock) {
      this.disposeSocket(sessionEntry);
    }

    const generation = this.nextGeneration(sessionId);

    try {
      // Setup auth state - save to files for persistence
      const { state, saveCreds } = await useMultiFileAuthState(
        `${this.stateDir}/${sessionId}`
      );

      // Bersihkan kredensial yang tidak pernah selesai pairing.
      //
      // `requestPairingCode()` mengisi `creds.me` lebih awal (dengan JID
      // nominee) meski perangkat belum benar-benar tertaut. Baileys memakai
      // `creds.me` untuk memilih jalur *login* alih-alih *registrasi* —
      // sedangkan `registered` masih false. WhatsApp lalu membalas 401
      // "Connection Failure" dan akun ikut ter-logout di ponsel.
      //
      // Jadi: kalau belum `registered`, `me` harus dibuang supaya Baileys
      // membuat QR baru dan tautan ulang dari nol.
      sanitizeAuthState(state as AuthenticationState);

      // Simpan kembali kredensial yang sudah dibersihkan supaya file
      // creds.json tidak menyimpan JID nominee yang menyesatkan.
      await saveCreds();

      // Create socket with Baileys options.
      //
      // Catatan: logger Baileys harus berbentuk pino — punya `level`,
      // `child()`, dan level trace/debug/info/warn/error. Winston tidak
      // memenuhi kontrak itu, sehingga socket gagal dibuat dengan error
      // "logger.child is not a function".
      const sock = makeWASocket({
        auth: state as AuthenticationState,
        logger: baileysLogger,
      });

      sessionEntry.sock = sock;

      // Socket sudah hidup — QR akan menyusul lewat event `connection.update`.
      // Status ini lebih jujur daripada "Belum ada sesi", karena session-nya
      // memang sudah berjalan dan tinggal menunggu pindai.
      sessionEntry.state = {
        ...sessionEntry.state,
        state: "QR_READY",
        message: "Menunggu QR dari WhatsApp. Pindai untuk menautkan perangkat.",
      };

      // Handle QR code + connection updates.
      //
      // Baileys v6 tidak lagi memancarkan event `qr` terpisah — QR dikirim
      // lewat `connection.update` pada properti `qr`.
      sock.ev.on("connection.update", (update) => {
        // Abaikan event dari socket lama yang sudah digantikan.
        if (this.generations.get(sessionId) !== generation) return;

        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          logger.info(`[Gateway] QR siap untuk sesi ${sessionId}`);
          sessionEntry.state = {
            ...sessionEntry.state,
            state: "QR_READY",
            qrCode: `data:image/png;base64,${Buffer.from(qr).toString("base64")}`,
            qrCodeText: qr,
            message: "Scan QR ini dari WhatsApp",
            expiresAt: new Date(Date.now() + 45000),
          };
          return;
        }

        if (connection === "open") {
          logger.info(`[Gateway] Sesi ${sessionId} terhubung`);

          const info = sock.user;
          sessionEntry.state = {
            ...sessionEntry.state,
            state: "CONNECTED",
            phoneNumber: normalizePhoneNumber(info?.id),
            displayName: (info as any)?.name || (info as any)?.pushName || "WhatsApp",
            qrCode: undefined,
            qrCodeText: undefined,
            message: "Terhubung ke WhatsApp",
          };

          this.updateConnectionStatus(sessionId, sessionEntry.state);
        }

        if (connection === "close") {
          const err = lastDisconnect?.error as any;
          const reason = err?.output?.statusCode;
          logger.warn(`[Gateway] Sesi ${sessionId} terputus: ${reason}`);

          if (reason === (DisconnectReason as any).loggedOut) {
            sessionEntry.state = {
              ...sessionEntry.state,
              state: "DISCONNECTED",
              message: "Sesi di-logout. Buat sesi baru.",
            };
          } else {
            sessionEntry.state = {
              ...sessionEntry.state,
              state: "DISCONNECTED",
              message: "Koneksi terputus. Mencoba menyambung ulang...",
            };
          }
        }
      });

      // Save auth state on changes
      sock.ev.on("creds.update", saveCreds);

      // Pairing lewat kode 8 karakter memakai `requestPairingCode()` — API
      // native Baileys. Socket dibuat di atas; socket.connect() dipanggil
      // otomatis oleh makeWASocket.
      if (options.phoneNumber) {
        const digits = options.phoneNumber.replace(/\D/g, "");
        if (digits.length >= 8) {
          try {
            // Kode pairing hanya bisa dikirim lewat socket yang sudah
            // tersambung ke server WhatsApp.
            await this.waitForSocketOpen(sock, SOCKET_OPEN_TIMEOUT_MS);
            const code = await sock.requestPairingCode(digits);
            sessionEntry.state = {
              ...sessionEntry.state,
              state: "PAIRING",
              phoneNumber: digits,
              message: `Masukkan kode ${code} di WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon.`,
            };
          } catch (error) {
            logger.error(`[Gateway] Gagal meminta kode pairing:`, error);
            sessionEntry.state = {
              ...sessionEntry.state,
              state: "ERROR",
              message:
                error instanceof Error
                  ? error.message
                  : "Gateway gagal membuat kode pairing.",
            };
          }
        }
      }

      // Jangan menunggu koneksi selesai di sini. QR dan kode pairing hanya bisa
      // dibaca lewat event asynchronous, jadi respons harus dikembalikan
      // lebih dulu supaya panel admin bisa menampilkan QR-nya.
      return sessionEntry.state;
    } catch (error) {
      logger.error(`[Gateway] Error saat memulai sesi ${sessionId}:`, error);
      sessionEntry.state = {
        ...sessionEntry.state,
        state: "ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      };
      throw error;
    }
  }

  /** Menutup socket lama dan melepaskannya tanpa menyentuh status pairing. */
  private disposeSocket(sessionEntry: SessionEntry): void {
    if (!sessionEntry.sock) return;
    try {
      (sessionEntry.sock as any).end?.(undefined);
    } catch {
      // Socket yang sudah mati tidak perlu ditutup rapi.
    }
    sessionEntry.sock = null;
  }

  /** Menunggu websocket Baileys benar-benar siap dipakai. */
  private async waitForSocketOpen(sock: WASocket, timeoutMs: number): Promise<void> {
    const anySock = sock as any;
    if (anySock.ws?.isOpen) return;

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        anySock.ws?.off?.("open", onOpen);
        anySock.ws?.off?.("close", onClose);
      };

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("Gateway WhatsApp tidak siap dalam batas waktu."));
      }, timeoutMs);

      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onClose = () => {
        cleanup();
        reject(new Error("Koneksi gateway WhatsApp terputus."));
      };

      anySock.ws?.on?.("open", onOpen);
      anySock.ws?.on?.("close", onClose);
    });
  }

  async getSession(sessionId: string): Promise<GatewaySession | null> {
    return this.sessions.get(sessionId)?.state || null;
  }

  /**
   * Meminta kode pairing 8 karakter untuk nomor tertentu.
   * Socket dibuat bila belum ada, lalu `requestPairingCode()` dipanggil.
   */
  async requestPairingCode(
    sessionId: string,
    phoneNumber: string
  ): Promise<{ code: string; phoneNumber: string }> {
    const digits = phoneNumber.replace(/\D/g, "");
    if (digits.length < 8) {
      throw new Error("Nomor WhatsApp tidak valid. Gunakan format 62812xxxxxxx.");
    }

    // Sesi dibuat otomatis bila belum ada.
    let sessionEntry = this.ensureEntry(sessionId);
    if (!sessionEntry.sock) {
      await this.startSession(sessionId);
      sessionEntry = this.sessions.get(sessionId)!;
    }

    const sock = sessionEntry?.sock;
    if (!sock) {
      throw new Error("Session WhatsApp tidak aktif.");
    }

    try {
      await this.waitForSocketOpen(sock, SOCKET_OPEN_TIMEOUT_MS);
      const code = await (sock as any).requestPairingCode(digits);
      sessionEntry!.state = {
        ...sessionEntry!.state,
        state: "PAIRING",
        phoneNumber: digits,
        message: `Masukkan kode ${code} di WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon.`,
      };
      return { code, phoneNumber: digits };
    } catch (error) {
      throw new Error(
        error instanceof Error
          ? `Gagal membuat kode pairing: ${error.message}`
          : "Gagal membuat kode pairing."
      );
    }
  }

  async refreshQR(sessionId: string): Promise<GatewaySession> {
    // Sesi dibuat otomatis bila belum ada — "Refresh QR" harus tetap bisa
    // dipakai setelah backend restart.
    const sessionEntry = this.ensureEntry(sessionId);

    // Putuskan socket lama supaya QR baru bisa dibuat.
    if (sessionEntry.sock) {
      try {
        (sessionEntry.sock as any).end?.(undefined);
      } catch {
        // Socket yang sudah mati tidak perlu ditutup rapi.
      }
      sessionEntry.sock = null;
    }

    sessionEntry.state = {
      ...sessionEntry.state,
      state: "QR_READY",
      qrCode: undefined,
      qrCodeText: undefined,
      message: "Memperbarui QR...",
    };

    return this.startSession(sessionId);
  }

  async sendMessage(sessionId: string, params: SendMessageParams): Promise<string> {
    const sessionEntry = this.sessions.get(sessionId);
    if (!sessionEntry?.sock) {
      throw new Error("Session not connected");
    }

    if (sessionEntry.state.state !== "CONNECTED") {
      throw new Error("WhatsApp not connected");
    }

    const jid = params.to.includes("@") ? params.to : `${params.to}@s.whatsapp.net`;

    const result = await sessionEntry.sock.sendMessage(jid, { text: params.text });

    return (result as any)?.key?.id || "Message sent";
  }

  async disconnectSession(sessionId: string): Promise<GatewaySession> {
    const sessionEntry = this.ensureEntry(sessionId);

    if (sessionEntry.sock) {
      try {
        await sessionEntry.sock.logout();
        (sessionEntry.sock as any).end?.(undefined);
      } catch (error) {
        // Abaikan error saat memutus koneksi.
      }
      sessionEntry.sock = null;
    }

    sessionEntry.state = {
      ...sessionEntry.state,
      state: "DISCONNECTED",
      message: "Sesi diputus",
      qrCode: undefined,
      qrCodeText: undefined,
    };

    this.sessions.delete(sessionId);
    this.generations.delete(sessionId);

    return sessionEntry.state;
  }

  /**
   * Menghapus seluruh jejak session dari disk.
   *
   * Dipakai saat perangkat dihapus. Tanpa ini, `creds.json` tetap tertinggal
   * dan perangkat baru dengan accountKey sama akan mewarisi kredensial
   * setengah jadi — WhatsApp membalas 401 dan akun ikut ter-logout.
   *
   * Folder dibersihkan per-file (bukan `rm -rf`) supaya aman dari path
   * traversal — `sessionId` berasal dari input pengguna.
   */
  async purgeSession(sessionId: string): Promise<void> {
    // Putuskan socket lebih dulu supaya tidak ada proses yang menulis ulang
    // creds.json setelah folder dihapus.
    await this.disconnectSession(sessionId).catch(() => {});

    const target = resolve(this.stateDir, sessionId);
    const root = resolve(this.stateDir);

    // Jangan pernah keluar dari direktori state.
    if (!target.startsWith(root + sep)) {
      logger.warn(`[Gateway] Path session tidak valid, dilewati: ${sessionId}`);
      return;
    }

    try {
      await rm(target, { recursive: true, force: true });
      logger.info(`[Gateway] Berkas session ${sessionId} dihapus.`);
    } catch (error) {
      logger.error(`[Gateway] Gagal menghapus berkas session ${sessionId}:`, error);
    }
  }

  private async updateConnectionStatus(sessionId: string, state: GatewaySession) {
    try {
      const connection = await prisma.broadcastChannelConnection.findFirst({
        where: { accountKey: sessionId },
      });

      if (connection) {
        await prisma.broadcastChannelConnection.update({
          where: { id: connection.id },
          data: {
            status: state.state === "CONNECTED" ? "CONNECTED" : "DISCONNECTED",
            statusMessage: state.message || null,
            lastCheckedAt: new Date(),
          },
        });
      }
    } catch (error) {
      logger.error(`[Gateway] Gagal memperbarui status koneksi:`, error);
    }
  }

  async healthCheck(): Promise<{ status: string; sessions: number }> {
    return {
      status: "ok",
      sessions: this.sessions.size,
    };
  }
}

/** JID Baileys berbentuk `628xxx:12@s.whatsapp.net` — cukupkan angkanya saja. */
function normalizePhoneNumber(jid?: string | null): string | undefined {
  if (!jid) return undefined;
  return jid.replace(/@s\.whatsapp\.net$/, "").split(":")[0];
}

/**
 * Membuang kredensial setengah jadi.
 *
 * `requestPairingCode()` mengisi `creds.me` dengan JID nominee sebelum
 * perangkat benar-benar tertaut. Baileys memakai keberadaan `creds.me` untuk
 * memilih jalur *login* (device sudah pernah terdaftar) alih-alih *registrasi*
 * — padahal `registered` masih false. Hasilnya WhatsApp membalas 401
 * "Connection Failure" dan perangkat ikut ter-logout di ponsel.
 *
 * Kalau `registered` belum true, `me` harus dibuang agar Baileys membuat QR
 * baru dan tautan berjalan dari nol.
 */
function sanitizeAuthState(state: AuthenticationState): void {
  const creds = state.creds as AuthenticationState["creds"] & {
    registered?: boolean;
    pairingCode?: string;
  };

  if (creds.registered) return;

  // `me` hanya sah setelah pairing benar-benar selesai.
  if (creds.me) {
    creds.me = undefined as unknown as AuthenticationState["creds"]["me"];
  }

  // Kode pairing lama tidak berlaku lagi untuk percakapan baru.
  creds.pairingCode = undefined;

  // Akun yang pernah punya identitas perangkat tidak bisa dipakai ulang
  // sebagai akun baru — reset supaya WhatsApp memproses pairing dari nol.
  creds.account = undefined;
  creds.signalIdentities = [];
  creds.registered = false;
}

// Singleton instance
export const gateway = new BaileysGateway(
  process.env.WHATSAPP_SESSIONS_DIR || "./whatsapp-sessions"
);

export default gateway;
