/**
 * Sesi browser bersama untuk pembacaan halaman Meta.
 *
 * MASALAH YANG DISELESAIKAN: sebelumnya tiap post dibaca DUA kali — sekali
 * lewat `fetchPublicPostDetail` (ambil caption) dan sekali lewat
 * `pageTextReader` (ambil komentar) — dan tiap pembacaan me-launch browser
 * BARU. Dengan gerbang jeda 20 detik per request Meta, satu run butuh ~60
 * pemuatan halaman ≈ 30 menit. Tak ada yang akan menunggu itu di panel.
 *
 * PERBAIKAN: satu browser per batch, banyak tab. Satu pemuatan per post
 * mengambil caption (dari meta tag) DAN teks halaman (komentar) sekaligus —
 * memotong jumlah request ke Meta 50%.
 *
 * Gerbang jeda 20 detik TETAP berlaku: `awaitHostGate` dipanggil sebelum
 * tiap `page.goto`, dan `threads.net` & `instagram.com` berbagi pemilik
 * "meta" sehingga keduanya tak bisa saling membanjiri.
 */

import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";
import { awaitHostGate } from "./hostThrottle";

/** Timeout render per halaman (milidetik). */
const RENDER_TIMEOUT_MS = 30_000;

/** Batas waktu per post (milidetik) — satu post rusak tak boleh menggagalkan run. */
const POST_TIMEOUT_MS = 30_000;

/**
 * Jeda setelah halaman dimuat, sebelum teks dibaca (milidetik).
 *
 * Dibaca SETIAP pemanggilan dari environment supaya test bisa memendekkan
 * jeda tanpa harus memuat ulang modul.
 */
function readSettleMs(): number {
  const raw = process.env.PROJECT_MONITOR_META_SETTLE_MS;
  if (raw === undefined) return 3_000;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 3_000;
  return parsed;
}

/**
 * User-Agent yang dipakai repo untuk merender halaman publik.
 *
 * WAJIB sama dengan `socialPublicFallback.service.ts` — UA berbeda bisa
 * membuat Meta menyajikan halaman berbeda.
 */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil: string; timeout: number }) => Promise<unknown>;
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  close: () => Promise<void>;
};

type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};

export interface MetaPostRead {
  /** Caption post (dari og:description / meta description). */
  caption: string | null;
  /** Nama author (dari og:title). */
  authorName: string | null;
  /** Handle author. */
  authorHandle: string | null;
  /** Tanggal publikasi (dari elemen <time>). */
  postedAt: Date | null;
  /** URL media utama. */
  mediaUrl: string | null;
  /** Teks halaman penuh — memuat komentar. */
  pageText: string;
  /** True bila halaman menyatakan post tak tersedia. */
  notFound: boolean;
}

export interface MetaSession {
  /** Membaca satu post (caption + komentar) dalam SATU pemuatan halaman. */
  readPost(url: string): Promise<MetaPostRead | null>;
  /** Menutup browser. Aman dipanggil berkali-kali. */
  close(): Promise<void>;
}

/** Hasil mentah dari evaluate, sebelum diparse. */
export interface RawMetaPost {
  title: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  description: string | null;
  ogImage: string | null;
  publishedAt: string | null;
  text: string;
}

/**
 * Memparsen hasil mentah menjadi `MetaPostRead`.
 *
 * Logika caption DIBALIK dari `socialPublicFallback.service.ts`:
 * - Threads: `og:description` = caption polos.
 * - Instagram: `og:description` = "<likes> likes, <comments> comments - ...
 *   "caption"." → caption di bagian setelah tanda kutip.
 */
export function parseMetaPost(raw: RawMetaPost): MetaPostRead {
  const text = typeof raw.text === "string" ? raw.text : "";
  const haystack = `${raw.title ?? ""} ${text.slice(0, 400)}`.toLowerCase();
  const notFound =
    haystack.includes("isn't available") ||
    haystack.includes("isn’t available") ||
    haystack.includes("sorry, this page isn't available") ||
    haystack.includes("this page isn't available");

  const ogDescription = raw.ogDescription ?? "";
  let caption: string | null = null;

  const quoted = ogDescription.match(/:\s*"([\s\S]*)"/);
  if (quoted?.[1]) {
    caption = quoted[1].trim();
  } else {
    const suffixed = ogDescription.match(/^([\s\S]*)\s+-\s+@[^ ]+\s+on\s+.+$/);
    if (suffixed?.[1]) {
      caption = suffixed[1].trim();
    }
  }

  if (caption && caption.length > 1 && caption.startsWith('"') && caption.endsWith('"')) {
    caption = caption.slice(1, -1).trim();
  }

  // Posts Threads memakai `og:description` polos sebagai caption.
  if (!caption && raw.description && !/\d+\s+likes\b/i.test(raw.description)) {
    caption = raw.description.trim();
  }
  if (caption && caption.length === 0) caption = null;

  // Threads: og:title = "Nama (@handle) on Threads"
  const authorMatch = raw.ogTitle?.match(/^(.+?)\s*\(@([^)]+)\)/);
  const authorName = authorMatch?.[1]?.trim() ?? null;
  const authorHandle = authorMatch?.[2] ?? null;

  const postedAt = raw.publishedAt ? new Date(raw.publishedAt) : null;

  return {
    caption,
    authorName,
    authorHandle,
    postedAt: postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
    mediaUrl: raw.ogImage || null,
    pageText: text,
    notFound,
  };
}

/**
 * Menutup sumber daya browser tanpa melempar.
 *
 * Fungsi `close` pada mock test bisa mengembalikan `undefined` (bukan
 * promise) — jadi hasilnya dibungkus dulu sebelum `.catch` dipanggil.
 */
async function tutupAman(
  sumber: { close: () => Promise<void> | void } | null | undefined
): Promise<void> {
  try {
    await sumber?.close();
  } catch {
    // Penutupan gagal tak boleh menggagalkan run.
  }
}

/** Membungkus promise dengan batas waktu. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Membuat sesi browser untuk satu batch pembacaan.
 *
 * Browser ditutup oleh pemanggil lewat `close()` — WAJIB dipanggil di
 * `finally`, kalau tidak proses Chromium menumpuk.
 */
export async function createMetaSession(): Promise<MetaSession> {
  // Dynamic import: Puppeteer tak ter-load saat boot API, dan mock test
  // (`vi.mock("puppeteer")`) pasti mengintercepts dynamic import.
  const { launch } = await import("puppeteer");
  const browser = (await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  })) as unknown as PuppeteerBrowser;

  let closed = false;

  return {
    async readPost(url: string): Promise<MetaPostRead | null> {
      let page: PuppeteerPage | null = null;
      try {
        await assertSafeUrl(url);
        // Gerbang jeda per host Meta (≥20 detik). Berlaku juga untuk
        // pemanggilan manual dari panel admin.
        await awaitHostGate(url);

        page = await browser.newPage();
        await page.setUserAgent(BROWSER_USER_AGENT);
        await page.setViewport({ width: 1280, height: 1100 });

        await withTimeout(
          page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS }),
          POST_TIMEOUT_MS,
          `Halaman ${url} melewati batas waktu ${POST_TIMEOUT_MS} ms.`
        );

        await new Promise((resolve) => setTimeout(resolve, readSettleMs()));

        // Skrip browser ditulis sebagai STRING murni, bukan arrow function:
        // tsx/esbuild menyisipkan helper `__name` ke arrow function yang
        // tak tersedia di konteks browser (ReferenceError).
        //
        // Scroll ikut dilakukan DI DALAM skrip yang sama supaya komentar
        // di bawah fold ikut termuat — tanpa pemuatan tambahan.
        const raw = (await page.evaluate(
          `(async () => {
            var doc = globalThis.document;
            function pickMeta(property) {
              var el = doc.querySelector('meta[property="' + property + '"]');
              return el ? el.getAttribute('content') : null;
            }
            function pickName(name) {
              var el = doc.querySelector('meta[name="' + name + '"]');
              return el ? el.getAttribute('content') : null;
            }
            for (var i = 0; i < 4; i++) {
              globalThis.scrollBy(0, globalThis.innerHeight);
              await new Promise(function(r){setTimeout(r,1200);});
            }
            var timeEl = doc.querySelector('time');
            return {
              title: doc.title || null,
              ogTitle: pickMeta('og:title'),
              ogDescription: pickMeta('og:description'),
              description: pickName('description'),
              ogImage: pickMeta('og:image'),
              publishedAt: timeEl
                ? (timeEl.getAttribute('datetime') || timeEl.textContent || null)
                : null,
              text: (doc.body && doc.body.innerText ? doc.body.innerText : '').slice(0, 20000)
            };
          })()`
        )) as RawMetaPost;

        return parseMetaPost(raw);
      } catch (error) {
        logger.warn(
          `Gagal membaca halaman post ${url}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return null;
      } finally {
        // Tab ditutup, browser tetap hidup untuk post berikutnya.
        await tutupAman(page);
      }
    },

    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await tutupAman(browser);
    },
  };
}

/**
 * Factory pembuatan sesi browser — bisa ditimpa test.
 */
export type MetaSessionFactory = () => Promise<MetaSession>;

let sessionFactory: MetaSessionFactory = createMetaSession;

/** Mengganti pembuat sesi browser (dipakai test). */
export function setMetaSessionFactory(factory: MetaSessionFactory): void {
  sessionFactory = factory;
}

/** Mengembalikan factory yang sedang dipakai. */
export function getMetaSessionFactory(): MetaSessionFactory {
  return sessionFactory;
}
