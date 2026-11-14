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
  /** Tautan ke master harga satuan (PriceItem) — opsional. */
  priceItemId: string | null;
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

// ============================================================================
// Agregasi & tren harga
// ============================================================================

/** Satu titik perubahan harga pada tren. */
export interface TrendPoint {
  changedAt: string;
  price: number;
  previousPrice: number | null;
  changeType: string;
  source: string | null;
  regionCode: string;
  regionName: string;
}

/** Ringkasan tren harga sebuah item. */
export interface PriceTrend {
  itemName: string;
  regionCode: string | null;
  regionName: string | null;
  points: TrendPoint[];
  startPrice: number | null;
  endPrice: number | null;
  changeAmount: number | null;
  changePct: number | null;
  changeCount: number;
}

/** Statistik harga (min/max/rata-rata) sebuah item. */
export interface PriceStats {
  count: number;
  min: number | null;
  max: number | null;
  average: number | null;
  range: number | null;
  rangePct: number | null;
}

/** Saran harga pakai untuk sebuah item. */
export interface PriceSuggestion {
  itemName: string;
  suggestedPrice: number | null;
  basis: "REGION" | "AVERAGE" | "NONE";
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  note: string | null;
}

/** Harga efektif sebuah price item pada daerah tertentu. */
export interface ResolvedPrice {
  priceItemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  price: number;
  currency: string;
  fromRegion: boolean;
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  source: string | null;
  updatedAt: string | null;
}

/** Satu baris riwayat harga. */
export interface HargaHistoryEntry {
  id: string;
  hargaReferensiId: string | null;
  itemName: string;
  itemCode: string | null;
  unit: string;
  price: number;
  previousPrice: number | null;
  regionId: string;
  regionCode: string;
  regionName: string;
  source: string | null;
  changeType: string;
  changedAt: string;
  catatan: string | null;
}

/** Laporan perbandingan harga antar-daerah. */
export interface ComparisonReport {
  generatedAt: string;
  regionCount: number;
  itemCount: number;
  items: Array<{
    itemName: string;
    unit: string;
    count: number;
    minPrice: number;
    maxPrice: number;
    averagePrice: number;
    range: number;
    rangePct: number | null;
    lowestRegion: { regionId: string; regionCode: string; regionName: string } | null;
    highestRegion: { regionId: string; regionCode: string; regionName: string } | null;
    regions: Array<{
      regionId: string;
      regionCode: string;
      regionName: string;
      price: number;
      currency: string;
      source: string | null;
      updatedAt: string;
    }>;
  }>;
}

export interface ScraperSource {
  /** Kunci konfigurasi sumber (mis. "tokopedia") — dipakai saat memanggil /online/search. */
  key: string;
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

/**
 * Daftar region — dipakai untuk dropdown dan filter.
 *
 * `includeInactive` dipakai halaman pengelolaan wilayah agar daerah yang
 * dinonaktifkan tetap tampil dan bisa diaktifkan kembali.
 */
export async function getRegions(includeInactive = false): Promise<Region[]> {
  const qs = includeInactive ? "?includeInactive=1" : "";
  const res = await adminFetch<{ data: Region[] }>(`/harga-referensi/regions/list${qs}`);
  return res.data;
}

/**
 * Daftar sumber harga aktif.
 *
 * `includeInactive` dipakai halaman pengelolaan wilayah agar sumber yang
 * dinonaktifkan tetap tampil dan bisa diaktifkan kembali.
 */
export async function getSources(includeInactive = false): Promise<HargaSource[]> {
  const qs = includeInactive ? "?includeInactive=1" : "";
  const res = await adminFetch<{ data: HargaSource[] }>(`/harga-referensi/sources/list${qs}`);
  return res.data;
}

/**
 * Master harga satuan yang aktif — dipakai dropdown tautan di form
 * referensi harga supaya harga daerah bisa dipakai perhitungan AHSP.
 */
export interface PriceItemRef {
  id: string;
  code: string;
  name: string;
  unit: string;
  unitPrice: string;
  type: string;
}

/**
 * Mengambil seluruh harga satuan aktif.
 *
 * Halaman form memakai daftar ini untuk dropdown "Taut ke Harga Satuan".
 * Pengambilan dilakukan per halaman karena totalnya kecil (ratusan baris)
 * dan dropdown butuh seluruh opsi, bukan hasil paginasi.
 */
export async function getActivePriceItems(): Promise<PriceItemRef[]> {
  const items: PriceItemRef[] = [];
  let page = 1;

  while (true) {
    const res = await adminFetch<{ data: PriceItemRef[]; meta: PaginatedMeta }>(
      `/price-items?page=${page}&pageSize=100&isActive=true`
    );
    items.push(...res.data);
    if (page >= res.meta.totalPages) break;
    page += 1;
  }

  return items;
}

/** Sumber yang tersedia untuk scraping online. */
export async function getOnlineSources(): Promise<ScraperSource[]> {
  const res = await adminFetch<{ data: ScraperSource[] }>("/harga-referensi/online/sources");
  return res.data;
}

// ============================================================================
// Region & Source — CRUD
// ============================================================================

export interface RegionInput {
  code: string;
  name: string;
  province?: string | null;
  island?: string | null;
}

export interface SourceInput {
  name: string;
  sourceType: "MANUAL" | "EXCEL_IMPORT" | "SCRAPED";
  baseUrl?: string | null;
  selectors?: string | null;
}

/** Tambah region baru. */
export async function createRegion(data: RegionInput): Promise<Region> {
  const res = await adminFetch<{ data: Region }>("/harga-referensi/regions", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Ubah data region. */
export async function updateRegion(
  id: string,
  data: Partial<RegionInput> & { isActive?: boolean }
): Promise<Region> {
  const res = await adminFetch<{ data: Region }>(`/harga-referensi/regions/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Hapus region. Backend menolak bila region masih dipakai harga referensi. */
export async function deleteRegion(id: string): Promise<void> {
  await adminFetch<{ data: null }>(`/harga-referensi/regions/${id}`, { method: "DELETE" });
}

/** Tambah sumber harga baru. */
export async function createSource(data: SourceInput): Promise<HargaSource> {
  const res = await adminFetch<{ data: HargaSource }>("/harga-referensi/sources", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Ubah data sumber harga. */
export async function updateSource(
  id: string,
  data: Partial<SourceInput> & { isActive?: boolean }
): Promise<HargaSource> {
  const res = await adminFetch<{ data: HargaSource }>(`/harga-referensi/sources/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Hapus sumber harga. */
export async function deleteSource(id: string): Promise<void> {
  await adminFetch<{ data: null }>(`/harga-referensi/sources/${id}`, { method: "DELETE" });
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
  sourceType?: string;
}): Promise<{ data: HargaReferensi[]; meta: PaginatedMeta }> {
  const qs = buildQuery({
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 15,
    search: params.search,
    regionId: params.regionId,
    source: params.source,
    sourceType: params.sourceType,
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
  /**
   * Tautan ke master Harga Satuan (PriceItem).
   *
   * Saat diisi, baris ini menjadi sumber harga daerah untuk price item
   * tersebut dan dipakai perhitungan AHSP per daerah.
   */
  priceItemId?: string | null;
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

/** Ringkasan hasil import per daerah. */
export interface ImportRegionSummary {
  regionId: string;
  regionName: string;
  sheetName: string;
  success: number;
  skipped: number;
  failed: number;
}

/** Hasil import harga referensi dari Excel. */
export interface ImportExcelResult {
  total: number;
  success: number;
  skipped: number;
  failed: number;
  errors: string[];
  /** Rincian per daerah — diisi bila file memuat sheet multi-daerah. */
  regions?: ImportRegionSummary[];
}

/**
 * Import harga referensi dari file Excel.
 *
 * File dikirim sebagai FormData supaya Content-Type (termasuk boundary)
 * ditentukan otomatis oleh browser. Jangan set header Content-Type manual.
 *
 * `regionIds` boleh kosong: file multi-daerah (satu sheet per daerah, atau
 * sheet perbandingan dengan kolom `<KODE>-HARGA`) menentukan region tujuan
 * sendiri lewat nama sheet/header.
 */
export async function importHargaReferensiExcel(
  file: File,
  regionIds: string[] | string,
  source?: string
): Promise<ImportExcelResult> {
  const ids = Array.isArray(regionIds) ? regionIds : regionIds ? [regionIds] : [];

  const formData = new FormData();
  formData.append("file", file);
  if (ids.length > 0) formData.append("regionId", ids.join(","));
  if (source) formData.append("source", source);

  const res = await adminFetch<{ data: ImportExcelResult }>("/harga-referensi/import", {
    method: "POST",
    body: formData,
  });

  return res.data;
}

// ============================================================================
// Agregasi & Tren Harga
// ============================================================================

/** Tren harga sebuah item (dari jejak `HargaHistory`). */
export async function getPriceTrend(params: {
  itemName: string;
  regionId?: string;
  limit?: number;
}): Promise<PriceTrend> {
  const qs = buildQuery({
    itemName: params.itemName,
    regionId: params.regionId,
    limit: params.limit,
  });
  const res = await adminFetch<{ data: PriceTrend }>(`/harga-referensi/trend${qs}`);
  return res.data;
}

/** Statistik harga (min/max/rata-rata) sebuah item. */
export async function getPriceStats(params: {
  itemName: string;
  regionId?: string;
}): Promise<PriceStats> {
  const qs = buildQuery({ itemName: params.itemName, regionId: params.regionId });
  const res = await adminFetch<{ data: PriceStats }>(`/harga-referensi/price-stats${qs}`);
  return res.data;
}

/** Saran harga pakai untuk sebuah item pada daerah tertentu. */
export async function getPriceSuggestion(params: {
  itemName: string;
  regionId?: string;
}): Promise<PriceSuggestion> {
  const qs = buildQuery({ itemName: params.itemName, regionId: params.regionId });
  const res = await adminFetch<{ data: PriceSuggestion }>(`/harga-referensi/suggest${qs}`);
  return res.data;
}

/** Harga efektif sebuah price item pada daerah tertentu. */
export async function resolveEffectivePrice(params: {
  priceItemId: string;
  regionId?: string;
}): Promise<ResolvedPrice> {
  const qs = buildQuery({ priceItemId: params.priceItemId, regionId: params.regionId });
  const res = await adminFetch<{ data: ResolvedPrice }>(`/harga-referensi/resolve${qs}`);
  return res.data;
}

/** Daftar jejak perubahan harga terbaru. */
export async function getHargaHistory(params: {
  itemName?: string;
  regionId?: string;
  limit?: number;
}): Promise<HargaHistoryEntry[]> {
  const qs = buildQuery({
    itemName: params.itemName,
    regionId: params.regionId,
    limit: params.limit,
  });
  const res = await adminFetch<{ data: HargaHistoryEntry[] }>(`/harga-referensi/history${qs}`);
  return res.data;
}

/** Laporan perbandingan harga antar-daerah. */
export async function getComparisonReport(params: {
  itemNames?: string[];
  regionIds?: string[];
}): Promise<ComparisonReport> {
  const qs = buildQuery({
    itemNames: params.itemNames?.length ? params.itemNames.join(",") : undefined,
    regionIds: params.regionIds?.length ? params.regionIds.join(",") : undefined,
  });
  const res = await adminFetch<{ data: ComparisonReport }>(`/harga-referensi/report${qs}`);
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


// ============================================================================
// Jadwal Scraping Otomatis
// ============================================================================

/** Satu jadwal scraping terjadwal. */
export interface ScrapeSchedule {
  id: string;
  name: string;
  description: string | null;
  sourceKey: string;
  itemName: string;
  itemCode: string | null;
  regionId: string;
  region: Region;
  url: string | null;
  /** CSS selector harga (opsional) — untuk situs dengan class obfuscated. */
  priceSelector: string | null;
  /** CSS selector satuan (opsional). */
  unitSelector: string | null;
  cronExpression: string;
  timezone: string;
  isActive: boolean;
  lastRunAt: string | null;
  /** "SUCCESS" | "FAILED" | null */
  lastStatus: string | null;
  lastMessage: string | null;
  lastPrice: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Log satu eksekusi jadwal. */
export interface ScrapeRun {
  id: string;
  scheduleId: string | null;
  status: "SUCCESS" | "FAILED";
  price: string | null;
  unit: string | null;
  sourceUrl: string | null;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** Ringkasan kesehatan jadwal (dipakai kartu statistik). */
export interface ScrapeScheduleSummary {
  total: number;
  active: number;
  failed: number;
  runsLast24h: number;
}

export interface ScrapeScheduleInput {
  name: string;
  description?: string | null;
  sourceKey: string;
  itemName: string;
  itemCode?: string | null;
  regionId: string;
  url?: string | null;
  priceSelector?: string | null;
  unitSelector?: string | null;
  cronExpression: string;
  timezone?: string | null;
  isActive?: boolean;
}

/**
 * Daftar jadwal scraping.
 *
 * `includeInactive` dipakai panel jadwal supaya jadwal yang dinonaktifkan
 * tetap tampil dan bisa diaktifkan kembali.
 */
export async function getScrapeSchedules(
  includeInactive = true
): Promise<{ schedules: ScrapeSchedule[]; summary: ScrapeScheduleSummary }> {
  const qs = includeInactive ? "?includeInactive=1" : "";
  const res = await adminFetch<{
    data: ScrapeSchedule[];
    meta: ScrapeScheduleSummary;
  }>(`/harga-referensi/schedules${qs}`);
  return { schedules: res.data, summary: res.meta };
}

/** Detail satu jadwal beserta 20 log eksekusi terakhir. */
export async function getScrapeSchedule(id: string): Promise<ScrapeSchedule & { runs: ScrapeRun[] }> {
  const res = await adminFetch<{ data: ScrapeSchedule & { runs: ScrapeRun[] } }>(
    `/harga-referensi/schedules/${id}`
  );
  return res.data;
}

/** Buat jadwal scraping baru. */
export async function createScrapeSchedule(data: ScrapeScheduleInput): Promise<ScrapeSchedule> {
  const res = await adminFetch<{ data: ScrapeSchedule }>("/harga-referensi/schedules", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Ubah jadwal scraping. */
export async function updateScrapeSchedule(
  id: string,
  data: Partial<ScrapeScheduleInput>
): Promise<ScrapeSchedule> {
  const res = await adminFetch<{ data: ScrapeSchedule }>(`/harga-referensi/schedules/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res.data;
}

/** Hapus jadwal scraping. */
export async function deleteScrapeSchedule(id: string): Promise<void> {
  await adminFetch(`/harga-referensi/schedules/${id}`, { method: "DELETE" });
}

/** Jalankan jadwal sekarang (tanpa menunggu jadwal cron). */
export async function runScrapeSchedule(
  id: string
): Promise<{ schedule: ScrapeSchedule; lastRun: ScrapeRun | null }> {
  const res = await adminFetch<{
    data: { schedule: ScrapeSchedule; lastRun: ScrapeRun | null };
  }>(`/harga-referensi/schedules/${id}/run`, { method: "POST" });
  return res.data;
}

/** Log eksekusi seluruh jadwal (atau satu jadwal tertentu). */
export async function getScrapeRuns(params?: {
  scheduleId?: string;
  limit?: number;
}): Promise<ScrapeRun[]> {
  const qs = buildQuery({
    scheduleId: params?.scheduleId,
    limit: params?.limit,
  });
  const res = await adminFetch<{ data: ScrapeRun[] }>(`/harga-referensi/schedules/runs${qs}`);
  return res.data;
}

/** Status runtime scheduler (jumlah task cron terdaftar). */
export async function getSchedulerStatus(): Promise<{
  registeredTasks: number;
  runningSchedules: number;
  minRunGapMinutes: number;
}> {
  const res = await adminFetch<{
    data: { registeredTasks: number; runningSchedules: number; minRunGapMinutes: number };
  }>("/harga-referensi/schedules/status");
  return res.data;
}
