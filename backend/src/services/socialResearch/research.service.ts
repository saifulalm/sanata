/**
 * Orkestrasi riset topik konstruksi.
 *
 * Menggabungkan beberapa sumber, mengekstensikan keyword, membuang hasil
 * tak relevan, dan **selalu** mengembalikan status tiap sumber — supaya
 * sumber yang mati terlihat jelas, bukan hilang diam-diam.
 */

import { logger } from "@/lib/logger";
import { getFetcher } from "@/services/socialResearch/fetchers";
import {
  expandKeywords,
  hasSpecificKeywordPhrase,
  isConstructionRelevant,
  scoreResearchRelevance,
} from "@/services/socialResearch/keywords";
import { listResearchSources } from "@/services/socialResearch/source.service";
import type {
  FetchInput,
  ResearchInput,
  ResearchItem,
  ResearchResult,
  ResearchSourceKind,
  ResearchSourceOutcome,
} from "@/services/socialResearch/types";

/** Sumber bawaan yang selalu tersedia tanpa konfigurasi. */
export interface ResearchSourceDescriptor {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isBuiltin: true;
}

/** Sumber bawaan — sudah diverifikasi hidup saat probe. */
export const BUILTIN_SOURCES: ResearchSourceDescriptor[] = [
  { kind: "BING_NEWS", name: "Bing News", identifier: "bing", isBuiltin: true },
  {
    kind: "MASTODON_TAG",
    name: "Mastodon #bangunrumah",
    identifier: "bangunrumah",
    isBuiltin: true,
  },
];

/** Batas item akhir bila pemanggil tidak menentukan. */
const DEFAULT_FINAL_LIMIT = 30;

/** Batas item per sumber bila pemanggil tidak menentukan. */
const DEFAULT_PER_SOURCE_LIMIT = 15;

/** Satu sumber yang akan dicoba dalam satu putaran riset. */
interface Target {
  label: string;
  kind: ResearchSourceKind;
  identifier: string;
}

/** Menggabungkan sumber bawaan + sumber terkonfigurasi. */
async function resolveTargets(sourceIds?: string[]): Promise<Target[]> {
  const configured = await listResearchSources();

  const enabled = configured.filter((source) => source.isEnabled);
  const selected =
    sourceIds && sourceIds.length > 0
      ? enabled.filter((source) => sourceIds.includes(source.id))
      : enabled;

  const targets: Target[] = [
    ...BUILTIN_SOURCES.map((source) => ({
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
    })),
    ...selected.map((source) => ({
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
    })),
  ];

  return targets;
}

/** Menghapus item duplikat berdasarkan URL, mempertahankan skor tertinggi. */
function dedupeByUrl(items: ResearchItem[]): ResearchItem[] {
  const best = new Map<string, ResearchItem>();

  for (const item of items) {
    const current = best.get(item.url);
    if (!current || item.relevance > current.relevance) {
      best.set(item.url, item);
    }
  }

  return Array.from(best.values());
}

/** Menjalankan riset lintas sumber. */
export async function runResearch(input: ResearchInput): Promise<ResearchResult> {
  const keyword = input.keyword.trim();
  const keywordsUsed = input.expand === false ? [keyword] : expandKeywords(keyword);
  const limitPerSource = input.limitPerSource ?? DEFAULT_PER_SOURCE_LIMIT;
  const finalLimit = input.limit ?? DEFAULT_FINAL_LIMIT;

  const targets = await resolveTargets(input.sourceIds);
  const outcomes: ResearchSourceOutcome[] = [];
  const errors: Array<{ source: string; message: string }> = [];
  const collected: ResearchItem[] = [];

  await Promise.all(
    targets.map(async (target) => {
      const fetcher = getFetcher(target.kind);

      const results = await Promise.allSettled(
        keywordsUsed.map((derivedKeyword) => {
          const fetchInput: FetchInput = {
            target: target.identifier,
            keyword: derivedKeyword,
            limit: limitPerSource,
          };
          return fetcher(fetchInput);
        })
      );

      const items: ResearchItem[] = [];
      let status: ResearchSourceOutcome["status"] = "OK";
      let message: string | undefined;

      // Agregasi status per sumber.
      //
      // Status TIDAK boleh diambil dari satu variasi keyword saja: satu
      // variasi yang kosong atau gagal tak boleh membuat sumber yang
      // berhasil di variasi lain ikut berlabel "Kosong"/"Gagal".
      let sawFulfilled = false;
      let sawItems = false;
      let blockedStatus: ResearchSourceOutcome["status"] | undefined;
      let blockedMessage: string | undefined;

      for (const result of results) {
        if (result.status === "fulfilled") {
          sawFulfilled = true;
          if (result.value.items.length > 0) sawItems = true;
          items.push(...result.value.items);

          // Status non-OK dari variasi non-OK hanya dipakai sebagai cadangan
          // — tidak menurunkan status bila variasi lain sudah berhasil.
          if (result.value.status !== "OK" && !blockedStatus) {
            blockedStatus = result.value.status;
            blockedMessage = result.value.message;
          }
        } else {
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason);
          if (!message) message = reason;
        }
      }

      if (!sawFulfilled) {
        // Semua variasi gagal (rejected).
        status = "ERROR";
        message = message ?? "Semua percobaan gagal.";
      } else if (!sawItems) {
        // Semua variasi sukses tapi tak ada item.
        status = blockedStatus ?? "GAGAL_SUNYI";
        message = blockedMessage ?? "Tidak ada hasil yang relevan dengan konstruksi.";
      } else {
        // Ada variasi yang menghasilkan item — sumber sehat.
        status = "OK";
      }

      const unique = dedupeByUrl(items);

      // Skor akhir dihitung ulang terhadap seluruh keyword turunan supaya
      // item yang cocok frasa panjang dianggap lebih relevan.
      const scored = unique.map((item) => ({
        ...item,
        relevance: scoreResearchRelevance(
          `${item.title} ${item.description ?? ""}`,
          keywordsUsed
        ),
      }));

      const relevant = scored.filter((item) => {
        const text = `${item.title} ${item.description ?? ""}`;
        // Syarat: teks harus menyiratkan konteks konstruksi.
        if (isConstructionRelevant(text)) return true;
        // Frasa keyword yang benar-benar spesifik TETAP boleh lolos —
        // admin boleh mencari hal yang tak tercakup kamus istilah.
        return hasSpecificKeywordPhrase(text, keywordsUsed);
      });

      if (relevant.length === 0 && status === "OK") {
        status = "GAGAL_SUNYI";
        message = message ?? "Tidak ada hasil yang relevan dengan konstruksi.";
      }

      outcomes.push({
        label: target.label,
        kind: target.kind,
        status,
        itemCount: relevant.length,
        message,
      });

      if (status !== "OK") {
        errors.push({
          source: target.label,
          message: message ?? `Status ${status}`,
        });
      }

      collected.push(...relevant);
    })
  );

  const deduped = dedupeByUrl(collected).sort((a, b) => {
    if (b.relevance !== a.relevance) return b.relevance - a.relevance;
    const aTime = a.publishedAt?.getTime() ?? 0;
    const bTime = b.publishedAt?.getTime() ?? 0;
    return bTime - aTime;
  });

  logger.info(
    `[social-research] "${keyword}": ${deduped.length} item dari ${outcomes.length} sumber`
  );

  return {
    items: deduped.slice(0, finalLimit),
    sources: outcomes.sort((a, b) => b.itemCount - a.itemCount),
    keywordsUsed,
    errors,
  };
}
