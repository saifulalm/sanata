# AHSP Price Reference System - Implementation Plan

## Overview
Membangun sistem referensi harga berbasis Excel upload dan web scraping untuk estimasi biaya AHSP dengan dukungan multi-daerah.

## Technology Stack
- **Backend**: Express.js + TypeScript + Prisma ORM + PostgreSQL
- **Frontend**: Next.js 14 + React 18 + TailwindCSS + Shadcn/UI
- **Excel Processing**: xlsx library
- **Web Scraping**: cheerio + axios

---

## Phase 1: Database Schema Extensions

### 1.1 New Models (Prisma Schema)

```prisma
// Region/daerah master data
model Region {
  id         String   @id @default(cuid())
  code       String   @unique  // "JKT", "SBY", "BDG"
  name       String              // "Jakarta", "Surabaya", "Bandung"
  province   String?
  island     String?             // "Jawa", "Sumatra", dll
  isActive   Boolean  @default(true)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  hargaReferensis HargaReferensi[]
  priceItems      PriceItem[]
}

// Sumber harga (manual, scraped, imported)
enum SourceType {
  MANUAL      // Entry manual oleh user
  EXCEL_IMPORT // Dari upload Excel
  SCRAPED     // Dari web scraping
}

// Master sumber harga untuk scraping
model HargaSource {
  id           String      @id @default(cuid())
  name         String               // "SNI Jakarta", "Wikipedia"
  sourceType   SourceType
  baseUrl      String?              // Base URL untuk scraping
  isActive     Boolean   @default(true)
  lastScrapedAt DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  hargaReferensis HargaReferensi[]
}

// Harga referensi per item, per daerah, per sumber
model HargaReferensi {
  id           String      @id @default(cuid())
  itemName     String               // Nama item (e.g., "Semen Portland")
  itemCode     String?              // Kode item opsional
  unit         String               // "kg", "m3", "m2"
  price        Decimal   @db.Decimal(15, 2)
  source       String?              // Nama sumber data
  sourceUrl    String?              // URL sumber (jika dari web)
  scrapedAt    DateTime?

  regionId     String
  region       Region    @relation(fields: [regionId], references: [id])

  hargaSourceId String?
  hargaSource   HargaSource? @relation(fields: [hargaSourceId], references: [id])

  // Metadata
  currency     String    @default("IDR")
  validFrom    DateTime?
  validUntil   DateTime?
  notes        String?  @db.Text

  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@unique([itemName, regionId, source])
  @@index([regionId])
  @@index([itemName])
}
```

### 1.2 Update Existing Models

**PriceItem** - Tambahkan field tambahan:
```prisma
model PriceItem {
  // ... existing fields ...
  lastUpdated   DateTime?  // Tanggal update terakhir
  updateSource  String?    // "manual", "excel", "scrape"
  // Region relation (already has region field)
}
```

---

## Phase 2: Backend Implementation

### 2.1 New Services

#### A. `hargaReferensi.service.ts`
- `listHargaReferensi(query)` - List dengan filter region, source
- `getHargaComparison(itemName)` - Bandingkan harga item di berbagai daerah
- `createHargaReferensi(data)` - Tambah harga referensi
- `bulkCreateHargaReferensi(data[])` - Bulk insert
- `updateHargaReferensi(id, data)` - Update
- `deleteHargaReferensi(id)` - Delete
- `aggregateByRegion(itemName)` - Agregasi harga per daerah

#### B. `hargaExcelImport.service.ts`
- `parseExcelFile(buffer)` - Parse Excel ke JSON
- `validateImportData(data)` - Validasi struktur data
- `processImport(data, regionId)` - Process dan simpan ke database
- `generateTemplate()` - Generate Excel template
- Support format:
  - Kolom: KODE | NAMA | SATUAN | HARGA | SUMBER
  - Multiple sheet per daerah

#### C. `hargaScraper.service.ts`
- `scrapeFromUrl(url, selectors)` - Scrape generic
- `scrapeKonstruksi(url)` - Scrape dari situs konstruksi Indonesia
- `scrapeBahanBangunan(url)` - Scrape dari situs material
- `scheduleScrape(sourceId)` - Schedule scraping berkala
- `compareScrapedPrices(itemName)` - Bandingkan harga yang di-scrape

#### D. `hargaAggregator.service.ts`
- `getAveragePrice(itemName, regionId)` - Harga rata-rata
- `getMinMaxPrice(itemName, regionId)` - Min/max price
- `getPriceTrend(itemName, regionId, days)` - Trend harga
- `suggestPrice(itemName, regionId)` - Suggest harga terbaik
- `generateComparisonReport(regionIds[])` - Generate laporan perbandingan

### 2.2 New Controllers

#### A. `hargaReferensi.controller.ts`
```typescript
// Routes:
// GET  /api/harga-referensi              - List all
// GET  /api/harga-referensi/compare      - Compare prices
// GET  /api/harga-referensi/regions     - List regions
// GET  /api/harga-referensi/sources      - List sources
// GET  /api/harga-referensi/:id          - Get detail
// POST /api/harga-referensi              - Create
// POST /api/harga-referensi/bulk         - Bulk create
// PUT  /api/harga-referensi/:id          - Update
// DELETE /api/harga-referensi/:id        - Delete
// GET  /api/harga-referensi/template     - Download Excel template
// POST /api/harga-referensi/import       - Import Excel
```

#### B. `hargaScraper.controller.ts`
```typescript
// Routes:
// GET  /api/harga-scrape/sources        - List scraping sources
// POST /api/harga-scrape/sources        - Add new source
// POST /api/harga-scrape/scrape         - Scrape single URL
// POST /api/harga-scrape/batch          - Batch scrape
// GET  /api/harga-scrape/preview        - Preview scrape result
```

### 2.3 New Validators

#### A. `hargaReferensi.validator.ts`
```typescript
import { z } from "zod";

export const hargaReferensiSchema = z.object({
  itemName: z.string().min(1).max(200),
  itemCode: z.string().max(40).optional(),
  unit: z.string().min(1).max(20),
  price: z.union([z.string(), z.number()]),
  regionId: z.string(),
  source: z.string().optional(),
  sourceUrl: z.string().url().optional().nullable(),
  currency: z.string().default("IDR"),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
  notes: z.string().optional(),
});

export const bulkHargaReferensiSchema = z.object({
  items: z.array(hargaReferensiSchema),
  regionId: z.string(),
  source: z.string().optional(),
  sourceType: z.enum(["MANUAL", "EXCEL_IMPORT", "SCRAPED"]).default("MANUAL"),
});
```

### 2.4 New Routes

```typescript
// backend/src/routes/hargaReferensi.routes.ts
import { Router } from "express";
import * as controller from "@/controllers/hargaReferensi.controller";
import { requireAuth, requireRole } from "@/middleware/auth";
import { writeLimiter } from "@/middleware/rateLimiters";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "EDITOR"));

router.get("/", controller.list);
router.get("/compare", controller.compare);
router.get("/regions", controller.listRegions);
router.get("/sources", controller.listSources);
router.get("/template", controller.downloadTemplate);
router.get("/:id", controller.detail);
router.post("/", writeLimiter, controller.create);
router.post("/bulk", writeLimiter, controller.bulkCreate);
router.post("/import", uploadExcel.single("file"), controller.importExcel);
router.put("/:id", writeLimiter, controller.update);
router.delete("/:id", requireRole("ADMIN"), controller.remove);

export default router;
```

---

## Phase 3: Frontend Implementation

### 3.1 New Pages

#### A. `/admin/(dashboard)/referensi-harga/page.tsx`
- Dashboard utama referensi harga
- Quick stats: total items, regions, last update
- Recent imported data
- Quick actions: Import Excel, Add Manual, Scrape

#### B. `/admin/(dashboard)/referensi-harga/compare/page.tsx`
- Perbandingan harga antar daerah
- Select item → compare across regions
- Chart visualization
- Export to PDF/Excel

#### C. `/admin/(dashboard)/referensi-harga/sources/page.tsx`
- Manage scraping sources
- Add/edit/delete sources
- View scraping history

### 3.2 Components

#### A. `ReferensiHargaTable.tsx`
- Table dengan kolom: Nama, Kode, Unit, Harga, Region, Source, Actions
- Filter: Region, Source Type, Search
- Sort by any column
- Pagination

#### B. `HargaComparisonChart.tsx`
- Line chart untuk trend harga
- Bar chart untuk perbandingan antar region
- Responsive, bisa zoom

#### C. `ExcelImportForm.tsx`
- Drag & drop file upload
- Preview parsed data
- Validation feedback
- Progress indicator
- Confirm/Cancel buttons

#### D. `ScraperConfigForm.tsx`
- URL input
- CSS selectors configuration
- Test scrape button
- Preview result

#### E. `RegionSelector.tsx`
- Dropdown untuk pilih region
- Multi-select support
- "All Regions" option

---

## Phase 4: API Integration

### 4.1 Frontend API Functions (adminResources.ts)

```typescript
// Get all referensi harga with filters
export async function getHargaReferensi(params: {
  page?: number;
  search?: string;
  regionId?: string;
  sourceType?: string;
}) { ... }

// Compare prices across regions
export async function getHargaComparison(itemName: string, regionIds: string[]) { ... }

// Import Excel file
export async function importHargaReferensiExcel(file: File, regionId: string) { ... }

// Download template
export async function downloadHargaTemplate() { ... }

// Get all regions
export async function getAllRegions() { ... }

// Scrape prices from URL
export async function scrapeHarga(url: string, selectors: ScrapeSelectors) { ... }
```

---

## Phase 5: Implementation Steps

### Step 1: Database Migration
1. Create new models in Prisma schema
2. Run `prisma migrate dev`
3. Create seed data for regions (Jakarta, Surabaya, Bandung, dll)

### Step 2: Backend Services
1. Create `hargaReferensi.service.ts`
2. Create `hargaExcelImport.service.ts`
3. Create `hargaScraper.service.ts`
4. Create `hargaAggregator.service.ts`
5. Create validators
6. Create controller
7. Create routes and register in app

### Step 3: Frontend Pages
1. Create main page with table
2. Create comparison page with charts
3. Create sources management page
4. Add components (ExcelImportForm, etc.)

### Step 4: Testing & Refinement
1. Test Excel import with sample data
2. Test scraping from construction websites
3. Test price comparison functionality
4. UI polish and responsive design

---

## File Structure

```
backend/
├── prisma/
│   └── schema.prisma (updated)
├── src/
│   ├── controllers/
│   │   └── hargaReferensi.controller.ts (new)
│   │   └── hargaScraper.controller.ts (new)
│   ├── services/
│   │   ├── hargaReferensi.service.ts (new)
│   │   ├── hargaExcelImport.service.ts (new)
│   │   ├── hargaScraper.service.ts (new)
│   │   └── hargaAggregator.service.ts (new)
│   ├── validators/
│   │   └── hargaReferensi.validator.ts (new)
│   └── routes/
│       ├── hargaReferensi.routes.ts (new)
│       └── hargaScraper.routes.ts (new)

frontend-next/
└── src/
    ├── app/admin/(dashboard)/
    │   └── referensi-harga/
    │       ├── page.tsx (new)
    │       ├── compare/page.tsx (new)
    │       ├── sources/page.tsx (new)
    │       └── components/
    │           ├── ReferensiHargaTable.tsx (new)
    │           ├── HargaComparisonChart.tsx (new)
    │           ├── ExcelImportForm.tsx (new)
    │           └── ScraperConfigForm.tsx (new)
    └── lib/
        └── adminResources.ts (updated)
```

---

## Notes

1. **Excel Format**: Standard format dengan kolom KODE, NAMA, SATUAN, HARGA, SUMBER
2. **Region Defaults**: Jakarta (JKT), Surabaya (SBY), Bandung (BDG), Medan (MDN), Makassar (MKS)
3. **Scraping Sources**: Pre-configured untuk situs konstruksi Indonesia umum
4. **Security**: Rate limiting, input validation, XSS prevention
5. **Performance**: Indexing pada field yang sering di-query
