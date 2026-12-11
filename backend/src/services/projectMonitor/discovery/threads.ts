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

import { fetchPublicPostLinks } from "@/services/socialPublicFallback.service";
import { normalizeHandle } from "@/services/projectMonitor/signals";
import { awaitHostGate } from "@/services/projectMonitor/discovery/hostThrottle";
import {
  getMetaSessionFactory,
  type MetaSession,
} from "@/services/projectMonitor/discovery/metaSession";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";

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
 * Kata umum berbahasa Indonesia yang SERING muncul sebagai baris sendiri
 * di dalam isi komentar.
 *
 * Tanpa daftar ini, baris seperti "rumah", "jakarta", "mantap", atau "oke"
 * akan lolos sebagai handle — dan sisa komentarnya jadi milik handle
 * palsu. Worse, handle palsu itu bisa lolos `isProjectSignal()` sehingga
 * menghasilkan record CRM yang salah.
 */
const KATA_BUKAN_HANDLE = new Set([
  "ada",
  "adi",
  "allah",
  "amin",
  "bang",
  "begitu",
  "berisik",
  "bisa",
  "bu",
  "dari",
  "dear",
  "dengan",
  "di",
  "dan",
  "dari",
  "dulu",
  "gak",
  "gimana",
  "gue",
  "guna",
  "ini",
  "itu",
  "jakarta",
  "jadi",
  "kak",
  "kapan",
  "kok",
  "maka",
  "makasih",
  "malam",
  "mba",
  "mas",
  "mohon",
  "muhajir",
  "oke",
  "ok",
  "pagi",
  "pak",
  "sampai",
  "semoga",
  "sore",
  "sukses",
  "terima kasih",
  "tolong",
  "tolong dong",
  "rumah",
  "mantap",
  "mantep",
  "siaap",
  "sih",
  "dong",
  "wkwk",
  "ya",
  "yaa",
  "yaitu",
  "yep",
]);

/**
 * Baris handle yang REALISTIS di halaman Threads selalu diikuti baris
 * waktu (relatif "4d" atau absolut "10/23/26") sebelum teks komentar.
 *
 * Aturan ini yang membedakan handle sungguhan dari kata biasa yang
 * kebetulan berdiri sendiri di dalam isi komentar. Tanpa itu, baris
 * seperti "rumah" atau "oke" ikut ter-parse sebagai handle — dan sisa
 * komentarnya jadi milik handle palsu.
 *
 * `KATA_UI_LEWATI` juga diterima sebagai penanda, karena pada layout
 * terbaru baris waktu diikuti baris "·" lalu "Author".
 */
function berikutnyaPenandaWaktu(lines: string[], index: number): boolean {
  const next = lines[index + 1];
  if (next === undefined) return false;

  const nextLower = next.toLowerCase();
  if (POLA_WAKTU_RELATIF.test(next) || POLA_TANGGAL.test(next)) return true;
  if (KATA_UI_LEWATI.has(nextLower)) return true;
  return false;
}

/**
 * Nama tampilan (display name) juga bisa lolos `HANDLE_PATTERN`
 * ("Kontraktor"). Threads hanya memakai huruf kecil pada username,
 * jadi baris yang punya huruf besar dianggap nama tampilan, bukan
 * handle — dan nama tampilan tak bisa dipakai sebagai alamat profil.
 */
function adalahHandle(username: string): boolean {
  if (!HANDLE_PATTERN.test(username)) return false;
  if (username !== username.toLowerCase()) return false;
  if (KATA_BUKAN_HANDLE.has(username)) return false;
  return true;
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
 *
 * Dicocokkan PERSIS, bukan dengan `startsWith`. Kalau pakai `startsWith`,
 * komentar yang isinya diawali "Log in ..." ikut terpotong dan hilang
 * total. Penanda yang berupa frasa panjang ("log in to see more
 * replies.") ditulis utuh supaya tak menabrak isi komentar.
 */
const PENANDA_AKHIR = new Set([
  "log in",
  "log in to see more replies.",
  "log in to like or comment.",
  "see what people are talking about",
  "continue with instagram",
  "threads terms",
  "privacy policy",
  "cookies policy",
  "report a problem",
  "say more with threads",
  "join threads to share thoughts",
]);

/**
 * Penanda footer hak cipta ("© 2026", "© 2027").
 *
 * TAHUN TIDAK ditulis mati supaya tak perlu diubah tiap tahun — pola
 * regex menutupnya untuk tahun berapa pun.
 */
const POLA_COPYRIGHT = /^©\s*\d{4}/;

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
 * Cakupannya sampai 5 digit karena penghitung Threads bisa menunjukkan
 * angka seperti "1,234". Angka 6 digit ke atas TIDAK dianggap
 * penghitung — itu bentuk nomor telepon Indonesia (mis. "082242427700")
 * yang justru jadi kontak lead, jadi harus tetap terbaca sebagai isi
 * komentar.
 */
const POLA_PENGHITUNG = /^\d{1,5}(?:[.,]\d+)?\s*[KMB]?$/i;

/** Baris jumlah tayangan post ("1.8K views"). */
const POLA_VIEWS = /^\d+(?:[.,]\d+)?\s*[KMB]?\s+views$/i;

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
    if (PENANDA_AKHIR.has(lower)) break;
    if (POLA_COPYRIGHT.test(line)) break;

    lines.push(line);
  }

  // Post BLOKIRAN (bukan komentar) ditandai baris "<X> views" — handle
  // sesudahnya adalah penulis post, yang caption-nya sudah diambil
  // lewat `session.readPost`. Blok itu harus dilewati, kalau tidak
  // caption akan terduplikasi sebagai komentar "@penulis".
  //
  // Halaman Threads memuat LEBIH dari satu blok post (mis. "Related
  // threads"), jadi SEMUA penanda views diproses — bukan cuma yang
  // pertama. Kalau cuma yang pertama, caption post kedua bocor jadi
  // komentar.
  const handlePosts = new Set<string>();
  for (let i = 0; i < lines.length; i += 1) {
    if (!POLA_VIEWS.test(lines[i])) continue;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (adalahHandle(lines[j])) {
        handlePosts.add(lines[j].toLowerCase());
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

    // Kata bawaan UI bukan handle.
    if (KATA_UI_LEWATI.has(lower)) continue;
    if (KATA_UI_AKHIR.has(lower)) continue;

    // Baris mention ("@nama") BOLEH jadi handle — orang yang disebut
    // dalam komentar bisa jadi komentator itu sendiri. "@"-nya
    // dibuang supaya bisa dipakai sebagai username.
    const tanpaTanda = candidate.startsWith("@") ? candidate.slice(1) : candidate;
    if (!adalahHandle(tanpaTanda)) continue;

    // Handle nyata selalu diikuti baris waktu. Tanpa aturan ini, kata
    // biasa yang berdiri sendiri ("rumah", "oke") ikut ter-parse sebagai
    // handle dan sisa komentarnya jadi milik handle palsu.
    if (!berikutnyaPenandaWaktu(lines, index)) continue;

    // Blok milik penulis post sendiri — bukan komentar.
    if (handlePosts.has(tanpaTanda.toLowerCase())) continue;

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
      //
      // Syaratnya handle HARUS diikuti penanda waktu — kalau tidak,
      // kata kebetulan berbentuk handle ("sleman") jadi batas dan
      // sisa komentarnya terpotong.
      if (adalahHandle(next) && berikutnyaPenandaWaktu(lines, cursor)) break;

      body.push(next);
      cursor += 1;
    }
    const content = body.join(" ").trim();
    // Isi yang sama persis dengan handle (mis. sisa mention) bukan
    // komentar yang berguna.
    const namaHandle = tanpaTanda.toLowerCase();
    if (content && content.toLowerCase() !== namaHandle) {
      const key = `${namaHandle}\u0000${content}`;
      if (!seen.has(key)) {
        seen.add(key);
        blocks.push({ username: tanpaTanda, text: content });
      }
    }

    // Lanjut dari baris terakhir yang dipakai — supaya baris yang sudah
    // jadi isi komentar tak diproses lagi sebagai handle.
    index = cursor - 1;
  }

  return blocks;
}

/**
 * Sesi browser dipakai BERTAHUN-batch: satu browser untuk seluruh post
 * yang dibaca, dan satu pemuatan halaman per post (caption + komentar
 * diambil sekaligus). Sebelumnya tiap post dibaca dua kali dan tiap
 * pembacaan me-launch browser baru.
 *
 * Sesi dibuat SAAT PERLU (lazily) — kalau tidak ada post yang perlu
 * dibaca, tak ada Chromium yang dinyalakan sama sekali.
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

  // Satu browser per batch — bukan satu browser per post.
  //
  // Disimpan dalam objek supaya TypeScript tak menyimpulkan nilainya tetap
  // `null` di blok `finally` (penyempitan dari closure tak dilacak).
  const state: { session: MetaSession | null } = { session: null };

  /** Membuka sesi browser bila belum ada (hanya sekali per batch). */
  const ambilSesi = async (): Promise<MetaSession> => {
    if (!state.session) state.session = await getMetaSessionFactory()();
    return state.session;
  };

  try {
    for (const tag of input.tags) {
      const urls = [
        `https://www.threads.net/tag/${encodeURIComponent(tag)}`,
        `https://www.threads.net/search?q=${encodeURIComponent(tag)}`,
      ];

      for (const listUrl of urls) {
        let links: Array<{ externalId: string; url: string }> = [];
        try {
          // Gerbang jeda per host Meta (≥20 detik) — berlaku juga untuk
          // pemanggilan manual dari panel.
          await awaitHostGate(listUrl);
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

          // SATU pemuatan halaman: caption (meta tag) + komentar (teks
          // halaman) diambil bersamaan. Sebelumnya dua pemuatan per post —
          // ini memotong jumlah request ke Meta 50%.
          let read: Awaited<ReturnType<MetaSession["readPost"]>> = null;
          try {
            read = await (await ambilSesi()).readPost(link.url);
          } catch (error) {
            errors.push(
              `${link.url}: ${
                error instanceof Error ? error.message : "gagal membaca halaman post"
              }`
            );
            continue;
          }

          if (!read || read.notFound || !read.caption) continue;

          const author = normalizeHandle(read.authorHandle);
          if (!author) continue;

          // Penulis post — kanal bukti "POST".
          items.push({
            platform: "THREADS",
            username: author,
            displayName: read.authorName ?? null,
            profileUrl: `https://www.threads.net/@${author}`,
            evidenceText: read.caption,
            evidenceChannel: "POST",
            evidenceUrl: link.url,
            publishedAt: read.postedAt,
          });

          // Komentar — kanal bukti "COMMENT". Komentar adalah sumber lead
          // terkaya (orang yang nanya di kolom komentar).
          if (input.maxComments > 0 && read.pageText) {
            for (const block of parseThreadsCommentBlocks(read.pageText).slice(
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
                publishedAt: read.postedAt,
              });
            }
          }
        }
      }
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Gagal menjalankan discovery Threads.");
  } finally {
    // Browser WAJIB ditutup — kalau tidak, proses Chromium menumpuk.
    await state.session?.close().catch(() => undefined);
  }

  return {
    items,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
