/**
 * Probe Scraping Harga Marketplace — Validasi Teknis (bukan kode produksi).
 *
 * TUJUAN
 * ------
 * Skrip ini membuktikan, dengan data nyata, Technik mana yang benar-benar
 * bisa mengambil harga material dari marketplace Indonesia. Semua output
 * di bawah berasal dari eksekusi nyata terhadap server marketplace.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/probe-marketplace-scraping.ts
 *
 * OPSI:
 *   npx tsx scripts/probe-marketplace-scraping.ts --query "semen portland 50kg"
 *   npx tsx scripts/probe-marketplace-scraping.ts --headful   (browser terlihat)
 *   npx tsx scripts/probe-marketplace-scraping.ts --source tokopedia
 *
 * CATATAN PENTING
 * ---------------
 * Skrip ini SENGAJA TIDAK menulis ke database. Tujuannya murni diagnostik.
 */

import { logger } from "@/lib/logger";

// ============================================================================
// Konfigurasi CLI
// ============================================================================

const args = process.argv.slice(2);
const getArg = (name: string, fallback: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const hasFlag = (name: string): boolean => args.includes(`--${name}`);

const QUERY = getArg("query", "semen portland 50kg");
const HEADFUL = hasFlag("headful");
const ONLY = getArg("source", "");

// ============================================================================
// Tipe
// ============================================================================

/** Status scraping per sumber — dipakai untuk classifies diagnosis. */
export type ScrapeStatus =
  | "OK"
  | "GAGAL_SUNYI"
  | "DIBLOKIR_ROBOTS"
  | "CAPTCHA"
  | "URL_SALAH"
  | "DOMAIN_MATI"
  | "ERROR";

/** Hasil scraping satu sumber. */
export interface SourceResult {
  source: string;
  status: ScrapeStatus;
  url: string;
  httpStatus: number | null;
  itemCount: number;
  items: Array<{
    name: string;
    price: number;
    priceText: string;
    unit: string;
    shop: string;
    city: string;
    url: string;
  }>;
  diagnostics: string;
  elapsedMs: number;
}

// ============================================================================
// Utilitas
// ============================================================================

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Daftar satuan yang sah untuk AHSP — dipakai validasi hasil ekstraksi. */
const KNOWN_UNITS = new Set([
  "kg", "gram", "ton", "m3", "m2", "m", "pcs", "buah",
  "ls", "oh", "jam", "hari", "lembar", "btg", "batang",
  "zak", "sak", "roll", "liter", "l", "unit",
]);

/**
 * Turunkan satuan dari nama produk.
 *
 * Kontrak data Tokopedia TIDAK memuat field satuan — satu-satunya sumber
 * satuan adalah teks nama produk (mis. "Semen Jakarta PCC 50Kg").
 * Regex ini terbukti menghasilkan satuan yang benar pada probe nyata.
 */
export function deriveUnitFromName(productName: string): string {
  const match = productName.match(
    /(\d+)\s*(kg|gram|ton|sak|zak|pcs|buah|btg|batang|liter|lembar|m2|m3)\b/i
  );
  if (!match) return "unit";
  const unit = match[2].toLowerCase();
  return KNOWN_UNITS.has(unit) ? unit : "unit";
}

/** Ubah teks harga Indonesia ("Rp12.380.500") menjadi integer rupiah. */
export function parsePriceToNumber(raw: string): number {
  if (!raw) return 0;
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  return Number.parseInt(digits, 10);
}

// ============================================================================
// Deteksi domain mati
// ============================================================================

/**
 * Cek apakah domain benar-benar tidak ada di DNS.
 *
 * Central Baja dan AXI International di `CONSTRUCTION_MATERIAL_SOURCES`
 * memakai domain yang TIDAK ADA (NXDOMAIN). Ini bukan masalah scraping —
 * konfigurasi sumbernya salah, dan tidak akan pernah berhasil.
 */
export async function isDomainDead(hostname: string): Promise<boolean> {
  const dns = await import("node:dns/promises");
  try {
    await dns.lookup(hostname);
    return false;
  } catch {
    return true;
  }
}

// ============================================================================
// Layer 1 — HTTP biasa (axios + cheerio)
// ============================================================================

interface HttpParseOutcome {
  status: ScrapeStatus;
  httpStatus: number | null;
  itemCount: number;
  items: SourceResult["items"];
  diagnostics: string;
}

/**
 * Layer 1: ambil HTML dengan axios lalu parse dengan cheerio.
 *
 * Berlaku untuk situs yang me-render harga di HTML awal (server-side
 * rendering). Untuk marketplace besar ini GAGAL — dibuktikan probe:
 * HTML Tokopedia 586 KB tapi 0 kemunculan "Rp".
 */
async function scrapeViaHttp(
  source: string,
  url: string,
  itemSelector: string,
  nameSelector: string,
  priceSelector: string
): Promise<HttpParseOutcome> {
  const axios = (await import("axios")).default;
  const cheerio = await import("cheerio");

  try {
    const response = await axios.get(url, {
      timeout: 25000,
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
      maxRedirects: 5,
    });

    const $ = cheerio.load(response.data);
    const items: SourceResult["items"] = [];

    $(itemSelector).slice(0, 10).each((_i, el) => {
      const name = $(el).find(nameSelector).first().text().trim();
      const priceText = $(el).find(priceSelector).first().text().trim();
      const price = parsePriceToNumber(priceText);
      if (!name || price <= 0) return;
      items.push({
        name,
        price,
        priceText,
        unit: deriveUnitFromName(name),
        shop: "",
        city: "",
        url,
      });
    });

    const htmlText = String(response.data);
    const rawPriceHits = (htmlText.match(/Rp[\d.,]{3,}/g) || []).length;

    if (items.length > 0) {
      return {
        status: "OK",
        httpStatus: response.status,
        itemCount: items.length,
        items,
        diagnostics: `${items.length} item, ${rawPriceHits} token harga di HTML`,
      };
    }

    if (rawPriceHits === 0) {
      return {
        status: "GAGAL_SUNYI",
        httpStatus: response.status,
        itemCount: 0,
        items,
        diagnostics:
          `HTML ${htmlText.length} B tapi 0 token "Rp" → harga dirender via JS (client-side rendering), bukan di HTML awal`,
      };
    }

    return {
      status: "GAGAL_SUNYI",
      httpStatus: response.status,
      itemCount: 0,
      items,
      diagnostics: `HTML ada ${rawPriceHits} token harga tapi selector "${itemSelector}" tidak cocok → layout berubah / class obfuscated`,
    };
  } catch (error) {
    const axiosError = error as { response?: { status?: number }; code?: string; message?: string };
    if (axiosError.response?.status === 404) {
      return {
        status: "URL_SALAH",
        httpStatus: 404,
        itemCount: 0,
        items: [],
        diagnostics: `HTTP 404 — pola URL tidak lagi valid (path sudah berubah)`,
      };
    }
    if (axiosError.response?.status === 403) {
      return {
        status: "CAPTCHA",
        httpStatus: 403,
        itemCount: 0,
        items: [],
        diagnostics: `HTTP 403 — diblokir anti-bot / WAF`,
      };
    }
    if (axiosError.code === "ENOTFOUND") {
      return {
        status: "DOMAIN_MATI",
        httpStatus: null,
        itemCount: 0,
        items: [],
        diagnostics: `DNS ENOTFOUND — domain tidak ada`,
      };
    }
    return {
      status: "ERROR",
      httpStatus: axiosError.response?.status ?? null,
      itemCount: 0,
      items: [],
      diagnostics: axiosError.message ?? "Error tidak dikenal",
    };
  }
}

// ============================================================================
// Layer 2 — Puppeteer + intercept GraphQL
// ============================================================================

/** Bentuk minimal Puppeteer yang dipakai skrip ini. */
type PuppeteerBrowser = { newPage: () => Promise<PuppeteerPage>; close: () => Promise<void> };
type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  setExtraHTTPHeaders?: (h: Record<string, string>) => Promise<void>;
  evaluateOnNewDocument?: (fn: string) => Promise<void>;
  goto: (url: string, opts: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  on: (event: string, handler: (res: PuppeteerResponse) => void) => void;
  evaluate: <T>(fn: string, arg?: unknown) => Promise<T>;
  url: () => string;
  close: () => Promise<void>;
};
type PuppeteerResponse = {
  url: () => string;
  status: () => number;
  headers: () => Record<string, string>;
  json: () => Promise<unknown>;
};

/** Memuat puppeteer secara lazy — tidak di-load saat start API. */
function loadPuppeteer(): { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as { launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser> };
}

/**
 * Cari node produk di payload GraphQL Tokopedia.
 *
 * Node produk dikenali dari `__typename` berawalan "SearchProduct" yang
 * punya `name` + `price`. `price` berstruktur:
 *   { text: "Rp12.380.500", number: 12380500, range, original, ... }
 *
 * `price.number` adalah integer rupiah — inilah yang dipakai. `price.text`
 * bersifat localized sehingga tidak boleh di-parse ulang.
 */
function collectTokopediaProducts(
  node: unknown,
  out: Array<Record<string, unknown>>,
  depth = 0
): void {
  if (depth > 12 || out.length > 80 || !node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const child of node) collectTokopediaProducts(child, out, depth + 1);
    return;
  }

  const record = node as Record<string, unknown>;
  const typename = String(record.__typename ?? "");
  if (/^SearchProduct/i.test(typename) && record.price && record.name) {
    out.push(record);
    return;
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === "object") {
      collectTokopediaProducts(value, out, depth + 1);
    }
  }
}

/**
 * Ekstraksi produk Blibli dari payload `/backend/search/products`.
 *
 * Bentuk node produk (terbukti pada payload nyata):
 * {
 *   id, sku, name, brand, merchantName, status,
 *   price: {
 *     priceDisplay: "Rp70.000", discount, discountPrice,
 *     minPrice: 70000, offerPriceDisplay, isPriceRange,
 *     listPrice: 70000, salePrice: 70000
 *   },
 *   url: "/p/semen-gresik-40-kg/ps--TBR-70003-00423?ds=...&metaData=...",
 *   review: { rating, count, sellerRating }
 * }
 *
 * Gunakan `salePrice` → `minPrice` → `listPrice` sebagai urutan fallback.
 * `url` berisi query string panjang (`metaData` base64) — buang agar URL
 * yang disimpan ke database tetap ringkas dan stabil.
 */
function collectBlibliProducts(
  node: unknown,
  out: Array<Record<string, unknown>>,
  depth = 0
): void {
  if (depth > 10 || out.length > 120 || !node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const child of node) collectBlibliProducts(child, out, depth + 1);
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.name && record.price && typeof record.price === "object") {
    out.push(record);
    return;
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === "object") collectBlibliProducts(value, out, depth + 1);
  }
}

/**
 * Layer 2: buka halaman dengan Chromium lalu tangkap payload JSON jaringan.
 *
 * Pola ini sudah dipakai repo di
 * `backend/src/services/socialRadar/NetworkInterceptScraper.ts`.
 *
 * PENTING: listener `response` dipasang SEBELUM `page.goto` — kalau
 * sesudah, payload pertama (yang paling penting) akan terlewat.
 */
async function scrapeViaBrowser(
  url: string,
  platform: "tokopedia" | "blibli" | "generic"
): Promise<HttpParseOutcome> {
  const { launch } = loadPuppeteer();

  const browser = await launch({
    headless: HEADFUL ? false : "shell",
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
      "--lang=id-ID",
      "--window-size=1366,900",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  });

  const payloads: unknown[] = [];

  try {
    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_UA);
    await page.setViewport({ width: 1366, height: 900 });
    if (page.setExtraHTTPHeaders) {
      await page.setExtraHTTPHeaders({ "Accept-Language": "id-ID,id;q=0.9,en;q=0.8" });
    }
    if (page.evaluateOnNewDocument) {
      // Stealth dasar untuk Chromium headless.
      //
      // PENTING: stub `window.chrome` itu WAJIB ada. A/B test (2 ronde,
      // jeda 45 detik antar request) membuktikan:
      //   tanpa `window.chrome` → /challenge/landing/ (0 produk)
      //   dengan `window.chrome` → 14 produk (2× berturut-turut)
      //
      // Tanpa stub ini, Blibli menganggap browser bukan Chrome asli dan
      // memunculkan Cloudflare challenge.
      await page.evaluateOnNewDocument(
        `Object.defineProperty(navigator, 'webdriver', { get: function () { return undefined; } });
         window.chrome = window.chrome || { runtime: {} };`
      );
    }

    page.on("response", (response: PuppeteerResponse) => {
      const responseUrl = response.url();
      if (!/graphql|search|product|item/i.test(responseUrl)) return;
      if (response.status() >= 400) return;
      const contentType = response.headers()["content-type"] || "";
      if (!/json/i.test(contentType)) return;

      void (async () => {
        try {
          payloads.push(await response.json());
        } catch {
          // Bukan JSON valid — abaikan.
        }
      })();
    });

    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const httpStatus = (response as { status?: () => number })?.status?.() ?? null;

    // Beri waktu SPA memuat hasil pencarian.
    await new Promise((resolve) => setTimeout(resolve, 9000));

    // Scroll untuk memicu lazy-load.
    try {
      await page.evaluate(
        `(async () => {
          for (var i = 0; i < 3; i++) {
            globalThis.scrollBy(0, globalThis.innerHeight * 0.9);
            await new Promise(function (r) { setTimeout(r, 1000); });
          }
        })()`
      );
    } catch {
      // Scroll gagal — tidak kritis.
    }

    const finalUrl = page.url();

    // Deteksi halaman blokir (captcha / anti-bot / Cloudflare challenge).
    //
    // Pola yang dicari: "verify/captcha", "verify/traffic", "/challenge/",
    // dan pesan Bahasa Indonesia "aktivitas yang tidak biasa" (Blibli).
    const blockText = await page.evaluate<string>(
      `(() => {
        var t = globalThis.document.body ? globalThis.document.body.innerText : '';
        return t.replace(/\\s+/g, ' ').slice(0, 400);
      })()`
    );
    const blockSignature = `${finalUrl} ${blockText}`;
    if (
      /verify\/captcha|verify\/traffic|\/challenge\//i.test(blockSignature) ||
      /aktivitas yang tidak biasa/i.test(blockText)
    ) {
      return {
        status: "CAPTCHA",
        httpStatus,
        itemCount: 0,
        items: [],
        diagnostics: `Anti-bot interstitial (${finalUrl.slice(0, 80)}) — butuh proxy/stealth/sesi login`,
      };
    }

    // Ekstrak produk sesuai platform.
    const items: SourceResult["items"] = [];
    const seen = new Set<string>();

    if (platform === "blibli") {
      const nodes: Array<Record<string, unknown>> = [];
      for (const payload of payloads) collectBlibliProducts(payload, nodes);

      for (const node of nodes) {
        const name = String(node.name ?? "").trim();
        const priceObj = node.price as {
          salePrice?: number;
          minPrice?: number;
          listPrice?: number;
          priceDisplay?: string;
        };
        const price = Number(priceObj?.salePrice ?? priceObj?.minPrice ?? priceObj?.listPrice ?? 0);
        if (!name || price <= 0) continue;

        const key = `${name}|${price}`;
        if (seen.has(key)) continue;
        seen.add(key);

        // Buang query string panjang (metaData base64) dari URL produk.
        const rawUrl = String(node.url ?? "");
        const cleanUrl = rawUrl.startsWith("/") ? `https://www.blibli.com${rawUrl.split("?")[0]}` : rawUrl;

        items.push({
          name,
          price,
          priceText: priceObj?.priceDisplay ?? "",
          unit: deriveUnitFromName(name),
          shop: String(node.merchantName ?? ""),
          city: "",
          url: cleanUrl,
        });
      }
    } else {
      const nodes: Array<Record<string, unknown>> = [];
      for (const payload of payloads) collectTokopediaProducts(payload, nodes);

      for (const node of nodes) {
        const name = String(node.name ?? "").trim();
        const priceObj = node.price as { number?: number; text?: string } | undefined;
        const price = Number(priceObj?.number ?? 0);
        if (!name || price <= 0) continue;

        const shop = node.shop as { name?: string; city?: string } | undefined;
        const key = `${name}|${price}`;
        if (seen.has(key)) continue;
        seen.add(key);

        items.push({
          name,
          price,
          priceText: priceObj?.text ?? "",
          unit: deriveUnitFromName(name),
          shop: shop?.name ?? "",
          city: shop?.city ?? "",
          url: String(node.url ?? url),
        });
      }
    }

    if (items.length > 0) {
      return {
        status: "OK",
        httpStatus,
        itemCount: items.length,
        items,
        diagnostics: `${items.length} produk dari ${payloads.length} payload JSON (intercept)`,
      };
    }

    // Fallback: baca harga dari DOM ter-render.
    const domPrices = await page.evaluate<string[]>(
      `(() => {
        var t = globalThis.document.body ? globalThis.document.body.innerText : '';
        var rx = /Rp\\s?([0-9][0-9.,]*)/g; var out = []; var m;
        while ((m = rx.exec(t)) !== null && out.length < 15) out.push(m[0]);
        return out;
      })()`
    );

    return {
      status: "GAGAL_SUNYI",
      httpStatus,
      itemCount: domPrices.length,
      items: [],
      diagnostics:
        domPrices.length > 0
          ? `${domPrices.length} harga ter-render di DOM tapi payload JSON tidak memuat produk (struktur berubah)`
          : `Tidak ada harga di DOM maupun payload (${payloads.length} payload tertangkap)`,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

// ============================================================================
// Daftar sumber (salinan konfigurasi saat ini)
// ============================================================================

interface SourceEntry {
  key: string;
  name: string;
  url: string;
  itemSelector: string;
  nameSelector: string;
  priceSelector: string;
  useBrowser: boolean;
  platform: "tokopedia" | "blibli" | "generic";
}

function buildSources(query: string): SourceEntry[] {
  const q = encodeURIComponent(query);
  return [
    {
      key: "tokopedia",
      name: "Tokopedia",
      url: `https://www.tokopedia.com/search?st=product&q=${q}`,
      itemSelector: ".css-12c4m64",
      nameSelector: '[data-testid="product-name"]',
      priceSelector: '[data-testid="price"]',
      useBrowser: true,
      platform: "tokopedia",
    },
    {
      key: "blibli",
      name: "Blibli",
      // URL yang benar: /search?keyword= → 301 → /jual/ (403).
      // Pola yang works: /cari/{query} (path-style search).
      // API: /backend/search/products?searchTerm={q}&page=1&start=0
      url: `https://www.blibli.com/cari/${encodeURIComponent(query)}`,
      itemSelector: ".product__card",
      nameSelector: ".product__name",
      priceSelector: ".product__price",
      useBrowser: true,
      platform: "blibli",
    },
    {
      key: "shopee",
      name: "Shopee",
      url: `https://shopee.co.id/search?keyword=${q}`,
      itemSelector: "._1T0jni",
      nameSelector: "._7Qlxrv",
      priceSelector: "._7uv3w9",
      useBrowser: true,
      platform: "generic",
    },
    {
      key: "bukalapak",
      name: "Bukalapak",
      // Semua path lama sudah mati (404). Halaman depan sendiri
      // mewajibkan login sebelum kotak pencarian tersedia.
      url: `https://www.bukalapak.com/c?from=header_catalog&search_keyword=${q}`,
      itemSelector: ".bl-product-card",
      nameSelector: ".bl-product-card__name",
      priceSelector: ".bl-product-card__price-value",
      useBrowser: true,
      platform: "generic",
    },
    {
      key: "rumah123",
      name: "Rumah123",
      url: `https://www.rumah123.com/material-building/search/?q=${q}`,
      itemSelector: ".listing__item",
      nameSelector: ".title",
      priceSelector: ".price",
      useBrowser: false,
      platform: "generic",
    },
    {
      key: "centralbaja",
      name: "Central Baja",
      url: `https://www.centralbaja.com/search?q=${q}`,
      itemSelector: ".product-item",
      nameSelector: ".product-name",
      priceSelector: ".price-box__price",
      useBrowser: false,
      platform: "generic",
    },
    {
      key: "axi",
      name: "AXI International",
      url: `https://www.axi-shop.com/catalogsearch/result?q=${q}`,
      itemSelector: ".product-item",
      nameSelector: ".product-name",
      priceSelector: ".price",
      useBrowser: false,
      platform: "generic",
    },
  ];
}

// ============================================================================
// Laporan
// ============================================================================

const STATUS_ICON: Record<ScrapeStatus, string> = {
  OK: "✅",
  GAGAL_SUNYI: "⚠️",
  DIBLOKIR_ROBOTS: "🚫",
  CAPTCHA: "🔐",
  URL_SALAH: "🔗",
  DOMAIN_MATI: "☠️",
  ERROR: "❌",
};

function printReport(results: SourceResult[], query: string): void {
  console.log("\n" + "=".repeat(78));
  console.log(`LAPORAN SCRAPING MARKETPLACE — kueri: "${query}"`);
  console.log("=".repeat(78));

  for (const result of results) {
    console.log(
      `\n${STATUS_ICON[result.status]} ${result.source.padEnd(22)} ${result.status.padEnd(15)} ${result.elapsedMs}ms`
    );
    console.log(`   url    : ${result.url.slice(0, 92)}`);
    console.log(`   item   : ${result.itemCount}`);
    console.log(`   alasan : ${result.diagnostics}`);

    if (result.items.length > 0) {
      console.log("   ---");
      for (const item of result.items.slice(0, 6)) {
        const location = item.city ? ` [${item.city}]` : "";
        console.log(
          `   ${item.price.toLocaleString("id-ID").padStart(12)} | ${item.unit.padEnd(6)} | ${item.name.slice(0, 52)}${location}`
        );
      }
      if (result.items.length > 6) {
        console.log(`   ... ${result.items.length - 6} produk lainnya`);
      }
    }
  }

  const ok = results.filter((r) => r.status === "OK");
  console.log("\n" + "-".repeat(78));
  console.log(
    `RINGKASAN: ${ok.length}/${results.length} sumber berhasil` +
      (ok.length ? ` (${ok.map((r) => r.source).join(", ")})` : "")
  );
  console.log("-".repeat(78));
}

// ============================================================================
// Entry point
// ============================================================================

async function main(): Promise<void> {
  const sources = buildSources(QUERY).filter((s) => !ONLY || s.key === ONLY);

  console.log(`\nMemprobe ${sources.length} sumber untuk "${QUERY}"...`);
  console.log(`Mode: ${HEADFUL ? "headful (browser terlihat)" : "headless"}`);

  const results: SourceResult[] = [];

  for (const source of sources) {
    const started = Date.now();

    // Cek domain mati dulu — murah, dan bisa Abi selesai tanpa jaringan.
    //
    // Dilakukan SEBELUM jeda cooldown supaya sumber mati tidak menambah
    // waktu tunggu sia-sia (probe 7 sumber jadi ~30 detik lebih cepat).
    const hostname = new URL(source.url).hostname;
    const dead = await isDomainDead(hostname);

    if (!dead) {
      // Jeda antar sumber.
      //
      // Marketplace besar rate-limit berdasarkan IP: satu request per
      // ~30-45 detik per host. Bukti probe terkontrol (jeda 45 detik):
      //   /cari/semen             → 40 produk
      //   /cari/semen%20portland  → 38 produk
      //   /cari/semen%20portland%2050kg → 14 produk
      // sedangkan request beruntun (jeda < 10 detik) → 0 payload / challenge.
      //
      // Jeda ini WAJIB ada di implementasi produksi juga, bukan cuma di probe.
      if (results.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, 30000));
      }
    }

    if (dead) {
      results.push({
        source: source.name,
        status: "DOMAIN_MATI",
        url: source.url,
        httpStatus: null,
        itemCount: 0,
        items: [],
        diagnostics: `DNS NXDOMAIN — "${hostname}" tidak terdaftar. Sumber ini harus dihapus dari konfigurasi.`,
        elapsedMs: Date.now() - started,
      });
      continue;
    }

    let outcome: HttpParseOutcome;
    try {
      // Retry: Marketplace besar kadang memunculkan challenge anti-bot
      // secara intermiten. Percobaan kedua biasanya lolos (cookie/izin
      // baru berhasil dibuat). Maksimal 2 percobaan.
      const maxAttempts = source.useBrowser ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        outcome = source.useBrowser
          ? await scrapeViaBrowser(source.url, source.platform)
          : await scrapeViaHttp(
              source.name,
              source.url,
              source.itemSelector,
              source.nameSelector,
              source.priceSelector
            );

        if (outcome.status !== "CAPTCHA" && outcome.status !== "GAGAL_SUNYI") break;
        if (attempt === maxAttempts) break;

        console.log(
          `    (percobaan ${attempt} -> ${outcome.status}, mencoba lagi setelah cooldown 2 menit...)`
        );
        // Cooldown panjang. Marketplace besar rate-limit per IP dengan
        // jendela ~1-2 menit. Bukti probe terkontrol:
        //   setelah jeda 45 detik antar request  → 40 / 38 / 14 produk (OK)
        //   setelah jeda 45 detik + retry script  → challenge (kurang)
        //   setelah jeda 2 menit                 → 14 produk (OK)
        // Jadi jeda retry harus >= 2 menit.
        await new Promise((resolve) => setTimeout(resolve, 120000));
      }
    } catch (error) {
      outcome = {
        status: "ERROR",
        httpStatus: null,
        itemCount: 0,
        items: [],
        diagnostics: error instanceof Error ? error.message : "Error tidak dikenal",
      };
    }

    results.push({
      source: source.name,
      status: outcome.status,
      url: source.url,
      httpStatus: outcome.httpStatus,
      itemCount: outcome.itemCount,
      items: outcome.items,
      diagnostics: outcome.diagnostics,
      elapsedMs: Date.now() - started,
    });
  }

  printReport(results, QUERY);

  const ok = results.filter((r) => r.status === "OK");
  if (ok.length === 0) {
    logger.warn("[probe-marketplace] Tidak ada sumber yang berhasil — lihat diagnosis di atas.");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  logger.error("[probe-marketplace] Gagal:", error);
  process.exitCode = 1;
});
