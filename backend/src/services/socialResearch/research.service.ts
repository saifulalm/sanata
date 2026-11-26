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
import { canonicalizeUrl } from "@/services/socialResearch/url";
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

/**
 * Batas waktu total pencarian (ms).
 *
 * Dipakai supaya permintaan tak pernah melewati batas timeout sisi browser.
 * Sumber yang belum selesai saat deadline tiba berstatus ERROR — bukan
 * menggagalkan seluruh pencarian.
 */
const DEFAULT_DEADLINE_MS = 45_000;

/** Satu sumber yang akan dicoba dalam satu putaran riset. */
interface Target {
  label: string;
  kind: ResearchSourceKind;
  identifier: string;
  /** Id sumber terkonfigurasi — undefined untuk sumber bawaan. */
  sourceId?: string;
  /** True bila id sumber diminta tapi tak ada di database. */
  isMissing?: boolean;
}

/**
 * Kunci unik sumber: jenis + identifier.
 *
 * Identifier dinormalisasi (huruf kecil, tanda baca depan dibuang) supaya
 * `BangunRumah`, `bangunrumah`, dan `#bangunrumah` dianggap sumber yang
 * sama — bukan tiga sumber berbeda.
 */
function sourceKey(kind: ResearchSourceKind, identifier: string): string {
  const normalized = identifier
    .trim()
    .replace(/^[@#]+/, "")
    .replace(/\/+$/, "")
    .toLowerCase();

  return `${kind}:${normalized}`;
}

/**
 * Memilih item akhir dengan giliran bergilir antar sumber.
 *
 * Kenapa tak pakai "urutkan relevansi lalu potong `limit`"?
 * Karena skor relevansi tak bisa dibandingkan lintas sumber. Judul berita
 * Bing News hampir selalu memuat frasa keyword UTUH ("biaya bangun
 * rumah") sehingga skornya mentok 100, sementara caption Mastodon
 * biasanya cuma cocok sebagian frasa (skor 45-65). Potong Relevansi
 * murni membuat seluruh kuota habis oleh satu sumber — dan item dari
 * sumber yang justru bisa dipromosikan jadi prospek (Mastodon, penulis
 * RSS) tak pernah sampai ke UI.
 *
 * Aturan: giliran bergilir antar sumber, tiap giliran mengambil satu
 * item dari sumber itu (urutan relevansi di dalamnya sudah terjamin).
 * Hasil akhirnya lalu diurutkan ulang berdasarkan relevansi supaya
 * tampilan tetap terurut dari yang paling relevan.
 *
 * Bila hanya ada satu sumber yang punya item, giliran otomatis jatuh ke
 * sumber itu saja — tak ada kuota yang hilang.
 */
function selectWithFairQuota(items: ResearchItem[], limit: number): ResearchItem[] {
  if (items.length <= limit) return items;

  // Kelompokkan per label sumber, urutan di dalamnya = urutan relevansi.
  const groups = new Map<string, ResearchItem[]>();
  for (const item of items) {
    const key = item.source || item.sourceKind;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }

  const lists = Array.from(groups.values());
  const dipilih: ResearchItem[] = [];
  let giliran = 0;

  while (dipilih.length < limit) {
    let adaTambah = false;
    for (const list of lists) {
      if (giliran < list.length) {
        dipilih.push(list[giliran]);
        adaTambah = true;
        if (dipilih.length >= limit) break;
      }
    }
    if (!adaTambah) break;
    giliran += 1;
  }

  return dipilih;
}

/**
 * Menggabungkan sumber bawaan + sumber terkonfigurasi.
 *
 * Id sumber yang diminta tapi tak ditemukan (sudah dihapus admin) tak
 * boleh diabaikan diam-diam — hasilnya dilaporkan sebagai sumber berstatus
 * `TIDAK_DITEMUKAN` supaya admin tahu pilihannya tak berlaku.
 */
async function resolveTargets(sourceIds?: string[]): Promise<Target[]> {
  const configured = await listResearchSources();

  const enabled = configured.filter((source) => source.isEnabled);
  const selected =
    sourceIds && sourceIds.length > 0
      ? enabled.filter((source) => sourceIds.includes(source.id))
      : enabled;

  // Sumber bawaan dan sumber terkonfigurasi bisa menunjuk sumber yang
  // SAMA (mis. Mastodon #bangunrumah yang sudah di-seed). Tanpa
  // deduplikasi, sumber itu di-fetch dua kali dan baris statusnya muncul
  // dua kali di panel — admin mengira ada dua sumber terpisah.
  //
  // Kunci pembeda: jenis + identifier (dinormalisasi huruf kecil).
  const targetByKey = new Map<string, Target>();
  const sourceIdByKey = new Map<string, string>();

  for (const source of configured) {
    sourceIdByKey.set(sourceKey(source.kind, source.identifier), source.id);
  }

  const targets: Target[] = [];

  for (const source of BUILTIN_SOURCES) {
    const key = sourceKey(source.kind, source.identifier);
    const target: Target = {
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
      // Id sumber terkonfigurasi yang menunjuk sumber sama, supaya
      // admin yang memilihnya lewat daftar tetap punya rujukan id.
      sourceId: sourceIdByKey.get(key),
    };
    targetByKey.set(key, target);
    targets.push(target);
  }

  for (const source of selected) {
    const key = sourceKey(source.kind, source.identifier);
    const existing = targetByKey.get(key);

    if (existing) {
      // Duplikat dari sumber bawaan — pertahankan satu target saja, tapi
      // lengkapi id sumber terkonfigurasi bila belum ada.
      if (!existing.sourceId) existing.sourceId = source.id;
      continue;
    }

    const target: Target = {
      label: source.name,
      kind: source.kind,
      identifier: source.identifier,
      sourceId: source.id,
    };
    targetByKey.set(key, target);
    targets.push(target);
  }

  if (sourceIds && sourceIds.length > 0) {
    const known = new Set(enabled.map((source) => source.id));
    for (const missing of sourceIds.filter((id) => !known.has(id))) {
      targets.push({
        label: `Sumber ${missing}`,
        kind: "RSS_FEED",
        identifier: "",
        sourceId: missing,
        isMissing: true,
      });
    }
  }

  return targets;
}

/**
 * Menghapus item duplikat berdasarkan URL kanonik, mempertahankan skor
 * tertinggi.
 *
 * URL dinormalisasi dulu (parameter pelacak, slash akhir, huruf host) —
 * satu artikel yang muncul dari dua keyword dengan URL berbeda tipis
 * tak boleh tampil dua kali.
 */
function dedupeByUrl(items: ResearchItem[]): ResearchItem[] {
  const best = new Map<string, ResearchItem>();

  for (const item of items) {
    const key = canonicalizeUrl(item.url);
    const current = best.get(key);
    if (!current || item.relevance > current.relevance) {
      best.set(key, item);
    }
  }

  return Array.from(best.values());
}

/**
 * Membungkus promise dengan batas waktu.
 *
 * Melempar `Error` dengan pesan yang jelas bila batas terlampaui. Request
 * yang telat tak bisa dibatalkan (fetcher memakai `AbortSignal` sendiri),
 * tapi hasilnya tak lagi dipakai — jadi sumber yang lambat tak menahan
 * sisa pencarian.
 */
function withDeadline<T>(
  promise: Promise<T>,
  deadlineMs: number,
  message: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), deadlineMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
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
  const deadlineMs = input.deadlineMs ?? DEFAULT_DEADLINE_MS;

  await Promise.all(
    targets.map(async (target) => {
      // Sumber yang tak dikenal (id sudah dihapus) tak perlu dicoba —
      // statusnya langsung TIDAK_DITEMUKAN.
      if (target.isMissing) {
        outcomes.push({
          label: target.label,
          kind: target.kind,
          status: "TIDAK_DITEMUKAN",
          itemCount: 0,
          message: "Sumber tidak ditemukan — mungkin sudah dihapus.",
        });
        errors.push({
          source: target.label,
          message: "Sumber tidak ditemukan — mungkin sudah dihapus.",
        });
        return;
      }

      const fetcher = getFetcher(target.kind);

      // Batas waktu per sumber: sumber yang lambat tak boleh menahan
      // seluruh pencarian melewati deadline.
      const results = await Promise.allSettled(
        keywordsUsed.map((derivedKeyword) => {
          const fetchInput: FetchInput = {
            target: target.identifier,
            keyword: derivedKeyword,
            limit: limitPerSource,
          };
          return withDeadline(
            fetcher(fetchInput),
            deadlineMs,
            `Sumber "${target.label}" melewati batas waktu pencarian.`
          );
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
        // Sumberhealthy tapi tak ada item yang cocok konstruksinya.
        //
        // Statusnya TIDAK boleh `GAGAL_SUNYI` — itu berarti "sumbernya
        // tidak memberi apa-apa", sedangkan di sini sumbernya justru
        // sehat, hanya kata kuncinya yang tak cocok. Menandainya "Kosong"
        // membuat admin mengira sumber mati dan menonaktifkannya.
        status = "TIDAK_RELEVAN";
        message = message ?? "Sumber hidup, tapi tidak ada hasil yang relevan dengan konstruksi.";
      }

      outcomes.push({
        label: target.label,
        kind: target.kind,
        status,
        itemCount: relevant.length,
        message,
      });

      if (status !== "OK" && status !== "TIDAK_RELEVAN") {
        // `TIDAK_RELEVAN` sengaja tak masuk daftar errors: sumbernya sehat,
        // yang tak cocok cuma kata kuncinya. Memasukkannya sebagai
        // peringatan membuat panel menampilkan alarm palsu.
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

  // Item akhir dipilih dengan giliran bergilir antar sumber supaya satu
  // sumber tak menghabiskan seluruh kuota (lihat `selectWithFairQuota`).
  const terpilih = selectWithFairQuota(deduped, finalLimit).sort((a, b) => {
    if (b.relevance !== a.relevance) return b.relevance - a.relevance;
    const aTime = a.publishedAt?.getTime() ?? 0;
    const bTime = b.publishedAt?.getTime() ?? 0;
    return bTime - aTime;
  });

  logger.info(
    `[social-research] "${keyword}": ${terpilih.length} item dari ${outcomes.length} sumber`
  );

  return {
    items: terpilih,
    sources: outcomes.sort((a, b) => b.itemCount - a.itemCount),
    keywordsUsed,
    errors,
  };
}
