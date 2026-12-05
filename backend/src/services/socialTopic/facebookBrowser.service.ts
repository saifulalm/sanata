/**
 * Scraper Facebook berbasis Chromium (headless).
 *
 * TEMUAN PROBE LAPANGAN (2026-12-01, `scripts/probe-topic-facebook.ts`):
 *
 * | Jalur                             | HTTP | Post | Catatan                     |
 * |-----------------------------------|------|------|-----------------------------|
 * | plain fetch → `/hashtag/<tag>`    | 400  | 0    | Meta memblokir fetch polos   |
 * | plain fetch → `/search/posts/?q=` | 400  | 0    | idem                         |
 * | plain fetch → `/api/graphql`     | 400  | 0    | idem                         |
 * | Chromium → `/hashtag/<tag>`       | 200  | 1–2  | ✅ jalur publik yang berhasil|
 * | Chromium → `/search/posts/?q=`   | 404  | 0    | halaman cari butuh login     |
 * | Chromium → `/search/groups/?q=`  | 404  | 0    | idem                         |
 *
 * Jadi scraping Facebook WAJIB lewat Chromium, dan HANYA halaman hashtag
 * yang punya konten tanpa login.
 *
 * Modul ini sengaja menerima `browser` sebagai PARAMETER (bukan
 * membuat sendiri) supaya bisa diuji dengan browser tiruan — test tak
 * butuh Chromium sungguhan.
 */

import { logger } from "@/lib/logger";

import {
  buildFacebookHashtagUrl,
  extractFacebookPostText,
  type FacebookBlock,
  type FacebookPost,
} from "./facebook.service";
import { buildMetaCookieList } from "./session.service";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Handle halaman Chromium — disetrumkan agar bisa ditiru di test. */
export interface FacebookPageHandle {
  setUserAgent(userAgent: string): Promise<void>;
  setViewport(viewport: { width: number; height: number }): Promise<void>;
  goto(url: string, options: Record<string, unknown>): Promise<{
    status(): number;
  } | null>;
  evaluate(script: string): Promise<unknown>;
  setCookie(...cookies: Array<Record<string, unknown>>): Promise<void>;
  close(): Promise<void>;
}

/** Handle browser Chromium — disetrumkan agar bisa ditiru di test. */
export interface FakeBrowser {
  newPage(): Promise<FacebookPageHandle>;
  close(): Promise<void>;
}

/** Opsi scraping hashtag Facebook. */
export interface FacebookHashtagOptions {
  /** Browser yang dipakai (dibuat pemanggil, bukan modul ini). */
  browser: FakeBrowser;
  /** Kata kunci pencarian. */
  keyword: string;
  /** Batas jumlah post yang dikembalikan. */
  limit: number;
  /** Header cookie sesi — bila ada, dipasang sebelum navigasi. */
  cookie?: string | null;
  /** User agent yang dipakai. */
  userAgent?: string;
  /**
   * Jeda menunggu render (ms).
   *
   * WAJIB bisa dikonfigurasi — defaultnya 3,5 detik, ditambah scroll
   * 3×1,2 detik totalnya 7 detik. Tanpa opsi ini, test tak akan pernah
   * selesai dalam batas 5 detik default vitest.
   */
  renderWaitMs?: number;
  /** Jumlah kali halaman digulir. */
  scrollRounds?: number;
  /** Jeda antar guliran (ms). */
  scrollWaitMs?: number;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** User agent desktop — Meta menolak UA bot. */
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Timeout navigasi (ms). */
const NAVIGATION_TIMEOUT_MS = 45_000;

/** Jeda menunggu React memuat (ms). */
const RENDER_WAIT_MS = 3_500;

/** Jumlah kali halaman digulir agar post lazy ikut termuat. */
const SCROLL_ROUNDS = 3;

/** Jeda antar guliran (ms). */
const SCROLL_WAIT_MS = 1_200;

/* -------------------------------------------------------------------------
 * Cookie
 * ---------------------------------------------------------------------- */

/**
 * Memasang cookie sesi Meta ke browser.
 *
 * Cookie dipasang di SEMUA domain Meta, bukan hanya domain pertama.
 * Cookie `.facebook.com` memang dibaca `instagram.com`, tapi hanya bila
 * dipasang di domain itu juga — kalau tidak, request ke Instagram tak
 * membawa sesi.
 */
export async function pasangCookieMeta(
  browser: FakeBrowser,
  cookieHeader: string | null | undefined
): Promise<boolean> {
  const cookies = buildMetaCookieList(cookieHeader);
  if (cookies.length === 0) return false;

  const page = await browser.newPage();
  try {
    await page.setCookie(
      ...cookies.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
      }))
    );
    return true;
  } catch (error) {
    logger.warn(
      `Pemasangan cookie Meta gagal: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return false;
  } finally {
    await page.close().catch(() => undefined);
  }
}

/* -------------------------------------------------------------------------
 * Scraping
 * ---------------------------------------------------------------------- */

/**
 * Script DOM yang dijalankan di dalam halaman hashtag Facebook.
 *
 * Selector diambil dari probe lapangan: Facebook merender tiap post
 * sebagai container yang memuat tautan `multi_permalinks` (atau
 * permalink post) bersama teks pesan.
 */
const DOM_SCRIPT = `(() => {
  var doc = globalThis.document;
  var blocks = Array.prototype.slice.call(
    doc.querySelectorAll('div[role="article"], div[data-testid="post_message"], div[aria-label*="Komentar"]')
  );
  var out = [];
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var link = b.querySelector(
      'a[href*="multi_permalinks"], a[href*="permalink"], a[href*="/posts/"], a[href*="/videos/"]'
    );
    if (!link) continue;
    var href = link.getAttribute("href");
    if (!href) continue;
    var msg = b.querySelector('[data-ad-preview="message"], div[dir="auto"]');
    var text = msg ? (msg.innerText || "") : (b.innerText || "");
    text = text.replace(/\\s+/g, " ").trim();
    if (text.length < 10) continue;
    out.push({ href: href, text: text.slice(0, 400) });
  }
  return out;
})()`;

/**
 * Mengambil post dari halaman hashtag Facebook.
 *
 * Fungsi ini TIDAK melempar error saat gagal — ia mengembalikan array
 * kosong. Orkestrator yang memutuskan apakah itu "GAGAL_SUNYI" atau
 * "BUTUH_LOGIN", sehingga panel bisa menjelaskannya ke admin.
 */
export async function scrapeFacebookHashtag(
  options: FacebookHashtagOptions
): Promise<FacebookPost[]> {
  const { browser, keyword, limit, cookie, userAgent } = options;

  // Hanya token pertama — hashtag Facebook juga tak menerima tag
  // multi-kata (sama seperti Instagram & Threads).
  const tag = keyword.trim().split(/\s+/)[0] ?? "";
  if (!tag) return [];

  let url: string;
  try {
    url = buildFacebookHashtagUrl(tag);
  } catch {
    return [];
  }

  if (cookie) {
    await pasangCookieMeta(browser, cookie);
  }

  const page = await browser.newPage();

  try {
    await page.setUserAgent(userAgent ?? DEFAULT_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: NAVIGATION_TIMEOUT_MS,
    });

    const status = response?.status() ?? 0;
    if (status >= 400) {
      // 404 = halaman cari butuh login; 429 = rate limit.
      // Keduanya dilaporkan sebagai "tidak ada hasil" supaya orkestrator
      // tak salah thinks sumber ini error.
      logger.warn(`Halaman hashtag Facebook membalas HTTP ${status}.`);
      return [];
    }

    await new Promise((resolve) =>
      setTimeout(resolve, options.renderWaitMs ?? RENDER_WAIT_MS)
    );
    await gulirHalaman(page, options.scrollRounds, options.scrollWaitMs);

    const raw = (await page.evaluate(DOM_SCRIPT)) as FacebookBlock[] | null;
    if (!Array.isArray(raw)) return [];

    return extractFacebookPostText(raw).slice(0, limit);
  } catch (error) {
    logger.warn(
      `Scraping hashtag Facebook gagal: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return [];
  } finally {
    await page.close().catch(() => undefined);
  }
}

/**
 * Menggulir halaman beberapa kali supaya konten yang dimuat secara lazy
 * ikut ter-render dan bisa dibaca lewat DOM.
 */
async function gulirHalaman(
  page: FacebookPageHandle,
  rounds = SCROLL_ROUNDS,
  waitMs = SCROLL_WAIT_MS
): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    try {
      await page.evaluate(
        "globalThis.window.scrollBy(0, globalThis.window.innerHeight)"
      );
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}
