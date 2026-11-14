/**
 * Fallback baca profil & postigan untuk Instagram dan Threads.
 *
 * LATAR BELAKANG — kenapa modul ini ada:
 *
 * Pustaka `instagram-private-api@1.46.1`/bitter release 2 tahun lalu sudah
 * tidak bisa dipakai. Semua endpoint-nya sekarang membalas `403
 * login_required` (termasuk `qe/sync` yang dipakai saat login), dan
 * `threads-api@1.6.3` mengembalikan `data.userData = null` untuk profil
 * publik tanpa sesi login.
 *
 * Yang tersisa yang masih bekerja adalah **halaman publik** yang dirender
 * Chromium headless: tag `og:` dan teks profilnya masih ada di HTML hasil
 * render. Modul ini mengekstrak data dari sana.
 *
 * Konsekuensi yang harus disadari admin:
 * - Angka pengikut/postingan mungkin tidak lengkap (format "686M Followers"
 *   di-parse menjadi 686000000).
 * - Publish TIDAK bisa lewat jalur ini — butuh sesi login yang sudah
 *   tidak bisa diperoleh dari pustaka lama.
 * - Ketika profil memang tidak ada (salah handle / akun privat), hasilnya
 *   `null` dan pemanggil harus menanganinya sebagai "profil tidak tersedia".
 *
 * Modul ini murni membaca; tidak ada kredensial yang dipakai.
 */

import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/** User agent desktop untuk merender halaman publik. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Batas waktu render halaman. */
const RENDER_TIMEOUT_MS = 30000;

/** Tipe browser minimal yang dipakai modul ini. */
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

/** Hasil ekstraksi profil dari halaman publik. */
export interface PublicProfile {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  followers: number | null;
  following: number | null;
  postCount: number | null;
  bio: string | null;
  url: string;
  /** True bila halaman memang menampilkan "profil tidak tersedia". */
  notFound: boolean;
}

/** Hasil pembacaan satu halaman post. */
export interface PublicPostDetail {
  /** Teks caption/post. */
  caption: string | null;
  /** URL media utama (gambar atau video). */
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  likeCount: number | null;
  commentCount: number | null;
  postedAt: Date | null;
  authorHandle: string | null;
  authorName: string | null;
  /** Judul halaman apa adanya (berguna untuk debugging). */
  title: string | null;
  /** True bila halaman menyatakan post tidak tersedia. */
  notFound: boolean;
}

/** Memuat `puppeteer` secara lazy (tidak di-load saat boot API). */
function loadPuppeteer(): { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> };
}

/**
 * Ubah singkatan angka Meta ("686M", "12.3K") menjadi angka.
 *
 * Meta menulis pengikut dalam singkatan: "686M Followers". Tanpa konversi
 * ini, angka 686 tersimpan sebagai 686 follower — salah total.
 */
export function parseCompactNumber(value: string): number | null {
  const match = value.trim().match(/^([\d.,]+)\s*([KMB])?/i);
  if (!match) return null;

  const raw = match[1].replace(/,/g, "");
  const base = Number.parseFloat(raw);
  if (!Number.isFinite(base)) return null;

  const suffix = match[2]?.toUpperCase();
  const factor =
    suffix === "K" ? 1_000 : suffix === "M" ? 1_000_000 : suffix === "B" ? 1_000_000_000 : 1;

  return Math.round(base * factor);
}

/**
 * Menormalkan URL post Threads/Instagram.
 *
 * Dua perbaikan yang dilakukan di sini:
 *
 * 1. Halaman profil Threads memuat tautan dengan handle ditulis dua kali:
 *    `/@zuck/@zuck/post/DfihFPxkaZ1`. URL seperti ini tidak bisa dibuka dan
 *    `externalId`-nya tercemar. Handle ganda dipangkas menjadi satu:
 *    `/@zuck/post/DfihFPxkaZ1`.
 *
 * 2. Instagram memuat tautan post dalam bentuk relatif yang SUDAH memuat
 *    segmen username, misalnya `/instagram/reel/Dfp2916y8mk/` pada halaman
 *    `https://www.instagram.com/instagram/`. Kalau relatif digabung ke URL
 *    profil, hasilnya `/instagram//instagram/reel/...` — rusak. Karena itu
 *    path relatif digabung ke ORIGIN saja (tanpa segmen path profil).
 *
 * Query string & fragment dibuang — keduanya tidak memengaruhi identitas post.
 */
export function normalizePostUrl(rawUrl: string, baseUrl: string): string {
  let absolute: string;

  if (rawUrl.startsWith("http")) {
    absolute = rawUrl;
  } else {
    // Ambil origin dari baseUrl (mis. "https://www.instagram.com").
    const origin = new URL(baseUrl).origin;
    const path = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
    absolute = `${origin}${path}`;
  }

  const withoutQuery = absolute.split(/[?#]/)[0];

  const normalized = withoutQuery.replace(
    /^(https?:\/\/[^/]+)\/@([^/@]+)\/@([^/@]+)\/(post|p|reel|thread)\//i,
    "$1/@$2/$4/"
  );

  // Hilangkan slash ganda di tengah path (mis. "/instagram//reel/").
  return normalized.replace(/([^:])\/{2,}/g, "$1/");
}

/**
 * Mengambil shortcode/ID post dari sebuah URL.
 *
 * Instagram memakai `/p/<shortcode>/` dan `/reel/<shortcode>/`, Threads memakai
 * `/post/<code>/`. Hasilnya dipakai sebagai `externalId` yang unik per platform.
 */
export function extractShortcode(url: string): string | null {
  const match = url.match(/\/(?:p|reel|post|thread)\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

/**
 * Ambil profil publik sebuah akun dari halaman HTML-nya.
 *
 * Mengembalikan `notFound: true` bila halaman menyatakan profil tidak ada —
 * ini kondisi normal, bukan error.
 */
export async function fetchPublicProfile(
  url: string,
  username: string
): Promise<PublicProfile | null> {
  // Validasi anti-SSRF sebelum browser membuka halaman.
  await assertSafeUrl(url);

  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });

    // Beri jeda agar meta tag & konten profil ter-render.
    await new Promise((resolve) => setTimeout(resolve, 3500));

    // Skrip browser ditulis sebagai STRING murni, bukan arrow function.
    // Alasannya: tsx/esbuild menyisipkan helper `__name` ke dalam arrow
    // function yang dilewatkan ke `page.evaluate`, dan helper tersebut tidak
    // tersedia di dalam konteks browser — hasilnya
    // `ReferenceError: __name is not defined`.
    const raw = (await page.evaluate(
      `(() => {
        var doc = globalThis.document;
        function pickMeta(property) {
          var el = doc.querySelector('meta[property="' + property + '"]');
          return el ? el.getAttribute('content') : null;
        }
        function pickName(name) {
          var el = doc.querySelector('meta[name="' + name + '"]');
          return el ? el.getAttribute('content') : null;
        }
        var body = doc.body;
        var title = doc.title || null;
        var text = (body && body.innerText ? body.innerText : '').slice(0, 4000);
        var anchors = Array.prototype.slice.call(
          doc.querySelectorAll('a[href*="/p/"], a[href*="/post/"], a[href*="/posts/"], a[href*="/thread/"]')
        );
        var links = anchors
          .map(function (a) { return a.getAttribute('href'); })
          .filter(function (href) { return Boolean(href); })
          .slice(0, 30)
          .map(function (href) {
            return href.indexOf('http') === 0 ? href : (${JSON.stringify(url)} + href);
          });
        return {
          title: title,
          ogDescription: pickMeta('og:description'),
          description: pickName('description'),
          ogImage: pickMeta('og:image'),
          text: text,
          links: links
        };
      })()`
    )) as {
      title: string | null;
      ogDescription: string | null;
      description: string | null;
      ogImage: string | null;
      text: string;
      links: string[];
    };

    // Deteksi halaman "profil tidak tersedia" / "tidak ditemukan".
    const haystack = `${raw.title ?? ""} ${raw.text.slice(0, 500)}`.toLowerCase();
    const notFound =
      haystack.includes("isn't available") ||
      haystack.includes("isn’t available") ||
      haystack.includes("page isn't available") ||
      haystack.includes("sorry, this page isn't available") ||
      haystack.includes("this account doesn't exist") ||
      haystack.includes("halaman ini tidak tersedia");

    if (notFound) {
      return {
        username,
        displayName: null,
        avatarUrl: null,
        followers: null,
        following: null,
        postCount: null,
        bio: null,
        url,
        notFound: true,
      };
    }

    const text = raw.text;

    // Format profil Meta: "686M Followers, 171 Following, 8,645 Posts".
    //
    // Angka ini bisa muncul di DUA tempat: di `og:description` (yang selalu
    // ada untuk profil publik) dan di teks halaman. Keduanya diperiksa
    // supaya `postCount` tidak null padahal datanya ada.
    const statsHaystack = `${raw.ogDescription ?? ""} ${raw.description ?? ""} ${text}`;

    const followersMatch = statsHaystack.match(/([\d.,]+\s*[KMB]?)\s*followers/i);
    const followingMatch = statsHaystack.match(/([\d.,]+\s*[KMB]?)\s*following/i);
    const postsMatch = statsHaystack.match(/([\d.,]+\s*[KMB]?)\s*posts/i);

    // Nama tampilan: judul halaman Meta punya format
    // "Display Name (@handle) • Instagram photos and videos".
    let displayName: string | null = null;
    const titleMatch = raw.title?.match(/^(.+?)\s*\(@[^)]+\)/);
    if (titleMatch) {
      displayName = titleMatch[1].trim();
    } else {
      const ogMatch = raw.ogDescription?.match(/^(.+?)\s*\(@[^)]+\)/);
      if (ogMatch) displayName = ogMatch[1].trim();
    }

    // Bio: ambil dari meta `description` (bukan `og:description`, yang
    // isinya ringkasan statistik follower).
    const bio = raw.description?.trim() ? raw.description.trim().slice(0, 500) : null;

    return {
      username,
      displayName: displayName || null,
      avatarUrl: raw.ogImage || null,
      followers: followersMatch ? parseCompactNumber(followersMatch[1]) : null,
      following: followingMatch ? parseCompactNumber(followingMatch[1]) : null,
      postCount: postsMatch ? parseCompactNumber(postsMatch[1]) : null,
      bio: bio ? bio.slice(0, 500) : null,
      url,
      notFound: false,
    };
  } catch (error) {
    logger.warn(
      `Gagal mengambil profil publik ${url}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return null;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Baca detail satu halaman post Instagram/Threads.
 *
 * Format meta tag yang dipakai Meta:
 * - Instagram: `og:description` = `604K likes, 7,684 comments - instagram on
 *   November 12, 2026: "caption"`. Caption diambil dari bagian setelah tanda
 *   kutip, statistik dari angka sebelum "likes"/"comments".
 * - Threads: `og:description` = caption polos, `og:title` = `Nama (@handle) on
 *   Threads`, dan elemen `<time>` memuat ISO timestamp publikasi.
 */
export async function fetchPublicPostDetail(url: string): Promise<PublicPostDetail> {
  await assertSafeUrl(url);

  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const raw = (await page.evaluate(
      `(() => {
        var doc = globalThis.document;
        function pickMeta(property) {
          var el = doc.querySelector('meta[property="' + property + '"]');
          return el ? el.getAttribute('content') : null;
        }
        function pickName(name) {
          var el = doc.querySelector('meta[name="' + name + '"]');
          return el ? el.getAttribute('content') : null;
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
          text: (doc.body && doc.body.innerText ? doc.body.innerText : '').slice(0, 1200)
        };
      })()`
    )) as {
      title: string | null;
      ogTitle: string | null;
      ogDescription: string | null;
      description: string | null;
      ogImage: string | null;
      publishedAt: string | null;
      text: string;
    };

    const haystack = `${raw.title ?? ""} ${raw.text.slice(0, 400)}`.toLowerCase();
    const notFound =
      haystack.includes("isn't available") ||
      haystack.includes("isn’t available") ||
      haystack.includes("sorry, this page isn't available") ||
      haystack.includes("this page isn't available");

    const ogDescription = raw.ogDescription ?? "";

    // Statistik hanya ada bila formatnya persis
    // "<likes> likes, <comments> comments - ...". Posts tanpa interaksi
    // (atau yang meta-nya berbeda) tidak punya pola ini.
    const likeMatch = ogDescription.match(/^([\d.,]+\s*[KMB]?)\s+likes\b/i);
    const commentMatch = ogDescription.match(/,\s*([\d.,]+)\s+comments\b/i);

    // Dua bentuk og:description yang dipakai Instagram:
    //
    // A) Dengan statistik:
    //    `607K likes, 7,716 comments - instagram on November 12, 2026:
    //     "caption". `
    //    → caption berada di dalam tanda kutip setelah tanda titik dua.
    //
    // B) Tanpa statistik:
    //    `"caption" - @instagram on November 12, 2026`
    //    → caption adalah seluruh teks sebelum sufiks " - @handle on <tanggal>".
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

    // Buang satu pasangan tanda kutip yang masih membungkus caption.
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
      mediaUrl: raw.ogImage || null,
      thumbnailUrl: raw.ogImage || null,
      likeCount: likeMatch ? parseCompactNumber(likeMatch[1]) : null,
      commentCount: commentMatch ? parseCompactNumber(commentMatch[1]) : null,
      postedAt: postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
      authorHandle,
      authorName,
      title: raw.title,
      notFound,
    };
  } catch (error) {
    logger.warn(
      `Gagal mengambil detail post ${url}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return {
      caption: null,
      mediaUrl: null,
      thumbnailUrl: null,
      likeCount: null,
      commentCount: null,
      postedAt: null,
      authorHandle: null,
      authorName: null,
      title: null,
      notFound: false,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Hasil pembacaan profil Instagram. */
export async function fetchInstagramPublicProfile(
  username: string
): Promise<PublicProfile | null> {
  return fetchPublicProfile(`https://www.instagram.com/${username}/`, username);
}

/** Hasil pembacaan profil Threads. */
export async function fetchThreadsPublicProfile(
  username: string
): Promise<PublicProfile | null> {
  // Domain `.net` masih dipakai halaman profil Threads (terverifikasi
  // 2026-11-13) dan memuat tautan post; domain `.com` selalu mengarahkan
  // ke halaman login untuk akun yang tidak punya sesi.
  return fetchPublicProfile(`https://www.threads.net/@${username}`, username);
}

/**
 * Ambil daftar tautan postingan dari halaman profil publik.
 *
 * Dipakai sebagai sumber post yang bisa disimpan ke `SocialPost` tanpa
 * harus lewat API privat.
 */
export async function fetchPublicPostLinks(
  url: string
): Promise<Array<{ externalId: string; url: string }>> {
  await assertSafeUrl(url);

  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });
    await new Promise((resolve) => setTimeout(resolve, 3500));

    const raw = (await page.evaluate(
      `(() => {
        var doc = globalThis.document;
        var anchors = Array.prototype.slice.call(
          doc.querySelectorAll('a[href*="/p/"], a[href*="/post/"], a[href*="/thread/"], a[href*="/reel/"]')
        );
        // Tautan dikembalikan apa adanya (relatif maupun absolut). Penyatuan
        // ke URL penuh dilakukan di sisi Node oleh fungsi normalizePostUrl
        // supaya aturan per-platform hanya punya satu sumber kebenaran.
        return anchors
          .map(function (a) { return a.getAttribute('href'); })
          .filter(function (href) { return Boolean(href); })
          .slice(0, 40);
      })()`
    )) as string[];

    const seen = new Set<string>();
    const result: Array<{ externalId: string; url: string }> = [];

    for (const link of raw) {
      // Normalisasi lebih dulu: tautan Threads dari halaman profil memuat
      // handle ganda (`/@zuck/@zuck/post/x`) yang harus dipangkas.
      const normalized = normalizePostUrl(link, url);
      if (seen.has(normalized)) continue;

      // Shortcode = bagian terakhir path, mis. "/p/DfPQchkG1tg/".
      // Tautan tanpa shortcode (mis. "/p/") bukan post — dilewati.
      const shortcode = extractShortcode(normalized);
      if (!shortcode) continue;

      seen.add(normalized);
      result.push({
        externalId: shortcode,
        url: normalized,
      });
    }

    return result;
  } catch (error) {
    logger.warn(
      `Gagal mengambil tautan post ${url}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return [];
  } finally {
    await browser.close().catch(() => undefined);
  }
}
