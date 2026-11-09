/**
 * Layanan media sosial opensource.
 *
 * Modul ini membungkus tiga pustaka komunitas:
 * - `threads-api` (MIT) — baca & tulis Threads lewat endpoint internal Meta.
 * - `instagram-private-api` (MIT) — baca & tulis Instagram lewat API seluler.
 * - `puppeteer` — fallback scraping halaman publik Instagram/Threads/Facebook
 *   memakai Chromium headless (browser sudah terpasang di repo).
 *
 * Prinsip penting:
 * 1. Tidak ada API key berbayar. Semua reliant pada sesi login milik akun
 *    Sanata sendiri, yang disimpan terenkripsi di tabel `SocialAccount`.
 * 2. Kredensial tidak pernah masuk log — semua pesan error disanitasi.
 * 3. Operasi jaringan dibungkus timeout agar request admin tidak menggantung.
 */

import { SocialPlatform, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import { decryptJson, decryptSecret, encryptJson, encryptSecret } from "@/lib/secretCrypto";

/* -------------------------------------------------------------------------
 * Tipe & konstanta
 * ---------------------------------------------------------------------- */

export interface SocialPostItem {
  externalId: string;
  url: string;
  authorHandle: string | null;
  authorName: string | null;
  caption: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  likeCount: number | null;
  commentCount: number | null;
  repostCount: number | null;
  viewCount: number | null;
  postedAt: Date | null;
  raw: unknown;
}

export interface SocialProfile {
  username: string;
  externalUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  followers: number | null;
  following: number | null;
  postCount: number | null;
  bio: string | null;
  url: string;
}

export interface SocialPublishInput {
  /** Teks/kaption post. */
  text: string;
  /** URL gambar yang diunggah (Instagram/Threads). */
  imageUrl?: string | null;
  /** Path berkas lokal yang diunggah. */
  imagePath?: string | null;
  /** Tautan yang disertakan sebagai attachment. */
  linkUrl?: string | null;
}

export interface SocialPublishResult {
  externalId: string;
  url: string;
}

export interface SocialSessionState {
  platform: SocialPlatform;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  message: string | null;
  displayName: string | null;
  externalUserId: string | null;
  avatarUrl: string | null;
  lastSyncedAt: string;
}

/** Timeout default untuk setiap panggilan jaringan (ms). */
const REQUEST_TIMEOUT_MS = 30_000;

/** Jumlah post yang diambil per sinkronisasi. */
const MAX_POSTS_PER_SYNC = 50;

/* -------------------------------------------------------------------------
 * Helper
 * ---------------------------------------------------------------------- */

/** Menjalankan promise dengan batas waktu. */
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} melebihi batas waktu ${ms / 1000} detik.`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Sanitasi pesan error supaya tidak membocorkan token/kredensial. */
function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ****")
    .replace(/(sessionid|ds_user_id|password|token)\s*[=:]\s*\S+/gi, "$1=****")
    .slice(0, 400);
}

/** Mengubah angka epoch (detik) menjadi Date; null bila tidak valid. */
function epochToDate(value: unknown): Date | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const ms = value > 1e12 ? value : value * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Menambil URL gambar terbesar dari `image_versions2`. */
function pickLargestImage(versions: unknown): string | null {
  if (!versions || typeof versions !== "object") return null;
  const candidates = (versions as { candidates?: Array<{ url?: string; width?: number; height?: number }> })
    .candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const best = candidates
    .filter((c) => typeof c.url === "string")
    .sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0))[0];
  return best?.url ?? null;
}

/** Mengambil URL video dari `video_versions`. */
function pickVideoUrl(versions: unknown): string | null {
  if (!versions || typeof versions !== "object") return null;
  const list = (versions as Array<{ url?: string; type?: number }> & { versions?: Array<{ url?: string; type?: number }> }).versions;
  const arr = Array.isArray(list) ? list : null;
  if (!arr || arr.length === 0) return null;
  const best = arr
    .filter((v) => typeof v.url === "string")
    .sort((a, b) => (b.type ?? 0) - (a.type ?? 0))[0];
  return best?.url ?? null;
}

/** Membersihkan "@" dari handle agar seragam. */
export function normalizeHandle(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^@+/, "").replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}

/* -------------------------------------------------------------------------
 * Threads — lewat `threads-api`
 * ---------------------------------------------------------------------- */

type ThreadsApiInstance = {
  getUserIDfromUsername: (username: string) => Promise<string | undefined>;
  getUserProfileThreads: (userID: string) => Promise<unknown[]>;
  getUserProfile: (userID: string) => Promise<Record<string, unknown>>;
  publish: (options: Record<string, unknown> | string) => Promise<string | undefined>;
  delete: (postID: string) => Promise<boolean>;
  login: () => Promise<{ token: string; userID: string | undefined }>;
  getToken?: () => Promise<string | undefined>;
  fbLSDToken?: string;
  token?: string;
  userID?: string;
};

/**
 * Memuat modul `threads-api` secara lazy agar tidak di-load saat boot API.
 *
 * Modul dikembalikan sebagai constructor yang sudah di-bind, sehingga
 * TypeScript tetap bisa type-check `new` tanpa kehilangan tipe.
 */
function loadThreadsApi(): {
  create: (options: Record<string, unknown>) => ThreadsApiInstance;
} {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("threads-api");
  const Ctor = mod.ThreadsAPI as new (options: Record<string, unknown>) => ThreadsApiInstance;
  return {
    create: (options) => new Ctor(options),
  };
}

/** Konfigurasi instance Threads dari kredensial tersimpan. */
function buildThreadsClient(credentials: {
  username: string;
  password?: string;
  token?: string;
  deviceId?: string;
}): ThreadsApiInstance {
  return loadThreadsApi().create({
    username: credentials.username,
    password: credentials.password,
    token: credentials.token,
    deviceID: credentials.deviceId,
    verbose: false,
    locale: "id-ID",
  });
}

/** Membaca id user Threads dari handle. */
async function threadsUserId(username: string, client: ThreadsApiInstance): Promise<string> {
  const userId = await withTimeout(
    client.getUserIDfromUsername(username),
    REQUEST_TIMEOUT_MS,
    "Pengambilan user ID Threads"
  );
  if (!userId) {
    throw new Error(`Handle Threads "${username}" tidak ditemukan.`);
  }
  return userId;
}

/** Memetakan satu `thread_items` menjadi bentuk post seragam. */
function mapThreadsPost(thread: unknown): SocialPostItem | null {
  if (!thread || typeof thread !== "object") return null;
  const items = (thread as { thread_items?: unknown[] }).thread_items;
  if (!Array.isArray(items) || items.length === 0) return null;

  const first = items[0] as { post?: Record<string, unknown> };
  const post = first?.post;
  if (!post || typeof post !== "object") return null;

  const user = post.user as { username?: string; id?: string; full_name?: string } | undefined;
  const code = typeof post.code === "string" ? post.code : null;
  const pk = post.pk !== undefined ? String(post.pk) : null;
  const id = typeof post.id === "string" ? post.id : pk;
  if (!id) return null;

  // Caption Threads berada di `caption.text` (objek), bukan string langsung.
  // Older payload memakai `text_post.text`.
  const captionField = post.caption;
  const captionFromField =
    typeof captionField === "string"
      ? captionField
      : typeof (captionField as { text?: string } | undefined)?.text === "string"
        ? (captionField as { text?: string }).text
        : null;
  const captionFromTextPost = (post.text_post as { text?: string } | undefined)?.text;
  const caption = captionFromField ?? captionFromTextPost ?? null;

  const username = user?.username ?? null;
  const url = code && username
    ? `https://www.threads.com/@${username}/post/${code}`
    : username
      ? `https://www.threads.com/@${username}`
      : `https://www.threads.com/`;

  return {
    externalId: id,
    url,
    authorHandle: username,
    authorName: user?.full_name ?? null,
    caption: caption && caption.length > 0 ? caption : null,
    mediaUrl: pickLargestImage(post.image_versions2) ?? pickVideoUrl(post.video_versions),
    thumbnailUrl: pickLargestImage(post.image_versions2),
    likeCount: typeof post.like_count === "number" ? post.like_count : null,
    commentCount: typeof post.comment_count === "number" ? post.comment_count : null,
    repostCount: typeof post.repost_count === "number" ? post.repost_count : null,
    viewCount: typeof post.view_count === "number" ? post.view_count : null,
    postedAt: epochToDate(post.taken_at),
    raw: post,
  };
}

/** Mengambil profil Threads (public, tanpa login). */
export async function fetchThreadsProfile(username: string): Promise<SocialProfile> {
  const client = buildThreadsClient({ username });
  const userId = await threadsUserId(username, client);

  try {
    const profile = await withTimeout(
      client.getUserProfile(userId),
      REQUEST_TIMEOUT_MS,
      "Pengambilan profil Threads"
    );
    const followers = typeof profile.followers === "number" ? profile.followers : null;
    const following = typeof profile.following === "number" ? profile.following : null;
    const threadsCount = typeof profile.threads === "number" ? profile.threads : null;
    return {
      username: (profile.username as string) ?? username,
      externalUserId: userId,
      displayName: (profile.full_name as string) ?? null,
      avatarUrl: (profile.profile_pic_url as string) ?? null,
      followers,
      following,
      postCount: threadsCount,
      bio: (profile.biography as string) ?? null,
      url: `https://www.threads.com/@${username}`,
    };
  } catch (error) {
    // Endpoint profil GraphQL kadang berubah; fallback ke data minimal yang
    // pasti terbaca (user id + handle).
    logger.warn(`Profil Threads ${username} tidak lengkap: ${safeErrorMessage(error)}`);
    return {
      username,
      externalUserId: userId,
      displayName: null,
      avatarUrl: null,
      followers: null,
      following: null,
      postCount: null,
      bio: null,
      url: `https://www.threads.com/@${username}`,
    };
  }
}

/** Mengambil daftar post Threads terbaru. */
export async function fetchThreadsPosts(username: string, limit = 20): Promise<SocialPostItem[]> {
  const client = buildThreadsClient({ username });
  const userId = await threadsUserId(username, client);
  const threads = await withTimeout(
    client.getUserProfileThreads(userId),
    REQUEST_TIMEOUT_MS,
    "Pengambilan post Threads"
  );

  const items = Array.isArray(threads) ? threads : [];
  const mapped = items
    .map(mapThreadsPost)
    .filter((item): item is SocialPostItem => item !== null)
    .slice(0, Math.min(limit, MAX_POSTS_PER_SYNC));

  return mapped;
}

/** Mempublikasikan post baru ke Threads. */
export async function publishThreadsPost(
  credentials: { username: string; password?: string; token?: string; deviceId?: string },
  input: SocialPublishInput
): Promise<SocialPublishResult> {
  const client = buildThreadsClient(credentials);

  const options: Record<string, unknown> = { text: input.text };
  if (input.imageUrl) {
    // `attachment.image` memaksa Meta mengunggah berkas; `attachment.url`
    // hanya diperlakukan sebagai tautan biasa (link attachment).
    options.attachment = { image: { path: input.imageUrl } };
  } else if (input.imagePath) {
    options.attachment = { image: { path: input.imagePath } };
  } else if (input.linkUrl) {
    options.attachment = { url: input.linkUrl };
  }

  const mediaId = await withTimeout(
    client.publish(options as never),
    REQUEST_TIMEOUT_MS * 2,
    "Publikasi Threads"
  );

  if (!mediaId) {
    throw new Error("Publikasi Threads gagal: Meta tidak mengembalikan id post.");
  }

  const code = typeof mediaId === "string" ? mediaId : String(mediaId);
  return {
    externalId: code,
    url: `https://www.threads.com/@${credentials.username}/post/${code}`,
  };
}

/* -------------------------------------------------------------------------
 * Instagram — lewat `instagram-private-api`
 * ---------------------------------------------------------------------- */

type IgClient = {
  account: { login: (u: string, p: string) => Promise<unknown> };
  user: { getIdByUsername: (u: string) => Promise<number>; info: (id: string | number) => Promise<Record<string, unknown>> };
  publish: {
    photo: (options: { file: Buffer; caption?: string }) => Promise<unknown>;
  };
  state: {
    serialize: () => Promise<Record<string, unknown>>;
    deserialize: (state: unknown) => Promise<void>;
  };
};

/** Memuat modul `instagram-private-api` secara lazy. */
function loadInstagramApi(): {
  create: () => IgClient;
} {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("instagram-private-api");
  const Ctor = mod.IgApiClient as new () => IgClient;
  return {
    create: () => new Ctor(),
  };
}

/** Membuat client Instagram dan memulihkan sesi bila tersedia. */
export async function buildInstagramClient(sessionState: unknown): Promise<IgClient> {
  const client = loadInstagramApi().create();
  if (sessionState) {
    try {
      await client.state.deserialize(sessionState);
    } catch (error) {
      logger.warn(`Gagal memulihkan sesi Instagram: ${safeErrorMessage(error)}`);
    }
  }
  return client;
}

/** Login Instagram dan menyimpan state sesi. */
export async function loginInstagram(
  username: string,
  password: string
): Promise<{ client: IgClient; sessionState: unknown; userId: string }> {
  const client = await buildInstagramClient(null);
  await withTimeout(client.account.login(username, password), REQUEST_TIMEOUT_MS * 2, "Login Instagram");

  const userId = await withTimeout(
    client.user.getIdByUsername(username),
    REQUEST_TIMEOUT_MS,
    "Pengambilan user ID Instagram"
  );

  const sessionState = await client.state.serialize();
  return { client, sessionState, userId: String(userId) };
}

/** Mengambil profil Instagram (public, tanpa login). */
export async function fetchInstagramProfile(username: string): Promise<SocialProfile> {
  const client = await buildInstagramClient(null);
  const userId = await withTimeout(
    client.user.getIdByUsername(username),
    REQUEST_TIMEOUT_MS,
    "Pengambilan user ID Instagram"
  );
  const info = await withTimeout(
    client.user.info(userId),
    REQUEST_TIMEOUT_MS,
    "Pengambilan profil Instagram"
  );

  const followers = info.edge_followed_by as { count?: number } | undefined;
  const following = info.edge_follow as { count?: number } | undefined;
  const posts = info.edge_owner_to_timeline_media as { count?: number } | undefined;

  return {
    username: (info.username as string) ?? username,
    externalUserId: String(userId),
    displayName: (info.full_name as string) ?? null,
    avatarUrl: (info.profile_pic_url_hd as string) ?? (info.profile_pic_url as string) ?? null,
    followers: followers?.count ?? null,
    following: following?.count ?? null,
    postCount: posts?.count ?? null,
    bio: (info.biography as string) ?? null,
    url: `https://www.instagram.com/${username}/`,
  };
}

/** Mengambil daftar post Instagram terbaru. */
export async function fetchInstagramPosts(
  username: string,
  limit = 20,
  sessionState: unknown = null
): Promise<SocialPostItem[]> {
  const client = await buildInstagramClient(sessionState);
  const userId = await withTimeout(
    client.user.getIdByUsername(username),
    REQUEST_TIMEOUT_MS,
    "Pengambilan user ID Instagram"
  );
  const info = await withTimeout(
    client.user.info(userId),
    REQUEST_TIMEOUT_MS,
    "Pengambilan feed Instagram"
  );

  const timeline = info.edge_owner_to_timeline_media as
    | { edges?: Array<{ node: Record<string, unknown> }> }
    | undefined;
  const edges = timeline?.edges ?? [];

  return edges.slice(0, Math.min(limit, MAX_POSTS_PER_SYNC)).map((edge) => {
    const node = edge.node;
    const code = typeof node.shortcode === "string" ? node.shortcode : null;
    const captionEdges = node.edge_media_to_caption as
      | { edges?: Array<{ node: { text?: string } }> }
      | undefined;
    const captionText = captionEdges?.edges?.[0]?.node?.text ?? null;

    const likedBy = node.edge_liked_by as { count?: number } | undefined;
    const comments = node.edge_media_to_comment as { count?: number } | undefined;

    return {
      externalId: String(node.id ?? code ?? ""),
      url: code ? `https://www.instagram.com/p/${code}/` : `https://www.instagram.com/${username}/`,
      authorHandle: username,
      authorName: (info.full_name as string) ?? null,
      caption: captionText && captionText.length > 0 ? captionText : null,
      mediaUrl:
        pickLargestImage(node.image_versions2) ??
        pickVideoUrl(node.video_versions) ??
        null,
      thumbnailUrl: pickLargestImage(node.image_versions2),
      likeCount: typeof likedBy?.count === "number" ? likedBy.count : null,
      commentCount: typeof comments?.count === "number" ? comments.count : null,
      repostCount: null,
      viewCount:
        typeof node.video_view_count === "number" ? node.video_view_count : null,
      postedAt: epochToDate(node.taken_at_timestamp),
      raw: node,
    };
  });
}

/** Mempublikasikan foto ke Instagram. */
export async function publishInstagramPost(
  credentials: { username: string; password?: string; sessionState?: unknown },
  input: SocialPublishInput
): Promise<SocialPublishResult> {
  const client = await buildInstagramClient(credentials.sessionState ?? null);

  // Bila belum punya sesi, login dulu dengan password.
  if (!credentials.sessionState) {
    if (!credentials.password) {
      throw new Error("Instagram memerlukan sesi login atau password untuk publish.");
    }
    await withTimeout(
      client.account.login(credentials.username, credentials.password),
      REQUEST_TIMEOUT_MS * 2,
      "Login Instagram"
    );
  }

  const buffer = await loadImageBuffer(input);
  if (!buffer) {
    throw new Error("Instagram hanya mendukung unggahan foto pada modul opensource ini.");
  }

  const result = (await withTimeout(
    client.publish.photo({
      file: buffer,
      caption: input.text,
    }),
    REQUEST_TIMEOUT_MS * 3,
    "Publikasi Instagram"
  )) as { media?: { id?: string; code?: string } };

  const code = result?.media?.code;
  const id = result?.media?.id;
  if (!code && !id) {
    throw new Error("Publikasi Instagram gagal: Meta tidak mengembalikan id media.");
  }

  return {
    externalId: String(id ?? code),
    url: code ? `https://www.instagram.com/p/${code}/` : `https://www.instagram.com/${credentials.username}/`,
  };
}

/**
 * Memuat gambar sebagai Buffer dari URL atau path lokal.
 * Instagram API mobile menolak upload dari URL langsung — berkas wajib dikirim
 * sebagai binary.
 */
async function loadImageBuffer(input: SocialPublishInput): Promise<Buffer | null> {
  if (input.imagePath) {
    const fs = await import("fs");
    return fs.promises.readFile(input.imagePath);
  }
  if (input.imageUrl) {
    const response = await fetch(input.imageUrl, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`Gagal mengunduh gambar (HTTP ${response.status}).`);
    }
    return Buffer.from(await response.arrayBuffer());
  }
  return null;
}

/* -------------------------------------------------------------------------
 * Facebook — scraping halaman publik memakai Puppeteer
 * ---------------------------------------------------------------------- */

type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};

type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  /**
   * Menjalankan fungsi di dalam browser. Versi Puppeteer menerima satu argumen
   * tambahan untuk diteruskan ke fungsi tersebut.
   *
   * Catatan penting: Puppeteer bisa menerima fungsi ATAU string. Fungsi harus
   * dipakai HANYA jika bundler tidak menyisipkan helper `__name` (dihasilkan
   * esbuild/tsx saat transpilasi). Jika helper ikut terserialisasi ke dalam
   * konteks browser, eksekusi gagal dengan
   * `ReferenceError: __name is not defined`. Karena itu skrip browser pada
   * modul ini selalu ditulis sebagai string murni.
   */
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  close: () => Promise<void>;
};

/** User agent desktop yang dipakai untuk scraping halaman publik. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Memuat `puppeteer` secara lazy. */
function loadPuppeteer(): { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> };
}

/**
 * Menjalankan scraping halaman publik.
 *
 * Facebook memaksa login untuk halaman timeline, sehingga hasil scraping
 * facebook.com hanya Metadata profil (dari tag `og:`). Untuk timeline penuh,
 *Fb مهческие Feed perlu app review — handled lewat jalur Graph API terpisah.
 */
export async function scrapePublicPage(
  url: string,
  options: { waitMs?: number; collectPostLinks?: boolean } = {}
): Promise<{
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  postLinks: string[];
  text: string | null;
}> {
  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: REQUEST_TIMEOUT_MS });

    await new Promise((resolve) => setTimeout(resolve, options.waitMs ?? 3500));

    // Skrip browser ditulis sebagai STRING murni, bukan arrow function.
    // Alasannya: tsx/esbuild menyisipkan helper `__name` ke dalam arrow function
    // yang dilewatkan ke `page.evaluate`, dan helper tersebut tidak tersedia
    // di dalam konteks browser — hasilnya `ReferenceError: __name is not defined`.
    // String lolos dari transformasi tersebut dan aman dijalankan di browser.
    const pageUrl = JSON.stringify(url);
    const result = (await page.evaluate(
      `(() => {
        var doc = globalThis.document;
        function pickMeta(property) {
          var el = doc.querySelector('meta[property="' + property + '"]');
          return el ? el.getAttribute('content') : null;
        }
        function pickName(name) {
          var el = doc.querySelector('meta[name="' + name + '"]');
          return el ? el.getAttribute('content') : null;
        }
        var anchors = Array.prototype.slice.call(
          doc.querySelectorAll('a[href*="/p/"], a[href*="/post/"], a[href*="/posts/"]')
        );
        var links = anchors
          .map(function (a) { return a.getAttribute('href'); })
          .filter(function (href) { return Boolean(href); })
          .slice(0, 20)
          .map(function (href) {
            return href.indexOf('http') === 0 ? href : (${pageUrl} + href);
          });
        var body = doc.body;
        return {
          title: doc.title || null,
          description: pickMeta('og:description') || pickName('description') || null,
          imageUrl: pickMeta('og:image') || null,
          postLinks: links,
          text: (body && body.innerText ? body.innerText : '').slice(0, 2000)
        };
      })()`
    )) as {
      title: string | null;
      description: string | null;
      imageUrl: string | null;
      postLinks: string[];
      text: string | null;
    };

    return options.collectPostLinks === false
      ? { ...result, postLinks: [] }
      : result;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Mengambil profil Facebook publik (hanya metadata `og:`). */
export async function fetchFacebookProfile(pageName: string): Promise<SocialProfile> {
  const url = `https://www.facebook.com/${pageName}`;
  const scraped = await scrapePublicPage(url);

  const followersMatch = scraped.text?.match(/([\d.,]+[KM]?)\s*(?:followers|followers)/i);
  const description = scraped.description ?? null;

  return {
    username: pageName,
    externalUserId: null,
    displayName: scraped.title?.replace(/\s*\(.*?\)\s*$/, "") ?? null,
    avatarUrl: scraped.imageUrl,
    followers: followersMatch ? Number(followersMatch[1].replace(/[,.]/g, "")) : null,
    following: null,
    postCount: null,
    bio: description,
    url,
  };
}

/* -------------------------------------------------------------------------
 * Orkestrasi: simpan post & sinkronkan akun
 * ---------------------------------------------------------------------- */

/**
 * Menyimpan hasil scraping ke tabel `SocialPost`.
 * leveraging upsert berdasarkan (platform, externalId) supaya aman dijalankan
 * berkali-kali.
 */
export async function persistPosts(
  platform: SocialPlatform,
  accountId: string | null,
  posts: SocialPostItem[]
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const post of posts) {
    if (!post.externalId) continue;
    const data = {
      url: post.url,
      authorHandle: post.authorHandle,
      authorName: post.authorName,
      caption: post.caption,
      mediaUrl: post.mediaUrl,
      thumbnailUrl: post.thumbnailUrl,
      likeCount: post.likeCount,
      commentCount: post.commentCount,
      repostCount: post.repostCount,
      viewCount: post.viewCount,
      postedAt: post.postedAt,
      raw: (post.raw ?? undefined) as Prisma.InputJsonValue | undefined,
      accountId,
    };

    const existing = await prisma.socialPost.findUnique({
      where: { platform_externalId: { platform, externalId: post.externalId } },
      select: { id: true },
    });

    if (existing) {
      await prisma.socialPost.update({ where: { id: existing.id }, data });
      updated += 1;
    } else {
      await prisma.socialPost.create({
        data: { platform, externalId: post.externalId, ...data },
      });
      created += 1;
    }
  }

  return { created, updated };
}

/**
 * Menjalankan sinkronisasi post untuk sebuah akun media sosial.
 * Mengembalikan ringkasan jumlah post yang tersimpan.
 */
export async function syncAccountPosts(
  accountId: string,
  limit = 20
): Promise<{ created: number; updated: number; total: number }> {
  const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const sessionState = account.sessionState ? decryptJson(account.sessionState) : null;

  let posts: SocialPostItem[] = [];
  switch (account.platform) {
    case "THREADS":
      posts = await fetchThreadsPosts(account.username, limit);
      break;
    case "INSTAGRAM":
      posts = await fetchInstagramPosts(account.username, limit, sessionState);
      break;
    case "FACEBOOK":
      posts = await scrapeFacebookPosts(account.username, limit);
      break;
  }

  const result = await persistPosts(account.platform, account.id, posts);
  await prisma.socialAccount.update({
    where: { id: account.id },
    data: { lastSyncedAt: new Date() },
  });

  return { ...result, total: posts.length };
}

/** Mengambil daftar post Facebook publik dari tag `og:` + link post. */
async function scrapeFacebookPosts(pageName: string, limit: number): Promise<SocialPostItem[]> {
  const url = `https://www.facebook.com/${pageName}`;
  const scraped = await scrapePublicPage(url);

  // Timeline Facebook berada di balik login wall; yang bisa diambil hanya
  // metadata profil. Satu entri synthesise supaya UI tetap menampilkan data.
  if (scraped.postLinks.length === 0) {
    if (!scraped.description && !scraped.title) return [];
    return [
      {
        externalId: `fb-page-${pageName}`,
        url,
        authorHandle: pageName,
        authorName: scraped.title,
        caption: scraped.description,
        mediaUrl: scraped.imageUrl,
        thumbnailUrl: scraped.imageUrl,
        likeCount: null,
        commentCount: null,
        repostCount: null,
        viewCount: null,
        postedAt: null,
        raw: scraped,
      },
    ];
  }

  return scraped.postLinks.slice(0, limit).map((link) => ({
    externalId: link,
    url: link,
    authorHandle: pageName,
    authorName: null,
    caption: null,
    mediaUrl: null,
    thumbnailUrl: null,
    likeCount: null,
    commentCount: null,
    repostCount: null,
    viewCount: null,
    postedAt: null,
    raw: { link },
  }));
}

/** Mengambil status sesi akun media sosial. */
export async function readAccountSession(accountId: string): Promise<SocialSessionState> {
  const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const lastSynced = account.lastSyncedAt?.toISOString() ?? new Date().toISOString();
  return {
    platform: account.platform,
    status: account.sessionStatus,
    message: account.statusMessage,
    displayName: account.displayName,
    externalUserId: account.externalUserId,
    avatarUrl: account.avatarUrl,
    lastSyncedAt: lastSynced,
  };
}

/**
 * Login ke Threads dan menyimpan sesi.
 *
 * `threads-api` melakukan login via endpoint bloks Meta. Bila akun memakai
 * 2FA, proses akan gagal — pesan error diteruskan apa adanya ke admin.
 */
export async function loginThreads(
  username: string,
  password: string,
  deviceId?: string
): Promise<{ sessionState: unknown; userId: string }> {
  const client = buildThreadsClient({ username, password, deviceId });
  const result = await withTimeout(
    client.login(),
    REQUEST_TIMEOUT_MS * 2,
    "Login Threads"
  ).catch((error: unknown) => {
    throw ApiError.badRequest(`Login Threads gagal: ${safeErrorMessage(error)}`);
  });

  return {
    sessionState: { token: result.token, userID: result.userID },
    userId: result.userID ?? "",
  };
}

export { decryptSecret, encryptJson, encryptSecret, decryptJson };

/* -------------------------------------------------------------------------
 * CRUD akun
 * ---------------------------------------------------------------------- */

/** Bentuk akun yang dikirim ke API (tanpa kredensial mentah). */
export interface SocialAccountView {
  id: string;
  platform: SocialPlatform;
  username: string;
  externalUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  sessionStatus: "DISCONNECTED" | "CONNECTED" | "ERROR";
  statusMessage: string | null;
  isEnabled: boolean;
  lastSyncedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  postCount: number;
  /** Petunjuk apakah kredensial tersimpan — nilai penuh tidak pernah dikirim. */
  hasCredentials: boolean;
}

type AccountRow = {
  id: string;
  platform: SocialPlatform;
  username: string;
  externalUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  credentials: string | null;
  sessionStatus: "DISCONNECTED" | "CONNECTED" | "ERROR";
  statusMessage: string | null;
  isEnabled: boolean;
  lastSyncedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { posts: number };
};

/** Memetakan baris database menjadi bentuk yang aman dikirim ke klien. */
function mapAccount(row: AccountRow): SocialAccountView {
  return {
    id: row.id,
    platform: row.platform,
    username: row.username,
    externalUserId: row.externalUserId,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    sessionStatus: row.sessionStatus,
    statusMessage: row.statusMessage,
    isEnabled: row.isEnabled,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    postCount: row._count?.posts ?? 0,
    hasCredentials: Boolean(row.credentials),
  };
}

/** Daftar akun media sosial dengan paginasi. */
export async function listAccounts(query: {
  platform?: SocialPlatform;
  search?: string;
  page: number;
  limit: number;
}): Promise<{ data: SocialAccountView[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
  const where: Prisma.SocialAccountWhereInput = {};
  if (query.platform) where.platform = query.platform;
  if (query.search) {
    where.username = { contains: query.search, mode: "insensitive" };
  }

  const [rows, total] = await Promise.all([
    prisma.socialAccount.findMany({
      where,
      include: { _count: { select: { posts: true } } },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.socialAccount.count({ where }),
  ]);

  return {
    data: rows.map((row) => mapAccount(row as unknown as AccountRow)),
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/** Detail satu akun media sosial. */
export async function getAccount(id: string): Promise<SocialAccountView> {
  const row = await prisma.socialAccount.findUnique({
    where: { id },
    include: { _count: { select: { posts: true } } },
  });
  if (!row) throw ApiError.notFound("Akun media sosial tidak ditemukan.");
  return mapAccount(row as unknown as AccountRow);
}

/**
 * Mendaftarkan akun media sosial baru.
 *
 * Akun langsung dicoba login bila kredensial diberikan, sehingga admin bisa
 * langsung melihat status sesi. Kegagalan login tidak membatalkan pendaftaran
 * — akun tetap tersimpan dengan status ERROR.
 */
export async function createAccount(input: {
  platform: SocialPlatform;
  username: string;
  password?: string | null;
  label?: string | null;
  isEnabled?: boolean;
}): Promise<SocialAccountView> {
  const username = normalizeHandle(input.username);
  if (!username) throw ApiError.badRequest("Username tidak valid.");

  const existing = await prisma.socialAccount.findUnique({
    where: { platform_username: { platform: input.platform, username } },
  });
  if (existing) {
    throw ApiError.conflict("Akun dengan username tersebut sudah terdaftar.");
  }

  const credentials = input.password ? encryptSecret(input.password) : null;

  const created = await prisma.socialAccount.create({
    data: {
      platform: input.platform,
      username,
      credentials,
      isEnabled: input.isEnabled ?? false,
      sessionStatus: "DISCONNECTED",
    },
    include: { _count: { select: { posts: true } } },
  });

  // Coba login otomatis bila kredensial tersedia.
  if (input.password) {
    try {
      const result = await loginAccount(created.id);
      return result.account;
    } catch (error) {
      logger.warn(
        `Login awal akun ${input.platform}/${username} gagal: ${safeErrorMessage(error)}`
      );
      const refreshed = await prisma.socialAccount.findUniqueOrThrow({
        where: { id: created.id },
        include: { _count: { select: { posts: true } } },
      });
      return mapAccount(refreshed as unknown as AccountRow);
    }
  }

  return mapAccount(created as unknown as AccountRow);
}

/** Memperbarui akun media sosial. */
export async function updateAccount(
  id: string,
  input: { password?: string | null; label?: string | null; isEnabled?: boolean; relogin?: boolean }
): Promise<SocialAccountView> {
  const account = await prisma.socialAccount.findUnique({ where: { id } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const data: Prisma.SocialAccountUpdateInput = {};
  if (input.isEnabled !== undefined) data.isEnabled = input.isEnabled;
  if (input.password !== undefined && input.password !== null) {
    data.credentials = encryptSecret(input.password);
  }
  if (input.label !== undefined) {
    data.statusMessage = input.label;
  }

  await prisma.socialAccount.update({ where: { id }, data });

  if (input.relogin) {
    const result = await loginAccount(id);
    return result.account;
  }

  return getAccount(id);
}

/** Menghapus akun media sosial beserta post yang diimpor darinya. */
export async function deleteAccount(id: string): Promise<{ id: string; deletedPosts: number }> {
  const account = await prisma.socialAccount.findUnique({ where: { id } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const deleted = await prisma.socialPost.deleteMany({ where: { accountId: id } });
  await prisma.socialAccount.delete({ where: { id } });

  return { id, deletedPosts: deleted.count };
}

/**
 * Menjalankan login untuk sebuah akun.
 *
 * Instagram & Threads memerlukan sesi; Facebook tidak mendukung publish lewat
 * modul opensource sehingga tetap berstatus DISCONNECTED dengan penjelasan.
 */
export async function loginAccount(
  id: string
): Promise<{ account: SocialAccountView; session: SocialSessionState }> {
  const account = await prisma.socialAccount.findUnique({ where: { id } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const password = account.credentials ? decryptSecret(account.credentials) : null;

  try {
    let profile: SocialProfile;
    let sessionState: unknown = null;
    let externalUserId: string | null = account.externalUserId;

    if (account.platform === "THREADS") {
      if (!password) {
        throw ApiError.badRequest("Password Threads belum disimpan pada akun ini.");
      }
      const result = await loginThreads(account.username, password);
      sessionState = result.sessionState;
      externalUserId = result.userId || externalUserId;
      profile = await fetchThreadsProfile(account.username);
    } else if (account.platform === "INSTAGRAM") {
      if (!password) {
        throw ApiError.badRequest("Password Instagram belum disimpan pada akun ini.");
      }
      const result = await loginInstagram(account.username, password);
      sessionState = result.sessionState;
      externalUserId = result.userId || externalUserId;
      profile = await fetchInstagramProfile(account.username);
    } else {
      // Facebook: hanya scraping metadata profil, tanpa sesi.
      profile = await fetchFacebookProfile(account.username);
    }

    await prisma.socialAccount.update({
      where: { id },
      data: {
        externalUserId,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        sessionState: sessionState ? encryptJson(sessionState) : null,
        sessionStatus: "CONNECTED",
        statusMessage: null,
        lastSyncedAt: new Date(),
      },
    });

    const session = await readAccountSession(id);
    return { account: await getAccount(id), session };
  } catch (error) {
    const message = safeErrorMessage(error);
    await prisma.socialAccount.update({
      where: { id },
      data: { sessionStatus: "ERROR", statusMessage: message },
    });
    throw error instanceof ApiError
      ? error
      : ApiError.badRequest(`Login ${account.platform} gagal: ${message}`);
  }
}

/** Menghapus sesi login yang tersimpan pada akun. */
export async function logoutAccount(id: string): Promise<SocialAccountView> {
  const account = await prisma.socialAccount.findUnique({ where: { id } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  await prisma.socialAccount.update({
    where: { id },
    data: {
      sessionState: null,
      sessionStatus: "DISCONNECTED",
      statusMessage: "Sesi logout.",
    },
  });

  return getAccount(id);
}

/* -------------------------------------------------------------------------
 * Post
 * ---------------------------------------------------------------------- */

/** Daftar post tersimpan dengan paginasi. */
export async function listPosts(query: {
  platform?: SocialPlatform;
  accountId?: string;
  search?: string;
  page: number;
  limit: number;
}): Promise<{
  data: Array<{
    id: string;
    platform: SocialPlatform;
    externalId: string;
    url: string;
    authorHandle: string | null;
    authorName: string | null;
    caption: string | null;
    mediaUrl: string | null;
    thumbnailUrl: string | null;
    likeCount: number | null;
    commentCount: number | null;
    repostCount: number | null;
    viewCount: number | null;
    postedAt: string | null;
    publishedAt: string;
  }>;
  meta: { total: number; page: number; limit: number; totalPages: number };
}> {
  const where: Prisma.SocialPostWhereInput = {};
  if (query.platform) where.platform = query.platform;
  if (query.accountId) where.accountId = query.accountId;
  if (query.search) {
    where.OR = [
      { caption: { contains: query.search, mode: "insensitive" } },
      { authorHandle: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.socialPost.findMany({
      where,
      orderBy: [{ postedAt: "desc" }, { publishedAt: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.socialPost.count({ where }),
  ]);

  return {
    data: rows.map((row) => ({
      id: row.id,
      platform: row.platform,
      externalId: row.externalId,
      url: row.url,
      authorHandle: row.authorHandle,
      authorName: row.authorName,
      caption: row.caption,
      mediaUrl: row.mediaUrl,
      thumbnailUrl: row.thumbnailUrl,
      likeCount: row.likeCount,
      commentCount: row.commentCount,
      repostCount: row.repostCount,
      viewCount: row.viewCount,
      postedAt: row.postedAt?.toISOString() ?? null,
      publishedAt: row.publishedAt.toISOString(),
    })),
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/**
 * Mempublikasikan post ke sebuah akun.
 *
 * Thread: teks + gambar/link. Instagram: foto + keterangan. Facebook tidak
 * didukung oleh modul opensource (butuh app review Graph API).
 */
export async function publishPost(
  accountId: string,
  input: { text: string; imageUrl?: string | null; linkUrl?: string | null }
): Promise<{ externalId: string; url: string; platform: SocialPlatform }> {
  const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
  if (!account) throw ApiError.notFound("Akun media sosial tidak ditemukan.");

  const password = account.credentials ? decryptSecret(account.credentials) : null;
  const sessionState = account.sessionState ? decryptJson(account.sessionState) : null;

  let result: SocialPublishResult;

  if (account.platform === "THREADS") {
    if (!password && !sessionState) {
      throw ApiError.badRequest("Threads memerlukan login sebelum publish.");
    }
    result = await publishThreadsPost(
      {
        username: account.username,
        password: password ?? undefined,
        token: (sessionState as { token?: string } | null)?.token,
        deviceId: (sessionState as { deviceId?: string } | null)?.deviceId,
      },
      { text: input.text, imageUrl: input.imageUrl, linkUrl: input.linkUrl }
    );
  } else if (account.platform === "INSTAGRAM") {
    if (!password && !sessionState) {
      throw ApiError.badRequest("Instagram memerlukan login sebelum publish.");
    }
    result = await publishInstagramPost(
      { username: account.username, password: password ?? undefined, sessionState },
      { text: input.text, imageUrl: input.imageUrl }
    );
  } else {
    throw ApiError.badRequest(
      "Publish Facebook belum didukung modul opensource. Gunakan token Graph API melalui koneksi FACEBOOK_META."
    );
  }

  await prisma.socialAccount.update({
    where: { id: accountId },
    data: { lastUsedAt: new Date() },
  });

  // Simpan juga ke daftar post agar riwayat terlihat di panel.
  await persistPosts(account.platform, account.id, [
    {
      externalId: result.externalId,
      url: result.url,
      authorHandle: account.username,
      authorName: account.displayName,
      caption: input.text,
      mediaUrl: input.imageUrl ?? null,
      thumbnailUrl: input.imageUrl ?? null,
      likeCount: null,
      commentCount: null,
      repostCount: null,
      viewCount: null,
      postedAt: new Date(),
      raw: { publishedBy: "sanata-panel" },
    },
  ]);

  return { ...result, platform: account.platform };
}

/** Scraping satu URL halaman publik. */
export async function scrapeUrl(input: {
  url: string;
  platform?: SocialPlatform;
}): Promise<{
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  postLinks: string[];
  text: string | null;
}> {
  const result = await scrapePublicPage(input.url);
  return { url: input.url, ...result };
}

/** Daftar platform beserta kapabilitasnya untuk ditampilkan di UI. */
export function listPlatforms(): Array<{
  platform: SocialPlatform;
  label: string;
  module: string;
  canRead: boolean;
  canPublish: boolean;
  requiresLogin: boolean;
  notes: string;
}> {
  return [
    {
      platform: "THREADS",
      label: "Threads",
      module: "threads-api (MIT)",
      canRead: true,
      canPublish: true,
      requiresLogin: true,
      notes: "Baca & tulis post. Login memakai username/password akun Threads Sanata.",
    },
    {
      platform: "INSTAGRAM",
      label: "Instagram",
      module: "instagram-private-api (MIT)",
      canRead: true,
      canPublish: true,
      requiresLogin: true,
      notes: "Baca profil & feed, unggah foto. Feed publik tetap bisa tanpa login.",
    },
    {
      platform: "FACEBOOK",
      label: "Facebook",
      module: "puppeteer (Apache-2.0)",
      canRead: true,
      canPublish: false,
      requiresLogin: false,
      notes: "Hanya metadata profil — timeline Facebook berada di balik login wall. Publish lewat Graph API.",
    },
  ];
}
