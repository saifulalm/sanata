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
    label: "Facebook (halaman publik)",
    description:
      "Hanya metadata halaman publik. Timeline & pencarian berada di balik login wall.",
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

/** Membatasi panjang teks agar tidak membanjiri database. */
function truncate(value: string, max = 500): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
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
 */
export async function fetchInstagramTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const tag = keyword.trim().replace(/^#/, "");
  const url = `https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}`;

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });

    // Beri waktu React memuat, lalu scroll agar lebih banyak post masuk DOM.
    await new Promise((resolve) => setTimeout(resolve, 3500));
    await scrollPage(page, 3);

    const pageUrl = JSON.stringify(url);
    const rows = (await page.evaluate(
      `(() => {
        var doc = globalThis.document;
        var anchors = Array.prototype.slice.call(doc.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'));
        var out = [];
        var seen = {};
        for (var i = 0; i < anchors.length; i++) {
          var a = anchors[i];
          var href = a.getAttribute('href');
          if (!href) continue;
          var full = href.indexOf('http') === 0 ? href : (${pageUrl} + href);
          if (seen[full]) continue;
          seen[full] = true;
          var img = a.querySelector('img');
          var caption = img ? (img.getAttribute('alt') || '') : '';
          out.push({ url: full, caption: caption, imageUrl: img ? img.getAttribute('src') : null });
        }
        return out;
      })()`,
    )) as Array<{ url: string; caption: string; imageUrl: string | null }>;

    return rows.slice(0, limit).map((row) => {
      const caption = truncate(stripHtml(row.caption || ""), 400);
      // Regex di dalam literal TypeScript: `\\s` berarti "backslash harfiah
      // diikuti huruf s", bukan whitespace. Akibatnya judul Instagram tidak
      // pernah terpotong pada batas kalimat. `\s` yang benar.
      const title = caption
        ? caption.split(/(?<=[.!?])\s/)[0].slice(0, 160)
        : `Post #${tag}`;
      return {
        platform: SocialTopicSource.INSTAGRAM,
        title,
        url: row.url,
        description: caption || null,
        imageUrl: row.imageUrl,
        author: null,
        publishedAt: null,
        relevance: scoreRelevance(`${title} ${caption}`, keyword),
      };
    });
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Mengambil topik dari halaman tag Threads.
 *
 * Threads memuat post lewat GraphQL internal dan DOM-nya lebih statis
 * dibanding Instagram, sehingga tanpa scroll pun sudah berisi tautan post.
 */
export async function fetchThreadsTopics(
  keyword: string,
  limit = MAX_TOPICS_PER_SOURCE
): Promise<TopicItem[]> {
  const tag = keyword.trim().replace(/^#/, "");
  const url = `https://www.threads.net/tag/${encodeURIComponent(tag)}`;

  const scraped = await scrapePublicPage(url, { collectPostLinks: true });
  const links = scraped.postLinks.slice(0, limit);

  // Tanpa daftar tautan, fallback ke judul halaman agar tetap ada isinya.
  if (links.length === 0) {
    return scraped.title
      ? [
          {
            platform: SocialTopicSource.THREADS,
            title: truncate(scraped.title, 160),
            url,
            description: scraped.description ? truncate(scraped.description, 400) : null,
            imageUrl: scraped.imageUrl,
            author: null,
            publishedAt: null,
            relevance: scoreRelevance(`${scraped.title ?? ""} ${scraped.description ?? ""}`, keyword),
          },
        ]
      : [];
  }

  const text = scraped.text ?? "";
  return links.map((link) => {
    // Ambil potongan teks sekitar tautan sebagai judul — DOM Threads tidak
    // menyediakan judul post eksplisit.
    const snippet = truncate(stripHtml(text).slice(0, 200), 200);
    return {
      platform: "THREADS",
      title: snippet || `Topik #${tag}`,
      url: link,
      description: scraped.description ? truncate(scraped.description, 400) : null,
      imageUrl: scraped.imageUrl,
      author: null,
      publishedAt: null,
      relevance: scoreRelevance(`${snippet} ${scraped.description ?? ""}`, keyword),
    };
  });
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": HTTP_USER_AGENT,
        Accept: "application/rss+xml, application/xml, text/xml, application/atom+xml",
      },
    });

    if (!response.ok) {
      throw new Error(`Google News menolak permintaan (HTTP ${response.status}).`);
    }

    const xml = await response.text();
    return parseNewsFeed(xml, keyword, limit);
  } finally {
    clearTimeout(timer);
  }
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
 * Orkestrasi
 * ---------------------------------------------------------------------- */

/** Sumber yang bisa dipakai untuk pencarian kata kunci. */
export type KeywordSearchSource = "INSTAGRAM" | "THREADS" | "GOOGLE_NEWS";

/**
 * Mencari topik pada beberapa sumber sekaligus.
 *
 * Kegagalan satu sumber tidak menggagalkan keseluruhan — hasilnya dikembalikan
 * bersama daftar sumber yang bermasalah supaya panel bisa menampilkannya
 * sebagai peringatan alih-alih diam-diam menghilangkan sumber.
 */
export async function searchTopics(options: {
  keyword: string;
  sources: KeywordSearchSource[];
  limit?: number;
}): Promise<{ items: TopicItem[]; errors: Array<{ source: string; message: string }> }> {
  const { keyword, sources } = options;
  const limit = options.limit ?? MAX_TOPICS_PER_SOURCE;

  const results = await Promise.allSettled(
    sources.map(async (source) => {
      switch (source) {
        case "INSTAGRAM":
          return fetchInstagramTopics(keyword, limit);
        case "THREADS":
          return fetchThreadsTopics(keyword, limit);
        case "GOOGLE_NEWS":
          return fetchGoogleNewsTopics(keyword, limit);
        default:
          return [];
      }
    })
  );

  const items: TopicItem[] = [];
  const errors: Array<{ source: string; message: string }> = [];

  results.forEach((result, index) => {
    const source = sources[index];
    if (result.status === "fulfilled") {
      items.push(...result.value);
    } else {
      const message =
        result.reason instanceof Error ? result.reason.message : String(result.reason);
      errors.push({ source, message });
      logger.warn(`Pencarian topik ${source} gagal: ${message}`);
    }
  });

  // Urutkan dari yang paling relevan.
  items.sort((a, b) => b.relevance - a.relevance);

  return { items, errors };
}

/**
 * Menyimpan topik ke database.
 *
 * Upsert berdasarkan `(platform, url)` — aman dijalankan berulang kali untuk
 * kata kunci yang sama tanpa menghasilkan duplikat.
 */
export async function persistTopics(
  topics: TopicItem[],
  keyword: string | null
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const topic of topics) {
    const data = {
      title: topic.title,
      description: topic.description,
      imageUrl: topic.imageUrl,
      author: topic.author,
      keyword,
      relevance: topic.relevance,
      publishedAt: topic.publishedAt,
      raw: (topic.raw ?? undefined) as Prisma.InputJsonValue | undefined,
    };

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
  }

  return { created, updated };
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
