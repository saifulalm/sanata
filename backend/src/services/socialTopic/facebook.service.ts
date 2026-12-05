/**
 * Sumber FACEBOOK untuk modul Riset Topik.
 *
 * TEMUAN PROBE LAPANGAN (2026-12-01, `scripts/probe-topic-facebook.ts`):
 *
 *  | Jalur                              | HTTP | Post | Catatan |
 *  |------------------------------------|------|------|---------|
 *  | plain fetch → `/hashtag/<tag>`      | 400  | 0    | Meta memblokir fetch tanpa browser |
 *  | plain fetch → `/search/posts/?q=`  | 400  | 0    | idem |
 *  | plain fetch → `/api/graphql`       | 400  | 0    | idem |
 *  | Chromium → `/hashtag/<tag>`        | 200  | 1–2  | ✅ satu-satunya jalur publik |
 *  | Chromium → `/search/posts/?q=`    | 404  | 0    | halaman cari butuh login |
 *  | Chromium → `/search/groups/?q=`   | 404  | 0    | idem |
 *
 * Jadi: scraping Facebook WAJIB lewat Chromium, dan HANYA halaman
 * hashtag yang punya konten tanpa login. Modul ini mengimplementasikan
 * jalur itu.
 *
 * Catatan penting soal URL: halaman hashtag menautkan **grup** dengan
 * query `multi_permalinks=<postId>`, bukan permalink post langsung.
 * URL mentah itu tak bisa dibuka user — harus diubah dulu.
 */

import { logger } from "@/lib/logger";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Blok post mentah yang diambil dari DOM. */
export interface FacebookBlock {
  href: string;
  text: string;
  author?: string | null;
  timestamp?: string | null;
}

/** Post Facebook yang sudah dinormalisasi. */
export interface FacebookPost {
  /** Judul — kalimat pertama dari teks post. */
  title: string;
  /** Teks post lengkap (dipotong). */
  body: string;
  /** URL post yang bisa dibuka. */
  url: string;
  /** Nama penulis / grup. */
  author: string | null;
  /** Tanggal publikasi sesuai sumber. */
  publishedAt: string | null;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** Panjang minimum teks post — di bawah ini bukan konten. */
const MIN_POST_TEXT = 15;

/** Panjang maksimum teks post yang disimpan. */
const MAX_POST_TEXT = 400;

/** Panjang maksimum judul. */
const MAX_TITLE_LENGTH = 160;

/**
 * Pola teks yang BUKAN konten post.
 *
 * Halaman hashtag memuat banyak chrome: tanggal, "Semua tanggapan",
 * "Lihat selengkapnya", nama menu. Semuanya harus dibuang, kalau tidak
 * panel akan menampilkan "Rabu, 18 November 2026 pada 07.42" sebagai judul.
 */
const NON_CONTENT_PATTERNS: RegExp[] = [
  /^lihat selengkapnya$/i,
  /^selengkapnya$/i,
  /^semua tanggapan/i,
  /^lihat semua/i,
  /^gabung$/i,
  /^ collaboratively?$/i,
  /^indikator status online$/i,
  /^konten ai$/i,
  /^masuk$/i,
  /^lupa akun/i,
  /^berhasil masuk$/i,
  /^kirim$/i,
  /^sebutkan/i,
  /^sejak mei \d{4}$/i,
];

/** Pola tanggal relatif/absolut yang muncul sebagai baris tersendiri. */
const DATE_ONLY_PATTERN =
  /^(?:senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b.*\d{4}.*$/i;

/* -------------------------------------------------------------------------
 * URL
 * ---------------------------------------------------------------------- */

/**
 * Membangun URL halaman hashtag Facebook.
 *
 * Halaman ini hanya bisa diakses lewat browser (plain fetch dibalas 400),
 * tapi URL-nya sendiri valid dan bisa dibuka user.
 */
export function buildFacebookHashtagUrl(tag: string): string {
  const clean = tag.replace(/[^\p{L}\p{N}_]/gu, "");
  if (!clean) {
    throw new Error("Tag hashtag Facebook tidak boleh kosong.");
  }
  return `https://www.facebook.com/hashtag/${encodeURIComponent(clean)}`;
}

/**
 * Menormalkan URL post Facebook menjadi URL yang bisa dibuka.
 *
 * Menangani tiga bentuk:
 *  1. `.../groups/<id>/?multi_permalinks=<postId>&...` → URL dengan
 *     `multi_permalinks` dipertahankan tapi query tracking dibuang.
 *  2. `.../permalink.php?story_fbid=<id>&id=<page>` → dipertahankan
 *     (memang format permalink resmi Facebook).
 *  3. `.../<page>/posts/<id>` → sudah kanonik.
 *
 * Mengembalikan `null` untuk URL yang bukan post Facebook.
 */
export function normalizeFacebookPostUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;

  let url = rawUrl.trim();
  if (!url) return null;

  // URL relatif → absolut.
  if (url.startsWith("/")) {
    url = `https://www.facebook.com${url}`;
  }

  if (!url.includes("facebook.com")) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const path = parsed.pathname;

  // Bentuk 1 — grup + multi_permalinks.
  const multi = parsed.searchParams.get("multi_permalinks");
  if (multi) {
    const clean = new URL(`https://www.facebook.com${path}`);
    clean.searchParams.set("multi_permalinks", multi);
    // Buang parameter tracking Meta (`__cft__`, `__tn__`, `hoisted_*`).
    for (const key of [...clean.searchParams.keys()]) {
      if (key.startsWith("__") || key.startsWith("hoisted_")) {
        clean.searchParams.delete(key);
      }
    }
    return clean.toString();
  }

  // Bentuk 2 — permalink.php.
  if (path.includes("permalink.php")) {
    const story = parsed.searchParams.get("story_fbid");
    const id = parsed.searchParams.get("id");
    if (!story && !id) return null;
    return parsed.toString();
  }

  // Bentuk 3 — posts/ atau videos/ atau photos/.
  if (/\/(posts|videos|photos|reels)\//.test(path)) {
    return `https://www.facebook.com${path}`;
  }

  return null;
}

/* -------------------------------------------------------------------------
 * Teks
 * ---------------------------------------------------------------------- */

/**
 * Menentukan apakah sebuah blok DOM bukan konten post.
 *
 * Mengembalikan `true` bila blok HARUS dibuang.
 */
export function shouldSkipFacebookBlock(block: {
  text: string;
  href: string;
}): boolean {
  const text = (block.text ?? "").trim();

  if (text.length < MIN_POST_TEXT) return true;

  // Baris tanggal murni.
  if (DATE_ONLY_PATTERN.test(text)) return true;

  // Chrome UI.
  for (const pattern of NON_CONTENT_PATTERNS) {
    if (pattern.test(text)) return true;
  }

  // Blok tanpa URL post yang bisa dipakai.
  if (!normalizeFacebookPostUrl(block.href)) return true;

  return false;
}

/**
 * Mengambil judul dari teks post.
 *
 * Ambil kalimat pertama (batas `.`, `!`, `?`) supaya judul ringkas dan
 * enak dibaca di panel.
 */
export function extractTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const firstSentence = clean.split(/(?<=[.!?])\s/)[0] ?? clean;

  const chars = Array.from(firstSentence);
  if (chars.length <= MAX_TITLE_LENGTH) return firstSentence;

  return `${chars.slice(0, MAX_TITLE_LENGTH - 1).join("")}…`;
}

/**
 * Mengubah daftar blok DOM menjadi daftar post Facebook ternormalisasi.
 *
 * Duplikat (post yang sama muncul di beberapa blok) dibuang lewat URL.
 */
export function extractFacebookPostText(
  blocks: FacebookBlock[]
): FacebookPost[] {
  const posts: FacebookPost[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    if (shouldSkipFacebookBlock(block)) continue;

    const url = normalizeFacebookPostUrl(block.href);
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const body = block.text.replace(/\s+/g, " ").trim();

    posts.push({
      title: extractTitle(body),
      body: body.slice(0, MAX_POST_TEXT),
      url,
      author: block.author?.trim() || null,
      publishedAt: block.timestamp?.trim() || null,
    });
  }

  return posts;
}

/* -------------------------------------------------------------------------
 * Logging
 * ---------------------------------------------------------------------- */

/** Logringale yang tak membocorkan data sensitif. */
export function logFacebookIssue(message: string): void {
  logger.warn(`[facebook-topik] ${message}`);
}
