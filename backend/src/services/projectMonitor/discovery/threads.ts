/**
 * Discovery Threads — lewat halaman tag & pencarian publik.
 *
 * HASIL PROBE (2026-12-01, nyata):
 *   - `/tag/bangunrumah` → 20 post, `/search?q=bangunrumah` → 25 post.
 *   - `fetchPublicPostLinks` sudah menormalkan URL dan memangkas handle ganda.
 *   - Detail post mengembalikan caption, authorHandle, postedAt.
 *   - Komentar TIDAK ada di `PublicPostDetail`; ia harus dibaca dari
 *     `body.innerText` halaman post.
 *
 * Catatan kepatuhan: `threads.com/robots.txt` = `User-agent: * → Disallow: /`.
 * Modul ini mengambil halaman publik yang sudah terbuka (tanpa login),
 * bukan endpoint internal Meta. Lihat spec §1 "Kendala hukum".
 */

import { fetchPublicPostDetail, fetchPublicPostLinks } from "@/services/socialPublicFallback.service";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";
import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/** User-Agent browser yang dipakai Puppeteer. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Batas waktu render halaman post. */
const RENDER_TIMEOUT_MS = 45000;

/** Satu blok komentar hasil parse `innerText`. */
export interface ThreadsCommentBlock {
  username: string;
  text: string;
}

/**
 * Handle yang sah: diawali huruf, lalu huruf/angka/titik/garis bawah.
 *
 * Dipakai untuk memvalidasi baris yang bisa jadi handle. Tanpa aturan
 * "harus diawali huruf", baris berisi angka ("29" = jumlah like) akan
 * dianggap handle.
 */
const HANDLE_PATTERN = /^[a-z][a-z0-9._]{1,39}$/i;

/**
 * Nama tampilan (display name) juga bisa lolos `HANDLE_PATTERN`
 * ("Kontraktor"). Threads hanya memakai huruf kecil pada username,
 * jadi baris yang punya huruf besar dianggap nama tampilan, bukan
 * handle — dan nama tampilan tak bisa dipakai sebagai alamat profil.
 */
function adalahHandle(username: string): boolean {
  if (!HANDLE_PATTERN.test(username)) return false;
  return username === username.toLowerCase();
}

/**
 * Kata bawaan antarmuka Threads yang mengakhiri isi komentar.
 *
 * "Translate" muncul setelah teks komentar, disusul baris penghitung
 * like/reply. Kalau tidak dipotong, penghitung itu ikut jadi isi
 * komentar.
 */
const KATA_UI_AKHIR = new Set(["translate", "reply", "reply to"]);

/**
 * Kata bawaan yang HANYA dilewati (bukan akhir isi komentar).
 *
 * `·` dan `author` muncul di antara baris waktu dan teks pada layout
 * Threads terbaru: "<handle> | <tanggal> | · | Author | <teks>".
 */
const KATA_UI_LEWATI = new Set(["·", "author", "thread", "related threads"]);

/**
 * Penanda akhir dokumen — setelah baris ini halaman hanya berisi
 * footer (login, kebijakan, tautan).
 */
const PENANDA_AKHIR = [
  "log in",
  "see what people are talking about",
  "continue with instagram",
  "threads terms",
  "privacy policy",
  "cookies policy",
  "report a problem",
  "say more with threads",
  "join threads to share thoughts",
  "© 2026",
];

/**
 * Waktu relatif ("4d", "3j", "2m") — penanda waktu, bukan isi komentar.
 */
const POLA_WAKTU_RELATIF = /^\d+\s*(s|sec|detik|m|min|h|hr|j|d|w|bln|thn|y|tahun|minggu|hari|jam)$/i;

/**
 * Tanggal absolut gaya Threads ("10/26/26") — penanda waktu.
 */
const POLA_TANGGAL = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

/**
 * Baris berisi angka kecil — jumlah like/reply/repost pada UI Threads
 * ("29", "2.3K", "58.4K").
 *
 * Angka panjang (≥5 digit) TIDAK dianggap penghitung, karena bisa berupa
 * nomor telepon yang justru jadi kontak lead.
 */
const POLA_PENGHITUNG = /^\d{1,3}(?:[.,]\d+)?\s*[KMB]?$/i;

/** Baris jumlah tayangan post ("1.8K views"). */
const POLA_VIEWS = /^\d+(?:[.,]\d+)?\s*[KMB]?\s+views$/i;

/** Tipe browser minimal yang dipakai modul ini. */
type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil: string; timeout: number }) => Promise<unknown>;
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  close: () => Promise<void>;
};

type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};

/**
 * Memuat `puppeteer` secara lazy (tidak di-load saat boot API).
 *
 * Pola ini sama dengan `loadPuppeteer` di
 * `socialPublicFallback.service.ts` — jangan `require("puppeteer")` di
 * level modul supaya proses API tak perlu Chromium saat start.
 */
function loadPuppeteer(): { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> };
}

/**
 * Parse blok komentar dari `innerText` halaman post Threads.
 *
 * Dua bentuk layout yang ditemukan lewat probe nyata (2026-12-01):
 *
 * A) Layout lama (fixture pada brief):
 *    <handle> | <waktu relatif> | <teks komentar> | Translate | <like>
 *
 * B) Layout Threads terbaru:
 *    <handle> | <tanggal "10/26/26"> | <teks komentar>
 *    <handle> | <tanggal> | · | Author | <teks komentar>
 *
 * Aturan parsing:
 * - Baris handle adalah baris yang HANYA berisi handle — tanpa teks lain.
 * - Baris waktu (relatif "4d" atau absolut "10/26/26") dilewati.
 * - Baris "@handle" (mention) dilewati.
 * - Baris penghitung angka ("29", "2.3K") mengakhiri isi komentar.
 * - Kata bawaan UI ("Translate", "Reply") mengakhiri isi komentar.
 * - Setelah footer halaman, pemrosesan berhenti.
 *
 * Teks komentar datang di baris setelah baris handle.
 */
export function parseThreadsCommentBlocks(text: string): ThreadsCommentBlock[] {
  if (!text) return [];

  const rawLines = text.split("\n");

  const lines: string[] = [];
  for (const raw of rawLines) {
    const line = raw.trim();
    if (line.length === 0) continue;

    // Footer halaman = akhir dokumen; tidak ada komentar setelahnya.
    const lower = line.toLowerCase();
    if (PENANDA_AKHIR.some((penanda) => lower.startsWith(penanda))) break;

    lines.push(line);
  }

  // Post BLOKIRAN (bukan komentar) ditandai baris "<X> views" — handle
  // sesudahnya adalah penulis post, yang caption-nya sudah diambil
  // lewat `fetchPublicPostDetail`. Blok itu harus dilewati, kalau tidak
  // caption akan terduplikasi sebagai komentar "@penulis".
  const indeksViews = lines.findIndex((line) => POLA_VIEWS.test(line));
  let handlePost: string | null = null;
  if (indeksViews >= 0) {
    for (let i = indeksViews + 1; i < lines.length; i += 1) {
      if (adalahHandle(lines[i])) {
        handlePost = lines[i].toLowerCase();
        break;
      }
    }
  }

  const blocks: ThreadsCommentBlock[] = [];
  // Dedupe berdasarkan handle + isi komentar: orang yang sama boleh
  // berkomentar lebih dari sekali, tapi komentar kembar tak perlu
  // diulang dua kali.
  const seen = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines[index];
    const lower = candidate.toLowerCase();

    // Kata bawaan UI & mention bukan handle.
    if (KATA_UI_LEWATI.has(lower)) continue;
    if (KATA_UI_AKHIR.has(lower)) continue;
    if (candidate.startsWith("@")) continue;
    if (!adalahHandle(candidate)) continue;

    // Blok milik penulis post sendiri — bukan komentar.
    if (handlePost && lower === handlePost) continue;

    // Kumpulkan baris berikutnya sebagai isi komentar, sampai baris
    // yang juga handle (komentar berikutnya) atau baris non-teks.
    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const next = lines[cursor];
      const nextLower = next.toLowerCase();

      if (KATA_UI_AKHIR.has(nextLower)) break;
      if (KATA_UI_LEWATI.has(nextLower)) {
        cursor += 1;
        continue;
      }
      if (next.startsWith("@")) {
        // Mention di dalam isi komentar — bukan isi itu sendiri.
        cursor += 1;
        continue;
      }
      if (POLA_WAKTU_RELATIF.test(next) || POLA_TANGGAL.test(next)) {
        cursor += 1;
        continue;
      }
      if (POLA_VIEWS.test(next)) break;
      if (POLA_PENGHITUNG.test(next)) break;
      // Baris handle selalu batas: komentar berikutnya dimulai di
      // situ, dan isi yang tersisa bukan milik handle sekarang.
      if (adalahHandle(next)) break;

      body.push(next);
      cursor += 1;
    }

    const content = body.join(" ").trim();
    // Isi yang sama persis dengan handle (mis. sisa mention) bukan
    // komentar yang berguna.
    if (content && content.toLowerCase() !== lower) {
      const key = `${lower}\u0000${content}`;
      if (!seen.has(key)) {
        seen.add(key);
        blocks.push({ username: candidate, text: content });
      }
    }

    // Lanjut dari baris terakhir yang dipakai — supaya baris yang sudah
    // jadi isi komentar tak diproses lagi sebagai handle.
    index = cursor - 1;
  }

  return blocks;
}

/**
 * Membaca teks mentah halaman post Threads (termasuk komentar).
 *
 * `fetchPublicPostDetail` hanya mengembalikan caption — komentar tak
 * ada di sana. Komentator adalah sumber lead terkaya, jadi teks halaman
 * penuh harus dibaca terpisah.
 */
async function readThreadsPageText(url: string): Promise<string | null> {
  await assertSafeUrl(url);

  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 1100 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });
    await new Promise((resolve) => setTimeout(resolve, 5000));

    // Scroll agar komentar di bawah fold ikut termuat.
    //
    // Skrip browser ditulis sebagai STRING murni, bukan arrow function:
    // tsx/esbuild menyisipkan helper `__name` ke arrow function yang
    // tidak tersedia di konteks browser (ReferenceError).
    await page.evaluate(
      `(async () => { for (var i = 0; i < 4; i++) { globalThis.scrollBy(0, globalThis.innerHeight); await new Promise(function(r){setTimeout(r,1200);}); } })()`
    );

    return (await page.evaluate(
      `(() => { var b = globalThis.document.body; return b && b.innerText ? b.innerText : ''; })()`
    )) as string;
  } catch (error) {
    logger.warn(
      `Gagal membaca teks halaman post ${url}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return null;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Menemukan orang yang sedang membangun lewat Threads.
 *
 * Dua jalur: tag (`/tag/<tag>`) dan pencarian (`/search?q=<tag>`).
 * Keduanya halaman publik. Kegagalan satu jalur **tidak** menggagalkan
 * yang lain — hasilnya digabung, dan error dicatat di `error`.
 */
export async function discoverThreads(input: {
  tags: string[];
  limit: number;
  maxComments: number;
}): Promise<{ items: RawDiscoveryItem[]; error?: string }> {
  const items: RawDiscoveryItem[] = [];
  const seenUrls = new Set<string>();
  const seenPostIds = new Set<string>();
  const errors: string[] = [];

  for (const tag of input.tags) {
    const urls = [
      `https://www.threads.net/tag/${encodeURIComponent(tag)}`,
      `https://www.threads.net/search?q=${encodeURIComponent(tag)}`,
    ];

    for (const listUrl of urls) {
      let links: Array<{ externalId: string; url: string }> = [];
      try {
        links = await fetchPublicPostLinks(listUrl);
      } catch (error) {
        errors.push(
          `${listUrl}: ${error instanceof Error ? error.message : "gagal mengambil daftar post"}`
        );
        continue;
      }

      for (const link of links.slice(0, input.limit)) {
        if (seenUrls.has(link.url)) continue;
        seenUrls.add(link.url);

        // Satu post bisa muncul berkali-kali: lewat `/post/<id>` DAN
        // `/post/<id>/media`, dan lewat beberapa tag yang tumpang tindih.
        // `externalId` (shortcode) sama untuk semua bentuk itu, jadi
        // cukup dedupe berdasarkan shortcode agar evidence tak dobel.
        if (seenPostIds.has(link.externalId)) continue;
        seenPostIds.add(link.externalId);

        let detail: Awaited<ReturnType<typeof fetchPublicPostDetail>> | null = null;
        try {
          detail = await fetchPublicPostDetail(link.url);
        } catch {
          continue;
        }
        if (!detail || detail.notFound || !detail.caption) continue;

        const author = normalizeHandle(detail.authorHandle);
        if (!author) continue;

        // Penulis post — kanal bukti "POST".
        items.push({
          platform: "THREADS",
          username: author,
          displayName: detail.authorName ?? null,
          profileUrl: `https://www.threads.net/@${author}`,
          evidenceText: detail.caption,
          evidenceChannel: "POST",
          evidenceUrl: link.url,
          publishedAt: detail.postedAt,
        });

        // Komentar — kanal bukti "COMMENT". Komentar adalah sumber lead
        // terkaya (orang yang nanya di kolom komentar).
        if (input.maxComments > 0) {
          const commentText = await readThreadsPageText(link.url);
          if (commentText) {
            for (const block of parseThreadsCommentBlocks(commentText).slice(
              0,
              input.maxComments,
            )) {
              const handle = normalizeHandle(block.username);
              if (!handle || handle === author) continue;
              items.push({
                platform: "THREADS",
                username: handle,
                displayName: null,
                profileUrl: `https://www.threads.net/@${handle}`,
                evidenceText: block.text,
                evidenceChannel: "COMMENT",
                evidenceUrl: link.url,
                publishedAt: detail.postedAt,
              });
            }
          }
        }
      }
    }
  }

  return {
    items,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
