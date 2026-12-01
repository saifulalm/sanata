/**
 * Jaring pengaman dari sumber open yang sudah terverifikasi hidup.
 *
 * Modul Riset Topik sudah punya 5 jenis sumber yang **lolos probe**
 * (`scripts/verify-research-sources.ts`). Modul ini tidak menulis
 * scraper baru — ia menjembatani hasil fetcher yang ada ke kontrak
 * `ProjectSourceOutcome`.
 *
 * CATATAN: sumber open menghasilkan ARTIKEL/BERITA, bukan orang. Item-nya
 * hanya jadi signal bila teksnya memenuhi `isProjectSignal` — yang
 * umumnya tidak terjadi untuk berita umum. Ini benar: sumber open
 * berfungsi sebagai jaring pengaman, bukan sumber lead utama.
 *
 * Gate `isProjectSignal` SENGAJA tak dipanggil di sini — ia WAJIB ada
 * di consumer persistensi (Task 6), sama seperti `discoverThreads` dan
 * `discoverInstagram`.
 */

import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  ResearchSourceKind,
  ResearchSourceStatus,
} from "@/services/socialResearch/types";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import type {
  ProjectSourceOutcome,
  ProjectSourceStatus,
  RawDiscoveryItem,
} from "@/services/projectMonitor/types";

/** Sumber open yang dipakai. */
export const OPEN_SOURCE_KINDS: ResearchSourceKind[] = [
  "BING_NEWS",
  "MASTODON_TAG",
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
];

/** Target bawaan per jenis sumber. */
const DEFAULT_TARGETS: Record<ResearchSourceKind, string> = {
  BING_NEWS: "bing",
  MASTODON_TAG: "bangunrumah",
  TELEGRAM_CHANNEL: "@sudutsipil",
  YOUTUBE_CHANNEL: "@didiksubi",
  RSS_FEED: "https://www.bangunrumah.com/feed/",
};

/** Pemetaan status riset ke status projectMonitor. */
export function mapResearchStatus(status: ResearchSourceStatus): ProjectSourceStatus {
  switch (status) {
    case "OK":
      return "OK";
    case "DIBLOKIR_ROBOTS":
      return "TIDAK_DIIZINKAN";
    case "TIDAK_DITEMUKAN":
      return "TIDAK_TERSEDIA";
    case "TIDAK_RELEVAN":
    case "GAGAL_SUNYI":
      return "GAGAL_SUNYI";
    default:
      return "ERROR";
  }
}

/**
 * Menentukan identitas "penulis" untuk sebuah item sumber open.
 *
 * Item berita sering tak punya penulis yang bisa jadi handle (mis. nama
 * media "kompas" mengandung spasi, atau `author` null). Identitas
 * dipakai hanya sebagai kunci dedup — bukan sebagai kontak.
 *
 * Fallback: host URL item (mis. "bangunrumah.com"). Host selalu punya
 * bentuk valid & stabil, sehingga item tak pernah hilang hanya karena
 * kolom penulis kosong.
 */
function resolveItemUsername(author: string | null, url: string | null): string | null {
  const dariHandle = normalizeHandle(author);
  if (dariHandle) return dariHandle;

  if (!url) return null;

  try {
    const parsed = new URL(url);
    const host = normalizeHandle(parsed.hostname.replace(/^www\./, ""));
    return host;
  } catch {
    return null;
  }
}

/**
 * Menjalankan seluruh sumber open dan menjembatani hasilnya.
 *
 * Kegagalan satu sumber **tidak** menggagalkan yang lain — tiap sumber
 * punya outcome sendiri.
 */
export async function discoverOpenSources(input: {
  keyword: string;
  limit: number;
}): Promise<{ items: RawDiscoveryItem[]; outcomes: ProjectSourceOutcome[] }> {
  const items: RawDiscoveryItem[] = [];
  const outcomes: ProjectSourceOutcome[] = [];

  for (const kind of OPEN_SOURCE_KINDS) {
    const fetcher = getFetcher(kind);
    const target = DEFAULT_TARGETS[kind];

    try {
      const result = await fetcher({
        target,
        keyword: input.keyword,
        limit: input.limit,
      });

      const status = mapResearchStatus(result.status);
      outcomes.push(
        status === "OK"
          ? {
              label: `${kind} ${target}`,
              platform: kind,
              status,
              itemCount: result.items.length,
            }
          : {
              label: `${kind} ${target}`,
              platform: kind,
              status,
              itemCount: result.items.length,
              message:
                result.message ?? `Status sumber: ${result.status}`,
            }
      );

      for (const item of result.items) {
        // Penulis berita/feed bisa jadi orang, tapi tidak selalu.
        const username = resolveItemUsername(item.author, item.url);
        if (!username) continue;

        items.push({
          platform: kind,
          username,
          displayName: item.author,
          profileUrl: null,
          evidenceText: `${item.title ?? ""} ${item.description ?? ""}`.trim(),
          evidenceChannel: "ARTICLE",
          evidenceUrl: item.url,
          publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
        });
      }
    } catch (error) {
      outcomes.push({
        label: `${kind} ${target}`,
        platform: kind,
        status: "ERROR",
        itemCount: 0,
        message: error instanceof Error ? error.message : "Gagal menjalankan sumber ini.",
      });
    }
  }

  return { items, outcomes };
}
