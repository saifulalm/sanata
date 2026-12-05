/**
 * Jembatan kredensial Meta → scraping topik.
 *
 * MASALAH YANG DISOLUSIKAN (audit 2026-12-01):
 *
 * Di repo ini ada DUA silo kredensial yang tak saling tersambung:
 *
 *  1. `SocialAccount.sessionState` — cookie hasil login lewat browser
 *     (panel Social Media → "Login"). Cookie ini HANYA dipakai untuk
 *     PUBLISH post (`social.service.ts` → `parseBrowserSession`).
 *  2. `SocialAutomationAccount.credentialsEncrypted` — cookie yang
 *     diinput manual admin di Growth Engine. Cookie ini dipakai untuk
 *     SCRAPING lewat Social Radar.
 *
 * Akibatnya: admin login akun Instagram di panel Social Media, tapi
 * modul Riset Topik tetap tak bisa memakainya — search endpoint Meta
 * internal selalu membalas 0 hasil karena tak ada cookie.
 *
 * Modul ini menjembatkan keduanya: membaca `SocialAccount.sessionState`
 * (terenkripsi), mendekripsinya, dan menyediakannya sebagai kredensial
 * Meta untuk scraper.
 *
 * Catatan: modul ini TIDAK menyimpan apa pun — hanya membaca &
 * mendekripsi di memori. Sumber kebenaran tetap `SocialAccount`.
 */

import type { SocialPlatform } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptJson } from "@/lib/secretCrypto";
import { logger } from "@/lib/logger";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Platform Meta yang punya endpoint pencarian internal. */
export type MetaPlatform = "INSTAGRAM" | "THREADS" | "FACEBOOK";

/** Bentuk `SocialAccount.sessionState` hasil login browser. */
export interface MetaSessionPayload {
  platform: string;
  username: string;
  cookie: string;
  csrfToken?: string | null;
  userId?: string | null;
  userAgent?: string | null;
  loggedInAt?: number;
}

/** Kredensial siap pakai untuk scraper Meta. */
export interface MetaCredentials {
  /** Header `Cookie` lengkap. */
  cookie: string;
  /** Token CSRF Meta (`fb_dtsg`). */
  fbDtsg: string | null;
  /** Token LSD (`x-fb-lsd`). */
  lsd: string | null;
  /** User agent yang dipakai saat login — WAJIB sama dengan saat scrape. */
  userAgent: string;
  /** Sumber kredensial — untuk pesan diagnostik di UI. */
  source: string;
  /** Platform asal sesi. */
  platform: MetaPlatform;
}

/** Deskripsi status sesi per platform — dipakai UI. */
export interface MetaSessionStatus {
  platform: MetaPlatform;
  /** Ada sesi yang bisa dipakai untuk scraping. */
  available: boolean;
  /** Username akun yang dipakai. */
  username: string | null;
  /** Status sesi di database (`CONNECTED`, `ERROR`, ...). */
  sessionStatus: string | null;
  /** Penjelasan human-readable kalau tak tersedia. */
  message: string | null;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/**
 * Domain Meta yang dipakai untuk pemasangan cookie di Chromium.
 *
 * PENTING — cookie Meta bersifat lintas-subdomain: cookie `.facebook.com`
 * juga dibaca `instagram.com`. Tapi MEMASANG cookie Instagram hanya di
 * `.facebook.com` membuat request ke `instagram.com` tidak membawa sesi
 * — persis bug yang ada di `parseCookieHeader` milik Social Radar.
 */
const META_COOKIE_DOMAINS = [
  ".facebook.com",
  ".threads.net",
  ".threads.com",
  ".instagram.com",
];

/** User agent cadangan bila sesi tak mencatat UA. */
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/* -------------------------------------------------------------------------
 * Helper cookie
 * ---------------------------------------------------------------------- */

/** Satu cookie untuk dipasang di Chromium. */
export interface MetaCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
}

/**
 * Memecah header `Cookie` menjadi daftar cookie untuk Chromium.
 *
 * Setiap cookie dipasang di SEMUA domain Meta, bukan hanya domain
 * pertama. Ini yang membuat cookie Instagram terkirim ke
 * `instagram.com`, dan cookie Facebook ke `facebook.com`.
 */
export function buildMetaCookieList(
  cookieHeader: string | null | undefined
): MetaCookie[] {
  if (!cookieHeader) return [];

  const parsed: Array<{ name: string; value: string }> = [];

  for (const part of cookieHeader.split(";")) {
    const segment = part.trim();
    if (!segment) continue;

    const separator = segment.indexOf("=");
    if (separator <= 0) continue;

    const name = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();
    if (!name) continue;

    parsed.push({ name, value });
  }

  // Flatten: satu cookie × semua domain Meta.
  const result: MetaCookie[] = [];
  for (const cookie of parsed) {
    for (const domain of META_COOKIE_DOMAINS) {
      result.push({
        name: cookie.name,
        value: cookie.value,
        domain,
        path: "/",
      });
    }
  }

  return result;
}

/** Token CSRF Meta yang bisa diambil dari header cookie. */
export interface MetaTokens {
  fbDtsg: string | null;
  lsd: string | null;
}

/** Membaca `fb_dtsg` & `lsd` dari header cookie. */
export function extractMetaTokens(
  cookieHeader: string | null | undefined
): MetaTokens {
  if (!cookieHeader) return { fbDtsg: null, lsd: null };

  const read = (name: string): string | null => {
    const match = cookieHeader.match(
      new RegExp(`(?:^|;\\s*)${name}=([^;]+)`, "i")
    );
    return match ? match[1].trim() : null;
  };

  return {
    fbDtsg: read("fb_dtsg"),
    lsd: read("lsd"),
  };
}

/* -------------------------------------------------------------------------
 * Resolusi sesi
 * ---------------------------------------------------------------------- */

/** Cek apakah payload sesi bisa dipakai untuk scraping. */
export function hasUsableMetaSession(
  payload: MetaSessionPayload | null | undefined
): boolean {
  if (!payload) return false;
  if (typeof payload.cookie !== "string") return false;
  return payload.cookie.trim().length > 0;
}

/** Cek apakah platform adalah salah satu platform Meta. */
function isMetaPlatform(value: string): value is MetaPlatform {
  return (
    value === "INSTAGRAM" || value === "THREADS" || value === "FACEBOOK"
  );
}

/**
 * Membentuk kredensial Meta dari payload sesi.
 *
 * Mengembalikan `null` bila payload tak punya cookie atau platformnya
 * bukan Meta — pemanggil lalu tahu harus jatuh ke jalur publik.
 */
export function resolveMetaSessionFromAccount(
  payload: MetaSessionPayload | null | undefined
): MetaCredentials | null {
  if (!hasUsableMetaSession(payload)) return null;

  const platform = payload!.platform;
  if (!isMetaPlatform(platform)) return null;

  const tokens = extractMetaTokens(payload!.cookie);

  return {
    cookie: payload!.cookie.trim(),
    fbDtsg: tokens.fbDtsg,
    lsd: tokens.lsd,
    userAgent: payload!.userAgent || DEFAULT_USER_AGENT,
    source: `SocialAccount ${platform} @${payload!.username || "?"}`,
    platform,
  };
}

/**
 * Membaca sesi Meta yang tersimpan di `SocialAccount`.
 *
 * Hanya akun dengan `sessionState` terenkripsi yang dibaca. Akun tanpa
 * sesi (mis. login gagal) dilewati — hasilnya `null`, bukan error.
 */
export async function loadMetaSession(
  platform?: MetaPlatform
): Promise<MetaCredentials | null> {
  const accounts = await prisma.socialAccount.findMany({
    where: {
      // Prisma 5.x memfilter enum lewat `{ in: [...] }`, bukan array langsung.
      platform: {
        in: platform
          ? ([platform] as unknown as SocialPlatform[])
          : (["INSTAGRAM", "THREADS", "FACEBOOK"] as unknown as SocialPlatform[]),
      },
    },
    select: {
      platform: true,
      username: true,
      sessionState: true,
      sessionStatus: true,
    },
  });

  for (const account of accounts) {
    if (!account.sessionState) continue;

    const payload = decryptJson<MetaSessionPayload>(account.sessionState);
    if (!hasUsableMetaSession(payload)) continue;

    const credentials = resolveMetaSessionFromAccount(payload);
    if (!credentials) continue;

    return {
      ...credentials,
      // Sumber menyebut status sesi — berguna untuk pesan diagnostik.
      source: `SocialAccount ${account.platform} @${account.username} (${account.sessionStatus})`,
    };
  }

  return null;
}

/**
 * Membaca status sesi Meta untuk UI.
 *
 * Satu entri per platform — termasuk yang TIDAK punya sesi, supaya panel
 * bisa menampilkan "Belum terhubung" alih-alih diam-diam memakai jalur
 * publik yang hasilnya 0.
 */
export async function listMetaSessionStatuses(): Promise<
  MetaSessionStatus[]
> {
  const accounts = await prisma.socialAccount.findMany({
    select: {
      platform: true,
      username: true,
      sessionState: true,
      sessionStatus: true,
      statusMessage: true,
    },
  });

  const platforms: MetaPlatform[] = ["INSTAGRAM", "THREADS", "FACEBOOK"];

  return platforms.map((platform) => {
    const account = accounts.find((a) => a.platform === platform);
    if (!account) {
      return {
        platform,
        available: false,
        username: null,
        sessionStatus: null,
        message: `Belum ada akun ${platform} terdaftar.`,
      };
    }

    const payload = account.sessionState
      ? decryptJson<MetaSessionPayload>(account.sessionState)
      : null;
    const available = hasUsableMetaSession(payload);

    return {
      platform,
      available,
      username: account.username,
      sessionStatus: account.sessionStatus,
      message: available
        ? null
        : account.statusMessage ??
          `Sesi ${platform} belum aktif — sambungkan lewat menu Media Sosial.`,
    };
  });
}

/**
 * Melaporkan kegagalan scraping yang berkaitan dengan sesi.
 *
 * Dipakai scraper untuk membedakan "tidak ada hasil" dari "butuh
 * login" — supaya UI tak menampilkan 0 hasil tanpa penjelasan.
 */
export function describeMissingSession(platform: MetaPlatform): string {
  return (
    `${platform} membutuhkan sesi login untuk pencarian penuh. ` +
    `Sambungkan akun lewat menu Media Sosial, atau andalkan sumber publik.`
  );
}

/** Logringgal error scraping sesi (tanpa membocorkan cookie). */
export function logSessionFailure(
  platform: string,
  message: string
): void {
  logger.warn(
    `Sesi Meta ${platform} tak bisa dipakai: ${message.replace(
      /cookie=[^\s;]+/gi,
      "cookie=****"
    )}`
  );
}
