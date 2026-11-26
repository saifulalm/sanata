/**
 * Verifikasi sumber riset topik konstruksi.
 *
 * Menjalankan fetcher sungguhan ke tiap sumber lalu mencetak statusnya.
 * Tujuannya: membuktikan tiap sumber benar-benar hidup — bukan asumsi.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/verify-research-sources.ts
 *
 * Keluar dengan kode 1 bila ada sumber yang GAGAL/TIDAK DITEMUKAN, supaya
 * bisa dipakai sebagai gerbang di pipeline.
 */

import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  FetchInput,
  ResearchSourceKind,
  ResearchSourceStatus,
} from "@/services/socialResearch/types";

/** Sumber yang selalu diperiksa skrip ini. */
const CHECKS: Array<{ kind: ResearchSourceKind; label: string; target: string }> = [
  { kind: "BING_NEWS", label: "Bing News", target: "bing" },
  { kind: "MASTODON_TAG", label: "Mastodon #bangunrumah", target: "bangunrumah" },
  { kind: "TELEGRAM_CHANNEL", label: "Telegram @sudutsipil", target: "@sudutsipil" },
  { kind: "YOUTUBE_CHANNEL", label: "YouTube @didiksubi", target: "@didiksubi" },
  {
    kind: "RSS_FEED",
    label: "RSS bangunrumah.com",
    target: "https://www.bangunrumah.com/feed/",
  },
  {
    kind: "RSS_FEED",
    label: "RSS griyaonline.com",
    target: "https://griyaonline.com/sitemap.rss",
  },
];

/** Status yang dianggap gagal (tidak boleh muncul pada sumber bawaan). */
const FAILING_STATUSES: ResearchSourceStatus[] = [
  "GAGAL_SUNYI",
  "TIDAK_DITEMUKAN",
  "ERROR",
];

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const results: Array<{
    label: string;
    status: ResearchSourceStatus;
    itemCount: number;
    message?: string;
  }> = [];

  for (const check of CHECKS) {
    const fetcher = getFetcher(check.kind);
    const input: FetchInput = {
      target: check.target,
      keyword,
      limit: 5,
    };

    const outcome = await fetcher(input);
    results.push({
      label: check.label,
      status: outcome.status,
      itemCount: outcome.items.length,
      message: outcome.message,
    });
  }

  console.log(`\nVerifikasi sumber riset — kata kunci: "${keyword}"\n`);
  for (const result of results) {
    const flag = result.status === "OK" ? "OK  " : "GAGAL";
    console.log(
      `[${flag}] ${result.label.padEnd(28)} status=${result.status.padEnd(16)} item=${result.itemCount}` +
        (result.message ? ` — ${result.message}` : "")
    );
  }

  const failed = results.filter((r) => FAILING_STATUSES.includes(r.status));
  console.log(
    `\n${results.length - failed.length}/${results.length} sumber berjalan normal.` +
      (failed.length > 0 ? ` Sumber bermasalah: ${failed.map((f) => f.label).join(", ")}` : "")
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Verifikasi gagal dijalankan:", error);
  process.exit(1);
});
