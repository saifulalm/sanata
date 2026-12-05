/**
 * Layanan riset topik lintas sumber media sosial.
 *
 * Menyatukan beberapa sumber terbuka (tanpa API key berbayar) untuk mencari
 * topik Construction:
 *
 * | Sumber              | Metode                                | Pustaka          |
 * |---------------------|---------------------------------------|------------------|
 * | Instagram hashtag   | Chromium headless + parsing DOM        | `puppeteer`      |
 * | Threads hashtag     | Chromium headless + parsing DOM        | `puppeteer`      |
 * | Google News RSS     | Parse XML feed                        | `cheerio`        |
 * | Halaman web umum    | Chromium headless + parsing DOM        | `puppeteer`      |
 *
 * Semua pustaka open source: `puppeteer` (Apache-2.0) dan `cheerio` (MIT).
 *
 * Catatan penting soal Facebook: halaman timeline/search Facebook berada di
 * balik login wall, sehingga scraping hanya menghasilkan metadata. Itu
 * keterbatasan platform, bukan bug — karena itu Facebook tetap dicantumkan
 * sebagai sumber (untuk halaman profil publik) tapi tidak diandalkan.
 */

import { SocialTopicSource, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import { scrapePublicPage } from "@/services/social.service";
import { jalankanPencarianSumber } from "@/services/socialTopic/search.service";
import { buildTopicFetchers } from "@/services/socialTopic/sources.service";
import type { SourceOutcome } from "@/services/socialTopic/outcome.service";
import {
  scrapeFacebookHashtag,
  type FakeBrowser,
} from "@/services/socialTopic/facebookBrowser.service";
import { loadMetaSession } from "@/services/socialTopic/session.service";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Sumber yang bisa dipilih saat riset. */
export type TopicSource = SocialTopicSource;

/** Satu topik hasil pencarian. */
export interface TopicItem {
  platform: TopicSource;
  title: string;
  url: string;
  description: string | null;
  imageUrl: string | null;
  author: string | null;
  publishedAt: Date | null;
  /** Skor relevansi 0-100 terhadap kata kunci. */
  relevance: number;
  raw?: unknown;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** Batas jumlah topik per sumber per sekali pencarian. */
const MAX_TOPICS_PER_SOURCE = 25;

/** Timeout untuk ambil feed RSS (ms). */
const RSS_TIMEOUT_MS = 20_000;

/**
 * Timeout navigasi Chromium (ms).
 *
 * Halaman hashtag Instagram/Threads kadang lambat merespons (mobil data,
 * server Meta yang sedang sibuk). 30 detik terlalu rapat — probe nyata
 * (2026-12-01) menunjukkan `Navigation timeout of 30000 ms exceeded` pada
 * token hashtag kedua, yang membuat SELURUH sumber Instagram reported
 * gagal walau token pertama sudah berhasil.
 */
const BROWSER_NAVIGATION_TIMEOUT_MS = 60_000;

/**
 * Batas token hashtag yang dicoba per sumber.
 *
 * Keyword multi-kata dipecah jadi beberapa hashtag (mis. "jasa renovasi
 * rumah" → "jasa", "renovasi", "rumah"). Tanpa batas, keyword panjang bisa
 * menembak puluhan halaman dan membuat scraping sangat lambat.
 */
const MAX_TAG_TOKENS = 3;

/** User agent untuk permintaan HTTP biasa (RSS). */
const HTTP_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/**
 * Daftar sumber yang didukung beserta label dan cara aksesnya.
 *
 * Dipakai juga untuk menampilkan pilihan di panel admin, sehingga sumber
 * baru cukup ditambah di satu tempat.
 */
export const TOPIC_SOURCES: Array<{
  source: TopicSource;
  label: string;
  description: string;
  /** Apakah sumber bisa mengembalikan hasil tanpa login. */
  requiresLogin: boolean;
}> = [
  {
    source: "INSTAGRAM",
    label: "Instagram (hashtag)",
    description: "Mencari topik lewat halaman hashtag publik, tanpa login.",
    requiresLogin: false,
  },
  {
    source: "THREADS",
    label: "Threads (hashtag)",
    description: "Mencari topik lewat halaman tag Threads publik, tanpa login.",
    requiresLogin: false,
  },
  {
    source: "GOOGLE_NEWS",
    label: "Google News (RSS)",
    description: "Feed berita terstruktur — sumber paling stabil untuk riset topik.",
    requiresLogin: false,
  },
  {
    source: "FACEBOOK",
    label: "Facebook (hashtag)",
    description:
      "Mencari lewat halaman hashtag Facebook. Hasilnya sedikit tanpa sesi login, lengkap bila akun terhubung.",
    requiresLogin: false,
  },
  {
    source: "WEB",
    label: "Web (URL bebas)",
    description: "Scrape satu halaman web mana pun untuk melihat topik di dalamnya.",
    requiresLogin: false,
  },
];

/* -------------------------------------------------------------------------
 * Helper
 * ---------------------------------------------------------------------- */

/**
 * Menghitung skor relevansi sederhana terhadap kata kunci.
 *
 * Skor 0-100. Deterministik dan murah — cukup untuk mengurutkan mana yang
 * paling layak dibaca lebih dulu.
 *
 * PENTING — jangan pernah menyisipkan keyword ke teks yang dinilai.
 *
 * BUG (terbukti lewat probe data nyata 2026-12-01): pemanggil lama
 * menulis `scoreRelevance(`${caption} ${keyword}`, keyword)` — keyword
 * ikut masuk ke teks penilaian, jadi SETIAP post otomatis "cocok" dengan
 * SEMUA token dan skornya mentok. Akibatnya:
 *
 *   - 57 dari 57 topik Threads tersimpan punya skor 80 (≥60 = "relevan
 *     tinggi"), padahal hanya 1 yang benar-benar memuat ≥2 token keyword.
 *   - Judul seperti "mamah2 ada yg tau kaah berapa biaya lesnya" (cuma
 *     "biaya") dianggap sed Relevan dengan topik biaya bangun rumah.
 *
 * Fungsi ini sekarang HANYA menilai teks apa adanya. Kalau pemanggil
 * butuh konteks keyword (mis. "judul post + kata kunci"), itu keputusan
 * bisnis, bukan fungsi skor — panggil dengan teks bersih saja.
 */
export function scoreRelevance(text: string, keyword: string): number {
  const haystack = text.toLowerCase();
  const terms = keyword
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2);

  if (terms.length === 0) return 0;

  let matched = 0;
  for (const term of terms) {
    if (haystack.includes(term)) matched += 1;
  }

  // Setiap kata kunci yang cocok memberi 20 poin, dibatasi maksimal 100.
  return Math.min(100, matched * 20);
}

/**
 * Menghitung skor relevansi dengan AMBANG minimum.
 *
 * Mengembalikan `null` bila teks tak cocok dengan keyword SEDIKITANYA.
 * Ini dipakai untuk memisahkan "cocok" dari "tidak cocok" secara tegas —
 * tanpa ambang, satu token generik ("biaya", "rumah") sudah menghasilkan
 * skor 20 yang terlihat "relevan" di mata admin.
 *
 * Standar relevansi modul: skor 0-100, ≥60 = relevan tinggi.
 */
export function scoreRelevanceStrict(
  text: string,
  keyword: string,
  minScore = 40
): number | null {
  const score = scoreRelevance(text, keyword);
  return score >= minScore ? score : null;
}

/** Mengubah teks bersarang HTML menjadi teks polos. */
function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mendeteksi apakah string memuat "lone surrogate" (surrogate menggantung).
 *
 * LATAR BELAKANG — bug nyata (2026-12-01):
 * Caption Instagram penuh emoji. Emoji seperti \u{1F600} occupying dua
 * code unit UTF-16 (high surrogate + low surrogate). `truncate()` memotong
 * string di tengah pasangan itu sehingga tersisa satu surrogate yang
 * menggantung. PostgreSQL lalu menolak INSERT dengan:
 *
 * ```
 * unexpected end of hex escape at line 1 column 943
 * ```
 *
 * Akibatnya satu topik yang captionnya terpotong di tengah emoji membuat
 * seluruh permintaan pencarian gagal dengan "Internal server error" —
 * padahal 40 topik lain sudah berhasil diambil.
 */
export function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      // Lewati low surrogate yang sudah dipasangkan.
      i += 1;
      continue;
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
      const prev = value.charCodeAt(i - 1);
      if (!(prev >= 0xd800 && prev <= 0xdbff)) return true;
    }
  }

  return false;
}

/**
 * Membersihkan string agar aman disimpan di PostgreSQL.
 *
 * Mengganti setiap lone surrogate dengan U+FFFD (tanda pengganti). Data
 * asli dari sumber tetap utuh; hanya byte yang tidak valid yang dibuang.
 */
export function sanitizeText(value: string): string {
  if (!hasLoneSurrogate(value)) return value;

  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i] + value[i + 1];
        i += 1;
        continue;
      }
      result += "\uFFFD";
      continue;
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
      const prev = value.charCodeAt(i - 1);
      if (prev >= 0xd800 && prev <= 0xdbff) continue;
      result += "\uFFFD";
      continue;
    }

    result += value[i];
  }

  return result;
}

/**
 * Membatasi panjang teks agar tidak membanjiri database.
 *
 * PENTING — pemotongan dilakukan per CODE POINT, bukan per code unit UTF-16.
 * Emoji seperti \u{1F600} memakai dua code unit (high + low surrogate).
 * Kalau dipotong per code unit, pasangan itu pecah: tersisa satu surrogate
 * menggantung, dan PostgreSQL menolak INSERT dengan
 * "unexpected end of hex escape" (lihat `hasLoneSurrogate`).
 *
 * `Array.from()` memecah string per code point sehingga pasangan surrogate
 * selalu utuh.
 */
export function truncate(value: string, max = 500): string {
  const chars = Array.from(value);
  if (chars.length <= max) return value;

  return `${sanitizeText(chars.slice(0, max - 1).join(""))}…`;
}

/* -------------------------------------------------------------------------
 * Normalisasi kata kunci → tag
 * ---------------------------------------------------------------------- */

/**
 * Mengubah kata kunci bebas menjadi daftar kandidat tag.
 *
 * PENTING — hasil probe lapangan (2026-12-01):
 * Halaman tag Threads HANYA menerima satu token. `https://www.threads.net/tag/
 * jasa%20renovasi%20rumah` mengembalikan HTTP 200 tetapi memuat 0 post —
 * halaman itu kosong, bukan error. Akibatnya keyword multi-kata ("jasa
 * renovasi rumah") selalu menghasilkan 0 hasil tanpa penjelasan.
 *
 * Instagram lebih longgar: `/explore/tags/jasa renovasi rumah` tetap
 * merender, tapi hanya memuat reels yang relevan untuk token pertama.
 *
 * Karena itu kata kunci dipecah menjadi token dan kandidat dipakai satu per
 * satu (lihat `pickTagCandidates`).
 */
export function pickTagCandidates(keyword: string, tokens?: string[]): string[] {
  const base =
    tokens ??
    keyword
      .trim()
      .replace(/^#/, "")
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of base) {
    // Buang token yang cuma simbol atau terlalu pendek untuk jadi tag.
    const clean = token.replace(/[^\p{L}\p{N}_]/gu, "");
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
}

/**
 * Memilih kandidat hashtag yang akan DICOBACHA.
 *
 * Keyword dipecah jadi beberapa token (mis. "jasa renovasi rumah" →
 * "jasa", "renovasi", "rumah"), tapi jumlah token dibatasi
 * (`MAX_TAG_TOKENS`). Tanpa batas, keyword panjang menembak belasan
 * halaman Chromium dan satu pencarian bisa berjalan > 2 menit.
 */
export function pickLimitedTagCandidates(keyword: string): string[] {
  return pickTagCandidates(keyword).slice(0, MAX_TAG_TOKENS);
}

/**
 * Membangun URL halaman tag Threads untuk satu token.
 *
 * Tag Threads bersifat single-token — lihat `pickTagCandidates`. Bila
 * pemanggil memberi kata kunci multi-kata, hanya token PERTAMA yang dipakai
 * (dan itu pun sudah tercakup di `pickTagCandidates`).
 */
export function buildThreadsTagUrl(token: string): string {
  const [tag] = pickTagCandidates(token);
  if (!tag) {
    throw new Error("Token tag Threads tidak boleh kosong.");
  }
  return `https://www.threads.net/tag/${encodeURIComponent(tag)}`;
}

/**
 * Membangun URL halaman hashtag Instagram untuk satu token.
 *
 * `encodeURIComponent` mengubah spasi menjadi `%20`. Instagram menerimanya,
 * tapi hashtag Instagram secara konvensi tidak mengandung spasi — karena itu
 * pemanggil sebaiknya memakai satu token per panggilan.
 */
export function buildInstagramTagUrl(token: string): string {
  const [tag] = pickTagCandidates(token);
  if (!tag) {
    throw new Error("Token tag Instagram tidak boleh kosong.");
  }
  return `https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}`;
}

/* -------------------------------------------------------------------------
 * Normalisasi URL post
 * ---------------------------------------------------------------------- */

/**
 * Menormalkan tautan post Threads menjadi URL post kanonik.
 *
 *TAUTAN dari halaman tag Threads berbentuk relatif (`/@handle/post/<code>`)
 * dan kadang handle-nya tertulis ganda (`/@a/@a/post/x`, artefak halaman
 * profil). Selain itu, halaman tag MEMBANGUN URL tag sebagai tautan — jadi
 * ada tautan yang bukan post sama sekali (`/tag/konstruksi`) dan harus
 * dibuang.
 */
export function normalizeThreadsPostUrl(rawUrl: string): string | null {
  const withoutQuery = rawUrl.split(/[?#]/)[0];
  if (!withoutQuery) return null;

  const absolute = withoutQuery.startsWith("http")
    ? withoutQuery
    : `https://www.threads.net${withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`}`;

  // Pangkas handle ganda.
  const deduped = absolute.replace(
    /^(https?:\/\/[^/]+)\/@([^/@]+)\/@([^/@]+)\/(post|p)\//i,
    "$1/@$2/$4/"
  );

  // Hanya URL post yang sah. Tag, profil, dan halaman lain dibuang.
  const match = deduped.match(/^(https?:\/\/[^/]+)\/@([^/]+)\/(post|p)\/([^/]+)/i);
  if (!match) return null;

  return `${match[1]}/@${match[2]}/${match[3].toLowerCase()}/${match[4]}`;
}

/** Mengambil handle Threads dari tautan post. */
export function extractThreadsPostHandle(rawUrl: string): string | null {
  const match = rawUrl.match(/\/@([^/@?#]+)\/(?:post|p)\//i);
  return match?.[1] ?? null;
}

/**
 * Menormalkan tautan post Instagram menjadi URL post kanonik.
 *
 *MASALAH LAMA: tautan dari grid hashtag relatif (`/reel/<code>/`) digabung
 * ke URL halaman hashtag sehingga hasilnya
 * `.../explore/tags/konstruksi/reel/<code>/?utm_source=...` — URL yang tak
 * bisa dibuka (path ganda) dan selalu bercampur dengan query string.
 * Fungsi ini mengembalikan URL post yang benar-benar bisa dibuka.
 */
export function normalizeInstagramPostUrl(rawUrl: string): string | null {
  const withoutQuery = rawUrl.split(/[?#]/)[0];
  if (!withoutQuery) return null;

  const absolute = withoutQuery.startsWith("http")
    ? withoutQuery
    : `https://www.instagram.com${withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`}`;

  const match = absolute.match(/^(https?:\/\/[^/]+)\/(p|reel)\/([^/?#]+)/i);
  if (!match) return null;

  return `${match[1]}/${match[2].toLowerCase()}/${match[3]}/`;
}

/** Mengambil shortcode post Instagram dari tautan. */
export function extractInstagramPostCode(rawUrl: string): string | null {
  const match = rawUrl.match(/\/(?:p|reel)\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

/**
 * Menentukan apakah anchor Instagram harus dilewati.
 *
 * Grid hashtag memuat satu anchor EXTRA untuk setiap post: anchor berisi
 * gambar profil saja. `alt`-nya berbunyi "namaakun's profile picture" dan
 * tidak punya caption — kalau ikut diambil, panel menampilkan entri kosong
 * dengan judul "profile picture".
 */
export function shouldSkipInstagramAnchor(anchor: {
  href: string;
  alt: string | null;
}): boolean {
  const alt = anchor.alt ?? "";
  if (!alt.trim()) return true;
  if (/profile picture/i.test(alt)) return true;
  return !extractInstagramPostCode(anchor.href);
}

/* -------------------------------------------------------------------------
 * Parsing teks post Threads
 * ---------------------------------------------------------------------- */

/**
 * Mengambil teks post Threads dari baris-baris teks DOM.
 *
 * Struktur halaman tag Threads per post (hasil probe 2026-12-01):
 * ```
 * sharifah_sakinah   <- handle
 * 11/17/26           <- tanggal (MM/DD/YY)
 * Kelapa sawit.      <- TEKS POST
 * 16.1K              <- like
 * 215                <- reply
 * 138                <- repost
 * ```
 * Jadi baris pertama = handle, baris kedua = tanggal, baris ketiga = teks.
 * Baris setelahnya adalah angka interaksi dan label tombol ("Translate",
 * "Reply") yang bukan isi post.
 */
export function pickThreadsPostText(lines: string[]): string | null {
  const cleaned = lines.map((l) => l.trim()).filter(Boolean);

  // Lewati handle (baris pertama).
  for (let i = 1; i < cleaned.length; i += 1) {
    const line = cleaned[i];

    // Lewati tanggal absolut (MM/DD/YY).
    if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(line)) continue;

    // Lewati label UI & angka interaksi.
    if (/^(translate|reply|repost|replying to|view|views)$/i.test(line)) continue;
    if (/^[\d.,]+[KMB]?$/i.test(line)) continue;
    // Reload waktu relatif ("4d", "3h", "2w").
    if (/^\d+[smhdwy]$/i.test(line)) continue;

    return line;
  }

  return null;
}

/* -------------------------------------------------------------------------
 * Sumber: Instagram & Threads (hashtag)
 * ---------------------------------------------------------------------- */

/**
 * Mengambil topik dari halaman hashtag Instagram.
 *
 * Instagram memuat post lewat React, sehingga HTML awal hampir kosong.
 * Solusinya: jalankan Chromium, scroll halaman agar post termuat, lalu baca
 * judul + tautan post yang sudah ada di DOM.
 *
 * CATATAN — kata kunci multi-kata:
 * Instagram hanya memuat reels yang cocok dengan hashtag PERTAMA. Jadi
 * keyword "jasa renovasi rumah" dibaca sebagai hashtag "jasa" — persis
 * seperti mengetik "#jasa" di Instagram. Semua token tetap dicoba bergiliran
 * dan digabung, agar tidak ada konten yang terlewat.
 */
export async function fetchInstagramTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const tokens = pickLimitedTagCandidates(keyword);
  if (tokens.length === 0) return [];

  const browser = await launchBrowser();
  const collected: TopicItem[] = [];
  const seenUrls = new Set<string>();

  // Kegagalan PER TOKEN Tak boleh membuang seluruh sumber.
  //
  // Probe nyata (2026-12-01): token hashtag kedua timeout navigasi, dan
  // karena error itu dilempar keluar dari loop, SEMUA hasil token pertama
  // ikut hilang — sumber Instagram dilaporkan "gagal" padahal sebenarnya
  // sudah punya 20 post. Jadi tiap token dicoba fail-soft; error baru
  // dilempar bila SEMUA token gagal (sumber memang mati).
  const tokenErrors: string[] = [];

  try {
    for (const token of tokens) {
      if (collected.length >= limit) break;

      const url = buildInstagramTagUrl(token);
      const page = await browser.newPage();
      try {
        await page.setUserAgent(BROWSER_USER_AGENT);
        await page.setViewport({ width: 1280, height: 900 });
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: BROWSER_NAVIGATION_TIMEOUT_MS,
        });

        // Beri waktu React memuat, lalu scroll agar lebih banyak post masuk DOM.
        await new Promise((resolve) => setTimeout(resolve, 3500));
        await scrollPage(page, 3);

        const rows = (await page.evaluate(
          `(() => {
            var doc = globalThis.document;
            var anchors = Array.prototype.slice.call(doc.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'));
            var out = [];
            for (var i = 0; i < anchors.length; i++) {
              var a = anchors[i];
              var href = a.getAttribute('href');
              if (!href) continue;
              var img = a.querySelector('img');
              var caption = img ? (img.getAttribute('alt') || '') : '';
              out.push({ href: href, caption: caption, imageUrl: img ? img.getAttribute('src') : null });
            }
            return out;
          })()`,
        )) as Array<{ href: string; caption: string; imageUrl: string | null }>;

        for (const row of rows) {
          if (collected.length >= limit) break;

          // Lewati anchor gambar-profil-saja dan tautan tanpa shortcode.
          if (shouldSkipInstagramAnchor({ href: row.href, alt: row.caption })) {
            continue;
          }

          const postUrl = normalizeInstagramPostUrl(row.href);
          if (!postUrl || seenUrls.has(postUrl)) continue;
          seenUrls.add(postUrl);

          const caption = truncate(stripHtml(row.caption || ""), 400);
          // Regex di dalam literal TypeScript: `\\s` berarti "backslash harfiah
          // diikuti huruf s", bukan whitespace. Akibatnya judul Instagram tidak
          // pernah terpotong pada batas kalimat. `\s` yang benar.
          //
          // PENTING — judul dipotong per CODE POINT. Emoji memakai dua code
          // unit UTF-16; `.slice(0, 160)` per code unit bisa memotong di
          // tengah pasangan dan menghasilkan surrogate menggantung (lihat
          // `hasLoneSurrogate`).
          const title = caption
            ? truncate(caption.split(/(?<=[.!?])\s/)[0], 160)
            : `Post #${token}`;

          collected.push({
            platform: SocialTopicSource.INSTAGRAM,
            title,
            url: postUrl,
            description: caption || null,
            imageUrl: row.imageUrl,
            author: null,
            publishedAt: null,
            relevance: scoreRelevance(`${title} ${caption}`, keyword),
          });
        }
      } catch (error) {
        // Token ini gagal, tapi token lain masih dicoba.
        const message =
          error instanceof Error ? error.message : String(error);
        tokenErrors.push(`#${token}: ${message}`);
        logger.warn(`Hashtag Instagram #${token} gagal: ${message}`);
      } finally {
        await page.close().catch(() => undefined);
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  // Kalau tak ada satupun token yang berhasil, sumber memang mati —
  // error dilempar supaya UI bisa menandainya sebagai sumber bermasalah.
  if (collected.length === 0 && tokenErrors.length > 0) {
    throw new Error(tokenErrors.join("; "));
  }

  return collected;
}

/**
 * Mengambil topik dari halaman tag Threads.
 *
 * Threads memuat post lewat GraphQL internal dan DOM-nya lebih statis
 * dibanding Instagram, sehingga tanpa scroll pun sudah berisi tautan post.
 *
 * CATATAN PENTING — dua hal yang sebelumnya salah:
 *
 * 1. Tag Threads HANYA menerima satu token. URL
 *    `https://www.threads.net/tag/jasa%20renovasi%20rumah` membalas HTTP 200
 *    tetapi halamannya KOSONG (0 post). Jadi keyword multi-kata harus
 *    dipecah, dan setiap token dicoba bergiliran.
 *
 * 2. Judul sebelumnya diambil dari TEKS HALAMAN global, sehingga SEMUA
 *    item berakhir dengan judul yang sama persis. Sekarang teks diambil
 *    per-post dari DOM, dan URL item adalah URL post (bukan URL halaman
 *    tag) sehingga bisa diklik dan dibuka.
 */
export async function fetchThreadsTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const tokens = pickLimitedTagCandidates(keyword);
  if (tokens.length === 0) return [];

  const browser = await launchBrowser();
  const collected: TopicItem[] = [];
  const seenUrls = new Set<string>();

  // Fail-soft per token — sama seperti Instagram. Satu hashtag yang timeout
  // tak boleh membuang hasil hashtag lain.
  const tokenErrors: string[] = [];

  try {
    for (const token of tokens) {
      if (collected.length >= limit) break;

      const url = buildThreadsTagUrl(token);
      const page = await browser.newPage();
      try {
        await page.setUserAgent(BROWSER_USER_AGENT);
        await page.setViewport({ width: 1280, height: 900 });
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: BROWSER_NAVIGATION_TIMEOUT_MS,
        });

        // Beri waktu GraphQL internal memuat post ke DOM.
        await new Promise((resolve) => setTimeout(resolve, 4000));

        const rows = (await page.evaluate(
          `(() => {
            var doc = globalThis.document;
            var anchors = Array.prototype.slice.call(doc.querySelectorAll('a[href*="/post/"], a[href*="/p/"]'));
            var out = [];
            var seen = {};
            for (var i = 0; i < anchors.length; i++) {
              var a = anchors[i];
              var href = a.getAttribute('href');
              if (!href || seen[href]) continue;
              // Naik ke container post untuk mengambil teks post itu sendiri.
              var node = a, text = '';
              for (var up = 0; up < 8 && node; up++) {
                node = node.parentElement;
                if (!node) break;
                var t = (node.innerText || '').trim();
                if (t.length > 40) { text = t; break; }
              }
              seen[href] = true;
              out.push({
                href: href,
                lines: text.split('\\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12)
              });
            }
            return out;
          })()`,
        )) as Array<{ href: string; lines: string[] }>;

        for (const row of rows) {
          if (collected.length >= limit) break;

          const postUrl = normalizeThreadsPostUrl(row.href);
          if (!postUrl || seenUrls.has(postUrl)) continue;
          seenUrls.add(postUrl);

          const postText = pickThreadsPostText(row.lines);
          const handle = extractThreadsPostHandle(postUrl);
          const caption = postText ? truncate(stripHtml(postText), 400) : null;

          collected.push({
            platform: SocialTopicSource.THREADS,
            title: caption ?? `Post #${token}`,
            url: postUrl,
            description: caption,
            imageUrl: null,
            author: handle ? `@${handle}` : null,
            publishedAt: null,
            relevance: scoreRelevance(caption ?? "", keyword),
          });
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        tokenErrors.push(`#${token}: ${message}`);
        logger.warn(`Hashtag Threads #${token} gagal: ${message}`);
      } finally {
        await page.close().catch(() => undefined);
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  // Semua token gagal → sumber memang mati, error dilempar agar UI
  // menandainya sebagai sumber bermasalah.
  if (collected.length === 0 && tokenErrors.length > 0) {
    throw new Error(tokenErrors.join("; "));
  }

  return collected;
}

/* -------------------------------------------------------------------------
 * Sumber: Google News RSS
 * ---------------------------------------------------------------------- */

/**
 * Mengambil topik dari Google News RSS.
 *
 * Ini sumber paling andal untuk riset: feed-nya terstruktur, tidak perlu
 * login, dan tidak memakai paging dinamis. URL feed dibangun dari query.
 */
export async function fetchGoogleNewsTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    keyword
  )}&hl=id&gl=ID&ceid=ID:id`;

  // Retry — "fetch failed" adalah kegagalan jaringan sementara (koneksi
  // putus sesaat / DNS). Tanpa retry, satu kilatan jaringan membuat
  // sumber Google News — yang paling andal — hilang dari hasil pencarian.
  const attempts = 3;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": HTTP_USER_AGENT,
          Accept:
            "application/rss+xml, application/xml, text/xml, application/atom+xml",
        },
      });

      if (!response.ok) {
        throw new Error(
          `Google News menolak permintaan (HTTP ${response.status}).`
        );
      }

      const xml = await response.text();
      return parseNewsFeed(xml, keyword, limit);
    } catch (error) {
      lastError = error;
      logger.warn(
        `Google News percobaan ${attempt}/${attempts} gagal: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      // Percobaan terakhir — tak ada-gunanya menunggu lagi.
      if (attempt === attempts) break;
      // Jeda Exponential pendek sebelum mencoba lagi.
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gagal mengambil feed Google News.");
}

/**
 * Mengurai feed XML berita menjadi daftar topik.
 *
 * Parser ditulis manual (bukan cheerio) supaya tidak menambah dependensi
 * pada path ini, dan strukturnya sederhana: `<item>` berisi `<title>`,
 * `<link>`, `<pubDate>`, `<source>`, dan `<description>`.
 */
export function parseNewsFeed(
  xml: string,
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): TopicItem[] {
  const items: TopicItem[] = [];
  const itemBlocks = xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? [];

  for (const block of itemBlocks) {
    if (items.length >= limit) break;

    const title = pickTag(block, "title");
    const link = pickTag(block, "link");
    if (!title || !link) continue;

    const description = pickTag(block, "description");
    const pubDate = pickTag(block, "pubDate");
    const source = pickTag(block, "source");

    items.push({
      platform: SocialTopicSource.GOOGLE_NEWS,
      title: truncate(stripHtml(title), 200),
      url: link,
      description: description ? truncate(stripHtml(description), 400) : null,
      imageUrl: null,
      author: source ? truncate(stripHtml(source), 120) : null,
      publishedAt: pubDate ? parseDate(pubDate) : null,
      relevance: scoreRelevance(`${title} ${description ?? ""}`, keyword),
    });
  }

  return items;
}

/** Mengambil isi satu tag XML pertama yang ditemukan. */
function pickTag(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!match) return null;
  const value = match[1].trim();
  return value.length > 0 ? value : null;
}

/** Mengubah tanggal Various format (RFC822 / ISO) menjadi Date. */
function parseDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/* -------------------------------------------------------------------------
 * Sumber: halaman web umum
 * ---------------------------------------------------------------------- */

/**
 * Mengambil topik dari satu halaman web bebas.
 *
 * Dipakai untuk memantau halaman kompetitor atau blog sumber inspiration.
 */
export async function fetchWebTopics(
  url: string,
  keyword = "",
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const scraped = await scrapePublicPage(url, { collectPostLinks: false });

  if (!scraped.title && !scraped.description) {
    throw ApiError.badRequest(
      "Halaman tidak menghasilkan metadata yang bisa dibaca. Mungkin memerlukan login atau memblokir scraping."
    );
  }

  const text = truncate(stripHtml(scraped.text ?? ""), 6000);
  const title = truncate(stripHtml(scraped.title ?? ""), 200);

  // Pecah isi halaman menjadi beberapa paragraf agar menjadi beberapa topik.
  const paragraphs = text
    .split(/\n+|(?<=[.!?])\s{2,}/)
    .map((p) => truncate(p.trim(), 240))
    .filter((p) => p.length > 60)
    .slice(0, limit);

  if (paragraphs.length === 0) {
    return [
      {
        platform: SocialTopicSource.WEB,
        title: title || url,
        url,
        description: scraped.description ? truncate(scraped.description, 400) : null,
        imageUrl: scraped.imageUrl,
        author: null,
        publishedAt: null,
        relevance: scoreRelevance(`${title} ${scraped.description ?? ""}`, keyword),
      },
    ];
  }

  return paragraphs.map((paragraph, index) => ({
    platform: "WEB",
    title: truncate(paragraph, 160),
    url: `${url}#bagian-${index + 1}`,
    description: paragraph,
    imageUrl: scraped.imageUrl,
    author: null,
    publishedAt: null,
    relevance: scoreRelevance(paragraph, keyword),
  }));
}

/* -------------------------------------------------------------------------
 * Sumber: Facebook (halaman publik)
 * ---------------------------------------------------------------------- */

/**
 * Mengambil topik dari halaman publik Facebook.
 *
 *Fb berada di balik login wall — yang bisa diambil hanya metadata halaman
 * (judul, deskripsi, gambar). Modul ini tetap menyediakan jalur tersebut
 * supaya tidak ada sumber yang "hilang" dari UI, tapi hasilnya terbatas.
 */
export async function fetchFacebookTopics(
  url: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  // Parameter ini adalah URL lengkap (mis. "https://www.facebook.com/halaman"),
  // bukan nama halaman. Menempelkan URL ke URL akan menghasilkan alamat
  // tidak masuk akal seperti "facebook.com/https%3A%2F%2F...".
  const target = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://www.facebook.com/${url.trim()}`;

  const scraped = await scrapePublicPage(target, { collectPostLinks: false });

  if (!scraped.title) {
    throw ApiError.badRequest(
      "Facebook tidak dapat dibaca tanpa login. Gunakan akun yang sudah terhubung lewat menu Media Sosial, atau pilih sumber lain."
    );
  }

  // Nama halaman diambil dari segmen terakhir URL untuk kolom penulis.
  const pageName = target.replace(/\/+$/, "").split("/").pop() ?? target;

  const description = scraped.description ? truncate(stripHtml(scraped.description), 400) : null;
  return [
    {
      platform: SocialTopicSource.FACEBOOK,
      title: truncate(stripHtml(scraped.title), 200),
      url: target,
      description,
      imageUrl: scraped.imageUrl,
      author: pageName,
      publishedAt: null,
      relevance: scoreRelevance(`${scraped.title ?? ""} ${description ?? ""}`, url),
    },
  ].slice(0, limit);
}

/* -------------------------------------------------------------------------
 * Sumber: Facebook (Chromium + sesi opsional)
 * ---------------------------------------------------------------------- */

/**
 * Mengambil topik dari halaman hashtag Facebook lewat Chromium.
 *
 * Ini adalah jalur yang BISA mengembalikan post individual — semua jalur
 * lain (plain fetch, `/search/posts/`, GraphQL) diblokir Meta tanpa sesi.
 * Lihat `scripts/probe-topic-facebook.ts` untuk tabel hasil probe.
 *
 * Sesi login bersifat OPSIONAL. Tanpa sesi, jalur publik tetap jalan
 * (hasilnya sedikit) dan ditandai `degraded` — bukan ditandai error.
 *
 * Mengembalikan `null` kalau sumber tak bisa dijalankan sama sekali
 * (mis. Chromium gagal dimuat), supaya pemanggil bisa membedakannya
 * dari "sumber sepi".
 */
export async function fetchFacebookKeywordTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[] | null> {
  let browser: Browser;

  try {
    browser = await launchBrowser();
  } catch (error) {
    logger.warn(
      `Chromium tak bisa dijalankan untuk sumber Facebook: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return null;
  }

  try {
    // Sesi Meta opsional — kalau ada, hasil scraping jauh lebih lengkap.
    const session = await loadMetaSession("FACEBOOK");

    const posts = await scrapeFacebookHashtag({
      browser: browser as unknown as FakeBrowser,
      keyword,
      limit,
      cookie: session?.cookie ?? null,
      userAgent: session?.userAgent,
    });

    return posts.map((post) => ({
      platform: SocialTopicSource.FACEBOOK,
      title: post.title,
      url: post.url,
      description: post.body || null,
      imageUrl: null,
      author: post.author,
      publishedAt: post.publishedAt ? new Date(post.publishedAt) : null,
      relevance: scoreRelevance(`${post.title} ${post.body}`, keyword),
    }));
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/* -------------------------------------------------------------------------
 * Orkestrasi
 * ---------------------------------------------------------------------- */

/** Sumber yang bisa dipakai untuk pencarian kata kunci. */
export type KeywordSearchSource =
  | "INSTAGRAM"
  | "THREADS"
  | "GOOGLE_NEWS"
  | "FACEBOOK";

/**
 * Mencari topik pada beberapa sumber sekaligus.
 *
 * Kegagalan satu sumber tidak menggagalkan keseluruhan — hasilnya dikembalikan
 * bersama daftar sumber yang bermasalah supaya panel bisa menampilkannya
 * sebagai peringatan alih-alih diam-diam menghilangkan sumber.
 *
 * PENTING (2026-12-01) — sekarang dikembalikan juga `outcomes`: status
 * per sumber (OK / GAGAL_SUNYI / BUTUH_LOGIN / ERROR). Sebelumnya panel
 * hanya tahu "0 hasil", sehingga admin tak bisa membedakan sumber yang
 * error, yang butuh login, atau yang memang sepi.
 */
export async function searchTopics(options: {
  keyword: string;
  sources: KeywordSearchSource[];
  limit?: number;
}): Promise<{
  items: TopicItem[];
  errors: Array<{ source: string; message: string }>;
  outcomes: SourceOutcome[];
}> {
  const { keyword, sources } = options;
  const limit = options.limit ?? MAX_TOPICS_PER_SOURCE;

  const fetchers = buildTopicFetchers(
    {
      fetchInstagram: fetchInstagramTopics,
      fetchThreads: fetchThreadsTopics,
      fetchGoogleNews: fetchGoogleNewsTopics,
      // Facebook hanya tersedia lewat Chromium. Kalau Chromium gagal
      // dimuat, fetcher ini melempar error dan orkestrator menandainya
      // sebagai ERROR untuk sumber itu saja.
      fetchFacebook: async (kw, lim) => {
        const hasil = await fetchFacebookKeywordTopics(kw, lim);
        if (hasil === null) {
          throw new Error(
            "Chromium tak bisa dijalankan, sumber Facebook dilewati."
          );
        }
        return hasil;
      },
    },
    keyword,
    limit
  );

  const hasil = await jalankanPencarianSumber<TopicItem>({
    keyword,
    sources,
    fetchers,
  });

  const items = hasil.items;

  // Daftar error dipertahankan sebagai bentuk lama — dipakai panel yang
  // sudah menampilkan daftar peringatan sumber.
  const errors = hasil.outcomes
    .filter((o) => o.status === "ERROR" || o.status === "BUTUH_LOGIN")
    .map((o) => ({ source: o.source, message: o.message ?? "Sumber bermasalah." }));

  return { items, errors, outcomes: hasil.outcomes };
}

/**
 * Menyimpan topik ke database.
 *
 * Upsert berdasarkan `(platform, url)` — aman dijalankan berulang kali untuk
 * kata kunci yang sama tanpa menghasilkan duplikat.
 *
 * PENTING — satu topik bermasalah TIDAK boleh menggagalkan seluruh
 * penyimpanan. Caption dari media sosial penuh emoji dan karakter aneh;
 * kalau satu INSERT ditolak, seluruh permintaan akan berakhir dengan
 * "Internal server error" dan 40 topik lain ikut hilang. Jadi setiap item
 * disimpan dalam try/catch, dan item yang gagal dilaporkan lewat
 * `failed` — bukan dengan melempar error.
 */
export async function persistTopics(
  topics: TopicItem[],
  keyword: string | null
): Promise<{
  created: number;
  updated: number;
  /** URL topik yang gagal disimpan, beserta alasannya. */
  failed: Array<{ url: string; message: string }>;
}> {
  let created = 0;
  let updated = 0;
  const failed: Array<{ url: string; message: string }> = [];

  for (const topic of topics) {
    // Sanitasi SEMUA field teks: sumber data bisa mengirim karakter tak
    // valid (surrogate menggantung, null byte) yang ditolak PostgreSQL.
    const data = {
      title: sanitizeText(topic.title ?? ""),
      description: topic.description ? sanitizeText(topic.description) : null,
      imageUrl: topic.imageUrl ? sanitizeText(topic.imageUrl) : null,
      author: topic.author ? sanitizeText(topic.author) : null,
      keyword,
      relevance: topic.relevance,
      publishedAt: topic.publishedAt,
      raw: (topic.raw ?? undefined) as Prisma.InputJsonValue | undefined,
    };

    try {
      const existing = await prisma.socialTopic.findUnique({
        where: { platform_url: { platform: topic.platform, url: topic.url } },
        select: { id: true },
      });

      if (existing) {
        await prisma.socialTopic.update({ where: { id: existing.id }, data });
        updated += 1;
      } else {
        await prisma.socialTopic.create({
          data: { platform: topic.platform, url: topic.url, ...data },
        });
        created += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failed.push({ url: topic.url, message });
      logger.warn(
        `Gagal menyimpan topik ${topic.platform} ${topic.url}: ${message}`
      );
    }
  }

  return { created, updated, failed };
}

/**
 * Menghitung jumlah topik tersimpan per platform.
 *
 * PENTING — halaman admin menampilkan kartu "Topik per Platform". Kalau
 * angka itu dihitung dari daftar 50 baris pertama, hasilnya SALAH: kartu
 * Instagram/Threads bisa menampilkan 0 padahal ada puluhan topik tersimpan
 * (semua di luar 50 baris teratas). Karena itu hitungan dipisah ke sini
 * memakai agregasi database, bukan dari array hasil query.
 */
export async function countTopicsByPlatform(): Promise<
  Record<string, number>
> {
  const grouped = await prisma.socialTopic.groupBy({
    by: ["platform"],
    _count: { _all: true },
  });

  const result: Record<string, number> = {};
  for (const row of grouped) {
    result[row.platform] = row._count._all;
  }
  return result;
}

/** Daftar topik yang tersimpan, dengan filter. */
export async function listStoredTopics(options: {
  platform?: TopicSource;
  keyword?: string;
  search?: string;
  limit?: number;
}) {
  const topics = await prisma.socialTopic.findMany({
    where: {
      ...(options.platform ? { platform: options.platform } : {}),
      ...(options.keyword ? { keyword: options.keyword } : {}),
      ...(options.search
        ? {
            OR: [
              { title: { contains: options.search, mode: "insensitive" } },
              { description: { contains: options.search, mode: "insensitive" } },
              { author: { contains: options.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ relevance: "desc" }, { createdAt: "desc" }],
    // `limit=0` berarti "tanpa batas" — bukan "nol hasil". Prisma memakai
    // `take: 0` untuk tidak mengambil baris apa pun, jadi nilainya dihapus.
    ...(options.limit && options.limit > 0 ? { take: options.limit } : {}),
  });

  return topics;
}

/** Menghapus topik tersimpan. */
export async function deleteStoredTopic(id: string): Promise<void> {
  await prisma.socialTopic.delete({ where: { id } });
}

/* -------------------------------------------------------------------------
 * Browser (helper internal)
 * ---------------------------------------------------------------------- */

/** User agent desktop yang dipakai untuk scraping. */
const BROWSER_USER_AGENT = HTTP_USER_AGENT;

type Browser = {
  newPage: () => Promise<Page>;
  close: () => Promise<void>;
};

type Page = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  evaluate: (fn: string) => Promise<unknown>;
  scroll: (opts: { top: number }) => Promise<unknown>;
  /** Menutup tab. Wajib dipakai supaya tab dari tiap token tidak menumpuk. */
  close: () => Promise<void>;
};

/** Memuat `puppeteer` secara lazy. */
function loadPuppeteer(): { launch: (opts: Record<string, unknown>) => Promise<Browser> } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<Browser> };
}

/** Menjalankan Chromium headless. */
async function launchBrowser(): Promise<Browser> {
  const { launch } = loadPuppeteer();
  return launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}

/**
 * Menggulir halaman beberapa kali supaya konten yang dimuat lazy ikut
 * ter-render dan bisa dibaca lewat DOM.
 */
async function scrollPage(page: Page, rounds: number): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    try {
      await page.evaluate("globalThis.window.scrollBy(0, globalThis.window.innerHeight)");
    } catch {
      // Halaman sudah tertutup atau tidak bisa digulir — abaikan.
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}
