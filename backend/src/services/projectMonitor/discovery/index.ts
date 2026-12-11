/**
 * Orkestrator discovery — menjalankan semua sumber & mengumpulkan outcome.
 *
 * Aturan: tidak ada sumber yang hilang diam-diam. Setiap sumber
 * menghasilkan `ProjectSourceOutcome` — termasuk yang ditolak robots.txt.
 *
 * Gate `isProjectSignal` TIDAK deciding sinyal di sini: item mentah
 * diteruskan apa adanya ke consumer persistensi (Task 6), yang punya
 * kewajiban memfilter. Lapis ini hanya menghitung berapa item yang
 * relevan, untuk ditampilkan ke admin.
 */

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { discoverInstagram } from "@/services/projectMonitor/discovery/instagram";
import { discoverOpenSources } from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import { isProjectSignal } from "@/services/projectMonitor/signals";
import { makeOutcome } from "@/services/projectMonitor/discovery/outcome";
import type {
  ProjectSourceOutcome,
  RawDiscoveryItem,
} from "@/services/projectMonitor/types";

/**
 * Batas waktu run discovery secara keseluruhan (milidetik).
 *
 * SATU sumber kebenaran untuk nilai ini — `scheduler.ts` mengimpor
 * konstanta ini, bukan menyalin angkanya. Kalau pemilik produk memilih
 * angka lain, ubah hanya baris ini.
 */
export const DEFAULT_RUN_DEADLINE_MS = 180_000;

/**
 * Membungkus promise dengan batas waktu.
 *
 * Menyalin pola `socialResearch/research.service.ts` — sumber yang tak
 * selesai saat deadline tiba diperlakukan sebagai ERROR, bukan menggagalkan
 * seluruh pencarian. Item dari sumber yang belum selesai otomatis tak ikut
 * ke hasil, karena penolakan terjadi sebelum `items.push(...)`.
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

/**
 * Menjalankan seluruh sumber dan mengembalikan item + outcome.
 *
 * `includeOpenSources` dimatikan saat pengujian supaya test tidak
 * bergantung jaringan.
 */
export async function collectSourceOutcomes(input: {
  keyword: string;
  tags: string[];
  instagramHandles: string[];
  limit: number;
  maxComments: number;
  includeOpenSources: boolean;
  /**
   * Batas waktu keseluruhan run (ms). Opsional — bila tak diisi dipakai
   * `DEFAULT_RUN_DEADLINE_MS`.
   */
  deadlineMs?: number;
}): Promise<{ items: RawDiscoveryItem[]; outcomes: ProjectSourceOutcome[] }> {
  const items: RawDiscoveryItem[] = [];
  const outcomes: ProjectSourceOutcome[] = [];

  // Batas waktu run dihitung sekali di awal — tiap sumber memakai sisa
  // waktu yang ada, sehingga total run tak bisa melebihi deadline.
  const deadlineMs = input.deadlineMs ?? DEFAULT_RUN_DEADLINE_MS;
  const mulai = Date.now();
  const sisaWaktu = (): number => Math.max(0, deadlineMs - (Date.now() - mulai));

  // Sumber yang diblokir — selalu ditampilkan, apa pun kondisinya.
  outcomes.push(...blockedOutcomes());

  // Threads
  try {
    const threads = await withDeadline(
      discoverThreads({
        tags: input.tags,
        limit: input.limit,
        maxComments: input.maxComments,
      }),
      sisaWaktu(),
      "Sumber Threads melewati batas waktu pencarian."
    );
    items.push(...threads.items);
    const relevant = threads.items.filter((item) => isProjectSignal(item.evidenceText));
    outcomes.push(
      makeOutcome(
        {
          label: `Threads #${input.tags.join(" #")}`,
          platform: "THREADS",
          itemCount: relevant.length,
        },
        threads.items.length === 0 ? "GAGAL_SUNYI" : "OK",
        threads.items.length === 0
          ? threads.error ?? "Tidak ada post yang bisa diambil dari Threads."
          : threads.error
            ? `${relevant.length} signal dari ${threads.items.length} item. ${threads.error}`
            : undefined
      )
    );
  } catch (error) {
    outcomes.push(
      makeOutcome(
        { label: "Threads", platform: "THREADS", itemCount: 0 },
        "ERROR",
        error instanceof Error ? error.message : "Gagal menjalankan discovery Threads."
      )
    );
  }

  // Instagram
  try {
    const instagram = await withDeadline(
      discoverInstagram({
        handles: input.instagramHandles,
        limit: input.limit,
        maxComments: input.maxComments,
      }),
      sisaWaktu(),
      "Sumber Instagram melewati batas waktu pencarian."
    );
    items.push(...instagram.items);
    const relevant = instagram.items.filter((item) => isProjectSignal(item.evidenceText));
    outcomes.push(
      makeOutcome(
        {
          label: "Instagram (profil & komentar)",
          platform: "INSTAGRAM",
          itemCount: relevant.length,
        },
        input.instagramHandles.length === 0
          ? "TIDAK_TERSEDIA"
          : instagram.items.length === 0
            ? "GAGAL_SUNYI"
            : "OK",
        input.instagramHandles.length === 0
          ? "Belum ada akun Instagram yang dipantau. Tambahkan handle pada pantauan."
          : instagram.items.length === 0
            ? instagram.error ?? "Tidak ada item yang bisa diambil dari Instagram."
            : instagram.error
              ? `${relevant.length} signal dari ${instagram.items.length} item. ${instagram.error}`
              : undefined
      )
    );
  } catch (error) {
    outcomes.push(
      makeOutcome(
        { label: "Instagram", platform: "INSTAGRAM", itemCount: 0 },
        "ERROR",
        error instanceof Error ? error.message : "Gagal menjalankan discovery Instagram."
      )
    );
  }

  // Sumber open (jaring pengaman)
  if (input.includeOpenSources) {
    try {
      const open = await discoverOpenSources({
        keyword: input.keyword,
        limit: input.limit,
      });
      items.push(...open.items);
      outcomes.push(...open.outcomes);
    } catch (error) {
      outcomes.push(
        makeOutcome(
          { label: "Sumber open", platform: "OPEN_SOURCES", itemCount: 0 },
          "ERROR",
          error instanceof Error ? error.message : "Gagal menjalankan sumber open."
        )
      );
    }
  }

  return { items, outcomes };
}
