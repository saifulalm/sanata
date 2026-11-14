/**
 * Enhanced Harga Scraper Service
 *
 * Service untuk scraping harga material konstruksi dari berbagai sumber online.
 * Includes pre-configured selectors untuk situs konstruksi Indonesia populer.
 */

import axios, { AxiosError } from "axios";
import * as cheerio from "cheerio";
import { assertSafeUrl } from "@/utils/ssrf";
import { ApiError } from "@/utils/ApiError";

// ============================================================================
// Types
// ============================================================================

export interface ScrapeResult {
  success: boolean;
  data?: {
    price: number;
    unit: string;
    currency?: string;
    name?: string;
    originalPrice?: string;
  };
  error?: string;
}

export interface ScrapeInput {
  url: string;
  priceSelector?: string;
  unitSelector?: string;
  nameSelector?: string;
}

export interface ScrapeResponse {
  url: string;
  source: string;
  name: string;
  price: number;
  unit: string;
  currency: string;
  scrapedAt: Date;
  success: boolean;
  error?: string;
}

// ============================================================================
// Pre-configured Indonesian Construction Material Sources
// ============================================================================

export interface SourceConfig {
  name: string;
  baseUrl: string;
  searchPath: string;
  priceSelector: string;
  nameSelector: string;
  unitSelector?: string;
  paginationSelector?: string;
  itemSelector: string;
  allowRobots: boolean;
}

export const CONSTRUCTION_MATERIAL_SOURCES: Record<string, SourceConfig> = {
  tokopedia: {
    name: "Tokopedia",
    baseUrl: "https://tokopedia.com",
    searchPath: "/search?st=product&q=",
    priceSelector: '[data-testid="price"]',
    nameSelector: '[data-testid="product-name"]',
    unitSelector: '.css-1kcfkyw',
    itemSelector: '.css-12c4m64',
    allowRobots: true,
  },
  shopee: {
    name: "Shopee",
    baseUrl: "https://shopee.co.id",
    searchPath: "/search?keyword=",
    priceSelector: "._7uv3w9",
    nameSelector: "._7Qlxrv",
    itemSelector: "._1T0jni",
    allowRobots: true,
  },
  bukalapak: {
    name: "Bukalapak",
    baseUrl: "https://www.bukalapak.com",
    searchPath: "/c?from=header_catalog&search_keyword=",
    priceSelector: ".bl-product-card__price-value",
    nameSelector: ".bl-product-card__name",
    itemSelector: ".bl-product-card",
    allowRobots: true,
  },
  blibli: {
    name: "Blibli",
    baseUrl: "https://www.blibli.com",
    searchPath: "/search?=",
    priceSelector: ".product__price",
    nameSelector: ".product__name",
    itemSelector: ".product__card",
    allowRobots: true,
  },
  rumah123: {
    name: "Rumah123",
    baseUrl: "https://www.rumah123.com",
    searchPath: "/material-building/search/?q=",
    priceSelector: ".price",
    nameSelector: ".title",
    itemSelector: ".listing__item",
    allowRobots: true,
  },
  centralbaja: {
    name: "Central Baja",
    baseUrl: "https://www.centralbaja.com",
    searchPath: "/search?q=",
    priceSelector: ".price-box__price",
    nameSelector: ".product-name",
    itemSelector: ".product-item",
    allowRobots: true,
  },
  axi: {
    name: "AXI International",
    baseUrl: "https://www.axi-shop.com",
    searchPath: "/catalogsearch/result?q=",
    priceSelector: ".price",
    nameSelector: ".product-name",
    itemSelector: ".product-item",
    allowRobots: true,
  },
};

// ============================================================================
// Source Mapping by URL Pattern
// ============================================================================

const URL_SOURCE_MAP: Array<{ pattern: RegExp; sourceKey: string }> = [
  { pattern: /tokopedia\.com/, sourceKey: "tokopedia" },
  { pattern: /shopee\.co\.id/, sourceKey: "shopee" },
  { pattern: /bukalapak\.com/, sourceKey: "bukalapak" },
  { pattern: /blibli\.com/, sourceKey: "blibli" },
  { pattern: /rumah123\.com/, sourceKey: "rumah123" },
  { pattern: /centralbaja\.com/, sourceKey: "centralbaja" },
  { pattern: /axi-shop\.com/, sourceKey: "axi" },
  { pattern: /wikipedia\.org/, sourceKey: "wikipedia" },
  { pattern: /sni\.|bsn\./, sourceKey: "sni" },
];

/**
 * Detect source from URL
 */
export function detectSource(url: string): string | null {
  for (const { pattern, sourceKey } of URL_SOURCE_MAP) {
    if (pattern.test(url)) {
      return sourceKey;
    }
  }
  return null;
}

/**
 * Get source config by key
 */
export function getSourceConfig(key: string): SourceConfig | undefined {
  return CONSTRUCTION_MATERIAL_SOURCES[key];
}

/**
 * Get all available sources
 */
export function getAllSources(): SourceConfig[] {
  return Object.values(CONSTRUCTION_MATERIAL_SOURCES);
}

/**
 * Get all available sources WITH their key.
 *
 * `getAllSources()` mengembalikan objek konfigurasi tanpa kunci, sedangkan
 * `searchAndScrapePrices()` membutuhkan kunci (mis. "tokopedia"). Tanpa
 * accessor ini, pemanggil tidak bisa memetakan sumber kembali ke kuncinya.
 */
export function getAllSourceEntries(): Array<{ key: string; config: SourceConfig }> {
  return Object.entries(CONSTRUCTION_MATERIAL_SOURCES).map(([key, config]) => ({ key, config }));
}

// ============================================================================
// Smart Scraping Functions
// ============================================================================

/**
 * Generate search URL for a source
 */
export function generateSearchUrl(sourceKey: string, query: string): string {
  const config = CONSTRUCTION_MATERIAL_SOURCES[sourceKey];
  if (!config) return "";

  // Clean query for URL
  const cleanQuery = encodeURIComponent(query.replace(/\s+/g, " ").trim());
  return `${config.baseUrl}${config.searchPath}${cleanQuery}`;
}

/**
 * Search and scrape prices from a source
 */
export async function searchAndScrapePrices(
  sourceKey: string,
  query: string,
  limit: number = 5
): Promise<ScrapeResponse[]> {
  const config = CONSTRUCTION_MATERIAL_SOURCES[sourceKey];
  if (!config) {
    return [{
      url: "",
      source: sourceKey,
      name: "",
      price: 0,
      unit: "",
      currency: "IDR",
      scrapedAt: new Date(),
      success: false,
      error: "Source not found",
    }];
  }

  const searchUrl = generateSearchUrl(sourceKey, query);

  try {
    // Check robots.txt
    if (config.allowRobots) {
      const allowed = await checkRobotsTxt(searchUrl);
      if (!allowed) {
        return [{
          url: searchUrl,
          source: config.name,
          name: query,
          price: 0,
          unit: "",
          currency: "IDR",
          scrapedAt: new Date(),
          success: false,
          error: "Scraping blocked by robots.txt",
        }];
      }
    }

    // Fetch search results
    const response = await axios.get(searchUrl, {
      timeout: 30000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
      maxRedirects: 5,
    });

    const $ = cheerio.load(response.data);
    const results: ScrapeResponse[] = [];

    // Extract items
    const items = $(config.itemSelector).slice(0, limit);

    items.each((_idx, el) => {
      const nameEl = $(el).find(config.nameSelector);
      const priceEl = $(el).find(config.priceSelector);
      const unitEl = $(el).find(config.unitSelector || "");

      const name = nameEl.text().trim();
      const priceText = priceEl.text().trim();
      const unit = unitEl.text().trim() || "unit";

      const price = parsePrice(priceText);

      if (name && price > 0) {
        results.push({
          url: searchUrl,
          source: config.name,
          name,
          price,
          unit: normalizeUnit(unit),
          currency: "IDR",
          scrapedAt: new Date(),
          success: true,
        });
      }
    });

    return results;
  } catch (error) {
    return [{
      url: searchUrl,
      source: config.name,
      name: query,
      price: 0,
      unit: "",
      currency: "IDR",
      scrapedAt: new Date(),
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    }];
  }
}

/**
 * Scrape price from specific URL
 */
export async function scrapeFromUrl(input: ScrapeInput): Promise<ScrapeResult> {
  const { url, priceSelector, unitSelector, nameSelector } = input;

  try {
    // Validasi anti-SSRF sebelum contacting host mana pun. Melempar
    // ApiError akan tertangkap blok catch di bawah dan dikembalikan
    // sebagai pesan yang bisa dibaca user.
    await assertSafeUrl(url);

    // Detect source
    const sourceKey = detectSource(url);
    let config: SourceConfig | undefined;
    let actualPriceSelector = priceSelector;
    let actualUnitSelector = unitSelector;
    let actualNameSelector = nameSelector;

    if (sourceKey) {
      config = CONSTRUCTION_MATERIAL_SOURCES[sourceKey];
      if (config && !priceSelector) {
        actualPriceSelector = config.priceSelector;
        actualUnitSelector = config.unitSelector || "";
        actualNameSelector = config.nameSelector;
      }
    }

    // Check robots.txt
    if (config?.allowRobots !== false) {
      const allowed = await checkRobotsTxt(url);
      if (!allowed) {
        return { success: false, error: "Scraping blocked by robots.txt" };
      }
    }

    // Fetch page
    const response = await axios.get(url, {
      timeout: 30000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "text/html,application/xhtml+xml,application/xhtml+xml",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
      maxRedirects: 5,
    });

    const $ = cheerio.load(response.data);

    // Extract name
    let name = "";
    if (actualNameSelector) {
      name = $(actualNameSelector).first().text().trim();
    }
    if (!name) {
      name = $("h1").first().text().trim() || $("title").text().trim();
    }

    // Extract price
    let priceText = "";
    let price = 0;

    if (actualPriceSelector) {
      const priceEl = $(actualPriceSelector);
      priceText = priceEl.text().trim() || priceEl.attr("content") || "";
    }

    // Try fallback selectors
    //
    // Daftar ini menutup sebagian besar pola harga yang dipakai toko online
    // dan situs materialize. Tanpa selector eksplisit dari user, halaman
    // harus tetap bisa dibaca — inilah yang membuat mode "URL kustom" pada
    // jadwal scraping berguna tanpa perlu konfigurasi per-situs.
    if (!priceText || price === 0) {
      const fallbackSelectors = [
        '[itemprop="price"]',
        '[itemprop="price"] [content]',
        '.price_color',
        '.price',
        '.product-price',
        '.harga',
        '.harga__amount',
        '.price__amount',
        '.price-value',
        '.product-price-value',
        '.selling-price',
        '.actual-price',
        '.special-price',
        '.normal-price',
        '.amount',
        '[data-price]',
        '[data-price-amount]',
      ];

      for (const selector of fallbackSelectors) {
        const el = $(selector);
        const text = el.text().trim() || el.attr("content") || el.attr("data-price") || "";
        if (text) {
          priceText = text;
          break;
        }
      }
    }

    // Fallback terakhir: cari elemen yang class-nya mengandung "price" /
    // "harga" dan isinya kelihatan seperti nominal uang.
    //
    // Perlu karena selector tetap bisa gagal untuk situs yang memakai
    // class hasil obfuscation (mis. "css-1kcfkyw") — dan untuk kasus itu
    // kita lebih baik mengambil harga yang "terlihat seperti uang"
    // daripada gagal sama sekali.
    if (!priceText) {
      const candidates = $(
        '[class*="price" i], [class*="harga" i], [id*="price" i], [id*="harga" i]'
      );

      let best = "";
      candidates.each((_i, el) => {
        const text = $(el).first().text().trim();
        // Hanya teks pendek — paragraf panjang bukan harga.
        if (!text || text.length > 24) return;
        // Harus mengandung angka.
        if (!/\d/.test(text)) return;
        // Prioritaskan yang paling pendek — nominal biasanya lebih singkat
        // daripada teks gabungan (mis. "Rp12.000 / 5 kg").
        if (best && text.length >= best.length) return;
        best = text;
      });

      priceText = best;
    }

    price = parsePrice(priceText);

    // Extract unit
    let unit = "unit";
    if (actualUnitSelector) {
      unit = $(actualUnitSelector).text().trim();
    }
    if (!unit || unit === "unit") {
      unit = detectUnitFromContext($);
    }

    if (price === 0) {
      return { success: false, error: "Tidak dapat menemukan harga di halaman" };
    }

    return {
      success: true,
      data: {
        price,
        unit: normalizeUnit(unit),
        currency: "IDR",
        name,
        originalPrice: priceText,
      },
    };
  } catch (error) {
    // Guard SSRF dan validasi input lain dilempar sebagai ApiError — biarkan
    // agar status HTTP-nya (400) tetap sampai ke pemanggil, bukan jadi 422
    // generik hasil scraping gagal.
    if (error instanceof ApiError) throw error;

    if (error instanceof AxiosError) {
      if (error.code === "ECONNABORTED") {
        return { success: false, error: "Request timeout" };
      }
      if (error.response?.status === 403) {
        return { success: false, error: "Akses ditolak (403)" };
      }
      if (error.response?.status === 404) {
        return { success: false, error: "Halaman tidak ditemukan (404)" };
      }
      return { success: false, error: `Gagal mengambil halaman: ${error.message}` };
    }
    return { success: false, error: `Error: ${error instanceof Error ? error.message : "Unknown"}` };
  }
}

/**
 * Compare prices across multiple sources for one item
 */
export async function comparePricesOnline(
  itemName: string,
  sourceKeys?: string[]
): Promise<ScrapeResponse[]> {
  const sources = sourceKeys || Object.keys(CONSTRUCTION_MATERIAL_SOURCES);
  const results: ScrapeResponse[] = [];

  for (const sourceKey of sources) {
    const sourceResults = await searchAndScrapePrices(sourceKey, itemName, 3);
    results.push(...sourceResults.filter(r => r.success));

    // Rate limiting
    await sleep(1000);
  }

  // Sort by price
  results.sort((a, b) => a.price - b.price);

  return results;
}

// ============================================================================
// Helper Functions
// ============================================================================

function parsePrice(text: string): number {
  if (!text) return 0;

  // Remove currency symbols and clean
  let cleaned = text
    .replace(/Rp/i, "")
    .replace(/\./g, "")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .replace(/-/g, "")
    .trim();

  // Handle ranges like "15.000 - 20.000"
  if (cleaned.includes("-")) {
    const parts = cleaned.split("-");
    cleaned = parts[0].trim();
  }

  // Extract first number
  const match = cleaned.match(/(\d+)/);
  if (match) {
    return parseInt(match[1], 10);
  }

  return 0;
}

/**
 * Satuan yang dikenali.
 *
 * Dipakai untuk memvalidasi hasil tebakan satuan. Hasil tebakan yang bukan
 * anggota daftar ini dianggap salah dan diabaikan — supaya data harga di
 * database tidak menyimpan satuan garbage.
 */
const KNOWN_UNITS = new Set([
  "kg",
  "kgs",
  "kilogram",
  "gram",
  "g",
  "ton",
  "tonne",
  "m3",
  "m2",
  "m",
  "meter",
  "pcs",
  "pieces",
  "piece",
  "buah",
  "ls",
  "lumpsum",
  "oh",
  "jam",
  "hour",
  "hari",
  "day",
  "lembar",
  "btg",
  "batang",
  "zak",
  "sak",
  "roll",
  "liter",
  "l",
  "unit",
  "units",
]);

function normalizeUnit(unit: string): string {
  const unitMap: Record<string, string> = {
    kg: "kg",
    kilogram: "kg",
    kilograms: "kg",
    m3: "m3",
    "meter kubik": "m3",
    "kubik": "m3",
    m2: "m2",
    "meter persegi": "m2",
    "persegi": "m2",
    pcs: "pcs",
    pieces: "pcs",
    piece: "pcs",
    buah: "pcs",
    unit: "unit",
    units: "unit",
    ls: "ls",
    lumpSum: "ls",
    oh: "OH",
    "orang hari": "OH",
    hour: "jam",
    jam: "jam",
    hari: "hari",
    meter: "m",
    lembar: "lembar",
    btg: "btg",
    batang: "btg",
    zak: "zak",
    "sak": "zak",
  };

  const normalized = unit.toLowerCase().trim();
  return unitMap[normalized] || normalized;
}

/**
 * Tebakan satuan dari teks di sekitar elemen harga.
 *
 * Dua lapis:
 * 1. Selector yang jelas menunjuk satuan (`.unit`, `.satuan`, `[itemprop="unitCode"]`).
 * 2. Pencarian satuan yang dikenal di dalam teks halaman (mis. "per zak",
 *    "/kg", "pcs").
 *
 * Penting: hasilnya harus SATU kata satuan yang dikenal. Tanpa pembatasan
 * ini, selector `[class*="per"]` bisa menangkap paragraf panjang berisi
 * angka — satuan seperti "a897fe39b1053632books£51.77..." pernah tersimpan
 * ke database dan merusak data harga.
 */
function detectUnitFromContext($: ReturnType<typeof cheerio.load>): string {
  // Lapis 1 — selector yang secara spesifik menunjuk satuan.
  const selectors = [
    '[itemprop="unitCode"]',
    ".unit",
    ".satuan",
    ".product-unit",
    ".price-unit",
    "span.unit",
  ];

  for (const selector of selectors) {
    const el = $(selector);
    if (!el.length) continue;
    const text = el.first().text().trim().toLowerCase();
    // Hanya terima satu kata yang dikenal — bukan paragraf bebas.
    if (text && text.length <= 20 && KNOWN_UNITS.has(text)) {
      return text;
    }
  }

  // Lapis 2 — cari satuan yang dikenal di dalam teks halaman.
  //
  // Hanya diambil dari potongan teks pendek (±30 karakter di sekitar harga)
  // supaya tidak menangkap kata satuan yang tidak ada hubungannya.
  const bodyText = $("body").text().replace(/\s+/g, " ");
  const priceMatch = bodyText.match(/[\d][\d.,]*\s*\/?\s*[a-z]{1,12}/i);

  if (priceMatch && priceMatch.index !== undefined) {
    const window = bodyText.slice(
      Math.max(0, priceMatch.index - 20),
      priceMatch.index + priceMatch[0].length + 20
    );

    for (const unit of KNOWN_UNITS) {
      const pattern = new RegExp(
        `(?:per|/)\\s*${unit}\\b|\\b${unit}\\b`,
        "i"
      );
      if (pattern.test(window)) {
        return unit;
      }
    }
  }

  return "unit";
}

async function checkRobotsTxt(url: string): Promise<boolean> {
  try {
    const parsedUrl = new URL(url);
    const robotsUrl = `${parsedUrl.protocol}//${parsedUrl.host}/robots.txt`;

    const response = await axios.get(robotsUrl, {
      timeout: 5000,
      headers: { "User-Agent": "SanataBot/1.0" },
    });

    const robotsTxt = response.data;
    const path = parsedUrl.pathname || "/";

    const lines = robotsTxt.split("\n");
    const disallowPaths: string[] = [];
    let currentUserAgent: string | null = null;

    for (const line of lines) {
      const trimmed = line.trim().toLowerCase();

      if (trimmed.startsWith("user-agent:")) {
        const agent = trimmed.substring(11).trim();
        if (agent === "*" || agent.includes("bot")) {
          currentUserAgent = agent;
        } else {
          currentUserAgent = null;
        }
      } else if (currentUserAgent && trimmed.startsWith("disallow:")) {
        const disallowPath = trimmed.substring(9).trim();
        if (disallowPath) {
          disallowPaths.push(disallowPath);
        }
      }
    }

    for (const disallow of disallowPaths) {
      if (path.startsWith(disallow)) {
        return false;
      }
    }

    return true;
  } catch {
    return true;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Format price for display
 */
export function formatPrice(price: number, currency: string = "IDR"): string {
  if (currency === "IDR") {
    return `Rp ${price.toLocaleString("id-ID")}`;
  }
  return `${currency} ${price.toLocaleString()}`;
}
