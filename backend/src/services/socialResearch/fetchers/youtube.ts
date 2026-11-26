/**
 * Fetcher channel YouTube lewat halaman channel publik.
 *
 * PENTING — dua hal yang sudah diverifikasi lewat probe:
 *
 * 1. `youtube.com/results` (pencarian) **dilarang** robots.txt. Yang dipakai
 *    hanya `youtube.com/@<handle>/videos`, yang diizinkan.
 * 2. Tanpa cookie `CONSENT=...`, `ytInitialData` tidak memuat daftar video
 *    (hasil parsing = 0). Dengan cookie itu, 30 video terbaca pada probe.
 *
 * Struktur video berada di `lockupViewModel` (bukan `videoRenderer` lagi).
 */

import { assertSafeUrl } from "@/utils/ssrf";
import { buildHeaders, HTTP_TIMEOUT_MS } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Cookieconsent yang dipakai YouTube untuk memuat daftar video. */
const YOUTUBE_CONSENT_COOKIE =
  "CONSENT=YES+cb.20210328-17-p0.en+FX+119; SOCS=CAI";

/** Satu video mentah hasil parse `ytInitialData`. */
interface YouTubeVideo {
  videoId: string;
  title: string;
  publishedHint: string | null;
}

/** Parse objek `ytInitialData` menjadi daftar video. */
export function parseYouTubeInitialData(raw: string): YouTubeVideo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const videos: YouTubeVideo[] = [];
  const seen = new Set<string>();

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;

    const record = node as Record<string, unknown>;

    const lockup = record.lockupViewModel as Record<string, unknown> | undefined;
    if (lockup && typeof lockup === "object") {
      const videoId = typeof lockup.contentId === "string" ? lockup.contentId : null;
      const metadata = lockup.metadata as Record<string, unknown> | undefined;
      const metadataViewModel = metadata?.lockupMetadataViewModel as
        | Record<string, unknown>
        | undefined;
      const titleContainer = metadataViewModel?.title as Record<string, unknown> | undefined;
      const title =
        typeof titleContainer?.content === "string" ? titleContainer.content : null;

      if (videoId && title && !seen.has(videoId)) {
        seen.add(videoId);
        videos.push({ videoId, title, publishedHint: null });
      }
    }

    Object.values(record).forEach(walk);
  };

  walk(parsed);
  return videos;
}

/** Mengambil daftar video terbaru dari channel YouTube. */
export async function fetchYouTubeChannel(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const handle = input.target.replace(/^@/, "").trim();
  const url = `https://www.youtube.com/@${encodeURIComponent(handle)}/videos`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "YouTube tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    await assertSafeUrl(url);

    const response = await fetch(url, {
      headers: buildHeaders({
        Cookie: YOUTUBE_CONSENT_COOKIE,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      redirect: "follow",
    });

    if (!response.ok) {
      return {
        items: [],
        status: "ERROR",
        message: `Halaman channel membalas status ${response.status}.`,
      };
    }

    const html = await response.text();
    const marker = "var ytInitialData = ";
    const start = html.indexOf(marker);

    if (start < 0) {
      return {
        items: [],
        status: "TIDAK_DITEMUKAN",
        message: `Channel @${handle} tidak ditemukan.`,
      };
    }

    const slice = html.slice(start + marker.length);
    const end = slice.indexOf(";</script>");
    const rawJson = end > 0 ? slice.slice(0, end) : slice;

    const videos = parseYouTubeInitialData(rawJson);
    if (videos.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Channel @${handle} tidak menampilkan video.`,
      };
    }

    const items: ResearchItem[] = videos.slice(0, input.limit).map((video) => ({
      url: `https://www.youtube.com/watch?v=${video.videoId}`,
      title: video.title,
      description: null,
      author: `@${handle}`,
      imageUrl: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
      publishedAt: null,
      relevance: scoreResearchRelevance(video.title, [input.keyword]),
      source: `@${handle}`,
      sourceKind: "YOUTUBE_CHANNEL",
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil channel YouTube",
    };
  }
}
