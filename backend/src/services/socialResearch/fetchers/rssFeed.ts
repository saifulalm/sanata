/**
 * Fetcher feed RSS/Atom generik.
 *
 * Dipakai untuk situs konstruksi Indonesia yang menyediakan feed —
 * `bangunrumah.com/feed`, `griyaonline.com/sitemap.rss`, `99.co/blog/feed`.
 */

import Parser from "rss-parser";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Instance parser RSS — dibuat sekali karena stateless. */
const parser = new Parser({
  timeout: 20_000,
  headers: { "User-Agent": "SanataResearchBot/1.0" },
});

/** Mengambil item dari sebuah feed RSS/Atom. */
export async function fetchRssFeed(input: FetchInput): Promise<ResearchFetcherResult> {
  const url = input.target.trim();

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Feed ini tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const feed = await parser.parseURL(url);
    const entries = feed.items ?? [];

    if (entries.length === 0) {
      return { items: [], status: "GAGAL_SUNYI", message: "Feed tidak berisi item." };
    }

    const items: ResearchItem[] = entries.slice(0, input.limit).map((entry) => {
      const title = (entry.title ?? "").trim();
      const description = (entry.contentSnippet ?? entry.content ?? "").trim();
      const publishedAt = entry.isoDate ? new Date(entry.isoDate) : null;

      return {
        url: entry.link ?? url,
        title,
        description: description || null,
        author: entry.creator ?? entry.author ?? null,
        imageUrl:
          entry.enclosure?.type?.startsWith("image/")
            ? entry.enclosure.url
            : null,
        publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
        relevance: scoreResearchRelevance(`${title} ${description}`, [input.keyword]),
        source: feed.title ?? url,
      };
    });

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil feed",
    };
  }
}
