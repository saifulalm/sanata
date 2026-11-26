/**
 * Registrasi fetcher per jenis sumber.
 *
 * Satu tempat ini yang memetakan `ResearchSourceKind` ke implementasinya,
 * sehingga orkestrator tak perlu tahu detail tiap sumber.
 */

import { fetchBingNews } from "@/services/socialResearch/fetchers/bingNews";
import { fetchMastodonTag } from "@/services/socialResearch/fetchers/mastodon";
import { fetchRssFeed } from "@/services/socialResearch/fetchers/rssFeed";
import { fetchTelegramChannel } from "@/services/socialResearch/fetchers/telegram";
import { fetchYouTubeChannel } from "@/services/socialResearch/fetchers/youtube";
import type { FetchInput, ResearchFetcherResult, ResearchSourceKind } from "@/services/socialResearch/types";

/** Fetcher per jenis sumber. */
export const FETCHERS: Record<
  ResearchSourceKind,
  (input: FetchInput) => Promise<ResearchFetcherResult>
> = {
  BING_NEWS: fetchBingNews,
  TELEGRAM_CHANNEL: fetchTelegramChannel,
  YOUTUBE_CHANNEL: fetchYouTubeChannel,
  MASTODON_TAG: fetchMastodonTag,
  RSS_FEED: fetchRssFeed,
};

/** Mengambil fetcher untuk sebuah jenis sumber. */
export function getFetcher(
  kind: ResearchSourceKind
): (input: FetchInput) => Promise<ResearchFetcherResult> {
  return FETCHERS[kind];
}
