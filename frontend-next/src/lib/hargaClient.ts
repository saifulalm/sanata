/**
 * Client API untuk modul Referensi Harga.
 *
 * Modul ini sebelumnya memakai `NEXT_PUBLIC_API_TOKEN` untuk header
 * Authorization, tapi variabel itu tidak pernah didefinisikan di env mana pun.
 * Akibatnya setiap request terkirim dengan `Bearer ` kosong dan backend
 * membalas 401 "Missing access token" — seluruh modul jadi tidak berfungsi.
 *
 * Pola yang dipakai di sini sama dengan modul admin lain yang sudah jalan
 * (`@/lib/adminApi.client`): token diambil dari cookie `admin_access` yang
 * sengaja dibuat `httpOnly: false` saat login supaya bisa dibaca JavaScript.
 */

import { adminFetch, AdminApiError } from "@/lib/adminApi.client";
import type { PaginatedMeta } from "@/lib/api";

export { AdminApiError };

// ============================================================================
// Tipe data
// ============================================================================

export interface Region {
  id: string;
  code: string;
  name: string;
  province: string | null;
  island: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HargaSource {
  id: string;
  name: string;
  sourceType: "MANUAL" | "EXCEL_IMPORT" | "SCRAPED";
  baseUrl: string | null;
  selectors: string | null;
  isActive: boolean;
  lastScrapedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HargaReferensi {
  id: string;
  itemName: string;
  itemCode: string | null;
  unit: string;
  price: string;
  source: string | null;
  sourceUrl: string | null;
  scrapedAt: string | null;
  regionId: string;
  region: Region;
  hargaSourceId: string | null;
  hargaSource: HargaSource | null;
  currency: string;
  validFrom: string | null;
  validUntil: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}



export interface HargaStatistics {
  totalItems: number;
  totalRegions: number;
  totalSources: number;
  recentImports: number;
  topItems: Array<{ name: string; count: number }>;
}

export interface ScraperSource {
  name: string;
  baseUrl: string;
  description: string;
}

// ============================================================================
// Helper query string
// ============================================================================

function buildQuery(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

// ============================================================================
// Region & Source
// ============================================================================

/** Daftar region aktif — dipakai untuk dropdown dan filter. */
export async function getRegions(): Promise<Region[]> {
  const res = await adminFetch<{ data: Region[] }>("/harga-referensi/regions/list");
  return res.data;
}

/** Daftar sumber harga aktif. */
export async function getSources(): Promise<HargaSource[]> {
  const res = await adminFetch<{ data: HargaSource[] }>("/harga-referensi/sources/list");
  return res.data;
}

/** Sumber yang tersedia untuk scraping online. */
export async function getOnlineSources(): Promise<ScraperSource[]> {
  const res = await adminFetch<{ data: ScraperSource[] }>("/harga-referensi/online/sources");
  return res.data;
}

// ============================================================================
// Referensi harga
// ============================================================================

export async function getHargaReferensiList(params: {
  page?: number;
  pageSize?: number;
  search?: string;
  regionId?: string;
  source?: string;
}): Promise<{ data: HargaReferensi[]; meta: PaginatedMeta }> {
  const qs = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 15,
    search: params.search,
    regionId: params.regionId,
    source: params.source,
  });
  return adminFetch<{ data: HargaReferensi[]; meta: PaginatedMeta }>(`/harga-referensi${qs}`);
}

export async function getHargaReferensiById(id: string): Promise<HargaReferensi> {
  const res = await adminFetch<{ data: HargaReferensi }>(`/harga-referensi/${id}`);
  return res.data;
}

export async function getHargaStatistics(): Promise<HargaStatistics> {
  const res = await adminFetch<{ data: HargaStatistics }>("/harga-referensi/statistics");
  return res.data;
}

export interface HargaComparison {
  itemName: string;
  prices: Array<{
    id: string;
    price: string;
    region: Region;
    source: string | null;
    sourceUrl: string | null;
    unit: string;
    currency: string;
    validFrom: string | null;
    validUntil: string | null;
    updatedAt: string;
  }>;
  statistics: {
    count: number;
    min: number;
    max: number;
    average: number;
    range: number;
    rangePct: number;
  } | null;
  lowest: HargaReferensi | null;
  highest: HargaReferensi | null;
  average: number | null;
}

/** Bandingkan harga satu item di beberapa region. */
export async function compareHarga(itemName: string, regionIds?: string[]): Promise<HargaComparison> {
  const qs = buildQuery({
    itemName,
    regionIds: regionIds && regionIds.length > 0 ? regionIds.join(",") : undefined,
  });
  const res = await adminFetch<{ data: HargaComparison }>(`/harga-referensi/compare${qs}`);
  return res.data;
}

// ============================================================================
// Mutasi
// ============================================================================

export interface HargaReferensiInput {
  itemName: string;
  itemCode?: string | null;
  unit: string;
  price: number | string;
  regionId: string;
  source?: string | null;
  sourceUrl?: string | null;
  currency?: string;
  validFrom?: string | null;
  validUntil?: string | null;
  notes?: string | null;
}

export async function createHargaReferensi(data: HargaReferensiInput): Promise<HargaReferensi> {
  const res = await adminFetch<{ data: HargaReferensi }>("/harga-referensi", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

export async function updateHargaReferensi(
  id: string,
  data: Partial<HargaReferensiInput>
): Promise<HargaReferensi> {
  const res = await adminFetch<{ data: HargaReferensi }>(`/harga-referensi/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res.data;
}

export async function deleteHargaReferensi(id: string): Promise<void> {
  await adminFetch<{ data: null }>(`/harga-referensi/${id}`, { method: "DELETE" });
}

/**
 * Import harga referensi dari file Excel.
 *
 * File dikirim sebagai FormData supaya Content-Type (termasuk boundary)
 * ditentukan otomatis oleh browser. Jangan set header Content-Type manual.
 */
export async function importHargaReferensiExcel(
  file: File,
  regionId: string,
  source?: string
): Promise<{ total: number; success: number; skipped: number; failed: number; errors: string[] }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("regionId", regionId);
  if (source) formData.append("source", source);

  const res = await adminFetch<{
    data: { total: number; success: number; skipped: number; failed: number; errors: string[] };
  }>("/harga-referensi/import", { method: "POST", body: formData });

  return res.data;
}

/**
 * Unduh template Excel.
 *
 * Response-nya berupa binary, jadi `adminFetch` tidak dipakai — token diambil
 * manual dari cookie lalu file disimpan lewat object URL.
 */
export async function downloadHargaTemplate(
  filename = "template_harga_referensi.xlsx"
): Promise<void> {
  const { getAccessToken } = await import("@/lib/adminAuth");

  const token = getAccessToken();

  const res = await fetch("/api/harga-referensi/template/comprehensive", {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!res.ok) {
    let message = "Gagal mengunduh template";
    try {
      const json = (await res.json()) as { message?: string };
      if (json.message) message = json.message;
    } catch {
      // Binary response bukan JSON, biarkan pesan bawaan.
    }
    throw new AdminApiError(res.status, message);
  }

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

// ============================================================================
// Scraping online
// ============================================================================

export interface ScrapedPrice {
  url: string;
  source: string;
  name: string;
  price: number;
  unit: string;
  currency: string;
  success: boolean;
  error?: string;
}

/** Cari harga di beberapa toko online. */
export async function searchOnlinePrices(
  itemName: string,
  sources?: string[]
): Promise<ScrapedPrice[]> {
  const res = await adminFetch<{ data: ScrapedPrice[] }>("/harga-referensi/online/search", {
    method: "POST",
    body: JSON.stringify({ itemName, sources }),
  });
  return res.data;
}

/** Scrape harga dari satu URL custom. */
export async function scrapeOnlineUrl(url: string): Promise<ScrapedPrice> {
  const res = await adminFetch<{
    data: { url: string; name: string; price: number; unit: string; currency: string; source: string };
  }>("/harga-referensi/online/scrape", {
    method: "POST",
    body: JSON.stringify({ url }),
  });

  const d = res.data;
  return {
    url: d.url,
    source: d.source,
    name: d.name,
    price: d.price,
    unit: d.unit,
    currency: d.currency,
    success: true,
  };
}
