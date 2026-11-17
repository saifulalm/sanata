/**
 * Penyelesai identitas WhatsApp (LID <-> nomor telepon).
 *
 * MASALAH YANG DISOLUSIKAN
 * -------------------------
 * WhatsApp modern tidak lagi mengirim nomor telepon sebagai identitas
 * pengirim. Pesan masuk datang dengan JID privacy id (LID), misalnya
 * `230528410251287@lid`. Versi modul chat sebelumnya memangkas "@lid" lalu
 * menganggap digitnya sebagai nomor telepon — sehingga:
 *
 *   1. nomor palsu (230528410251287) tidak cocok dengan kontak mana pun,
 *   2. pesan inbound DIBUANG diam-diam: tidak ada thread, tidak ada
 *      notifikasi ke panel chat,
 *   3. admin hanya melihat baris demo hasil seed.
 *
 * ARTI LID
 * --------
 * LID (LID = "linked identity"/privacy id) adalah identifier stabil yang
 * dipakai WhatsApp untuk privasi. Digitnya BUKAN nomor telepon — pengguna
 * yang berbeda bisa punya LID berbeda untuk nomor yang sama. Jadi tidak
 * boleh diperlakukan sebagai nomor.
 *
 * SOLUSI
 * ------
 * Gateway OpenWA menyimpan pemetaan LID -> nomor di "contact store"-nya
 * dan mengekspos endpoint resolusi:
 *
 *   GET /api/sessions/:sessionId/contacts/:contactId/phone
 *     -> { "contactId": "230528410251287@lid", "phone": "6282298287723" }
 *
 * Modul ini memakai endpoint itu untuk memetakan LID ke nomor. Bila
 * pemetaan tidak tersedia, chat JID (`@lid`) tetap dipakai sebagai alamat
 * tujuan — gateway menerimanya dan pesan tetap sampai ke percakapan yang
 * benar.
 *
 * CATATAN PENTING
 * ---------------
 * Resolusi bersifat best-effort. Tidak semua LID punya nomor yang diketahui
 * (mis. kontak yang belum pernah chatted). Karena itu pemanggil WAJIB
 * menyimpan `waChatId` apa adanya — nomor telepon hanya bonus untuk
 * pencocokan kontak, bukan syarat percakapan.
 */

import { logger } from "@/lib/logger";
import * as openwa from "@/gateway/openwaClient";

/** Domain JID yang menandai identitas privacy (LID). */
const LID_DOMAIN = "@lid";

/** Domain JID untuk pengguna biasa yang dikenal lewat nomor. */
const CUS_DOMAIN = "@c.us";

/**
 * Cache pemetaan LID -> nomor.
 *
 * TTL 5 menit: pemetaan LID di gateway cukup stabil, tapi kontak bisa
 * disimpan kapan saja. Cache ini juga mencegah satu burst pesan masuk
 * memanggil gateway berulang kali untuk LID yang sama.
 */
const LID_CACHE_TTL_MS = 5 * 60 * 1000;
const lidCache = new Map<string, { phone: string | null; stamp: number }>();

/** Bentuk hasil parsing identitas WhatsApp. */
export interface WaIdentity {
  /** JID mentah seperti yang dikirim gateway (`230528410251287@lid`). */
  raw: string;
  /** User-part tanpa domain (`230528410251287`). */
  userPart: string;
  /** True bila identitas ini LID (privacy id), bukan nomor telepon. */
  isLid: boolean;
  /** True bila identitas ini nomor telepon biasa. */
  isPhone: boolean;
  /** True bila identitas ini grup. */
  isGroup: boolean;
}

/**
 * Urai JID WhatsApp menjadi bagian-bagiannya.
 *
 * Mendukung domain yang dipakai WhatsApp: `@c.us`, `@s.whatsapp.net`,
 * `@lid`, `@g.us` (grup), plus sufiks multi-device `:12`.
 *
 * @param jid JID dari gateway.
 * @returns Identitas yang sudah diurai, atau null bila JID tidak valid.
 */
export function parseWaIdentity(jid: string | null | undefined): WaIdentity | null {
  if (!jid) return null;

  const value = jid.trim();
  if (!value) return null;

  // Buang sufiks multi-device (mis. `628123@c.us:12`).
  const withoutDevice = value.split(":")[0];
  const atIndex = withoutDevice.indexOf("@");

  if (atIndex === -1) {
    // JID tanpa domain — anggap sebagai nomor telepon polos.
    const digits = withoutDevice.replace(/\D/g, "");
    if (digits.length < 8) return null;
    return {
      raw: withoutDevice,
      userPart: digits,
      isLid: false,
      isPhone: true,
      isGroup: false,
    };
  }

  const userPart = withoutDevice.slice(0, atIndex);
  const domain = withoutDevice.slice(atIndex + 1).toLowerCase();

  return {
    raw: withoutDevice,
    userPart,
    isLid: domain === "lid",
    isPhone: domain === "c.us" || domain === "s.whatsapp.net",
    isGroup: domain === "g.us",
  };
}

/**
 * Ubah identitas menjadi nomor telepon polos, bila bisa.
 *
 * Untuk identitas non-LID, nomor diambil langsung dari user-part.
 * Untuk LID, nomor harus di-resolve lewat gateway.
 */
function digitsOf(identity: WaIdentity): string | null {
  const digits = identity.userPart.replace(/\D/g, "");
  if (digits.length < 8) return null;

  // Nomor WhatsApp Indonesia: 62xxx. Normalisasi juga bentuk "0xxx".
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return `62${digits}`;
  return digits;
}

/**
 * Normalisasi nomor telepon ke format internasional tanpa "+".
 *
 * Fungsi ini sudah ada di `marketingChat.service.ts` sebagai
 * `normalizeChatPhone`. Disalin di sini supaya modul ini tidak membuat
 * siklus import dengan service chat (chat -> gateway -> chat).
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return `62${digits}`;
  return digits;
}

/**
 * Resolve nomor telepon untuk sebuah LID lewat gateway.
 *
 * Memakai endpoint `GET /sessions/:sessionId/contacts/:contactId/phone`.
 * Kegagalan tidak pernah melempar error — pemetaan LID bersifat
 * best-effort, dan thread tetap bisa jalan dengan chat JID.
 *
 * @param sessionId Id session OpenWA tempat percakapan terjadi.
 * @param lid JID LID, mis. `230528410251287@lid`.
 * @returns Nomor telepon, atau null bila tidak bisa dipetakan.
 */
export async function resolveLidToPhone(
  sessionId: string,
  lid: string
): Promise<string | null> {
  const cached = lidCache.get(lid);
  if (cached && Date.now() - cached.stamp < LID_CACHE_TTL_MS) {
    return cached.phone;
  }

  try {
    const result = await openwa.resolveContactPhone(sessionId, lid);
    const phone = normalizePhone(result?.phone ?? null);
    lidCache.set(lid, { phone, stamp: Date.now() });
    return phone;
  } catch (error) {
    // 400 "Session is not started" = session belum siap/berhenti.
    // 404 = pemetaan tidak ada. Dua-duanya normal, bukan kegagalan sistem.
    lidCache.set(lid, { phone: null, stamp: Date.now() });

    const message = error instanceof Error ? error.message : String(error);
    logger.warn(
      `[wa-identity] Gagal memetakan LID "${lid}" ke nomor: ${message}`
    );
    return null;
  }
}

/**
 * Identitas lengkap pengirim: chat JID + nomor (kalau ada).
 *
 * Fungsi inilah yang dipakai jalur inbound. Hasilnya:
 * - `chatId`  — alamat chat yang SEBENARNYA di WhatsApp (selalu ada).
 * - `phone`   — nomor telepon (null kalau LID belum bisa dipetakan).
 * - `isLid`   — penanda bahwa identitasnya privacy id.
 */
export interface ResolvedSender {
  /** Chat JID untuk dikirim balasan. */
  chatId: string;
  /** Nomor telepon bila diketahui. */
  phone: string | null;
  /** True bila pengirim hanya dikenal lewat LID. */
  isLid: boolean;
}

/**
 * Selesaikan identitas pengirim menjadi chat JID + nomor telepon.
 *
 * @param sessionId Id session OpenWA.
 * @param jid JID pengirim dari webhook.
 */
export async function resolveSender(
  sessionId: string | null | undefined,
  jid: string | null | undefined
): Promise<ResolvedSender | null> {
  const identity = parseWaIdentity(jid);
  if (!identity) return null;

  // Grup tidak ditangani sebagai percakapan 1-1 marketing.
  if (identity.isGroup) return null;

  // Identitas non-LID: nomor sudah ada di JID.
  if (!identity.isLid) {
    const phone = digitsOf(identity);
    return {
      chatId: identity.raw.includes("@") ? identity.raw : `${identity.userPart}${CUS_DOMAIN}`,
      phone,
      isLid: false,
    };
  }

  // LID: coba petakan ke nomor lewat gateway. Tanpa session id, pemetaan
  // tidak mungkin — tapi chat JID tetap cukup untuk threaded chat.
  const phone = sessionId
    ? await resolveLidToPhone(sessionId, identity.raw)
    : null;

  return {
    chatId: identity.raw,
    phone,
    isLid: true,
  };
}

/**
 * Bangun chat JID tujuan untuk mengirim pesan ke sebuah nomor.
 *
 * Dipakai saat admin membalas: bila thread punya `waChatId`, itu yang
 * dipakai (alamat chat aslinya). Bila tidak, nomor telepon dikonversi
 * ke `<nomor>@c.us`.
 */
export function toWhatsAppChatId(params: {
  waChatId?: string | null;
  phone?: string | null;
}): string | null {
  if (params.waChatId) return params.waChatId;

  const phone = normalizePhone(params.phone);
  if (!phone) return null;

  return `${phone}${CUS_DOMAIN}`;
}

/** Bersihkan cache pemetaan LID. Dipakai skrip uji dan saat purge device. */
export function clearLidCache(): void {
  lidCache.clear();
}
