/**
 * Klien HTTP untuk gateway WhatsApp OpenWA.
 *
 * OpenWA adalah layanan self-hosted yang berdiri sendiri (bukan socket
 * Baileys di dalam proses backend seperti generasi sebelumnya). Backend
 * berbicara dengan dia lewat REST API sederhana:
 *
 *   POST /api/sessions                      -> buat session
 *   POST /api/sessions/:id/start            -> jalankan engine + keluarkan QR
 *   GET  /api/sessions/:id/qr               -> QR sebagai data URL PNG
 *   GET  /api/sessions/:id                  -> status session
 *   POST /api/sessions/:id/pairing-code     -> kode pairing 8 karakter
 *   POST /api/sessions/:id/messages/send-text -> kirim pesan
 *   POST /api/sessions/:id/stop             -> hentikan engine
 *   POST /api/sessions/:id/logout           -> lepas tautan perangkat
 *   DELETE /api/sessions/:id                -> hapus session
 *   POST /api/sessions/:id/webhooks         -> daftar webhook
 *
 * Semua endpoint dilindungi header `X-API-Key`.
 *
 * Modul ini TIDAK tahu apa pun soal database, broadcast, atau panel admin —
 * dia murni lapisan transport. Pemetaan status OpenWA ke status internal
 * aplikasi dilakukan di `whatsapp.service.ts`.
 */

import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import {
  CREDENTIAL_SLOTS,
  markCredentialUsed,
  resolveCredential,
} from "@/services/credentialResolver.service";

/** Status session menurut OpenWA (selalu lowercase di wire). */
export type OpenwaSessionStatus =
  | "created"
  | "initializing"
  | "qr_ready"
  | "authenticating"
  | "ready"
  | "disconnected"
  | "action_required"
  | "failed";

export interface OpenwaSession {
  id: string;
  name: string;
  status: OpenwaSessionStatus;
  phone: string | null;
  pushName: string | null;
  connectedAt: string | null;
  lastActive: string | null;
  createdAt: string;
  updatedAt: string;
  lastError: string | null;
  engineLoaded?: boolean;
}

export interface OpenwaQrResponse {
  /** QR sebagai data URL PNG — langsung bisa dipakai `<img src>`. */
  qrCode: string;
  status: OpenwaSessionStatus;
}

export interface OpenwaPairingCodeResponse {
  /** Kode pairing 8 karakter, mis. "ABCD1234". */
  pairingCode: string;
  status: OpenwaSessionStatus;
}

export interface OpenwaMessageResponse {
  messageId: string;
  /** Unix timestamp dalam detik. */
  timestamp: number;
}

export interface OpenwaWebhook {
  id: string;
  sessionId: string;
  url: string;
  events: string[];
  active: boolean;
  retryCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Error dari gateway OpenWA.
 *
 * Pesan asli dari OpenWA disimpan penuh supaya admin bisa tahu penyebabnya
 * (mis. "Session is not waiting to be linked") alih-alih melihat 500
 * "Internal server error" yang tidak berguna.
 */
export class OpenwaError extends Error {
  readonly statusCode: number;
  readonly code: string | null;

  constructor(message: string, statusCode: number, code: string | null = null) {
    super(message);
    this.name = "OpenwaError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** Bentuk body error OpenWA (`ErrorResponse`). */
interface OpenwaErrorBody {
  statusCode?: number;
  message?: string | string[];
  error?: string;
  code?: string;
}

/**
 * Ambil kunci API OpenWA.
 *
 * Urutan sumber (aturan tunggal untuk seluruh aplikasi, lihat
 * `services/credentialResolver.service.ts`):
 * 1. Kredensial admin di panel, slot `openwa.api_key` (disimpan terenkripsi).
 * 2. Variabel environment `OPENWA_API_KEY` sebagai cadangan.
 *
 * Catatan: versi sebelumnya memakai fungsi `setApiKeyResolver()` yang
 * diekspor dari modul ini, tapi tidak pernah didaftarkan di titik boot —
 * sehingga kredensial dari panel praktis tidak pernah dipakai. Sekarang
 * pembacaan dilakukan langsung lewat resolver pusat, jadi tidak ada lagi
 * langkah registrasi yang bisa terlewat.
 */
async function resolveApiKey(): Promise<string> {
  const apiKey = await resolveCredential(CREDENTIAL_SLOTS.OPENWA_API_KEY);

  if (apiKey) {
    // Tandai baris kredensial panel sebagai baru dipakai — hanya berpengaruh
    // kalau nilainya datang dari panel, bukan dari environment.
    await markCredentialUsed(CREDENTIAL_SLOTS.OPENWA_API_KEY);
    return apiKey;
  }

  throw new OpenwaError(
    "Kunci API OpenWA belum dikonfigurasi. Isi OPENWA_API_KEY di backend/.env atau simpan lewat menu Perangkat Tertaut.",
    401
  );
}

/**
 * Ubah pesan error OpenWA menjadi teks yang enak dibaca.
 *
 * `message` bisa berupa array (validasi per-field) maupun string.
 */
function formatErrorMessage(body: OpenwaErrorBody, fallback: string): string {
  if (Array.isArray(body.message)) {
    return body.message.join(" ");
  }
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message.trim();
  }
  if (body.error) return body.error;
  return fallback;
}

/**
 * Melakukan satu permintaan ke OpenWA.
 *
 * Timeout dipakai `AbortController` supaya proses backend tidak menggantung
 * kalau OpenWA mati — error dilempar sebagai `OpenwaError` 503.
 *
 * `timeoutMs` bisa dioverride per permintaan. Boot engine WhatsApp Web
 * butuh 8-15 detik, jadi ada pemanggilan yang memang butuh tenggat lebih
 * longgar daripada default.
 */
async function request<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  options?: { timeoutMs?: number }
): Promise<T> {
  const apiKey = await resolveApiKey();
  const url = `${env.openwa.baseUrl}/api${path}`;
  const timeoutMs = options?.timeoutMs ?? env.openwa.timeoutMs;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "X-API-Key": apiKey,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });

    // 204 tidak punya body — parsing JSON harus dilewati.
    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!response.ok) {
      const errorBody =
        payload && typeof payload === "object" ? (payload as OpenwaErrorBody) : {};
      const message = formatErrorMessage(
        errorBody,
        `OpenWA menjawab HTTP ${response.status}.`
      );

      logger.warn(
        `[OpenWA] ${method} ${path} gagal: ${response.status} — ${message}`
      );

      throw new OpenwaError(
        message,
        response.status,
        typeof errorBody.code === "string" ? errorBody.code : null
      );
    }

    return payload as T;
  } catch (error) {
    if (error instanceof OpenwaError) throw error;

    if (error instanceof Error && error.name === "AbortError") {
      throw new OpenwaError(
        `OpenWA tidak merespons dalam ${timeoutMs} ms. Periksa OPENWA_BASE_URL dan status service OpenWA.`,
        503
      );
    }

    // Kegagalan jaringan (DNS, koneksi ditolak, TLS gagal).
    throw new OpenwaError(
      error instanceof Error
        ? `Tidak dapat menghubungi OpenWA di ${env.openwa.baseUrl}: ${error.message}`
        : "Tidak dapat menghubungi OpenWA.",
      503
    );
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Mencari session OpenWA berdasarkan nama.
 *
 * `accountKey` di aplikasi adalah nama unik per perangkat, jadi dipakai
 * sebagai `name` session OpenWA. OpenWA membalas array (bisa kosong).
 */
export async function findSessionByName(name: string): Promise<OpenwaSession[]> {
  const result = await request<OpenwaSession[]>(
    "GET",
    `/sessions?name=${encodeURIComponent(name)}`
  );
  return Array.isArray(result) ? result : [];
}

/**
 * Daftar semua session OpenWA.
 *
 * Dipakai untuk memetakan `sessionId` (UUID) menjadi nama session. Nama
 * session inilah yang disimpan sebagai `accountKey` di tabel koneksi.
 */
export async function listOpenwaSessions(): Promise<OpenwaSession[]> {
  const result = await request<OpenwaSession[]>("GET", "/sessions");
  return Array.isArray(result) ? result : [];
}

/** Ambil satu session berdasarkan id OpenWA. */
export async function getSession(sessionId: string): Promise<OpenwaSession> {
  return request<OpenwaSession>("GET", `/sessions/${encodeURIComponent(sessionId)}`);
}

/** Buat session OpenWA baru. */
export async function createSession(name: string): Promise<OpenwaSession> {
  return request<OpenwaSession>("POST", "/sessions", { name });
}

/**
 * Jalankan engine dan kembalikan QR sebagai data URL PNG.
 *
 * Boot engine WhatsApp Web bisa memakan 10-60 detik, jadi tenggat default
 * (20 detik) tidak cukup. Endpoint ini diberi tenggat sendiri yang lebih
 * longgar supaya sesi tidak dianggap gagal padahal engine sedang naik.
 */
export async function startSession(sessionId: string): Promise<OpenwaSession> {
  return request<OpenwaSession>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/start`,
    undefined,
    { timeoutMs: env.openwa.startTimeoutMs }
  );
}

/** Ambil QR terkini. OpenWA membalas 400 bila QR belum siap. */
export async function getQrCode(sessionId: string): Promise<OpenwaQrResponse> {
  return request<OpenwaQrResponse>(
    "GET",
    `/sessions/${encodeURIComponent(sessionId)}/qr`
  );
}

/** Minta kode pairing 8 karakter untuk nomor tertentu. */
export async function requestPairingCode(
  sessionId: string,
  phoneNumber: string
): Promise<OpenwaPairingCodeResponse> {
  return request<OpenwaPairingCodeResponse>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/pairing-code`,
    { phoneNumber }
  );
}

/**
 * Kirim pesan teks.
 *
 * `chatId` adalah JID WhatsApp: `<nomor>@c.us` untuk orang, `<id>@g.us` untuk
 * grup. Nomor polos dari database sudah dinormalisasi lebih dulu oleh pemanggil.
 */
export async function sendText(
  sessionId: string,
  chatId: string,
  text: string
): Promise<OpenwaMessageResponse> {
  return request<OpenwaMessageResponse>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/messages/send-text`,
    { chatId, text }
  );
}

/**
 * Kirim gambar (dengan opsional caption).
 *
 * OpenWA menerima URL media langsung (`url`) — gateway mengunduh sendiri
 * berkasnya, jadi backend tidak perlu mengirim base64. Caption dikirim
 * terpisah sebagai `caption`.
 *
 * `chatId` adalah JID WhatsApp: `<nomor>@c.us` untuk orang, `<id>@g.us` untuk
 * grup. Nomor polos dari database sudah dinormalisasi lebih dulu oleh pemanggil.
 */
export async function sendImage(
  sessionId: string,
  chatId: string,
  url: string,
  caption?: string | null,
  filename?: string | null
): Promise<OpenwaMessageResponse> {
  return request<OpenwaMessageResponse>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/messages/send-image`,
    {
      chatId,
      url,
      ...(caption ? { caption } : {}),
      ...(filename ? { filename } : {}),
    }
  );
}

/** Hentikan engine tanpa melepas tautan perangkat. */
export async function stopSession(sessionId: string): Promise<OpenwaSession> {
  return request<OpenwaSession>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/stop`
  );
}

/**
 * Lepas tautan perangkat di WhatsApp lalu hentikan session.
 *
 * OpenWA sudah menghapus kredensial di sisi gateway saat logout, jadi
 * backend tidak perlu membersihkan berkas apa pun.
 */
export async function logoutSession(sessionId: string): Promise<OpenwaSession> {
  return request<OpenwaSession>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/logout`
  );
}

/** Hapus session beserta webhook-nya. */
export async function deleteSession(sessionId: string): Promise<void> {
  await request<void>("DELETE", `/sessions/${encodeURIComponent(sessionId)}`);
}

/** Daftar webhook yang terdaftar pada sebuah session. */
export async function listWebhooks(sessionId: string): Promise<OpenwaWebhook[]> {
  const result = await request<OpenwaWebhook[]>(
    "GET",
    `/sessions/${encodeURIComponent(sessionId)}/webhooks`
  );
  return Array.isArray(result) ? result : [];
}

/**
 * Daftarkan webhook untuk sebuah session.
 *
 * `secret` dipakai OpenWA untuk menghitung HMAC-SHA256 atas body mentah
 * setiap delivery. Panjang minimum 16 karakter (ditolak OpenWA kalau lebih
 * pendek).
 */
export async function createWebhook(
  sessionId: string,
  input: {
    url: string;
    events: string[];
    secret?: string;
    retryCount?: number;
  }
): Promise<OpenwaWebhook> {
  return request<OpenwaWebhook>(
    "POST",
    `/sessions/${encodeURIComponent(sessionId)}/webhooks`,
    {
      url: input.url,
      events: input.events,
      ...(input.secret ? { secret: input.secret } : {}),
      ...(input.retryCount !== undefined ? { retryCount: input.retryCount } : {}),
    }
  );
}

/** Hapus webhook yang terdaftar pada sebuah session. */
export async function deleteWebhook(
  sessionId: string,
  webhookId: string
): Promise<void> {
  await request<void>(
    "DELETE",
    `/sessions/${encodeURIComponent(sessionId)}/webhooks/${encodeURIComponent(webhookId)}`
  );
}

/**
 * Resolusi identitas kontak (LID -> nomor telepon).
 *
 * WhatsApp modern mengalamatkan kontak sebagai LID (privacy id), bukan
 * nomor telepon. Gateway menyimpan pemetaan LID -> nomor di contact
 * store-nya dan mengekspos endpoint ini.
 *
 * Best-effort: 404 berarti pemetaan tidak ada, 400 "Session is not
 * started" berarti session belum siap. Keduanya adalah kondisi normal
 * dan pemanggil harus menanganinya tanpa melempar error.
 */
export async function resolveContactPhone(
  sessionId: string,
  contactId: string
): Promise<{ contactId: string; phone: string | null }> {
  return request<{ contactId: string; phone: string | null }>(
    "GET",
    `/sessions/${encodeURIComponent(sessionId)}/contacts/${encodeURIComponent(contactId)}/phone`
  );
}

/**
 * Cari nomor telepon dari daftar kontak gateway.
 *
 * Dipakai sebagai cadangan ketika endpoint resolusi LID gagal — daftar
 * kontak memuat nomor untuk LID yang sudah pernah chatted.
 */
export async function listContacts(
  sessionId: string,
  limit = 100
): Promise<Array<{ id: string; number?: string | null }>> {
  const result = await request<Array<{ id: string; number?: string | null }>>(
    "GET",
    `/sessions/${encodeURIComponent(sessionId)}/contacts?limit=${limit}`
  );
  return Array.isArray(result) ? result : [];
}

/** Health check OpenWA — dipakai endpoint `/gateway/health`. */
export async function healthCheck(): Promise<{ status: string; sessions: number }> {
  const sessions = await findSessionByName("__sanata_health_probe__");
  return { status: "ok", sessions: sessions.length };
}
