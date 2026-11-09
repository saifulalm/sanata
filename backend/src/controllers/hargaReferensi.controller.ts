/**
 * Harga Referensi Controller
 *
 * Handles API endpoints for price reference management
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { z } from "zod";
import * as hargaReferensiService from "@/services/hargaReferensi.service";
import { recordAudit } from "@/services/auditLog.service";
import {
  hargaReferensiSchema,
  bulkHargaReferensiSchema,
  regionSchema,
  sourceSchema,
  excelImportSchema,
  scrapeSchema,
  batchScrapeSchema,
} from "@/validators/hargaReferensi.validator";

// ============================================================================
// List & Get
// ============================================================================

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { items, meta } = await hargaReferensiService.listHargaReferensi(req.query);
  res.json({ success: true, data: items, meta });
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const item = await hargaReferensiService.getHargaReferensiById(req.params.id);
  res.json({ success: true, data: item });
});

export const statistics = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await hargaReferensiService.getStatistics();
  res.json({ success: true, data: stats });
});

// ============================================================================
// Comparison
// ============================================================================

export const compare = asyncHandler(async (req: Request, res: Response) => {
  const validation = z.object({
    itemName: z.string().min(1),
    regionIds: z.string().optional().transform((v) =>
      v ? v.split(",").filter(Boolean) : undefined
    ),
  }).safeParse(req.query);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Validasi gagal",
      errors: validation.error.errors,
    });
    return;
  }

  const result = await hargaReferensiService.compareHarga({
    itemName: validation.data.itemName,
    regionIds: validation.data.regionIds,
  });

  res.json({ success: true, data: result });
});

export const aggregate = asyncHandler(async (req: Request, res: Response) => {
  const { itemName } = z.object({ itemName: z.string().min(1) }).parse(req.query);
  const result = await hargaReferensiService.aggregateByItem(itemName);
  res.json({ success: true, data: result });
});

// ============================================================================
// CRUD
// ============================================================================

export const create = asyncHandler(async (req: Request, res: Response) => {
  const input = hargaReferensiSchema.parse(req.body);
  const item = await hargaReferensiService.createHargaReferensi(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "HargaReferensi",
    entityId: item.id,
    meta: { itemName: item.itemName, regionId: item.regionId },
  });

  res.status(201).json({ success: true, data: item });
});

export const bulkCreate = asyncHandler(async (req: Request, res: Response) => {
  const input = bulkHargaReferensiSchema.parse(req.body);
  const result = await hargaReferensiService.bulkCreateHargaReferensi(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "HargaReferensi",
    entityId: "bulk",
    meta: {
      regionId: input.regionId,
      success: result.success,
      failed: result.failed,
    },
  });

  res.status(201).json({ success: true, data: result });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const input = hargaReferensiSchema.partial().parse(req.body);
  const item = await hargaReferensiService.updateHargaReferensi(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "HargaReferensi",
    entityId: item.id,
    meta: input,
  });

  res.json({ success: true, data: item });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const item = await hargaReferensiService.getHargaReferensiById(req.params.id);
  await hargaReferensiService.deleteHargaReferensi(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "HargaReferensi",
    entityId: req.params.id,
    meta: { itemName: item.itemName },
  });

  res.json({ success: true, data: null });
});

// ============================================================================
// Region Management
// ============================================================================

export const listRegions = asyncHandler(async (_req: Request, res: Response) => {
  const regions = await hargaReferensiService.listRegions();
  res.json({ success: true, data: regions });
});

export const createRegion = asyncHandler(async (req: Request, res: Response) => {
  const input = regionSchema.parse(req.body);
  const region = await hargaReferensiService.createRegion(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "Region",
    entityId: region.id,
    meta: { code: region.code, name: region.name },
  });

  res.status(201).json({ success: true, data: region });
});

export const updateRegion = asyncHandler(async (req: Request, res: Response) => {
  const rawInput = regionSchema.partial().parse(req.body);
  // Transform null to undefined for service compatibility
  const input: Record<string, unknown> = {};
  if (rawInput.name !== undefined) input.name = rawInput.name;
  if (rawInput.code !== undefined) input.code = rawInput.code;
  if (rawInput.province !== undefined) input.province = rawInput.province;
  if (rawInput.island !== undefined) input.island = rawInput.island;
  const region = await hargaReferensiService.updateRegion(req.params.id, input as Parameters<typeof hargaReferensiService.updateRegion>[1]);
  res.json({ success: true, data: region });
});

export const deleteRegion = asyncHandler(async (req: Request, res: Response) => {
  await hargaReferensiService.deleteRegion(req.params.id);
  res.json({ success: true, data: null });
});

// ============================================================================
// Source Management
// ============================================================================

export const listSources = asyncHandler(async (_req: Request, res: Response) => {
  const sources = await hargaReferensiService.listSources();
  res.json({ success: true, data: sources });
});

export const createSource = asyncHandler(async (req: Request, res: Response) => {
  const input = sourceSchema.parse(req.body);
  const source = await hargaReferensiService.createSource(input);
  res.status(201).json({ success: true, data: source });
});

export const updateSource = asyncHandler(async (req: Request, res: Response) => {
  const rawInput = sourceSchema.partial().parse(req.body);
  // Transform null to undefined for service compatibility
  const input: Record<string, unknown> = {};
  if (rawInput.name !== undefined) input.name = rawInput.name;
  if (rawInput.baseUrl !== undefined) input.baseUrl = rawInput.baseUrl;
  if (rawInput.selectors !== undefined) input.selectors = rawInput.selectors;
  if (rawInput.isActive !== undefined) input.isActive = rawInput.isActive;
  const source = await hargaReferensiService.updateSource(req.params.id, input as Parameters<typeof hargaReferensiService.updateSource>[1]);
  res.json({ success: true, data: source });
});

export const deleteSource = asyncHandler(async (req: Request, res: Response) => {
  await hargaReferensiService.deleteSource(req.params.id);
  res.json({ success: true, data: null });
});

// ============================================================================
// Excel Import
// ============================================================================

export const importExcel = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "File Excel diperlukan" });
    return;
  }

  const { regionId, source } = excelImportSchema.parse(req.body);

  // Parse Excel
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as unknown[][];

  // Parse rows (skip header if present)
  const headers = (data[0] as string[]) || [];
  const hasHeader = headers.some((h) =>
    typeof h === "string" &&
    ["kode", "nama", "satuan", "harga", "sumber"].some((kw) =>
      h.toLowerCase().includes(kw)
    )
  );

  const rows = hasHeader ? data.slice(1) : data;

  const items = rows
    .filter((row) => row && row.length >= 3)
    .map((row) => ({
      kode: String(row[0] || ""),
      nama: String(row[1] || ""),
      satuan: String(row[2] || ""),
      harga: Number(row[3]) || 0,
      sumber: row[4] ? String(row[4]) : undefined,
    }))
    .filter((item) => item.nama && item.harga > 0);

  if (items.length === 0) {
    res.status(400).json({
      success: false,
      message: "Tidak ada data yang valid ditemukan di Excel",
    });
    return;
  }

  const result = await hargaReferensiService.importFromExcel(items, regionId, source || "EXCEL_IMPORT");

  await recordAudit({
    userId: req.user!.sub,
    action: "IMPORT",
    entity: "HargaReferensi",
    entityId: "excel",
    meta: {
      regionId,
      filename: req.file.originalname,
      ...result,
    },
  });

  res.json({
    success: true,
    message: `Import selesai: ${result.success} dibuat, ${result.skipped} diupdate, ${result.failed} gagal`,
    data: result,
  });
});

export const downloadTemplate = asyncHandler(async (_req: Request, res: Response) => {
  const XLSX = await import("xlsx");

  const template = [
    { KODE: "SEMEN001", NAMA: "Semen Portland", SATUAN: "kg", HARGA: 15000, SUMBER: "Manual" },
    { KODE: "PASIR001", NAMA: "Pasir Beton", SATUAN: "m3", HARGA: 250000, SUMBER: "Manual" },
    { KODE: "KAYU001", NAMA: "Kayu Klas II", SATUAN: "m3", HARGA: 3500000, SUMBER: "Manual" },
  ];

  const ws = XLSX.utils.json_to_sheet(template);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Referensi Harga");

  // Set column widths
  ws["!cols"] = [
    { wch: 15 }, // KODE
    { wch: 30 }, // NAMA
    { wch: 10 }, // SATUAN
    { wch: 15 }, // HARGA
    { wch: 20 }, // SUMBER
  ];

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=template_referensi_harga.xlsx");
  res.send(buffer);
});

// ============================================================================
// Comprehensive Template Download
// ============================================================================

export const downloadComprehensiveTemplate = asyncHandler(async (_req: Request, res: Response) => {
  const XLSX = await import("xlsx");

  // ============================================================
  // SHEET 1: Daftar Material Umum
  // ============================================================
  const materialHeaders = ["KODE", "NAMA", "KATEGORI", "SATUAN"];

  const umumMaterials = [
    // Bahan
    ["SEM001", "Semen Portland", "Bahan", "kg"],
    ["SEM002", "Semen Masonry", "Bahan", "kg"],
    ["PAS001", "Pasir Beton", "Bahan", "m3"],
    ["PAS002", "Pasir Urug", "Bahan", "m3"],
    ["PAS003", "Pasir Pasang", "Bahan", "m3"],
    ["BAT001", "Batu Belah 10-20cm", "Bahan", "m3"],
    ["BAT002", "Batu Belah 20-30cm", "Bahan", "m3"],
    ["BAT003", "Batu Koral", "Bahan", "m3"],
    ["BES010", "Besi Beton 10mm", "Bahan", "kg"],
    ["BES013", "Besi Beton 13mm", "Bahan", "kg"],
    ["BES016", "Besi Beton 16mm", "Bahan", "kg"],
    ["BES019", "Besi Beton 19mm", "Bahan", "kg"],
    ["BES022", "Besi Beton 22mm", "Bahan", "kg"],
    ["KAY001", "Kayu Klas II (Pohon Besar)", "Bahan", "m3"],
    ["KAY002", "Kayu Klas III (Pohon Sedang)", "Bahan", "m3"],
    ["KAY003", "Plywood 9mm", "Bahan", "lembar"],
    ["KAY004", "Plywood 12mm", "Bahan", "lembar"],
    ["KAY005", "Triplek 9mm", "Bahan", "lembar"],
    ["MUL001", "Multiplek 12mm", "Bahan", "lembar"],
    ["GLA001", "Kaca Polos 5mm", "Bahan", "m2"],
    ["GLA002", "Kaca Polos 8mm", "Bahan", "m2"],
    ["PIP001", "Pipa PVC 4inch", "Bahan", "btg"],
    ["PIP002", "Pipa PVC 6inch", "Bahan", "btg"],
    ["PIP003", "Pipa Galvanis 1inch", "Bahan", "btg"],
    ["PIP004", "Pipa Galvanis 2inch", "Bahan", "btg"],
    ["PLA001", "Paku 2-5cm", "Bahan", "kg"],
    ["PLA002", "Paku 5-10cm", "Bahan", "kg"],
    ["PLA003", "Paku 10-15cm", "Bahan", "kg"],
    ["PLA004", "Paku Beton 7-10cm", "Bahan", "kg"],
    ["WF001", "WF 150", "Bahan", "kg"],
    ["WF002", "WF 200", "Bahan", "kg"],
    ["CNP001", "CNP 75", "Bahan", "kg"],
    ["UNP001", "UNP 50", "Bahan", "kg"],
    ["ANG001", "Angle Bar 3x3x3mm", "Bahan", "kg"],
    ["MSH001", "Mesh 6mm", "Bahan", "lembar"],
    ["MSH002", "Mesh 8mm", "Bahan", "lembar"],
    ["CTN001", "Cat Dinding", "Bahan", "kg"],
    ["CTN002", "Cat Besi", "Bahan", "kg"],
    ["THN001", "Thinner A", "Bahan", "liter"],
    ["PLT001", "Plester A", "Bahan", "kg"],
    ["GRT001", "Granit Tile 60x60cm", "Bahan", "m2"],
    ["GRT002", "Granit Tile 40x40cm", "Bahan", "m2"],
    ["KRM001", "Keramik 20x20cm", "Bahan", "m2"],
    ["KRM002", "Keramik 30x30cm", "Bahan", "m2"],
    ["KRM003", "Keramik 40x40cm", "Bahan", "m2"],
    // Upah
    ["UPH001", "Tukang Batu", "Upah", "OH"],
    ["UPH002", "Tukang Kayu", "Upah", "OH"],
    ["UPH003", "Tukang Besi", "Upah", "OH"],
    ["UPH004", "Tukang Cat", "Upah", "OH"],
    ["UPH005", "Pekerja", "Upah", "OH"],
    ["UPH006", "Mandor", "Upah", "OH"],
    ["UPH007", "Operator Alat Berat", "Upah", "OH"],
    ["UPH008", "Sopir", "Upah", "OH"],
    ["UPH009", "Pembantu Tukang", "Upah", "OH"],
    // Alat
    ["ALT001", "Sewa Excavator", "Alat", "jam"],
    ["ALT002", "Sewa Bulldozer", "Alat", "jam"],
    ["ALT003", "Sewa Dump Truck", "Alat", "jam"],
    ["ALT004", "Sewa Compactor", "Alat", "jam"],
    ["ALT005", "Sewa Crane", "Alat", "jam"],
    ["ALT006", "Sewa Mixer", "Alat", "jam"],
    ["ALT007", "Sewa Pompa Beton", "Alat", "jam"],
    ["ALT008", "Sewa Generator", "Alat", "jam"],
    ["ALT009", "Sewa Waterpass", "Alat", "hari"],
    ["ALT010", "Sewa Theodolite", "Alat", "hari"],
  ];

  // ============================================================
  // SHEET 2: Template Import per Region
  // ============================================================
  const regions = [
    { code: "JKT", name: "Jakarta" },
    { code: "BDG", name: "Bandung" },
    { code: "SBY", name: "Surabaya" },
    { code: "SMG", name: "Semarang" },
    { code: "YOG", name: "Yogyakarta" },
    { code: "MDN", name: "Medan" },
    { code: "PLB", name: "Palembang" },
    { code: "MKS", name: "Makassar" },
  ];

  // ============================================================
  // Build Workbook
  // ============================================================
  const wb = XLSX.utils.book_new();

  // Sheet 1: Daftar Material
  const ws1 = XLSX.utils.aoa_to_sheet([materialHeaders, ...umumMaterials]);
  ws1["!cols"] = [
    { wch: 10 }, // KODE
    { wch: 30 }, // NAMA
    { wch: 15 }, // KATEGORI
    { wch: 10 }, // SATUAN
  ];
  XLSX.utils.book_append_sheet(wb, ws1, "1. Daftar Material");

  // Sheet 2: Panduan Import
  const ws2Data: unknown[][] = [
    ["TEMPLATE IMPORT PER REGION"],
    [""],
    ["Petunjuk:"],
    ["1. Sheet berikutnya adalah template import untuk setiap region"],
    ["2. Isi kolom HARGA untuk setiap item"],
    ["3. Kolom SUMBER adalah opsional"],
    [""],
    ["Region yang tersedia:"],
    ...regions.map(r => [`${r.code} - ${r.name}`]),
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(ws2Data);
  ws2["!cols"] = [{ wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws2, "2. Panduan Import");

  // Add region sheets
  for (const region of regions) {
    const regionData: unknown[][] = [
      [`FORMAT IMPORT - ${region.name} (${region.code})`],
      [""],
      ["Format: KODE, NAMA_ITEM, SATUAN, HARGA, SUMBER"],
      ["Kolom wajib: NAMA_ITEM, SATUAN, HARGA"],
      [""],
      ["KODE", "NAMA_ITEM", "SATUAN", "HARGA", "SUMBER"],
    ];

    for (const mat of umumMaterials.slice(0, 30)) {
      regionData.push([mat[0], mat[1], mat[2], "", ""]);
    }

    const wsRegion = XLSX.utils.aoa_to_sheet(regionData);
    wsRegion["!cols"] = [
      { wch: 10 }, { wch: 30 }, { wch: 10 }, { wch: 15 }, { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRegion, `${region.code} - ${region.name}`);
  }

  // Sheet 3: Perbandingan Multi-Region
  const comparisonData: unknown[][] = [
    ["TEMPLATE PERBANDINGAN HARGA MULTI-REGION"],
    [""],
    ["Petunjuk:"],
    ["1. Isi harga untuk setiap item di kolom region yang sesuai"],
    ["2. Kolom SUMBER adalah opsional untuk mencatat asal data"],
    ["3. Data yang diisi akan otomatis dibandingkan di sistem"],
    [""],
    ["KODE", "NAMA", "SATUAN", "JKT-HARGA", "JKT-SUMBER", "BDG-HARGA", "BDG-SUMBER", "SBY-HARGA", "SBY-SUMBER", "SMG-HARGA", "SMG-SUMBER"],
  ];

  for (const mat of umumMaterials.slice(0, 30)) {
    comparisonData.push([mat[0], mat[1], mat[2], "", "", "", "", "", "", "", ""]);
  }

  const ws3 = XLSX.utils.aoa_to_sheet(comparisonData);
  ws3["!cols"] = [
    { wch: 10 }, { wch: 30 }, { wch: 10 },
    { wch: 12 }, { wch: 15 },
    { wch: 12 }, { wch: 15 },
    { wch: 12 }, { wch: 15 },
    { wch: 12 }, { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, ws3, "3. Perbandingan");

  // Write file
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=template_harga_referensi_komprehensif.xlsx");
  res.send(buffer);
});

// ============================================================================
// Scraper
// ============================================================================

export const previewScrape = asyncHandler(async (req: Request, res: Response) => {
  const { url, priceSelector, unitSelector } = z.object({
    url: z.string().url(),
    priceSelector: z.string(),
    unitSelector: z.string().optional().nullable(),
  }).parse(req.query);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");
  const result = await scrapeFromUrl({ url, priceSelector, unitSelector: unitSelector || undefined });

  res.json({ success: result.success, data: result });
});

export const scrapePrice = asyncHandler(async (req: Request, res: Response) => {
  const input = scrapeSchema.parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");
  const result = await scrapeFromUrl({
    url: input.url,
    priceSelector: input.priceSelector,
    unitSelector: input.unitSelector || undefined,
  });

  if (!result.success) {
    res.status(422).json({ success: false, message: result.error });
    return;
  }

  // Save to database
  const hargaRef = await hargaReferensiService.createHargaReferensi({
    itemName: input.itemName,
    unit: result.data?.unit || "unit",
    price: String(result.data?.price || 0),
    regionId: input.regionId,
    source: input.sourceName || "SCRAPED",
    sourceUrl: input.url,
    validFrom: new Date().toISOString(),
  });

  await recordAudit({
    userId: req.user!.sub,
    action: "SCRAPE",
    entity: "HargaReferensi",
    entityId: hargaRef.id,
    meta: { itemName: input.itemName, url: input.url },
  });

  res.json({
    success: true,
    message: "Berhasil scrape dan menyimpan harga",
    data: { scraped: result.data, saved: hargaRef },
  });
});

export const batchScrape = asyncHandler(async (req: Request, res: Response) => {
  const input = batchScrapeSchema.parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");

  const results = {
    total: input.urls.length,
    success: 0,
    failed: 0,
    errors: [] as string[],
    scraped: [] as Array<{ itemName: string; price: number; url: string }>,
  };

  for (const urlConfig of input.urls) {
    try {
      const result = await scrapeFromUrl({
        url: urlConfig.url,
        priceSelector: urlConfig.priceSelector,
        unitSelector: urlConfig.unitSelector || undefined,
      });

      if (result.success && result.data) {
        await hargaReferensiService.createHargaReferensi({
          itemName: urlConfig.itemName,
          unit: result.data.unit || "unit",
          price: String(result.data.price),
          regionId: input.regionId,
          source: input.sourceName || "SCRAPED",
          sourceUrl: urlConfig.url,
          validFrom: new Date().toISOString(),
        });

        results.success++;
        results.scraped.push({
          itemName: urlConfig.itemName,
          price: result.data.price,
          url: urlConfig.url,
        });
      } else {
        results.failed++;
        results.errors.push(`${urlConfig.itemName}: ${result.error}`);
      }

      // Rate limiting
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } catch (error) {
      results.failed++;
      results.errors.push(
        `${urlConfig.itemName}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  await recordAudit({
    userId: req.user!.sub,
    action: "BATCH_SCRAPE",
    entity: "HargaReferensi",
    entityId: "batch",
    meta: { regionId: input.regionId, ...results },
  });

  res.json({ success: true, data: results });
});

// ============================================================================
// Online Price Scraping & Comparison
// ============================================================================

export const onlineSearch = asyncHandler(async (req: Request, res: Response) => {
  const { itemName, sources } = z.object({
    itemName: z.string().min(1, "Nama item harus diisi"),
    sources: z.array(z.string()).optional(),
  }).parse(req.body);

  const {
    searchAndScrapePrices,
    getAllSourceEntries,
  } = await import("@/services/hargaScraper.service");

  // Tentukan sumber yang akan ditelusuri. Kunci yang diminta harus benar-benar
  // ada di daftar konfigurasi, kalau tidak diam-diam dilewati dan hasilnya
  // kosong tanpa penjelasan.
  const available = getAllSourceEntries();
  const availableKeys = new Set(available.map((s) => s.key));

  let sourceKeys: string[];
  if (sources && sources.length > 0) {
    sourceKeys = sources.filter((key) => availableKeys.has(key));
    const unknown = sources.filter((key) => !availableKeys.has(key));
    if (unknown.length > 0) {
      res.status(400).json({
        success: false,
        message: `Sumber tidak dikenal: ${unknown.join(", ")}. Sumber tersedia: ${[...availableKeys].join(", ")}`,
      });
      return;
    }
  } else {
    // Tanpa pilihan eksplisit, pakai seluruh sumber yang terdaftar.
    sourceKeys = available.map((s) => s.key);
  }

  if (sourceKeys.length === 0) {
    res.json({ success: true, data: [] });
    return;
  }

  const results = [];

  // Search each source
  for (const sourceKey of sourceKeys) {
    try {
      const sourceResults = await searchAndScrapePrices(sourceKey, itemName, 5);
      results.push(...sourceResults);
    } catch (error) {
      console.error(`Error searching ${sourceKey}:`, error);
    }

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 1500));
  }

  // Sort by price
  results.sort((a, b) => (a.price || 0) - (b.price || 0));

  res.json({ success: true, data: results });
});

export const onlineScrape = asyncHandler(async (req: Request, res: Response) => {
  const { url, itemName, regionId } = z.object({
    url: z.string().url("URL tidak valid"),
    itemName: z.string().optional(),
    regionId: z.string().optional(),
  }).parse(req.body);

  const { scrapeFromUrl } = await import("@/services/hargaScraper.service");

  const result = await scrapeFromUrl({ url });

  if (!result.success) {
    res.status(422).json({ success: false, error: result.error });
    return;
  }

  res.json({
    success: true,
    data: {
      url,
      name: result.data?.name || itemName || "Unknown",
      price: result.data?.price || 0,
      unit: result.data?.unit || "unit",
      currency: result.data?.currency || "IDR",
      source: new URL(url).hostname.replace("www.", ""),
    },
  });
});

export const onlineCompare = asyncHandler(async (req: Request, res: Response) => {
  const { itemName, regionIds } = z.object({
    itemName: z.string().min(1, "Nama item harus diisi"),
    regionIds: z.array(z.string()).optional(),
  }).parse(req.body);

  const { comparePricesOnline } = await import("@/services/hargaScraper.service");

  const results = await comparePricesOnline(itemName);

  res.json({ success: true, data: results });
});

export const getOnlineSources = asyncHandler(async (_req: Request, res: Response) => {
  const { getAllSources } = await import("@/services/hargaScraper.service");

  const sources = getAllSources();

  res.json({
    success: true,
    data: sources.map(s => ({
      name: s.name,
      baseUrl: s.baseUrl,
      description: `Cari dan bandingkan harga ${s.name}`,
    })),
  });
});
