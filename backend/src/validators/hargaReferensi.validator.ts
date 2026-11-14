/**
 * Validators for Harga Referensi
 */

import { z } from "zod";

// Decimal string validator
const decimalString = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .refine((v) => /^\d+(\.\d+)?$/.test(v.trim()), "Must be a non-negative number");

// Base schema for single harga referensi
export const hargaReferensiSchema = z.object({
  itemName: z.string().min(1, "Nama item harus diisi").max(200),
  itemCode: z.string().max(40).optional().nullable(),
  unit: z.string().min(1, "Satuan harus diisi").max(20),
  price: decimalString,
  regionId: z.string().min(1, "Region harus dipilih"),
  // Tautan ke master harga satuan (PriceItem). Opsional — kalau kosong,
  // service akan tries mencocokkan lewat itemCode / nama item.
  priceItemId: z.string().optional().nullable(),
  source: z.string().max(100).optional().nullable(),
  sourceUrl: z.string().url().optional().nullable(),
  currency: z.string().max(10).optional(),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export type HargaReferensiInput = z.infer<typeof hargaReferensiSchema>;

// Bulk create schema
//
// Item di dalam bulk create memakai schema yang sama dengan create tunggal,
// kecuali `regionId` dan `source` yang sudah punya nilai di level bulk.
// Karena itu schema item dibuat tanpa `regionId` — kalau tidak, request
// bulk selalu ditolak dengan "items.0.regionId: Required".
const bulkItemSchema = hargaReferensiSchema
  .omit({ regionId: true, source: true })
  .extend({
    // Region boleh diisi per-item sebagai pengecualian; kalau kosong,
    // dipakai region milik bulk.
    regionId: z.string().min(1).optional(),
    source: z.string().max(100).optional().nullable(),
  });

export const bulkHargaReferensiSchema = z.object({
  items: z.array(bulkItemSchema).min(1, "Minimal harus ada 1 item"),
  regionId: z.string().min(1, "Region harus dipilih"),
  source: z.string().max(100).optional().nullable(),
  sourceType: z.enum(["MANUAL", "EXCEL_IMPORT", "SCRAPED"]).default("MANUAL"),
});

export type BulkHargaReferensiInput = z.infer<typeof bulkHargaReferensiSchema>;

// Comparison query schema
export const hargaComparisonSchema = z.object({
  itemName: z.string().min(1, "Nama item harus diisi"),
  regionIds: z.array(z.string()).optional(),
});

export type HargaComparisonQuery = z.infer<typeof hargaComparisonSchema>;

// Region schema
export const regionSchema = z.object({
  code: z.string().min(1).max(10),
  name: z.string().min(1).max(100),
  // Frontend mengirim `null` untuk field opsional yang dikosongkan, jadi
  // `null` harus diterima — hanya `undefined`/string yang valid. Tanpa ini,
  // tambah daerah tanpa provinsi gagal dengan 422 "Expected string, received null".
  province: z.string().max(100).optional().nullable(),
  island: z.string().max(50).optional().nullable(),
  // Status aktif — dipakai tombol aktif/nonaktif di panel wilayah.
  isActive: z.boolean().optional(),
});

// Catatan: `province`/`island` sengaja TIDAK memakai `.transform(v => v ?? undefined)`.
// Transformasi membuat nilai `null` hilang saat update, sehingga user tidak bisa
// mengosongkan provinsi yang sebelumnya terisi.

export type RegionInput = z.infer<typeof regionSchema>;

// Source schema
export const sourceSchema = z.object({
  name: z.string().min(1).max(100),
  sourceType: z.enum(["MANUAL", "EXCEL_IMPORT", "SCRAPED"]),
  baseUrl: z.string().url().optional().nullable().transform(v => v ?? undefined),
  selectors: z.string().optional().nullable().transform(v => v ?? undefined),
  isActive: z.boolean().optional(),
});

export type SourceInput = z.infer<typeof sourceSchema>;

// Excel import schema
export const excelImportSchema = z.object({
  // Region tujuan bersifat opsional: file multi-daerah (satu sheet per
  // daerah, atau sheet perbandingan) sudah menentukan regionnya sendiri lewat
  // nama sheet/header. `regionId` hanya dipakai sebagai fallback untuk sheet
  // yang tidak punya penanda daerah.
  regionId: z.string().optional().nullable(),
  source: z.string().max(100).optional().nullable(),
  overwriteExisting: z.boolean().default(true),
});

export type ExcelImportInput = z.infer<typeof excelImportSchema>;

// Scraping schema
export const scrapeSchema = z.object({
  url: z.string().url("URL tidak valid"),
  itemName: z.string().min(1, "Nama item harus diisi"),
  priceSelector: z.string().min(1, "CSS selector untuk harga harus diisi"),
  unitSelector: z.string().optional().nullable(),
  regionId: z.string().min(1, "Region harus dipilih"),
  sourceName: z.string().max(100).optional().nullable(),
});

export type ScrapeInput = z.infer<typeof scrapeSchema>;

// Batch scrape schema
export const batchScrapeSchema = z.object({
  urls: z.array(
    z.object({
      url: z.string().url(),
      itemName: z.string().min(1),
      priceSelector: z.string().min(1),
      unitSelector: z.string().optional().nullable(),
    })
  ).min(1, "Minimal 1 URL"),
  regionId: z.string().min(1),
  sourceName: z.string().max(100).optional().nullable(),
});

export type BatchScrapeInput = z.infer<typeof batchScrapeSchema>;

// ============================================================================
// Agregasi & tren harga
// ============================================================================

/** Query tren harga untuk satu item pada daerah tertentu. */
export const priceTrendSchema = z.object({
  itemName: z.string().min(1, "Nama item harus diisi"),
  regionId: z.string().optional().nullable(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export type PriceTrendQuery = z.infer<typeof priceTrendSchema>;

/** Query resolusi harga efektif sebuah price item. */
export const resolvePriceSchema = z.object({
  priceItemId: z.string().min(1),
  regionId: z.string().optional().nullable(),
});

export type ResolvePriceQuery = z.infer<typeof resolvePriceSchema>;

/** Query saran harga untuk sebuah item. */
export const suggestPriceSchema = z.object({
  itemName: z.string().min(1),
  regionId: z.string().optional().nullable(),
});

export type SuggestPriceQuery = z.infer<typeof suggestPriceSchema>;

/** Query laporan perbandingan antar-daerah. */
export const comparisonReportSchema = z.object({
  // Nama item dipisah koma. Kosong berarti semua item.
  itemNames: z.string().optional().nullable(),
  // Id daerah dipisah koma. Kosong berarti semua daerah.
  regionIds: z.string().optional().nullable(),
});

export type ComparisonReportQuery = z.infer<typeof comparisonReportSchema>;

// ============================================================================
// Jadwal scraping otomatis
// ============================================================================

/**
 * Ekspresi cron 5 field: menit jam hari-bulan hari-minggu.
 *
 * Validasi bentuknya dipakai juga oleh `node-cron` saat runtime, tapi
 * dicek lebih awal di level request supaya user dapat pesan jelas
 * alih-alih 500 dari scheduler.
 */
const cronExpression = z
  .string()
  .min(1, "Ekspresi cron wajib diisi")
  .max(100)
  .regex(
    /^(\S+\s+){4}\S+$/,
    "Ekspresi cron harus punya 5 field, contoh: 0 6 * * *"
  );

/**
 * Zona waktu IANA. Default Asia/Jakarta karena proyek ini operates di Indonesia.
 *
 * Sengaja TIDAK memakai `.transform(v => v ?? "Asia/Jakarta")`: transformasi
 * akan berjalan juga saat field tidak dikirim, sehingga update parsial
 * (mis. hanya ganti nama) diam-diam menimpa zona waktu yang tersimpan.
 * Default diterapkan di service, bukan di validator.
 */
const timezone = z.string().max(64).optional().nullable();

export const scrapeScheduleSchema = z.object({
  name: z.string().min(1, "Nama jadwal harus diisi").max(120),
  description: z.string().max(500).optional().nullable(),
  sourceKey: z.string().min(1, "Sumber harus dipilih").max(60),
  itemName: z.string().min(1, "Nama item harus diisi").max(200),
  itemCode: z.string().max(40).optional().nullable(),
  regionId: z.string().min(1, "Daerah harus dipilih"),
  url: z.string().url("URL tidak valid").optional().nullable(),
  // Selector CSS opsional untuk situs dengan class hasil obfuscation.
  priceSelector: z.string().max(200).optional().nullable(),
  unitSelector: z.string().max(200).optional().nullable(),
  cronExpression,
  timezone,
  isActive: z.boolean().optional(),
});

export type ScrapeScheduleInput = z.infer<typeof scrapeScheduleSchema>;

export const scrapeScheduleUpdateSchema = scrapeScheduleSchema.partial();

export type ScrapeScheduleUpdateInput = z.infer<typeof scrapeScheduleUpdateSchema>;

/**
 * Memecah daftar id yang dipisah koma menjadi array id yang bersih.
 * Nilai kosong menghasilkan array kosong (bukan [""]).
 */
export function splitIds(value?: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}
