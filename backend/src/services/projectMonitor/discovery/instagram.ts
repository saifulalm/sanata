/**
 * Discovery Instagram — lewat profil & halaman post publik.
 *
 * HASIL PROBE (2026-12-01, nyata):
 *   - `/explore/tags/<tag>` → **0 post**. Halaman tag IG tak berguna
 *     tanpa login. Jadi discovery IG HANYA lewat handle yang diketahui.
 *   - `meta[name="description"]` berisi bio asli di dalam tanda kutip:
 *     `163K Followers, ... on Instagram: "@tetanggaonlinekamu | ..."`
 *     sementara `og:description` hanya berisi statistik. `fetchPublicProfile`
 *     sudah membaca `meta[name="description"]` ke field `bio` — jadi
 *     `parseInstagramBio` cukup membersihkan sisa statistiknya.
 *   - Komentar IG **tidak** bisa diambil lewat selector `li` (probe:
 *     `lis` = 0) — komentar hanya ada di `innerText`.
 *   - `fetchPublicPostDetail` untuk IG **tidak** mengembalikan
 *     `authorHandle` (null pada probe).
 *   - Halaman profil IG memuat tautan post berupa path RELATIF yang
 *     sudah memuat segmen username lain (mis.
 *     `/tetanggaonlinekamu/p/DgXI_SYknyz/` untuk profil `abadirizki`),
 *     jadi `normalizePostUrl` harus menggabungkannya ke origin saja.
 *   - PROBE ULANG (2026-12-01, nyata) pada post
 *     `instagram.com/tetanggaonlinekamu/p/DgXI_SYknyz/` menunjukkan
 *     tiga jebakan layout yang WAJIB difilter:
 *       a) Baris "•" muncul di antara handle dan blok berikutnya —
 *          bukan isi komentar.
 *       b) Baris "and 3 others" muncul di bawah handle penulis —
 *          bukan komentar, hanya penanda post kolaboratif.
 *       c) Caption penulis punya bentuk IDENTIK dengan komentar
 *          (handle + waktu relatif + teks). Tanpa pembeda, penulis
 *          post ikut ter-register sebagai pengomentator. Karena itu
 *          parser menerima `captionText` untuk membuang blok yang
 *          mengulang caption.
 *
 * Catatan kepatuhan: modul ini hanya membuka halaman publik yang
 * terbuka tanpa login (bukan endpoint internal Meta). Lihat spec §1
 * "Kendala hukum".
 */

import {
  fetchPublicPostDetail,
  fetchPublicPostLinks,
  fetchPublicProfile,
} from "@/services/socialPublicFallback.service";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import { awaitHostGate } from "@/services/projectMonitor/discovery/hostThrottle";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";
import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";

/** User-Agent browser yang dipakai Puppeteer. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Batas waktu render halaman post. */
const RENDER_TIMEOUT_MS = 45000;

/** Jeda sebelum halaman dibaca (memallows meta tag & konten ter-render). */
const RENDER_DELAY_MS = 6000;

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
 * Handle yang sah: diawali huruf, lalu huruf/angka/titik/garis bawah.
 *
 * Tanpa aturan "harus diawali huruf", baris berisi angka ("47w" atau
 * "19.3K") akan dianggap handle. Baris waktu relatif IG ("47w", "8w")
 * disingkirkan lewat `POLA_WAKTU_RELATIF`.
 */
const HANDLE_PATTERN = /^[a-z][a-z0-9._]{1,39}$/i;

/**
 * Kata bawaan antarmuka Instagram yang BUKAN handle.
 *
 * Berbeda dari Threads, handle IG boleh berhuruf besar — jadi kita tak
 * bisa menyaring berbasis huruf kecil. Sebagai gantinya, kata bawaan
 * UI didaftarkan eksplisit.
 */
const KATA_UI_LEWATI = new Set([
  "follow",
  "original audio",
  "original",
  "audio",
  "log in",
  "log out",
  "sign up",
  "sign in",
  "more",
  "show more",
  "see more posts",
  "more posts from",
  "suggested for you",
  "view all",
  "share",
  "menu",
  "translate",
  "photo",
  "video",
  "reel",
  "carousel",
]);

/**
 * Kata bawaan antarmuka yang mengakhiri isi komentar.
 *
 * "Like" dan "Reply" muncul setelah teks komentar.
 */
const KATA_UI_AKHIR = new Set([
  "like",
  "likes",
  "reply",
  "replies",
  "translate",
  "view replies",
  "show more replies",
  "more replies",
]);

/**
 * Penanda akhir dokumen — setelah baris ini halaman hanya berisi
 * footer (login, kebijakan, tautan).
 */
const PENANDA_AKHIR = [
  "log in to like or comment",
  "more posts from",
  "see more posts",
  "meta",
  "about",
  "privacy",
  "terms",
  "help",
  "api",
];

/**
 * Waktu relatif gaya IG ("59w", "8w", "3d", "5h", "16h").
 *
 * Baris ini menyatakan kapan komentar ditulis — bukan isi komentar.
 * Cookie's "47w" wajib disingkirkan supaya tak jadi handle.
 */
const POLA_WAKTU_RELATIF =
  /^\d+\s*(s|sec|m|min|h|hr|d|w|bln|thn|y|tahun|minggu|hari|jam|menit|detik)$/i;

/**
 * Baris penghitung angka ("19.3K", "169").
 *
 * Angka pendek tanpa huruf besar bisa jadi handle ("47"), jadi baris
 * yang HANYA berisi angka wajib disingkirkan.
 */
const POLA_PENGHITUNG = /^\d{1,3}(?:[.,]\d+)?\s*[KMB]?$/i;

/** Baris penghitung dengan sufiks kata ("1 like", "12 replies"). */
const POLA_PENGHITUR_KATA = /^\d{1,3}(?:[.,]\d+)?\s*[KMB]?\s+[a-z]+$/i;

/**
 * Tanggal absolut gaya IG ("October 10, 2025") — penanda waktu.
 */
const POLA_TANGGAL = /^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}$/;

/**
 * Baris "dan N orang lain" — penanda blok MULTI-TAK Like (post
 * collab). Baris ini bukan handle dan bukan isi komentar.
 */
const POLA_DAN_LAINNYA = /^(and\s+)?\d+\s+others?$/i;

/**
 * Simbol dekoratif yang IG sisipkan di antara handle dan waktu
 * relatif (baris "•" pada probe reel).
 */
const POLA_SIMBOL = /^[•·•\-–—*]+$/;

/**
 * Baris handle yang sah (huruf, angka, titik, garis bawah).
 */
function adalahHandle(candidate: string): boolean {
  if (!HANDLE_PATTERN.test(candidate)) return false;
  if (KATA_UI_LEWATI.has(candidate.toLowerCase())) return false;
  return true;
}

/**
 * Normalisasi teks agar perbandingan caption tolerant terhadap
 * perbedaan baris baru, spasi ganda, dan emoji.
 */
function normalisasiTeks(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Menentukan apakah sebuah blok komentar sebenarnya adalah caption
 * penulis post.
 *
 * Di layout IG, caption dan komentar punya bentuk yang identik:
 * `<handle>` + `<waktu relatif>` + `<teks>`. Tanpa pembeda, penulis
 * post ikut ter-register sebagai "pengomentator" (probe nyata:
 * `tetanggaonlinekamu` — caption miliknya sendiri terbaca sebagai
 * komentar).
 *
 * Bandingannya longgar: cukup cocok pada 60 karakter pertama, karena
 * caption yang dirender IG bisa terpotong atau dimodifikasi.
 */
function isCaptionEcho(content: string, captionText?: string | null): boolean {
  if (!captionText) return false;

  const caption = normalisasiTeks(captionText);
  if (caption.length === 0) return false;

  const block = normalisasiTeks(content);
  if (block.length === 0) return false;

  const sample = caption.slice(0, 60);
  // Arah 1: blok memuat awal caption (kasus umum — caption ter-render
  // utuh di dalam `innerText`).
  if (block.includes(sample)) return true;

  // Arah 2: caption memuat awal blok. Hanya berlaku untuk blok yang
  // cukup panjang — kalau tidak, komentar pendek seperti "Mantap"
  // bisa ikut tertuang karena kebetulan jadi substring caption.
  if (block.length < 20) return false;

  return sample.includes(block.slice(0, 60));
}

/**
 * Mengambil bio asli dari `meta[description]` Instagram.
 *
 * Bentuknya:
 *   `<statistik> - <Nama> (@handle) on Instagram: "<bio asli>"`
 *
 * Bio asli berada di dalam tanda kutip terakhir. Tanpa parsing ini,
 * bio tercampur statistik follower dan ekstraksi nomor bisa salah tangkap
 * (mis. "2,011 Following" terbaca sebagai nomor telepon).
 */
export function parseInstagramBio(metaDescription: string | null): string | null {
  if (!metaDescription) return null;

  const quoted = metaDescription.match(/"([\s\S]*)"/);
  if (!quoted || !quoted[1]) return null;

  const bio = quoted[1].trim();
  return bio.length > 0 ? bio : null;
}

/**
 * Parse blok komentar Instagram dari `innerText` halaman post.
 *
 * Bentuk `innerText` (hasil probe `instagram.com/reel/DPn9HnzCTRq/`):
 *
 *   <handle>
 *   <waktu relatif>
 *   <isi komentar>
 *   Like
 *   Reply
 *
 * Berbeda dari Threads, selector `li` IG kosong — jadi parsing HARUS
 * berbasis teks.
 */
export function parseInstagramCommentBlocks(
  text: string,
  options?: { captionText?: string | null },
): Array<{ username: string; text: string }> {
  if (!text) return [];

  const rawLines = text.split("\n");

  const lines: string[] = [];
  for (const raw of rawLines) {
    const line = raw.trim();
    if (line.length === 0) continue;

    const lower = line.toLowerCase();
    // Baris ajakan login di bagian bawah = akhir dokumen.
    if (PENANDA_AKHIR.some((penanda) => lower.startsWith(penanda))) break;

    lines.push(line);
  }

  const blocks: Array<{ username: string; text: string }> = [];
  const seen = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines[index];
    const lower = candidate.toLowerCase();

    // Kata bawaan UI & angka bukan handle.
    if (KATA_UI_LEWATI.has(lower)) continue;
    if (POLA_PENGHITUR_KATA.test(candidate)) continue;
    if (!adalahHandle(candidate)) continue;

    // Kumpulkan baris berikutnya sebagai isi komentar, sampai baris
    // handle berikutnya atau penanda akhir UI.
    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      const next = lines[cursor];
      const nextLower = next.toLowerCase();

      if (KATA_UI_AKHIR.has(nextLower)) break;
      if (KATA_UI_LEWATI.has(nextLower)) break;
      // Baris dekoratif ("•") dan baris "and 3 others" bukan isi
      // komentar — hanya jadi derau di antara blok.
      if (POLA_SIMBOL.test(next)) {
        cursor += 1;
        continue;
      }
      if (POLA_DAN_LAINNYA.test(next)) {
        cursor += 1;
        continue;
      }
      if (POLA_WAKTU_RELATIF.test(next)) {
        cursor += 1;
        continue;
      }
      if (POLA_TANGGAL.test(next)) {
        cursor += 1;
        continue;
      }
      if (POLA_PENGHITUNG.test(next)) break;
      if (POLA_PENGHITUR_KATA.test(next)) break;
      // Baris handle selalu batas: komentar berikutnya dimulai di
      // situ, dan isi yang tersisa bukan milik handle sekarang.
      if (adalahHandle(next)) break;

      body.push(next);
      cursor += 1;
    }

    const content = body.join(" ").trim();
    if (content && content.toLowerCase() !== lower) {
      // Caption penulis post punya bentuk yang sama dengan komentar
      // (handle + waktu relatif + teks). Kalau caption post diketahui,
      // blok yang mengulang caption itu harus dibuang — kalau tidak,
      // penulis post akan muncul sebagai "pengomentator".
      if (isCaptionEcho(content, options?.captionText)) {
        index = cursor - 1;
        continue;
      }
      const key = `${lower}\u0000${content}`;
      if (!seen.has(key)) {
        seen.add(key);
        blocks.push({ username: candidate, text: content });
      }
    }

    // Lanjut dari baris terakhir yang dipakai.
    index = cursor - 1;
  }

  return blocks;
}

/**
 * Pembaca teks halaman post Instagram.
 *
 * Dipisah dari fungsi utama supaya bisa diganti di test (tanpa
 * menyentuh jaringan).
 */
type PageTextReader = (url: string) => Promise<string | null>;

let pageTextReader: PageTextReader = readInstagramPageText;

/**
 * Mengganti pembaca teks halaman (dipakai test).
 *
 * Hanya untuk keperluan test — production memakai pembaca sungguhan
 * yang berbasis Puppeteer.
 */
export function setInstagramPageTextReader(reader: PageTextReader): void {
  pageTextReader = reader;
}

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
 * Membaca `innerText` halaman post Instagram (memuat komentar).
 *
 * Komentar IG tidak ada di `PublicPostDetail` dan selector `li` kosong.
 */
async function readInstagramPageText(url: string): Promise<string | null> {
  await assertSafeUrl(url);

  // Gerbang jeda per host Meta (≥20 detik).
  await awaitHostGate(url);

  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 1200 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });
    await new Promise((resolve) => setTimeout(resolve, RENDER_DELAY_MS));

    // Scroll agar komentar di bawah fold ikut termuat.
    //
    // Skrip browser ditulis sebagai STRING murni, bukan arrow function:
    // tsx/esbuild menyisipkan helper `__name` ke arrow function yang
    // tidak tersedia di konteks browser (ReferenceError).
    await page.evaluate(
      `(async () => { for (var i = 0; i < 5; i++) { globalThis.scrollBy(0, globalThis.innerHeight*0.9); await new Promise(function(r){setTimeout(r,1300);}); } })()`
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
 * Menemukan orang yang sedang membangun lewat Instagram.
 *
 * Hanya handle yang diketahui — IG tak punya discovery tag yang berguna.
 * Bio profil adalah sumber kontak utama (bukan caption).
 */
export async function discoverInstagram(input: {
  handles: string[];
  limit: number;
  maxComments: number;
}): Promise<{
  items: RawDiscoveryItem[];
  bios: Array<{ handle: string; bio: string; profileUrl: string }>;
  error?: string;
}> {
  const items: RawDiscoveryItem[] = [];
  const bios: Array<{ handle: string; bio: string; profileUrl: string }> = [];
  const errors: string[] = [];
  const seenUrls = new Set<string>();
  const seenPostIds = new Set<string>();

  for (const rawHandle of input.handles) {
    const handle = normalizeHandle(rawHandle);
    if (!handle) continue;

    const profileUrl = `https://www.instagram.com/${handle}/`;

    let profile: Awaited<ReturnType<typeof fetchPublicProfile>> | null = null;
    try {
      // Gerbang jeda per host Meta (≥20 detik).
      await awaitHostGate(profileUrl);
      profile = await fetchPublicProfile(profileUrl, handle);
    } catch (error) {
      errors.push(
        `${handle}: ${error instanceof Error ? error.message : "gagal mengambil profil"}`
      );
      continue;
    }
    if (!profile || profile.notFound) continue;

    // Bio — sumber kontak utama.
    //
    // `fetchPublicProfile` mengembalikan `meta[name="description"]` apa
    // adanya (statistik + bio dalam tanda kutip). `parseInstagramBio`
    // mengambil bagian dalam tanda kutip — bio asli tanpa statistik.
    const bio = parseInstagramBio(profile.bio) ?? profile.bio;

    if (bio) {
      bios.push({ handle, bio, profileUrl });

      // Bio juga bisa jadi bukti "sedang membangun" (mis. "Kontraktor
      // bangun rumah Klaten").
      items.push({
        platform: "INSTAGRAM",
        username: handle,
        displayName: profile.displayName ?? null,
        profileUrl,
        evidenceText: bio,
        evidenceChannel: "BIO",
        evidenceUrl: profileUrl,
        publishedAt: null,
        bioText: bio,
        externalUrl: null,
      });
    }

    // Komentar pada post — sumber lead terkaya.
    if (input.maxComments > 0) {
      let links: Array<{ externalId: string; url: string }> = [];
      try {
        links = await fetchPublicPostLinks(profileUrl);
      } catch (error) {
        errors.push(
          `${handle}: ${error instanceof Error ? error.message : "gagal mengambil tautan post"}`
        );
      }

      for (const link of links.slice(0, input.limit)) {
        if (seenUrls.has(link.url)) continue;
        seenUrls.add(link.url);
        // Shortcode sama untuk semua bentuk URL post — dedupe agar
        // evidence tak dobel.
        if (seenPostIds.has(link.externalId)) continue;
        seenPostIds.add(link.externalId);

        let detail: Awaited<ReturnType<typeof fetchPublicPostDetail>> | null = null;
        try {
          detail = await fetchPublicPostDetail(link.url);
        } catch {
          continue;
        }
        if (!detail || detail.notFound) continue;

        const pageText = await pageTextReader(link.url);
        if (!pageText) continue;

        for (const block of parseInstagramCommentBlocks(pageText, {
          captionText: detail.caption,
        }).slice(0, input.maxComments)) {
          const commentHandle = normalizeHandle(block.username);
          if (!commentHandle || commentHandle === handle) continue;

          items.push({
            platform: "INSTAGRAM",
            username: commentHandle,
            displayName: null,
            profileUrl: `https://www.instagram.com/${commentHandle}/`,
            evidenceText: block.text,
            evidenceChannel: "COMMENT",
            evidenceUrl: link.url,
            publishedAt: detail.postedAt,
          });
        }
      }
    }
  }

  return {
    items,
    bios,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
