/**
 * Gateway WhatsApp OpenWA.
 *
 * Generasi sebelumnya menjalankan socket Baileys langsung di dalam proses
 * backend. Sekarang WhatsApp ditangani oleh OpenWA — gateway self-hosted
 * yang berdiri sendiri dan mengekspos REST API + webhook.
 *
 * Kontrak yang dipakai modul ini TIDAK berubah bentuknya terhadap pemanggil:
 * `startSession`, `getSession`, `refreshQR`, `requestPairingCode`,
 * `sendMessage`, `disconnectSession`, `purgeSession`, dan `healthCheck` tetap
 * punya nama dan semantik yang sama. Yang berubah hanya implementasi di
 * bawahnya — sehingga seluruh alur Broadcast, Marketing, notifikasi, dan
 * panel admin tetap berjalan tanpa perubahan perilaku.
 *
 * Perbedaan penting dibanding Baileys embedded:
 * - QR datang sebagai PNG data URL dari OpenWA (bukan teks yang harus
 *   dirender sendiri) — jadi tidak ada lagi dependensi `qrcode` di sini.
 * - Status session berasal dari gateway (lowercase: `qr_ready`, `ready`, …)
 *   dan dipetakan ke status internal aplikasi (`QR_READY`, `CONNECTED`, …).
 * - Session diidentifikasi lewat NAMA (sama dengan `accountKey` koneksi),
 *   bukan folder di disk. Backend tidak lagi menyimpan kredensial apa pun.
 */

import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import * as openwa from "./openwaClient";
import { OpenwaError, type OpenwaSession } from "./openwaClient";
import { ensureWebhookRegistered } from "@/services/openwaWebhook.service";

export interface GatewaySession {
  id: string;
  state: "CONNECTED" | "QR_READY" | "PAIRING" | "DISCONNECTED" | "ERROR";
  /** QR dalam bentuk PNG data URL — langsung bisa dipakai `<img src>`. */
  qrCode?: string;
  /** Teks QR mentah — disimpan kalau OpenWA ternyata mengirim string biasa. */
  qrCodeText?: string;
  phoneNumber?: string;
  displayName?: string;
  message?: string;
  lastSyncAt?: Date;
  expiresAt?: Date;
  /** Id session OpenWA — dipakai untuk memanggil endpoint session. */
  openwaSessionId?: string;
}

export interface SendMessageParams {
  to: string;
  text: string;
}

export interface SendImageParams {
  to: string;
  /** URL gambar yang diunduh gateway OpenWA. */
  url: string;
  /** Caption opsional yang menyertai gambar. */
  caption?: string | null;
  /** Nama berkas opsional (dipakai untuk unduhan dokumen). */
  filename?: string | null;
}

export interface SessionOptions {
  /** Nomor telepon untuk pairing kode 8 karakter. */
  phoneNumber?: string;
}

/**
 * Umur QR di OpenWA.
 *
 * OpenWA sendiri tidak memberi kedaluwarsa eksplisit, tapi QR WhatsApp hanya
 * berlaku singkat. Nilai ini hanya untuk hitung mundur di UI — sumber
 * kebenaran tetap status dari gateway.
 */
const QR_TTL_MS = 45000;

/**
 * Pola nama session OpenWA.
 *
 * OpenWA hanya menerima nama alphanumeric dan tanda hubung, maksimal 50
 * karakter. `accountKey` koneksi di database sudah dibatasi 60 karakter
 * (`broadcast.validator.ts`), jadi pola ini dipakai sebagai pagar kedua.
 */
const SAFE_SESSION_NAME_PATTERN = /^[A-Za-z0-9-]{1,50}$/;

/**
 * Memastikan nama session aman.
 *
 * Nama session dipakai sebagai identifier pada API OpenWA — bukan path di
 * disk seperti generasi Baileys. Tetap divalidasi supaya input aneh tidak
 * bocor ke URL query tanpa di-encode.
 */
function assertSafeSessionName(sessionName: string): string {
  if (!SAFE_SESSION_NAME_PATTERN.test(sessionName)) {
    throw new Error(
      `Nama session WhatsApp tidak valid: "${sessionName}". Hanya huruf, angka, dan tanda hubung yang diizinkan.`
    );
  }
  return sessionName;
}

/**
 * Ubah nomor telepon menjadi JID WhatsApp.
 *
 * OpenWA memakai JID, bukan nomor polos: `628123456789@c.us` untuk orang,
 * `<id>@g.us` untuk grup. Nomor yang sudah berbentuk JID diteruskan apa adanya.
 */
export function toChatId(recipient: string): string {
  const value = recipient.trim();
  if (!value) {
    throw new Error("Nomor penerima WhatsApp kosong.");
  }
  if (value.includes("@")) return value;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8) {
    throw new Error(
      "Nomor WhatsApp tidak valid. Gunakan format internasional tanpa tanda plus, contoh 628123456789."
    );
  }
  return `${digits}@c.us`;
}

/**
 * Petakan status OpenWA ke status internal aplikasi.
 *
 * `authenticating` dipetakan ke `QR_READY` karena secara visual admin masih
 * di tahap "menunggu pindai" — tautan diterima tapi engine belum siap. Status
 * `PAIRING` datang dari lapisan service (bukan gateway) saat kode pairing
 * berlaku.
 */
function mapOpenwaStatus(
  status: OpenwaSession["status"]
): GatewaySession["state"] {
  switch (status) {
    case "ready":
      return "CONNECTED";
    case "qr_ready":
    case "authenticating":
    case "initializing":
    case "created":
      return "QR_READY";
    case "action_required":
    case "failed":
      return "ERROR";
    case "disconnected":
    default:
      return "DISCONNECTED";
  }
}

/**
 * Pesan yang ditampilkan admin untuk setiap status.
 *
 * `lastError` dari OpenWA dipakai apa adanya karena isinya sudah
 * rightfully informatif dan bisa dibaca admin.
 */
function statusMessage(
  session: OpenwaSession,
  state: GatewaySession["state"]
): string {
  if (session.lastError) return session.lastError;

  switch (state) {
    case "CONNECTED":
      return `Terhubung ke WhatsApp${session.phone ? ` (${session.phone})` : ""}.`;
    case "QR_READY":
      if (session.status === "initializing" || session.status === "created") {
        return "Menyiapkan sesi WhatsApp. Tunggu sebentar...";
      }
      if (session.status === "authenticating") {
        return "QR dipindai. Menyelesaikan tautan perangkat...";
      }
      return "Pindai QR ini dari WhatsApp di ponsel.";
    case "ERROR":
      return "Sesi WhatsApp gagal. Minta QR baru untuk mencoba lagi.";
    case "DISCONNECTED":
    default:
      return "Sesi WhatsApp terputus. Mulai sesi lalu pindai QR.";
  }
}

/**
 * Cache id session OpenWA per accountKey.
 *
 * `accountKey` (nama perangkat di aplikasi) dipetakan ke id session OpenWA.
 * Cache ini supaya panel admin tidak perlu memanggil API OpenWA untuk setiap
 * polling — pemetaan ini stabil karena session OpenWA dibuat satu kali per
 * perangkat dan dihapus hanya ketika perangkat dihapus.
 */
const sessionIdCache = new Map<string, string>();

/** Cache kode pairing per accountKey. */
const pairingCodes = new Map<string, { code: string; phoneNumber: string }>();

/**
 * Melihat session OpenWA untuk sebuah accountKey TANPA membuatnya.
 *
 * Dipakai oleh jalur baca status (`getSession`). Polling panel admin
 * berjalan tiap ~2,5 detik — kalau jalur baca ikut membuat session, maka
 * session yang sudah dihapus admin akan diam-diam dibuatkan lagi, dan
 * device yang di-purge bisa "hidup" tanpa sepengetahuan admin.
 */
async function lookupOpenwaSession(
  accountKey: string
): Promise<OpenwaSession | null> {
  assertSafeSessionName(accountKey);

  const cachedId = sessionIdCache.get(accountKey);
  if (cachedId) {
    try {
      return await openwa.getSession(cachedId);
    } catch (error) {
      // Session hilang di sisi OpenWA (mis. dihapus manual). Cache dibuang
      // supaya alur berikut mencari ulang lewat nama.
      sessionIdCache.delete(accountKey);
      if (!(error instanceof OpenwaError) || error.statusCode !== 404) {
        throw error;
      }
    }
  }

  const found = await openwa.findSessionByName(accountKey);
  if (found.length === 0) return null;

  sessionIdCache.set(accountKey, found[0].id);
  return found[0];
}

/**
 * Menemukan (atau membuat) session OpenWA untuk sebuah accountKey.
 *
 * `accountKey` menjadi `name` session OpenWA. Bila session dengan nama itu
 * sudah ada, id-nya dipakai — sehingga restart backend tidak membuat session
 * ganda untuk perangkat yang sama.
 */
async function ensureOpenwaSession(
  accountKey: string
): Promise<OpenwaSession> {
  assertSafeSessionName(accountKey);

  // Kalau id-nya sudah diketahui, pakai langsung — satu panggilan saja.
  const cachedId = sessionIdCache.get(accountKey);
  if (cachedId) {
    try {
      return await openwa.getSession(cachedId);
    } catch (error) {
      // Session hilang di sisi OpenWA (mis. dihapus manual). Cache dibuang
      // supaya alur berikut mencari ulang lewat nama.
      sessionIdCache.delete(accountKey);
      if (!(error instanceof OpenwaError) || error.statusCode !== 404) {
        throw error;
      }
    }
  }

  // Cari lewat nama — ini yang membuat restart backend tidak menggandakan
  // session untuk perangkat yang sama.
  const found = await openwa.findSessionByName(accountKey);
  if (found.length > 0) {
    const session = found[0];
    sessionIdCache.set(accountKey, session.id);
    return session;
  }

  // Pembuatan bisa balapan dengan pemanggil lain (mis. polling status yang
  // jalan bersamaan dengan start engine). Kalau OpenWA menolak karena nama
  // sudah dipakai, session yang baru dibuat pemanggil lain itu yang dipakai —
  // bukan error.
  try {
    const created = await openwa.createSession(accountKey);
    sessionIdCache.set(accountKey, created.id);
    return created;
  } catch (error) {
    if (error instanceof OpenwaError && error.statusCode === 400) {
      const retry = await openwa.findSessionByName(accountKey);
      if (retry.length > 0) {
        sessionIdCache.set(accountKey, retry[0].id);
        return retry[0];
      }
    }
    throw error;
  }
}

/**
 * Ambil QR terbaru untuk sebuah session.
 *
 * OpenWA mengembalikan 400 bila QR belum siap (engine masih starting) atau
 * session sudah tertaut. Keduanya kondisi normal, bukan error fatal.
 */
async function fetchQr(openwaSessionId: string): Promise<string | undefined> {
  try {
    const result = await openwa.getQrCode(openwaSessionId);
    return result.qrCode;
  } catch (error) {
    if (error instanceof OpenwaError && error.statusCode === 400) {
      return undefined;
    }
    throw error;
  }
}

/**
 * Memulai (atau mengambil) sesi WhatsApp untuk sebuah accountKey.
 *
 * `phoneNumber` diisi bila admin memilih jalur pairing kode 8 karakter.
 */
export async function startSession(
  sessionId: string,
  options: SessionOptions = {}
): Promise<GatewaySession> {
  const accountKey = assertSafeSessionName(sessionId);

  const existing = await ensureOpenwaSession(accountKey);
  const openwaSessionId = existing.id;

  // Webhook didaftarkan otomatis begitu sesi ada, supaya event masuk
  // (pesan baru, status perangkat) langsung sampai ke backend tanpa perlu
  // langkah manual di dashboard OpenWA. Kegagalan pendaftaran tidak
  // membatalkan sesi — pengiriman pesan tetap jalan.
  await ensureWebhookRegistered(openwaSessionId, accountKey);

  // Session yang sudah READY tidak boleh di-start ulang — OpenWA membalas 400
  // dan, lebih penting, start ulang bisa memutus pengiriman yang sedang
  // berjalan.
  if (existing.status !== "ready") {
    try {
      await openwa.startSession(openwaSessionId);
    } catch (error) {
      // 400 = session sudah berjalan atau QR sudah tersedia. Itu kondisi
      // yang wajar — pemanggilan kedua tidak boleh menggagalkan alur admin.
      if (!(error instanceof OpenwaError) || error.statusCode !== 400) {
        throw error;
      }
    }
  }

  // QR sering belum siap tepat setelah start (engine masih booting).
  // Tunggu sebentar lalu ambil — tanpa itu admin melihat dialog kosong.
  //
  // `initializing` butuh waktu lebih lama: engine harus memuat browser
  // WhatsApp Web dulu. Karena itu jumlah percobaan diperbesar (maks ~18
  // detik) supaya session yang baru dibuat punya kesempatan naik ke
  // `qr_ready` sebelum kita menyerah.
  let qrCode: string | undefined;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    qrCode = await fetchQr(openwaSessionId);
    if (qrCode) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  const session = await openwa.getSession(openwaSessionId);
  let state = mapOpenwaStatus(session.status);
  let message = statusMessage(session, state);

  // Kode pairing: hanya bermakna kalau admin memang meminta, dan session
  // masih menunggu tautan.
  if (options.phoneNumber && session.status !== "ready") {
    const digits = options.phoneNumber.replace(/\D/g, "");
    if (digits.length >= 8) {
      try {
        const result = await openwa.requestPairingCode(openwaSessionId, digits);
        pairingCodes.set(accountKey, {
          code: result.pairingCode,
          phoneNumber: digits,
        });
        state = "PAIRING";
        message = `Kode pairing ${result.pairingCode} siap. Masukkan di WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon.`;
      } catch (error) {
        logger.error("[OpenWA] Gagal meminta kode pairing:", error);
        state = "ERROR";
        message =
          error instanceof Error
            ? error.message
            : "Gateway gagal membuat kode pairing.";
      }
    }
  }

  const result: GatewaySession = {
    id: accountKey,
    openwaSessionId,
    state,
    qrCode,
    phoneNumber: session.phone ?? undefined,
    displayName: session.pushName ?? undefined,
    message,
    lastSyncAt: new Date(),
    expiresAt: qrCode ? new Date(Date.now() + QR_TTL_MS) : undefined,
  };

  await updateConnectionStatus(accountKey, result);

  return result;
}

/** Membaca status session terkini tanpa memulai ulang engine. */
export async function getSession(
  sessionId: string
): Promise<GatewaySession | null> {
  const accountKey = assertSafeSessionName(sessionId);

  let openwaSession: OpenwaSession | null;
  try {
    // Jalur baca TIDAK boleh membuat session — kalau iya, polling panel
    // admin akan menghidupkan kembali device yang sengaja sudah dihapus.
    openwaSession = await lookupOpenwaSession(accountKey);
  } catch (error) {
    // Tidak ada session sama sekali di OpenWA untuk perangkat ini — belum
    // pernah dibuat. Ini kondisi normal, bukan error.
    if (error instanceof OpenwaError && error.statusCode === 404) {
      return null;
    }
    throw error;
  }

  if (!openwaSession) return null;

  let state = mapOpenwaStatus(openwaSession.status);
  let message = statusMessage(openwaSession, state);
  let qrCode: string | undefined;

  // QR diambil saat session sudah siap atau sedang naik ke siap.
  //
  // OpenWA baru mengeluarkan QR kalau status persis `qr_ready`. Tapi session yang
  // baru dibuat berstatus `created` lalu `initializing` — pada status itu
  // QR BELUM ada, dan engine harus dijalankan dulu. Kalau `getSession()`
  // hanya menerima `qr_ready`, sesi yang baru dibuat akan macet di
  // "Menyiapkan sesi..." tanpa pernah menampilkan QR.
  //
  // PENTING — `getSession()` wajib READ-ONLY.
  //
  // Panel admin mem-poll endpoint ini tiap ~2,5 detik selama dialog QR
  // terbuka. Kalau polling ikut memanggil `POST /sessions/:id/start`, maka
  // tiap poll memicu boot engine (berat, ~10 detik untuk engine yang baru
  // dibuat) — request menggantung dan polling menumpuk.
  //
  // Jadi: `getSession()` hanya MEMBACA. Menyiapkan engine adalah tugas
  // `startSession()` (dipanggil saat admin menekan tombol, atau saat quick
  // connect). Di sini cukup ambil QR kalau sudah ada; kalau belum, kembalikan
  // status apa adanya supaya UI menampilkan "Menyiapkan sesi..." sampai
  // `startSession()` sempat berjalan.
  if (openwaSession.status !== "ready") {
    qrCode = await fetchQr(openwaSession.id);
  }

  // Status PAIRING menang selama kode pairing masih berlaku — sama seperti
  // aturan lama, supaya badge UI tidak berubah-ubah antara "menunggu
  // pemindaian" dan "menunggu kode".
  const pairing = pairingCodes.get(accountKey);
  if (pairing && state !== "CONNECTED") {
    state = "PAIRING";
    message = `Kode pairing ${pairing.code} siap. Masukkan di WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon.`;
  }

  // QR sudah terbit → jangan lagi beri pesan "Menyiapkan sesi".
  //
  // `statusMessage()` memakai status mentah OpenWA (`created` /
  // `initializing`) sehingga selalu mengembalikan pesan persiapan. Padahal
  // QR-nya sudah ada dan siap dipindai. Kalau pesan tidak dikoreksi, admin
  // melihat QR sambil membaca "tunggu sebentar" — membingungkan.
  if (
    !pairing &&
    state === "QR_READY" &&
    qrCode &&
    (openwaSession.status === "created" ||
      openwaSession.status === "initializing")
  ) {
    message = "Pindai QR ini dari WhatsApp di ponsel.";
  }

  // Kode pairing sudah tidak berlaku setelah perangkat tertaut — jangan
  // tampilkan kode basi di panel admin.
  if (state === "CONNECTED" && pairing) {
    pairingCodes.delete(accountKey);
  }

  const result: GatewaySession = {
    id: accountKey,
    openwaSessionId: openwaSession.id,
    state,
    qrCode,
    phoneNumber: openwaSession.phone ?? pairing?.phoneNumber ?? undefined,
    displayName: openwaSession.pushName ?? undefined,
    message,
    lastSyncAt: new Date(),
    expiresAt:
      state === "QR_READY" && qrCode
        ? new Date(Date.now() + QR_TTL_MS)
        : undefined,
  };

  await updateConnectionStatus(accountKey, result);

  return result;
}

/**
 * Meminta QR baru.
 *
 * Berbeda dari Baileys embedded, OpenWA sudah merotasi QR-nya sendiri setiap
 * ~20 detik. Jadi "refresh" di sini berarti memastikan engine berjalan dan
 * mengambil QR terbaru — bukan membuat ulang session.
 */
export async function refreshQR(sessionId: string): Promise<GatewaySession> {
  return startSession(sessionId);
}

/**
 * Meminta kode pairing 8 karakter untuk nomor tertentu.
 *
 * `requestPairingCode()` di OpenWA hanya berhasil kalau session sudah
 * berstatus `qr_ready` — kalau engine masih booting, OpenWA membalas 409.
 *
 * Boot engine bisa memakan 15-60 detik, jadi engine dinyalakan di latar
 * dan statusnya dipoll sampai `qr_ready` (dengan batas waktu jelas).
 * Dengan begitu pemanggil tidak ikut menggantung di boot engine.
 */
export async function requestPairingCode(
  sessionId: string,
  phoneNumber: string
): Promise<{ code: string; phoneNumber: string }> {
  const accountKey = assertSafeSessionName(sessionId);

  const digits = phoneNumber.replace(/\D/g, "");
  if (digits.length < 8) {
    throw new Error(
      "Nomor WhatsApp tidak valid. Gunakan format 62812xxxxxxx."
    );
  }

  const session = await ensureOpenwaSession(accountKey);

  // Pastikan engine hidup supaya statusnya `qr_ready` (syarat OpenWA).
  if (session.status !== "ready" && session.status !== "qr_ready") {
    // Nyalakan di latar — boot engine bisa lama, tidak boleh memblokir.
    void openwa.startSession(session.id).catch((error) => {
      logger.warn(
        `[OpenWA] Penyalaan engine untuk pairing ${accountKey} gagal:`,
        error
      );
    });

    // Tunggu status naik ke `qr_ready` (batas ±15 detik).
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      let latest: OpenwaSession | null = null;
      try {
        latest = await openwa.getSession(session.id);
      } catch (error) {
        logger.warn(
          `[OpenWA] Gagal membaca status session ${accountKey} saat menunggu pairing:`,
          error
        );
        continue;
      }
      if (
        latest.status === "qr_ready" ||
        latest.status === "ready" ||
        latest.status === "authenticating"
      ) {
        break;
      }
      if (latest.status === "failed" || latest.status === "action_required") {
        throw new Error(
          latest.lastError ??
            "Sesi WhatsApp gagal dimulai. Minta QR baru lalu coba lagi."
        );
      }
    }
  }

  try {
    const result = await openwa.requestPairingCode(session.id, digits);
    pairingCodes.set(accountKey, {
      code: result.pairingCode,
      phoneNumber: digits,
    });
    return { code: result.pairingCode, phoneNumber: digits };
  } catch (error) {
    // Pesan dari gateway sudah diawali "Gagal membuat kode pairing:"
    // oleh openwaClient — jangan di-prefix dua kali.
    const detail =
      error instanceof Error ? error.message : "Gagal membuat kode pairing.";
    throw new Error(
      detail.startsWith("Gagal membuat kode pairing")
        ? detail
        : `Gagal membuat kode pairing: ${detail}`
    );
  }
}

/**
 * Mengirim pesan teks lewat perangkat yang tertaut.
 *
 * Melempar error bila sesi belum READY agar bisa di-fallback ke akun lain.
 */
export async function sendMessage(
  sessionId: string,
  params: SendMessageParams
): Promise<string> {
  const accountKey = assertSafeSessionName(sessionId);
  const session = await ensureOpenwaSession(accountKey);

  if (session.status !== "ready") {
    throw new Error(
      `WhatsApp belum tersambung pada perangkat ${accountKey} (status: ${session.status}).`
    );
  }

  const chatId = toChatId(params.to);
  const result = await openwa.sendText(session.id, chatId, params.text);

  return result.messageId || "Message sent";
}

/**
 * Mengirim gambar lewat perangkat yang tertaut.
 *
 * Melempar error bila sesi belum READY agar bisa di-fallback ke akun lain —
 * sama seperti `sendMessage`.
 */
export async function sendImage(
  sessionId: string,
  params: SendImageParams
): Promise<string> {
  const accountKey = assertSafeSessionName(sessionId);
  const session = await ensureOpenwaSession(accountKey);

  if (session.status !== "ready") {
    throw new Error(
      `WhatsApp belum tersambung pada perangkat ${accountKey} (status: ${session.status}).`
    );
  }

  const chatId = toChatId(params.to);
  const result = await openwa.sendImage(
    session.id,
    chatId,
    params.url,
    params.caption ?? null,
    params.filename ?? null
  );

  return result.messageId || "Image sent";
}

/**
 * Memutus sesi WhatsApp.
 *
 * `logout` di OpenWA melepas tautan perangkat di WhatsApp (bikin perangkat
 * tidak muncul lagi di ponsel) sekaligus menghapus kredensial di sisi
 * gateway. Kalau logout ditolak (mis. perangkat tidak pernah tertaut),
 * session tetap dihentikan saja.
 */
export async function disconnectSession(
  sessionId: string
): Promise<GatewaySession> {
  const accountKey = assertSafeSessionName(sessionId);

  const session = await ensureOpenwaSession(accountKey);

  try {
    await openwa.logoutSession(session.id);
  } catch (error) {
    // 409 = tidak ada perangkat tertaut untuk dilepas. Itu tidak menghalangi
    // pemutusan sesi.
    if (!(error instanceof OpenwaError) || error.statusCode !== 409) {
      logger.error(`[OpenWA] Gagal logout session ${accountKey}:`, error);
    } else {
      try {
        await openwa.stopSession(session.id);
      } catch (stopError) {
        logger.error(`[OpenWA] Gagal stop session ${accountKey}:`, stopError);
      }
    }
  }

  pairingCodes.delete(accountKey);

  return {
    id: accountKey,
    openwaSessionId: session.id,
    state: "DISCONNECTED",
    message: "Sesi diputus",
    lastSyncAt: new Date(),
  };
}

/**
 * Menghapus seluruh jejak session.
 *
 * Dipakai saat perangkat dihapus dari dashboard. Backend tidak menyimpan
 * kredensial WhatsApp sama sekali — jadi yang perlu dihapus hanya session
 * di sisi OpenWA (beserta webhook-nya).
 */
export async function purgeSession(sessionId: string): Promise<void> {
  const accountKey = assertSafeSessionName(sessionId);

  const cachedId = sessionIdCache.get(accountKey);
  let openwaSessionId = cachedId;

  if (!openwaSessionId) {
    try {
      const found = await openwa.findSessionByName(accountKey);
      openwaSessionId = found[0]?.id;
    } catch (error) {
      logger.error(
        `[OpenWA] Gagal mencari session ${accountKey} saat purge:`,
        error
      );
    }
  }

  if (openwaSessionId) {
    // Webhook harus dilepas lebih dulu — kalau session dihapus, OpenWA
    // menghapus webhook-nya juga, tapi error di sini tidak boleh menggagalkan
    // penghapusan perangkat.
    try {
      const webhooks = await openwa.listWebhooks(openwaSessionId);
      for (const webhook of webhooks) {
        try {
          await openwa.deleteWebhook(openwaSessionId, webhook.id);
        } catch (error) {
          logger.warn(
            `[OpenWA] Gagal menghapus webhook ${webhook.id} pada session ${accountKey}: ${String(error)}`
          );
        }
      }
    } catch (error) {
      logger.warn(
        `[OpenWA] Gagal membaca daftar webhook session ${accountKey}: ${String(error)}`
      );
    }

    try {
      await openwa.deleteSession(openwaSessionId);
      logger.info(`[OpenWA] Session ${accountKey} dihapus dari gateway.`);
    } catch (error) {
      logger.error(`[OpenWA] Gagal menghapus session ${accountKey}:`, error);
    }
  }

  sessionIdCache.delete(accountKey);
  pairingCodes.delete(accountKey);
}

/**
 * Memperbarui status koneksi di DB mengikuti state session gateway.
 */
async function updateConnectionStatus(
  sessionId: string,
  state: GatewaySession
): Promise<void> {
  try {
    const connection = await prisma.broadcastChannelConnection.findFirst({
      where: { accountKey: sessionId },
    });

    if (connection) {
      // Status ERROR tidak boleh diturunkan jadi DISCONNECTED oleh polling.
      // Boot engine yang gagal dicatat sebagai ERROR; polling berikutnya
      // masih melihat status gateway "created", dan kalau itu menimpa,
      // admin kehilangan informasi kegagalan.
      const nextStatus =
        state.state === "CONNECTED"
          ? "CONNECTED"
          : state.state === "ERROR"
            ? "ERROR"
            : connection.status === "ERROR"
              ? "ERROR"
              : "DISCONNECTED";

      await prisma.broadcastChannelConnection.update({
        where: { id: connection.id },
        data: {
          status: nextStatus,
          statusMessage: state.message || null,
          lastCheckedAt: new Date(),
        },
      });
    }
  } catch (error) {
    logger.error("[OpenWA] Gagal memperbarui status koneksi:", error);
  }
}

/** Health check gateway — dipakai endpoint `/gateway/health`. */
export async function healthCheck(): Promise<{
  status: string;
  sessions: number;
}> {
  return openwa.healthCheck();
}

/** Membuang cache saat backend restart / proses di-reload. */
export function clearCaches(): void {
  sessionIdCache.clear();
  pairingCodes.clear();
}

/**
 * Objek gateway.
 *
 * Diekspor sebagai satu kesatuan supaya pemanggil tidak perlu tahu modul
 * ini berbasis fungsi. Ini bentuk yang sama dengan generasi Baileys
 * sebelumnya, sehingga `whatsapp.service.ts` tidak perlu berubah sama sekali.
 */
export const gateway = {
  createSession: (sessionId: string) => startSession(sessionId),
  startSession,
  getSession,
  refreshQR,
  requestPairingCode,
  sendMessage,
  sendImage,
  disconnectSession,
  purgeSession,
  healthCheck,
  clearCaches,
};

export default gateway;
