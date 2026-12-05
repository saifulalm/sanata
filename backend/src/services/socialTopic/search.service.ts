/**
 * Orkestrasi pencarian topik lintas sumber.
 *
 * TUJUAN — menghapus "0 hasil tanpa penjelasan":
 *
 * Endpoint pencarian menggabungkan beberapa sumber sekaligus. Kalau satu
 * sumber gagal, modul ini TIDAK boleh membuangnya diam-diam. Setiap sumber
 * harus punya status yang bisa ditampilkan admin:
 *
 * | Status         | Arti                                        |
 * |----------------|---------------------------------------------|
 * | `OK`           | sumber mengembalikan hasil                  |
 * | `GAGAL_SUNYI`  | sumber merespons normal tapi tak ada posting    |
 * | `BUTUH_LOGIN`  | sumber butuh sesi login                    |
 * | `ERROR`        | sumber gagal total                          |
 *
 * Modul ini sengaja TIDAK mengimpor scraper apa pun.Fetcher disuntikkan
 * sebagai parameter supaya bisa diuji tanpa jaringan dan tanpa Chromium.
 */

import { logger } from "@/lib/logger";

import {
  buildSourceOutcome,
  type OutcomeItemShape,
  type OutcomeSource,
  type SourceOutcome,
} from "./outcome.service";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Sumber yang bisa dipilih untuk pencarian kata kunci. */
export type SearchSource = OutcomeSource;

/** Fungsi yang mengambil topik dari satu sumber. */
export type SourceFetcher<TItem = OutcomeItemShape> = () => Promise<TItem[]>;

/** Hasil orkestrasi pencarian. */
export interface SearchOrchestrationResult<TItem = OutcomeItemShape> {
  /** Semua item yang berhasil dikumpulkan, sudah terurut relevansi. */
  items: TItem[];
  /** Status per sumber — satu entri per sumber yang diminta. */
  outcomes: SourceOutcome<TItem>[];
}

/** Opsi orkestrasi. */
export interface SearchOrchestrationOptions<TItem = OutcomeItemShape> {
  /** Kata kunci pencarian. */
  keyword: string;
  /** Sumber yang akan digali. */
  sources: SearchSource[];
  /** Pemetaan sumber → fungsi pengambil data. */
  fetchers: Partial<Record<SearchSource, SourceFetcher<TItem>>>;
}

/* -------------------------------------------------------------------------
 * Deteksi kebutuhan login
 * ---------------------------------------------------------------------- */

/**
 * Pola pesan yang menandakan sumber butuh sesi login.
 *
 * Berbeda dari error biasa: "timeout" atau "ECONNREFUSED" adalah masalah
 * teknis, sedangkan "harus masuk dulu" adalah kondisi yang bisa diperbaiki
 * admin lewat menu Media Sosial. Keduanya harus dibedakan supaya panel
 * memberi saran yang tepat.
 */
const LOGIN_HINTS: RegExp[] = [
  /\blogin\b/i,
  /\bmasuk\b/i,
  /\bsign[ -]?in\b/i,
  /\blog in\b/i,
  /\bmembran[ai]\b/i,
  /\bsesi\b.*\b(?:habis|kedaluwarsa|expired)\b/i,
  /\b(?:harus|perlu|butuh)\s+(?:login|masuk)\b/i,
  /\bunauthorized\b/i,
  /\b401\b/,
  /\blogin\s*wall\b/i,
];

/**
 * Mendeteksi apakah sebuah pesan error berarti "butuh login".
 */
export function deteksiButuhLogin(message: string): boolean {
  if (!message) return false;
  return LOGIN_HINTS.some((pattern) => pattern.test(message));
}

/* -------------------------------------------------------------------------
 * Orkestrasi
 * ---------------------------------------------------------------------- */

/**
 * Menjalankan pencarian pada beberapa sumber dan mengembalikan status
 * per sumber.
 *
 * Kegagalan satu sumber TIDAK menggagalkan pencarian keseluruhan.
 */
export async function jalankanPencarianSumber<TItem = OutcomeItemShape>(
  options: SearchOrchestrationOptions<TItem>
): Promise<SearchOrchestrationResult<TItem>> {
  const { sources, fetchers } = options;

  const results = await Promise.allSettled(
    sources.map(async (source) => {
      const fetcher = fetchers[source];
      if (!fetcher) {
        // Sumber tanpa implementasi bukan kegagalan — laporkan sebagai
        // sumber kosong supaya admin tak salah mendiagnosis.
        return { source, items: [] as TItem[], missing: true };
      }
      const items = await fetcher();
      return { source, items, missing: false };
    })
  );

  const items: TItem[] = [];
  const outcomes: SourceOutcome<TItem>[] = [];

  results.forEach((result, index) => {
    const source = sources[index];

    if (result.status === "fulfilled") {
      const value = result.value;

      if (value.missing) {
        outcomes.push(
          buildSourceOutcome(source, {
            count: 0,
            items: [],
            message: `Sumber ${source} tidak tersedia untuk pencarian ini.`,
          })
        );
        return;
      }

      items.push(...value.items);
      outcomes.push(buildSourceOutcome(source, { count: value.items.length, items: value.items }));
      return;
    }

    // Sumber gagal.
    const message =
      result.reason instanceof Error ? result.reason.message : String(result.reason);
    const needsLogin = deteksiButuhLogin(message);

    logger.warn(
      `Pencarian topik ${source} gagal: ${message.replace(
        /cookie=[^\s;]+/gi,
        "cookie=****"
      )}`
    );

    outcomes.push(
      buildSourceOutcome(source, {
        count: 0,
        items: [],
        needsLogin,
        error: needsLogin ? null : message,
        message,
      })
    );
  });

  // Urutkan dari yang paling relevan. Skor relevansi ada di sebagian
  // sumber saja (sumber non-teks tak punya skor), jadi default 0.
  items.sort((a, b) => {
    const left = bacaRelevansi(a);
    const right = bacaRelevansi(b);
    return right - left;
  });

  return { items, outcomes };
}

/**
 * Membaca skor relevansi dari item tanpa memaksa tipe konkret.
 *
 * `relevance` hanya ada pada item topik — sumber lain (mis. RSS yang
 * diringkas) boleh tak punya skor, dan itu berarti 0.
 */
function bacaRelevansi(item: unknown): number {
  if (!item || typeof item !== "object") return 0;
  const nilai = (item as { relevance?: unknown }).relevance;
  return typeof nilai === "number" ? nilai : 0;
}
