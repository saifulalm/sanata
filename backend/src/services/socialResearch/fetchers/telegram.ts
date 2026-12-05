/**
 * Fetcher channel Telegram lewat pratinjau web publik.
 *
 * `t.me/s/<channel>` adalah pratinjau publik — tidak butuh login dan tidak
 * butuh API key Telegram.
 *
 * Dua kondisi yang harus dibedakan:
 * - halaman memuat `tgme_widget_message_text` → channel ada dan punya pesan;
 * - halaman memuat "Telegram: Contact @" → channel tidak ada (atau privat)
 *   → status `TIDAK_DITEMUKAN`, bukan `GAGAL_SUNYI`.
 */

import * as cheerio from "cheerio";
import { fetchText } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import { bersihkanDanPotong } from "@/services/socialResearch/text";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Satu pesan mentah hasil parse halaman Telegram. */
interface TelegramItem {
  text: string;
  url: string;
  publishedAt: Date | null;
}

/** Parse HTML pratinjau channel Telegram. */
export function parseTelegramHtml(html: string, channel: string): TelegramItem[] {
  const $ = cheerio.load(html);
  const items: TelegramItem[] = [];

  $("div.tgme_widget_message").each((_index, element) => {
    const node = $(element);
    const text = node.find("div.tgme_widget_message_text").first().text().trim();
    if (!text) return;

    const postId = node.attr("data-post") ?? "";
    const messageId = postId.split("/")[1] ?? "";
    const datetime = node.find("time").first().attr("datetime");

    items.push({
      text,
      url: messageId ? `https://t.me/${channel}/${messageId}` : `https://t.me/${channel}`,
      publishedAt: datetime ? new Date(datetime) : null,
    });
  });

  return items;
}

/** Mengambil pesan dari channel Telegram publik. */
export async function fetchTelegramChannel(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const channel = input.target.replace(/^@/, "").trim();
  const url = `https://t.me/s/${encodeURIComponent(channel)}`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Telegram tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const html = await fetchText(url);

    if (html.includes("Telegram: Contact @")) {
      return {
        items: [],
        status: "TIDAK_DITEMUKAN",
        message: `Channel @${channel} tidak ditemukan atau privat.`,
      };
    }

    const rawItems = parseTelegramHtml(html, channel);
    if (rawItems.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Channel @${channel} tidak menampilkan pesan.`,
      };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      // `bersihkanDanPotong` — bukan `slice()`. Teks Telegram penuh emoji,
      // dan `slice` per code unit bisa memotong pasangan surrogate →
      // PostgreSQL menolak dengan "unexpected end of hex escape".
      title: bersihkanDanPotong(raw.text, 200) ?? "",
      description: bersihkanDanPotong(raw.text, 500),
      author: `@${channel}`,
      imageUrl: null,
      publishedAt: raw.publishedAt && !Number.isNaN(raw.publishedAt.getTime()) ? raw.publishedAt : null,
      relevance: scoreResearchRelevance(raw.text, [input.keyword]),
      source: `@${channel}`,
      sourceKind: "TELEGRAM_CHANNEL",
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil channel Telegram",
    };
  }
}
