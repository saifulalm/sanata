/**
 * Fetcher Bing News RSS.
 *
 * Dipakai sebagai sumber berita resmi yang diizinkan robots.txt
 * (`bing.com/news` tidak ada di daftar Disallow untuk `User-agent: *`).
 *
 * Catatan penting: `<link>` di feed Bing bukan URL artikel, melainkan
 * redirect `bing.com/news/apiclick.aspx?...&url=<url asli ter-encode>`.
 * Tanpa itu, semua item akan ber-URL redirect Bing yang sama.
 */

import * as cheerio from "cheerio";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Satu item mentah hasil parse feed Bing. */
interface BingNewsItem {
  title: string;
  url: string;
  description: string;
  publishedAt: Date | null;
  author: string | null;
  imageUrl: string | null;
}

/** Membuka URL asli dari redirect `apiclick.aspx`. */
function unwrapBingRedirect(link: string): string {
  try {
    const url = new URL(link);
    const original = url.searchParams.get("url");
    if (original) return original;
    return link;
  } catch {
    return link;
  }
}

/** Parse XML feed Bing News menjadi item mentah. */
export function parseBingNewsXml(xml: string): BingNewsItem[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const items: BingNewsItem[] = [];

  $("item").each((_index, element) => {
    const node = $(element);
    const title = node.find("title").first().text().trim();
    if (!title) return;

    const link = node.find("link").first().text().trim();
    const description = node.find("description").first().text().trim();
    const pubDateRaw = node.find("pubDate").first().text().trim();
    const source = node.find("News\\:Source").first().text().trim() || null;
    const image = node.find("News\\:Image").first().text().trim() || null;

    const publishedAt = pubDateRaw ? new Date(pubDateRaw) : null;

    items.push({
      title,
      url: unwrapBingRedirect(link),
      description,
      publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
      author: source,
      imageUrl: image,
    });
  });

  return items;
}

/** Membangun URL feed Bing News untuk sebuah kata kunci. */
export function buildBingNewsUrl(keyword: string): string {
  return `https://www.bing.com/news/search?q=${encodeURIComponent(
    keyword
  )}&format=RSS&setlang=id&cc=id`;
}

/** Mengambil berita dari Bing News RSS. */
export async function fetchBingNews(input: FetchInput): Promise<ResearchFetcherResult> {
  const url = buildBingNewsUrl(input.keyword);

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Bing News tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const xml = await fetchText(url);
    const rawItems = parseBingNewsXml(xml);

    if (rawItems.length === 0) {
      return { items: [], status: "GAGAL_SUNYI", message: "Feed Bing News tidak berisi item." };
    }

    // Ambil lebih banyak dari feed, lalu biarkan orkestrator yang memotong
    // setelah filter relevansi. Kalau dipotong di sini, 10 item pertama
    // yang tak relevan membuat sumber terlihat "Kosong" padahal item
    // berikutnya relevan.
    const oversample = Math.min(input.limit * 3, 60);

    const items: ResearchItem[] = rawItems.slice(0, oversample).map((raw) => ({
      url: raw.url,
      title: raw.title,
      description: raw.description || null,
      author: raw.author,
      imageUrl: raw.imageUrl,
      publishedAt: raw.publishedAt,
      relevance: scoreResearchRelevance(`${raw.title} ${raw.description}`, [input.keyword]),
      source: "Bing News",
      sourceKind: "BING_NEWS",
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil Bing News",
    };
  }
}
