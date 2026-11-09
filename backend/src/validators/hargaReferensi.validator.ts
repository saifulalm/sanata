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
  source: z.string().max(100).optional().nullable(),
  sourceUrl: z.string().url().optional().nullable(),
  currency: z.string().max(10).optional(),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export type HargaReferensiInput = z.infer<typeof hargaReferensiSchema>;

// Bulk create schema
export const bulkHargaReferensiSchema = z.object({
  items: z.array(hargaReferensiSchema).min(1, "Minimal harus ada 1 item"),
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
  province: z.string().max(100).optional().transform(v => v ?? undefined),
  island: z.string().max(50).optional().transform(v => v ?? undefined),
});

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
  regionId: z.string().min(1, "Region harus dipilih"),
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
