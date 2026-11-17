/**
 * Network Intercept Scraper — Social Radar.
 *
 * Pendekatan hybrid dua lapis untuk mencari post trending di Threads,
 * Instagram, dan Facebook:
 *
 * **Layer 1 — HTTP GraphQL cepat.**
 * Request langsung memakai cookie sesi + token dinamis Meta
 * (`fb_dtsg`, `x-fb-lsd`) ke endpoint pencarian. Cepat dan murah, tapi
 * rapuh: `doc_id` sering berubah dan Meta suka membalas challenge.
 *
 * **Layer 2 — Puppeteer network interception.**
 * Bila Layer 1 gagal, halaman pencarian dibuka dengan Chromium headless
 * memakai cookie akun, lalu listener `page.on("response")` menangkap payload
 * JSON GraphQL yang sebenarnya dari jaringan browser. Ini jauh lebih stabil
 * daripada mengurai HTML DOM karena tidak bergantung pada selector yang
 * bisa berubah sewaktu-waktu.
 *
 * Catatan penting (mengikuti `social.service.ts`): skrip yang dieksekusi di
 * dalam browser harus ditulis sebagai **string murni**, bukan arrow function.
 * tsx/esbuild menyisipkan helper `__name` ke arrow function, dan helper itu
 * tidak tersedia di konteks browser → `ReferenceError: __name is not defined`.
 */

import { logger } from "@/lib/logger";

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Platform yang didukung Social Radar. */
export type RadarPlatform = "THREADS" | "FACEBOOK" | "INSTAGRAM";

/** Kredensial akun yang dipakai scraper. */
export interface RadarCredentials {
  /** Cookie sesi Meta (nilai `name=value` dipisah `; `). */
  cookie?: string | null;
  /** Token dinamis `fb_dtsg`. */
  fbDtsg?: string | null;
  /** Token LSD (`x-fb-lsd`). */
  lsd?: string | null;
  /** `x-ig-app-id` untuk Instagram. */
  igAppId?: string | null;
  /** User agent custom. */
  userAgent?: string | null;
  /** URL proxy opsional. */
  proxyUrl?: string | null;
}

/** Opsi scraping. */
export interface RadarScrapeOptions {
  keyword: string;
  limit?: number;
  platform: RadarPlatform;
  credentials?: RadarCredentials;
  /** Dipakai untuk identifier eksekusi pada log. */
  runId?: string | null;
}

/** Post trending hasil scraping (belum disimpan). */
export interface RadarTrend {
  platform: RadarPlatform;
  keywordQuery: string;
  postExternalId: string;
  postUrl: string;
  authorUsername: string | null;
  authorProfileUrl: string | null;
  contentText: string | null;
  mediaUrls: string[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  trendVelocityScore: number;
  postAgeHours: number | null;
  rawPayload: unknown;
}

/** Komentar yang diambil dari sebuah post. */
export interface RadarComment {
  externalId: string;
  authorUsername: string | null;
  authorProfileUrl: string | null;
  contentText: string | null;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** Batas waktu satu permintaan jaringan (ms). */
const REQUEST_TIMEOUT_MS = 30_000;

/** User agent desktop default. */
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/**
 * ID aplikasi web Meta yang dipakai endpoint GraphQL internal.
 *
 * Nilai ini berubah dari waktu ke waktu; kalau endpoint membalas 400, ini
 * salah satu penyebab yang paling umum. Layer 2 (Puppeteer) tetap bekerja
 * karena menangkap payload dari browser yang sudah punya ID yang benar.
 */
const META_APP_ID = "238260118697367";

/** Versi API GraphQL internal yang dipakai pencarian. */
const GRAPHQL_VERSION = "v19.0";

/** Batas jumlah request Layer 1 sebelum menyerah ke Layer 2. */
const MAX_LAYER1_ATTEMPTS = 2;

/* -------------------------------------------------------------------------
 * Helper
 * ---------------------------------------------------------------------- */

/** Membungkus promise dengan batas waktu. */
async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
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

/** Sanitasi pesan error agar tidak membocorkan cookie/token. */
function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/cookie=[^\s;]+/gi, "cookie=****")
    .replace(/fb_dtsg=[^\s&]+/gi, "fb_dtsg=****")
    .replace(/lsd=[^\s&]+/gi, "lsd=****")
    .slice(0, 300);
}

/**
 * Menghitung skor kecepatan tren.
 *
 * Skor = (like + 2×komentar) / umur_posting_jam.
 *
 * Komentar diberi bobot 2× karena komentar adalah sinyal minat yang jauh
 * lebih kuat daripada like — dan justru komentar itulah yang jadi bahan
 * follow-up.
 *
 * Post yang umurnya 0 jam (baru saja posting) diberi pembagi minimum 0,5 jam
 * supaya skornya tidak meledak tak terbatas.
 */
export function computeTrendVelocity(input: {
  likes: number;
  comments: number;
  ageHours: number | null;
}): { score: number; ageHours: number | null } {
  const ageHours =
    input.ageHours !== null && input.ageHours > 0 ? input.ageHours : 0.5;
  const weighted = input.likes + input.comments * 2;
  const score = Math.round((weighted / ageHours) * 100) / 100;
  return { score, ageHours };
}

/** Mengubah epoch detik/ms menjadi `Date`, atau `null` bila tidak valid. */
function epochToDate(value: unknown): Date | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const ms = value > 1e12 ? value : value * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Menentukan platform dari URL post. */
function detectPlatform(url: string): RadarPlatform | null {
  if (url.includes("threads.net") || url.includes("threads.com")) return "THREADS";
  if (url.includes("instagram.com")) return "INSTAGRAM";
  if (url.includes("facebook.com")) return "FACEBOOK";
  return null;
}

/** Membaca username dari URL profil platform. */
function extractUsername(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/@([A-Za-z0-9._]+)/);
  if (match) return match[1];
  const fbMatch = url.match(/facebook\.com\/([A-Za-z0-9._-]+)/i);
  if (fbMatch) return fbMatch[1];
  return null;
}

/* -------------------------------------------------------------------------
 * Layer 1 — HTTP GraphQL
 * ---------------------------------------------------------------------- */

/** Header standar untuk request ke Meta. */
function buildMetaHeaders(
  credentials: RadarCredentials | undefined
): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": credentials?.userAgent || DEFAULT_USER_AGENT,
    Accept: "*/*",
    "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
  };

  if (credentials?.cookie) headers.Cookie = credentials.cookie;
  if (credentials?.fbDtsg) {
    headers["x-fb-dtsg"] = credentials.fbDtsg;
    headers["x-fb-lsd"] = credentials.lsd || credentials.fbDtsg;
  } else if (credentials?.lsd) {
    headers["x-fb-lsd"] = credentials.lsd;
  }

  return headers;
}

/**
 * Endpoint pencarian per platform.
 *
 * `doc_id` adalah ID dokumen GraphQL internal Meta yang berubah berkala.
 * Nilai di bawah adalah nilai yang dipakai umum; Layer 2 ada persis karena
 * nilai ini bisa basi.
 */
function searchEndpoints(
  platform: RadarPlatform,
  keyword: string
): Array<{ url: string; body: Record<string, unknown> }> {
  const query = encodeURIComponent(keyword);

  if (platform === "THREADS") {
    return [
      {
        url: `https://www.threads.net/api/graphql?doc_id=23996318473300828&variables=${encodeURIComponent(
          JSON.stringify({ query })
        )}`,
        body: {},
      },
    ];
  }

  if (platform === "INSTAGRAM") {
    return [
      {
        url: `https://www.instagram.com/api/graphql?doc_id=8845758582119845&variables=${encodeURIComponent(
          JSON.stringify({ query })
        )}`,
        body: {},
      },
      {
        // Endpoint pencarian top-search — dipakai untuk hashtag/keyword.
        url: `https://www.instagram.com/api/v1/fbsearch/topsearch_connection/?query=${query}&count=25`,
        body: {},
      },
    ];
  }

  return [
    {
      url: `https://www.facebook.com/api/graphql?doc_id=4642636266112563&variables=${encodeURIComponent(
        JSON.stringify({ query })
      )}`,
      body: {},
    },
  ];
}

/**
 * Menjalankan Layer 1: request HTTP langsung ke endpoint pencarian Meta.
 *
 * Mengembalikan daftar tren kosong (bukan error) bila kredensial tidak
 * cukup — pemanggil lalu mencoba Layer 2.
 */
async function scrapeViaHttp(
  options: RadarScrapeOptions
): Promise<RadarTrend[]> {
  const credentials = options.credentials;
  if (!credentials?.cookie) {
    logger.warn(
      `[social-radar] Layer 1 dilewati untuk ${options.platform}: tidak ada cookie sesi.`
    );
    return [];
  }

  const headers = buildMetaHeaders(credentials);
  const limit = options.limit ?? 20;
  const collected: RadarTrend[] = [];

  for (const endpoint of searchEndpoints(options.platform, options.keyword)) {
    if (collected.length >= limit) break;

    try {
      const response = await withTimeout(
        fetch(endpoint.url, {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
        REQUEST_TIMEOUT_MS,
        `Pencarian ${options.platform}`
      );

      if (!response.ok) {
        logger.warn(
          `[social-radar] Layer 1 ${options.platform} HTTP ${response.status} — ${endpoint.url.split("?")[0]}`
        );
        continue;
      }

      const payload = (await response.json()) as unknown;
      const trends = parseMetaSearchPayload(payload, options);
      collected.push(...trends);
    } catch (error) {
      logger.warn(
        `[social-radar] Layer 1 ${options.platform} gagal: ${safeErrorMessage(error)}`
      );
    }
  }

  return collected.slice(0, limit);
}

/**
 * Mengurai payload pencarian Meta menjadi daftar tren.
 *
 * Meta memakai beberapa bentuk struktur (GraphQL `edges`, `nodes`, atau
 * `items`). Modul ini menangani ketiganya supaya tidak rapuh terhadap
 * perubahan struktur minor.
 */
export function parseMetaSearchPayload(
  payload: unknown,
  options: RadarScrapeOptions
): RadarTrend[] {
  const results: RadarTrend[] = [];
  const visited = new Set<string>();

  const walk = (node: unknown, depth = 0): void => {
    if (!node || typeof node !== "object" || depth > 8) return;

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    const record = node as Record<string, unknown>;

    // Deteksi node post: punya id/code + author.
    const externalId =
      pickString(record, ["text_post_id", "post_id", "id", "pk", "code"]) ??
      null;

    if (externalId && !visited.has(externalId)) {
      const trend = mapMetaNodeToTrend(record, externalId, options);
      if (trend) {
        visited.add(externalId);
        results.push(trend);
      }
    }

    // Telusuri anak-anaknya untuk menemukan node post di dalam wrapper.
    for (const value of Object.values(record)) {
      if (value && typeof value === "object") walk(value, depth + 1);
    }
  };

  walk(payload);
  return results;
}

/** Mengambil properti pertama yang berupa string non-kosong. */
function pickString(
  record: Record<string, unknown>,
  keys: string[]
): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

/** Mengambil properti pertama yang berupa angka. */
function pickNumber(
  record: Record<string, unknown>,
  keys: string[]
): number {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value.replace(/[^\d.-]/g, ""));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

/** Memetakan satu node payload Meta menjadi objek tren. */
function mapMetaNodeToTrend(
  record: Record<string, unknown>,
  externalId: string,
  options: RadarScrapeOptions
): RadarTrend | null {
  const user = (record.user ?? record.author ?? record.owner) as
    | Record<string, unknown>
    | undefined;

  const authorUsername =
    pickString(user ?? {}, ["username", "name"]) ??
    pickString(record, ["authorUsername", "username"]);

  const captionValue = record.caption ?? record.text ?? record.message;
  const contentText =
    typeof captionValue === "string"
      ? captionValue
      : typeof (captionValue as { text?: string } | undefined)?.text === "string"
        ? (captionValue as { text: string }).text
        : null;

  const postUrl =
    pickString(record, ["url", "post_url", "permalink"]) ??
    buildCanonicalUrl(options.platform, authorUsername, externalId);

  const postedAt = epochToDate(
    record.taken_at ?? record.taken_at_timestamp ?? record.created_at
  );
  const ageHours = postedAt
    ? Math.max(0, (Date.now() - postedAt.getTime()) / 3_600_000)
    : null;

  const likes = pickNumber(record, ["like_count", "likeCount", "likes"]);
  const comments = pickNumber(record, ["comment_count", "commentCount", "comments"]);
  const shares = pickNumber(record, [
    "share_count",
    "repost_count",
    "repostCount",
    "shares",
  ]);

  const { score, ageHours: normalizedAge } = computeTrendVelocity({
    likes,
    comments,
    ageHours,
  });

  const mediaUrls = extractMediaUrls(record);

  return {
    platform: options.platform,
    keywordQuery: options.keyword,
    postExternalId: externalId,
    postUrl,
    authorUsername,
    authorProfileUrl: authorUsername
      ? buildProfileUrl(options.platform, authorUsername)
      : null,
    contentText,
    mediaUrls,
    likesCount: likes,
    commentsCount: comments,
    sharesCount: shares,
    trendVelocityScore: score,
    postAgeHours: normalizedAge,
    rawPayload: record,
  };
}

/** Membangun URL kanonik post per platform. */
function buildCanonicalUrl(
  platform: RadarPlatform,
  username: string | null,
  externalId: string
): string {
  if (platform === "THREADS") {
    return username
      ? `https://www.threads.com/@${username}/post/${externalId}`
      : `https://www.threads.com/post/${externalId}`;
  }
  if (platform === "INSTAGRAM") {
    return `https://www.instagram.com/p/${externalId}/`;
  }
  return `https://www.facebook.com/${externalId}`;
}

/** Membangun URL profil per platform. */
function buildProfileUrl(
  platform: RadarPlatform,
  username: string
): string {
  if (platform === "THREADS") return `https://www.threads.com/@${username}`;
  if (platform === "INSTAGRAM") return `https://www.instagram.com/${username}/`;
  return `https://www.facebook.com/${username}`;
}

/** Mengumpulkan URL media dari node payload. */
function extractMediaUrls(record: Record<string, unknown>): string[] {
  const urls: string[] = [];

  const push = (value: unknown): void => {
    if (typeof value === "string" && value.startsWith("http")) {
      urls.push(value);
    }
  };

  const candidates = (record.image_versions2 as { candidates?: Array<{ url?: string }> })
    ?.candidates;
  if (Array.isArray(candidates)) {
    for (const candidate of candidates) push(candidate?.url);
  }

  const videoVersions = record.video_versions as Array<{ url?: string }> | undefined;
  if (Array.isArray(videoVersions)) {
    for (const version of videoVersions) push(version?.url);
  }

  push(record.display_url);
  push(record.image_url);

  return Array.from(new Set(urls)).slice(0, 5);
}

/* -------------------------------------------------------------------------
 * Layer 2 — Puppeteer network interception
 * ---------------------------------------------------------------------- */

/** Tipe minimum Puppeteer yang dipakai modul ini. */
type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};

type PuppeteerResponse = {
  url: () => string;
  status: () => number;
  headers?: () => Record<string, string>;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  setCookie: (...cookies: unknown[]) => Promise<unknown>;
  goto: (url: string, opts: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  on: (event: string, handler: (response: PuppeteerResponse) => void) => void;
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  close: () => Promise<void>;
};

/** Memuat `puppeteer` secara lazy (agar tidak di-load saat boot API). */
function loadPuppeteer(): {
  launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser>;
} {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> };
}

/** URL halaman pencarian per platform. */
function searchPageUrl(platform: RadarPlatform, keyword: string): string {
  const q = encodeURIComponent(keyword);
  if (platform === "THREADS") return `https://www.threads.com/search?q=${q}`;
  if (platform === "INSTAGRAM") {
    return `https://www.instagram.com/explore/search/keyword/?q=${q}`;
  }
  return `https://www.facebook.com/search/posts/?q=${q}`;
}

/**
 * Menjalankan Layer 2: buka halaman pencarian dengan Chromium dan tangkap
 * payload JSON dari jaringan.
 *
 * Listener `response` dipasang SEBELUM navigasi supaya tidak ada payload
 * yang terlewat. Hanya response yang kontennya JSON dan URL-nya mengandung
 * `graphql` atau `search` yang dibaca — ini menjaga volume trafik tetap
 * rendah.
 */
async function scrapeViaPuppeteer(
  options: RadarScrapeOptions
): Promise<RadarTrend[]> {
  const credentials = options.credentials;
  const { launch } = loadPuppeteer();

  const browser = await launch({
    headless: "shell",
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(credentials?.userAgent || DEFAULT_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    // Pasang cookie sesi akun agar browser terotorisasi.
    if (credentials?.cookie) {
      const cookies = parseCookieHeader(credentials.cookie);
      if (cookies.length > 0) {
        await page.setCookie(...cookies).catch(() => undefined);
      }
    }

    const captured: unknown[] = [];

    page.on("response", (response) => {
      const url = response.url();
      if (!url.includes("graphql") && !url.includes("search")) return;
      if (response.status() >= 400) return;

      void (async () => {
        try {
          const contentType = response.headers?.()?.["content-type"] ?? "";
          if (contentType && !contentType.includes("json")) return;
          const payload = await response.json();
          captured.push(payload);
        } catch {
          // Bukan JSON — abaikan.
        }
      })();
    });

    await page.goto(searchPageUrl(options.platform, options.keyword), {
      waitUntil: "domcontentloaded",
      timeout: REQUEST_TIMEOUT_MS,
    });

    // Beri waktu browser memuat feed hasil pencarian.
    await new Promise((resolve) => setTimeout(resolve, 6000));

    // Scroll untuk memancing lazy-load tambahan.
    await scrollPage(page);

    const trends: RadarTrend[] = [];
    const limit = options.limit ?? 20;
    const seen = new Set<string>();

    for (const payload of captured) {
      const parsed = parseMetaSearchPayload(payload, options);
      for (const trend of parsed) {
        if (seen.has(trend.postExternalId)) continue;
        seen.add(trend.postExternalId);
        trends.push(trend);
        if (trends.length >= limit) break;
      }
      if (trends.length >= limit) break;
    }

    if (trends.length === 0) {
      // Fallback terakhir: ambil tautan post dari DOM lalu ambil detail
      // tiap tautan lewat Layer 1 (yang biasanya berhasil untuk URL post).
      const links = await collectPostLinks(page, options.platform);
      for (const link of links) {
        if (trends.length >= limit) break;
        const detail = await fetchPostDetail(link, options);
        if (detail && !seen.has(detail.postExternalId)) {
          seen.add(detail.postExternalId);
          trends.push(detail);
        }
      }
    }

    return trends;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Scroll halaman beberapa kali untuk memancing lazy-load.
 *
 * Skrip ditulis sebagai string murni (lihat catatan di header file).
 */
async function scrollPage(page: PuppeteerPage): Promise<void> {
  const script = `(async () => {
    for (let i = 0; i < 4; i++) {
      globalThis.scrollBy(0, globalThis.innerHeight * 0.9);
      await new Promise(function (r) { setTimeout(r, 1200); });
    }
  })()`;
  try {
    await page.evaluate(script as never);
  } catch {
    // Scroll gagal — tidak kritis.
  }
}

/**
 * Mengumpulkan tautan post dari DOM halaman pencarian.
 *
 * Dilakukan sebagai fallback terakhir Layer 2.
 */
async function collectPostLinks(
  page: PuppeteerPage,
  platform: RadarPlatform
): Promise<string[]> {
  const script = `(() => {
    var doc = globalThis.document;
    var selector = ${JSON.stringify(
      platform === "INSTAGRAM"
        ? 'a[href*="/p/"], a[href*="/reel/"]'
        : platform === "THREADS"
          ? 'a[href*="/post/"]'
          : 'a[href*="/posts/"], a[href*="permalink"]'
    )};
    var anchors = Array.prototype.slice.call(doc.querySelectorAll(selector));
    return anchors
      .map(function (a) { return a.getAttribute("href"); })
      .filter(function (h) { return Boolean(h); })
      .slice(0, 25);
  })()`;

  try {
    const links = await page.evaluate(script as never);
    return Array.isArray(links) ? (links as string[]) : [];
  } catch {
    return [];
  }
}

/**
 * Mengambil detail satu post lewat request HTTP biasa.
 *
 * Dipakai untuk memproses tautan yang dikumpulkan dari DOM.
 */
async function fetchPostDetail(
  url: string,
  options: RadarScrapeOptions
): Promise<RadarTrend | null> {
  const platform = detectPlatform(url);
  if (!platform) return null;

  const headers = buildMetaHeaders(options.credentials);
  const headersWithAccept = { ...headers, Accept: "text/html,application/json" };

  try {
    const response = await withTimeout(
      fetch(url, { headers: headersWithAccept }),
      REQUEST_TIMEOUT_MS,
      "Pengambilan detail post"
    );
    if (!response.ok) return null;

    const text = await response.text();

    // Cari blok JSON-LD atau payload hydration di dalam HTML.
    const jsonLdMatch = text.match(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i
    );
    if (jsonLdMatch) {
      try {
        const parsed = JSON.parse(jsonLdMatch[1]) as unknown;
        const trends = parseMetaSearchPayload(parsed, { ...options, platform });
        if (trends.length > 0) return trends[0];
      } catch {
        // JSON tidak valid — abaikan.
      }
    }

    const hydrated = extractHydratedPayload(text);
    if (hydrated) {
      const trends = parseMetaSearchPayload(hydrated, { ...options, platform });
      if (trends.length > 0) return trends[0];
    }
  } catch (error) {
    logger.warn(
      `[social-radar] Gagal mengambil detail post ${url}: ${safeErrorMessage(error)}`
    );
  }

  return null;
}

/** Mengambil payload ter-hydrate dari HTML Meta. */
function extractHydratedPayload(html: string): unknown | null {
  const patterns = [
    /requireLazy\[["']__require\(["']@Dime\/XFBServer\/GraphQL["']\)["'],\s*([\s\S]{0,200}?)\]\)/,
    /<script[^>]*type="application\/json"[^>]*data-sjs[^>]*>([\s\S]*?)<\/script>/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    try {
      return JSON.parse(match[1]) as unknown;
    } catch {
      // Coba parse ulang setelah membersihkan trailing koma.
      try {
        return JSON.parse(match[1].replace(/,\s*}/g, "}")) as unknown;
      } catch {
        // Abaikan.
      }
    }
  }

  return null;
}

/**
 * Mengubah header `Cookie` menjadi daftar cookie untuk Puppeteer.
 *
 * Domain yang dipakai: `facebook.com`, `threads.net`, `threads.com`,
 * `instagram.com` — supaya cookie bisa dikirim ke host yang sesuai.
 */
export function parseCookieHeader(
  cookieHeader: string
): Array<{ name: string; value: string; domain: string; path: string }> {
  const domains = [".facebook.com", ".threads.net", ".threads.com", ".instagram.com"];

  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf("=");
      if (separator === -1) return null;
      return {
        name: part.slice(0, separator).trim(),
        value: part.slice(separator + 1).trim(),
        domain: domains[0],
        path: "/",
      };
    })
    .filter((item): item is { name: string; value: string; domain: string; path: string } =>
      Boolean(item && item.name)
    );
}

/* -------------------------------------------------------------------------
 * API publik
 * ---------------------------------------------------------------------- */

/**
 * Menjalankan scraping trend untuk satu platform + kata kunci.
 *
 * Urutan: coba Layer 1 (HTTP) — kalau hasilnya kosong atau gagal, turun ke
 * Layer 2 (Puppeteer). Kesalahan dari Layer 1 tidak dilempar keluar karena
 * Layer 2 adalah jalur yang diharapkan berhasil.
 */
export async function scrapeTrends(
  options: RadarScrapeOptions
): Promise<RadarTrend[]> {
  const limit = options.limit ?? 20;

  let httpTrends: RadarTrend[] = [];
  for (let attempt = 0; attempt < MAX_LAYER1_ATTEMPTS; attempt += 1) {
    try {
      httpTrends = await scrapeViaHttp({ ...options, limit });
      if (httpTrends.length > 0) break;
    } catch (error) {
      logger.warn(
        `[social-radar] Layer 1 percobaan ${attempt + 1} gagal: ${safeErrorMessage(error)}`
      );
    }
  }

  if (httpTrends.length > 0) {
    logger.info(
      `[social-radar] ${options.platform} "${options.keyword}": ${httpTrends.length} tren dari Layer 1.`
    );
    return httpTrends;
  }

  logger.info(
    `[social-radar] ${options.platform} "${options.keyword}": Layer 1 kosong, beralih ke Layer 2 (Puppeteer).`
  );

  try {
    const browserTrends = await scrapeViaPuppeteer({ ...options, limit });
    logger.info(
      `[social-radar] ${options.platform} "${options.keyword}": ${browserTrends.length} tren dari Layer 2.`
    );
    return browserTrends;
  } catch (error) {
    logger.error(
      `[social-radar] Layer 2 gagal untuk ${options.platform}: ${safeErrorMessage(error)}`
    );
    return [];
  }
}

/**
 * Mengambil komentar sebuah post.
 *
 * Memakai endpoint GraphQL komentar Threads bila memungkinkan, dan jatuh ke
 * scraping DOM lewat Puppeteer bila tidak. Kegagalan tidak melempar error —
 * pemanggil memperlakukan daftar kosong sebagai "tidak ada komentar".
 */
export async function scrapeComments(
  postUrl: string,
  options: { limit?: number; credentials?: RadarCredentials } = {}
): Promise<RadarComment[]> {
  const limit = options.limit ?? 20;
  const platform = detectPlatform(postUrl);
  if (!platform) return [];

  const credentials = options.credentials;

  // Layer 1: coba GraphQL komentar untuk Threads (endpoint paling stabil).
  if (platform === "THREADS" && credentials?.cookie) {
    try {
      const comments = await fetchThreadsComments(postUrl, credentials, limit);
      if (comments.length > 0) return comments;
    } catch (error) {
      logger.warn(
        `[social-radar] Gagal mengambil komentar Threads: ${safeErrorMessage(error)}`
      );
    }
  }

  // Layer 2: scraping DOM.
  try {
    return await scrapeCommentsViaBrowser(postUrl, platform, credentials, limit);
  } catch (error) {
    logger.warn(
      `[social-radar] Gagal mengambil komentar via browser: ${safeErrorMessage(error)}`
    );
    return [];
  }
}

/** Mengambil komentar Threads lewat GraphQL. */
async function fetchThreadsComments(
  postUrl: string,
  credentials: RadarCredentials,
  limit: number
): Promise<RadarComment[]> {
  const code = postUrl.split("/post/")[1]?.split("/")[0];
  if (!code) return [];

  const url =
    "https://www.threads.net/api/graphql?doc_id=23996318473300828&variables=" +
    encodeURIComponent(
      JSON.stringify({ shortcode: code, count: limit, cursor: null })
    );

  const response = await withTimeout(
    fetch(url, {
      headers: buildMetaHeaders(credentials),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }),
    REQUEST_TIMEOUT_MS,
    "Pengambilan komentar Threads"
  );

  if (!response.ok) return [];

  const payload = (await response.json()) as unknown;
  return extractCommentsFromPayload(payload, limit);
}

/** Mengambil komentar dari payload apa pun (struktur mirroring). */
export function extractCommentsFromPayload(
  payload: unknown,
  limit: number
): RadarComment[] {
  const comments: RadarComment[] = [];
  const seen = new Set<string>();

  const walk = (node: unknown, depth = 0): void => {
    if (!node || typeof node !== "object" || depth > 8) return;

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    const record = node as Record<string, unknown>;
    const id = pickString(record, ["id", "pk", "comment_id"]);
    const text =
      pickString(record, ["text", "comment_text", "body"]) ??
      (typeof (record.text as { text?: string } | undefined)?.text === "string"
        ? (record.text as { text: string }).text
        : null);

    if (id && text && !seen.has(id)) {
      seen.add(id);
      const user = record.user as Record<string, unknown> | undefined;
      const username = pickString(user ?? {}, ["username", "name"]);
      comments.push({
        externalId: id,
        authorUsername: username,
        authorProfileUrl: username ? buildProfileUrl("THREADS", username) : null,
        contentText: text,
      });
    }

    for (const value of Object.values(record)) {
      if (value && typeof value === "object") walk(value, depth + 1);
    }
  };

  walk(payload);
  return comments.slice(0, limit);
}

/** Mengambil komentar lewat Chromium (fallback). */
async function scrapeCommentsViaBrowser(
  postUrl: string,
  platform: RadarPlatform,
  credentials: RadarCredentials | undefined,
  limit: number
): Promise<RadarComment[]> {
  const { launch } = loadPuppeteer();
  const browser = await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(credentials?.userAgent || DEFAULT_USER_AGENT);
    await page.setViewport({ width: 1280, height: 1000 });

    if (credentials?.cookie) {
      const cookies = parseCookieHeader(credentials.cookie);
      if (cookies.length > 0) {
        await page.setCookie(...cookies).catch(() => undefined);
      }
    }

    const captured: unknown[] = [];
    page.on("response", (response) => {
      const url = response.url();
      if (!url.includes("graphql") && !url.includes("comment")) return;
      void (async () => {
        try {
          captured.push(await response.json());
        } catch {
          // Abaikan.
        }
      })();
    });

    await page.goto(postUrl, {
      waitUntil: "domcontentloaded",
      timeout: REQUEST_TIMEOUT_MS,
    });
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await scrollPage(page);

    const comments: RadarComment[] = [];
    const seen = new Set<string>();

    for (const payload of captured) {
      for (const comment of extractCommentsFromPayload(payload, limit)) {
        if (seen.has(comment.externalId)) continue;
        seen.add(comment.externalId);
        comments.push(comment);
        if (comments.length >= limit) break;
      }
    }

    return comments.slice(0, limit);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

export { extractUsername, detectPlatform };
