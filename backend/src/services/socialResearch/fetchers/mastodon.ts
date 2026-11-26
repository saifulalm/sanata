/**
 * Fetcher tag Mastodon lewat API timeline publik.
 *
 * `mastodon.social/api/v1/timelines/tag/<tag>` adalah endpoint publik yang
 * diizinkan robots.txt dan tidak butuh token.
 */

import { fetchJson } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Bentuk data status Mastodon yang dipakai modul ini. */
interface MastodonStatus {
  url?: string;
  content?: string;
  created_at?: string;
  account?: { acct?: string; display_name?: string; avatar?: string };
}

/** Satu status mentah hasil parse JSON Mastodon. */
interface MastodonItem {
  url: string;
  text: string;
  publishedAt: Date | null;
  author: string | null;
  imageUrl: string | null;
}

/** Mengubah HTML (yang dipakai `content` Mastodon) menjadi teks polos. */
function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse array status Mastodon menjadi item mentah. */
export function parseMastodonJson(payload: MastodonStatus[]): MastodonItem[] {
  if (!Array.isArray(payload)) return [];

  return payload
    .map((status) => {
      const url = typeof status.url === "string" ? status.url : null;
      const text = stripHtml(status.content ?? "");
      if (!url || !text) return null;

      const created = status.created_at ? new Date(status.created_at) : null;

      return {
        url,
        text,
        publishedAt: created && !Number.isNaN(created.getTime()) ? created : null,
        author: status.account?.acct ?? null,
        imageUrl: status.account?.avatar ?? null,
      } satisfies MastodonItem;
    })
    .filter((item): item is MastodonItem => item !== null);
}

/** Mengambil status dari tag Mastodon. */
export async function fetchMastodonTag(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const tag = input.target.replace(/^#/, "").trim();
  const url = `https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(
    tag
  )}?limit=${Math.min(Math.max(input.limit, 1), 40)}`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Mastodon tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const payload = await fetchJson<MastodonStatus[]>(url);
    const rawItems = parseMastodonJson(payload);

    if (rawItems.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Tag #${tag} tidak memiliki status.`,
      };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      title: raw.text.slice(0, 200),
      description: raw.text.slice(0, 500),
      author: raw.author,
      imageUrl: raw.imageUrl,
      publishedAt: raw.publishedAt,
      relevance: scoreResearchRelevance(raw.text, [input.keyword]),
      source: `#${tag}`,
      sourceKind: "MASTODON_TAG",
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil tag Mastodon",
    };
  }
}
