# DBM Rincian Item & Dokumen PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membuat DBM di sistem bisa menyimpan rincian item ration (dengan kolom persis seperti dokumen lapangan) plus blok tanda tangan, dan bisa diunduh sebagai PDF berbentuk "DEKLARASI CASH ADVANCE".

**Architecture:** Rincian item melekat pada model `CashAdvance` yang ada lewat relasi 1-banyak (`CashAdvanceItem`) — bukan dokumen terpisah, karena PDF acuan itu sendiri adalah DBM. Helper perhitungan murni baru di `backend/src/services/cashAdvance/calc.ts` (`itemTotal`, `reconciliation`) menjaga perhitungan tetap tanpa I/O. Generator PDF ada di modul terpisah `cashAdvancePdf.service.ts` (pdfkit, diimpor dinamis), reread dari database agar data terbaru yang dicetak.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Vitest · pdfkit 0.20 · React 19 / Next.js 16 App Router · Tailwind v4 · lucide-react

**Spec:** `docs/superpowers/specs/2026-12-06-dbm-rincian-item-dan-pdf-design.md` — plan ini mengargumen dari spec tersebut; spec travels with it, executors read both.

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src`. Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL **idempoten** (`DO $$ ... EXCEPTION WHEN duplicate_object`), pola sama seperti `20261205090000_add_cash_advance`.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya.
- **Nominal `total` item selalu dihitung server** = `quantity × unitPrice`, dibulatkan uang. Nilai dari klien tak pernah dipercaya.
- **Nominal `amount` DBM tidak berubah** — tetap `percent × Rab.subtotal`. Rincian item adalah rincian, bukan sumber nominal DBM.
- **Angka dikirim ke frontend sebagai string** (`Prisma.Decimal.toString()`), bukan `number` — presisi rupiah. Ikuti pola `frontend-next/src/lib/cashAdvance.ts`.
- **Halaman A4 landscape 28pt margin** untuk PDF; tabel item memakai `headerRows: 1` supaya baris header mengulang tiap halaman.
- **Kolom PDF `Status` memuat alokasi ("By Site"/"By Office")** dan kolom `AKOMODASI` memuat kolom `accommodation` — meniru PDF acuan persis. Data di DB tetap dua kolom terpisah (`allocation` dan `accommodation`).
- **Rekonsiliasi (Budget/Digunakan/Remaining/Sisa kas) dihitung saat render**, tak disimpan.
- **Rincian item & tanda tangan terkunci setelah DBM `SUBMITTED`** — sama seperti aturan isi DBM yang sudah ada.
- Nomor PDF (`documentNumber`) berformat `^\d{3}/DBM/[A-Z0-9-]+$`, unik. Penomoran internal DBM (`DBM/001/XII/2026`) **tidak diubah**.
- **Semua komentar kode dalam Bahasa Indonesia.**
- Task frontend **wajib** `npm run lint` (workspace frontend-next) dan `npm run typecheck` (workspace backend) hijau sebelum commit.
- **Perintah test frontend:** `cd frontend-next && ../node_modules/.bin/vitest run <path>`.
- **Test service (bukan controller):** panggil service langsung, **bukan** handler Express.
- **Mock Prisma wajib `vi.hoisted()`**.

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris dipin satu test di plan ini.

1. **Item dengan `quantity` pecahan (mis. 1,5) menghasilkan total yang salah** karena pembulatan per-baris vs per-dokumen. → Task 2 (test `itemTotal` untuk qty desimal).
2. **Rincian item tetap bisa disunting setelah DBM dikirim** → nominal yang sudah disetujui atasan berubah diam-diam. → Task 3 (test service menolak ubah item saat `SUBMITTED`).
3. **PDF salah kolom** — "By Site" muncul di kolom AKOMODASI, bukan Status, atau kolom hilang saat baris banyak. → Task 5 (test PDF memeriksa teks per kolom & header berulang).
4. **Rekonsiliasi salah** — `Remaining` bukan `budget − digunakan`, atau sisa site tercampur dengan sisa office. → Task 4 (test `reconciliation`).
5. **Nomor PDF bentrok** — dua DBM memakai `documentNumber` sama, atau formatnya salah ketik. → Task 3 (test service menolak nomor bentrok & format salah).

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/prisma/schema.prisma` | Model `CashAdvanceItem`, relasi `CashAdvance.items`, field baru pada `CashAdvance` (documentNumber, rmDate, invoiceDueDate, tanda tangan). |
| `backend/prisma/migrations/20261206120000_add_cash_advance_item/migration.sql` | **Baru.** SQL idempoten: tabel + index + FK. |
| `backend/src/services/cashAdvance/calc.ts` | **Modify.** Tambah `itemTotal`, `reconciliation`. |
| `backend/src/services/cashAdvanceItem.service.ts` | **Baru.** CRUD item + penjaga status + nomor PDF DBM. |
| `backend/src/services/cashAdvancePdf.service.ts` | **Baru.** Generator PDF (pdfkit) + rekonsiliasi + lampiran. |
| `backend/src/validators/cashAdvanceItem.validator.ts` | **Baru.** Skema Zod: create/update item, metadata DBM. |
| `backend/src/controllers/cashAdvance.controller.ts` | **Modify.** Handler item + metadata + unduh PDF. |
| `backend/src/routes/cashAdvance.routes.ts` | **Modify.** Rute item & PDF. |
| `backend/tests/cashAdvance/calc.test.ts` | **Modify.** Test helper item & rekonsiliasi. |
| `backend/tests/cashAdvanceItem.service.test.ts` | **Baru.** Test service item dengan Prisma di-mock. |
| `backend/tests/cashAdvance.pdf.test.ts` | **Baru.** Test generator PDF (teks hasil PDF). |
| `frontend-next/src/lib/cashAdvance.ts` | **Modify.** Tipe `CashAdvanceItem` + metadata tanda tangan. |
| `frontend-next/src/lib/cashAdvanceApi.ts` | **Modify.** Client API item + metadata. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` | **Modify.** Server action item & metadata. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceItemEditor.tsx` | **Baru.** Editor baris item. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx` | **Modify.** Field metadata + tanda tangan + penyunting item. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` | **Modify.** Tombol unduh PDF + kolom nomor PDF. |

---

### Task 1: Skema Basis Data `CashAdvanceItem`

**Files:**
- Modify: `backend/prisma/schema.prisma` (model `CashAdvanceItem`, relasi `CashAdvance.items`, field baru pada `CashAdvance`)
- Create: `backend/prisma/migrations/20261206120000_add_cash_advance_item/migration.sql`
- Test: `backend/tests/cashAdvance.schema.test.ts`

**Interfaces:**
- Consumes: model `CashAdvance` (id), `Rab` (id), `User` (id) yang sudah ada.
- Produces:
  - Prisma model `CashAdvanceItem` dengan field: `id String @id @default(cuid())`, `cashAdvanceId String`, `order Int @default(0)`, `itemDate DateTime?`, `description String`, `post String?`, `category String?`, `quantity Decimal @db.Decimal(15, 3)`, `unit String`, `unitPrice Decimal @db.Decimal(18, 2)`, `total Decimal @db.Decimal(18, 2)`, `allocation String?`, `accommodation String?`, `otherAmount Decimal? @db.Decimal(18, 2)`, `itemStatus String?`, `evidence String?`, `note String?`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`; relasi `cashAdvance CashAdvance @relation("CashAdvanceItems", fields: [cashAdvanceId], references: [id], onDelete: Cascade)`; `@@index([cashAdvanceId])`, `@@map("cash_advance_items")`.
  - Field baru pada `CashAdvance`: `documentNumber String? @unique`, `rmDate DateTime?`, `invoiceDueDate DateTime?`, `signerName String?`, `signerTitle String?`, `approverName String?`, `approverTitle String?`, `directorName String?`, `directorTitle String?`, `signPlace String?`, `signatureDate DateTime?`, dan relasi `items CashAdvanceItem[] @relation("CashAdvanceItems")`.

- [ ] **Step 1: Tulis test yang gagal — tabel item DBM ada di DB**

  Tambahkan ke `backend/tests/cashAdvance.schema.test.ts` (pola file sudah ada: `PrismaClient` nyata + `describe`). Tambahkan blok baru:

  ```ts
  describe("tabel item DBM", () => {
    it("menyimpan item rincian lengkap dengan arah alokasi dan bukti nota", async () => {
      const rab = await prisma.rab.findFirst({ select: { id: true } });
      expect(rab).not.toBeNull();
      if (!rab) return;

      const dbm = await prisma.cashAdvance.create({
        data: {
          number: `TEST-ITEM-DBM/${Date.now()}`,
          rabId: rab.id,
          percent: 10,
          amount: 1000000,
          contractValue: 10000000,
          requestDate: new Date(),
          status: "DRAFT",
          requestedById: await buatUserTest(),
        },
      });

      const item = await prisma.cashAdvanceItem.create({
        data: {
          cashAdvanceId: dbm.id,
          order: 1,
          itemDate: new Date("2026-11-20T00:00:00Z"),
          description: "Lem Prima D",
          post: "PROJECT",
          category: "PROJECT",
          quantity: 2,
          unit: "Gln",
          unitPrice: 184500,
          total: 369000,
          allocation: "SITE",
          evidence: "001.1/DBM/SNT-RSP-PP",
        },
      });

      expect(item.id).toBeTruthy();
      expect(item.allocation).toBe("SITE");
      expect(String(item.total)).toBe("369000");
    });

    it("menyimpan field tanda tangan dan nomor PDF pada DBM", async () => {
      const rab = await prisma.rab.findFirst({ select: { id: true } });
      expect(rab).not.toBeNull();
      if (!rab) return;

      const dbm = await prisma.cashAdvance.create({
        data: {
          number: `TEST-ITEM-DBM/META/${Date.now()}`,
          rabId: rab.id,
          percent: 10,
          amount: 1000000,
          contractValue: 10000000,
          requestDate: new Date(),
          status: "DRAFT",
          requestedById: await buatUserTest(),
          documentNumber: `001/DBM/TEST-${Date.now()}`,
          rmDate: new Date("2026-12-03T00:00:00Z"),
          invoiceDueDate: new Date("2026-12-10T00:00:00Z"),
          signerName: "Maulana Hasbi Hambali",
          signerTitle: "Penerima Dana di Lapangan",
          approverName: "Hadi Fathu Masykury",
          directorName: "Rangga Arya Madini",
          signPlace: "Tangerang",
          signatureDate: new Date("2026-12-03T00:00:00Z"),
        },
      });

      expect(dbm.documentNumber).toBeTruthy();
      expect(dbm.signerName).toBe("Maulana Hasbi Hambali");
    });

    it("nomor PDF DBM harus unik", async () => {
      const rab = await prisma.rab.findFirst({ select: { id: true } });
      expect(rab).not.toBeNull();
      if (!rab) return;

      const nomor = `001/DBM/DUP-${Date.now()}`;
      const base = {
        rabId: rab.id,
        percent: 10,
        amount: 1000000,
        contractValue: 10000000,
        requestDate: new Date(),
        status: "DRAFT" as const,
        requestedById: await buatUserTest(),
      };
      await prisma.cashAdvance.create({ data: { ...base, number: `TEST-DUP-A/${Date.now()}`, documentNumber: nomor } });
      await expect(
        prisma.cashAdvance.create({ data: { ...base, number: `TEST-DUP-B/${Date.now()}`, documentNumber: nomor } }),
      ).rejects.toThrow();
    });
  });
  ```

  Catatan: helper `buatUserTest()` sudah ada di file test yang ada — pakai ulang, jangan buat ulang.

- [ ] **Step 2: Jalankan test — harus gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.schema.test.ts
  ```

  Expected: GAGAL dengan pesan `Unknown model 'cashAdvanceItem'` atau `Unknown arg 'documentNumber'`.

- [ ] **Step 3: Tulis migrasi SQL idempoten**

  Buat `backend/prisma/migrations/20261206120000_add_cash_advance_item/migration.sql`. Ikuti pola `20261205090000_add_cash_advance/migration.sql`: `CREATE TABLE IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, dan FK dengan `DO $$ BEGIN ALTER TABLE ... EXCEPTION WHEN duplicate_object THEN null; END $$;`.

  Isi minimal:

  ```sql
  -- Migration: rincian item ration pada dokumen DBM.
  --
  -- LATAR BELAKANG
  -- Dokumen DBM yang dipakai lapangan memuat daftar item ration: apa saja
  -- yang dibiayai dari uang muka itu, berapa banyak, berapa harganya, dan
  -- nota mana yang jadi buktinya. Tanpa rincian itu, yang tercatat di sistem
  -- cuma persentase dan nominal — padahal dipakai lapangan sebagai bukti
  -- pengeluaran kas di lapangan.
  --
  -- Rincian disimpan sebagai baris terpisah (bukan kolom JSON) supaya item
  -- bisa difilter, diurutkan, dan ikut reported per item.
  --
  -- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

  -- 1) Tabel
  CREATE TABLE IF NOT EXISTS "cash_advance_items" (
      "id"             TEXT NOT NULL,
      "cashAdvanceId"  TEXT NOT NULL,
      "order"          INTEGER NOT NULL DEFAULT 0,
      "itemDate"       TIMESTAMP(3),
      "description"    TEXT NOT NULL,
      "post"           TEXT,
      "category"       TEXT,
      "quantity"       NUMERIC(15, 3) NOT NULL,
      "unit"           TEXT NOT NULL,
      "unitPrice"      NUMERIC(18, 2) NOT NULL,
      "total"          NUMERIC(18, 2) NOT NULL,
      "allocation"     TEXT,
      "accommodation"  TEXT,
      "otherAmount"    NUMERIC(18, 2),
      "itemStatus"     TEXT,
      "evidence"       TEXT,
      "note"           TEXT,
      "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt"      TIMESTAMP(3) NOT NULL,
      CONSTRAINT "cash_advance_items_pkey" PRIMARY KEY ("id")
  );

  -- `updatedAt` dikelola Prisma (@updatedAt), jadi DB tidak perlu DEFAULT.
  DO $$ BEGIN
      ALTER TABLE "cash_advance_items" ALTER COLUMN "updatedAt" DROP DEFAULT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  -- 2) Index
  CREATE INDEX IF NOT EXISTS "cash_advance_items_cashAdvanceId_idx"
      ON "cash_advance_items"("cashAdvanceId");

  -- 3) Foreign key
  -- Item ikut hilang bersama DBM induknya (yang ikut hilang bersama proyeknya).
  DO $$ BEGIN
      ALTER TABLE "cash_advance_items"
          ADD CONSTRAINT "CashAdvanceItem_cashAdvanceId_fkey"
          FOREIGN KEY ("cashAdvanceId") REFERENCES "CashAdvance"("id")
          ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  -- 4) Field baru pada CashAdvance
  -- Nomor PDF (001/DBM/SNT-RSP-PP) terpisah dari nomor internal sistem
  -- (DBM/001/XII/2026) — keduanya ditampilkan pada dokumen cetak.
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "documentNumber" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "rmDate" TIMESTAMP(3);
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "invoiceDueDate" TIMESTAMP(3);
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "signerName" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "signerTitle" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "approverName" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "approverTitle" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "directorName" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "directorTitle" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "signPlace" TEXT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
      ALTER TABLE "CashAdvance" ADD COLUMN IF NOT EXISTS "signatureDate" TIMESTAMP(3);
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "CashAdvance_documentNumber_key"
      ON "CashAdvance"("documentNumber");
  ```

  **Perhatian — beware salah ketik saat menyalin blok FK:** setiap blok harus berakhir `EXCEPTION WHEN duplicate_object THEN null; END $$;`.

- [ ] **Step 4: Ubah `backend/prisma/schema.prisma`**

  Tambahkan model `CashAdvanceItem` dengan field persis seperti blok "Interfaces" di atas, plus relasi `items CashAdvanceItem[] @relation("CashAdvanceItems")` di `model CashAdvance`, dan field-field baru pada `model CashAdvance`.

  Perhatikan: `documentNumber` harus `@unique` — tapi kolom unik di PostgreSQL mengizinkan banyak NULL, jadi DBM tanpa nomor PDF tetap bisa banyak.

- [ ] **Step 5: Terapkan migrasi dan regenerate Prisma client**

  ```bash
  cd backend && npx prisma migrate deploy && npx prisma generate
  ```

  Expected: `20261206120000_add_cash_advance_item` applied.

  **Bila `migrate deploy` gagal karena drift**, JANGAN `migrate reset` — basis data berisi data produksi. Periksa dulu `npx prisma migrate status`, lalu buat migration secara manual dengan `prisma migrate diff --from-schema-datasource --to-schema-datamodel --script > <file>.sql` dan beri nama manual.

  **Bila `prisma generate` gagal EPERM** (Windows): `rm -f node_modules/.prisma/client/query_engine-windows.dll.node` lalu ulangi. File engine ada di root workspace, bukan di `backend/node_modules/`.

- [ ] **Step 6: Jalankan test — harus hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.schema.test.ts
  ```

  Expected: PASS.

- [ ] **Step 7: Typecheck**

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: PASS tanpa error.

- [ ] **Step 8: Commit**

  ```bash
  git add backend/prisma/schema.prisma backend/prisma/migrations/20261206120000_add_cash_advance_item backend/tests/cashAdvance.schema.test.ts
  git commit -m "feat(cash-advance): tambah model rincian item DBM dan field dokumen cetak"
  ```

---

### Task 2: Helper Perhitungan Item & Rekonsiliasi

**Files:**
- Modify: `backend/src/services/cashAdvance/calc.ts`
- Test: `backend/tests/cashAdvance/calc.test.ts`

**Interfaces:**
- Consumes: `toDecimal`, `money` dari `@/utils/money` (sudah ada).
- Produces:
  - `itemTotal(quantity: Numeric, unitPrice: Numeric): Prisma.Decimal` — total satu baris item = qty × harga satuan, dibulatkan uang.
  - `reconciliation(items: Array<{ total: Numeric; allocation: string | null }>, budgetSite: Numeric, budgetOffice: Numeric): { usedSite: Prisma.Decimal; usedOffice: Prisma.Decimal; remainingSite: Prisma.Decimal; remainingOffice: Prisma.Decimal; saldoLapangan: Prisma.Decimal }` — `usedSite` = Σ total item dengan `allocation` `"SITE"`, `usedOffice` = Σ total dengan `allocation` `"OFFICE"`; `remainingX` = `budgetX − usedX`; `saldoLapangan` = `remainingSite`.

- [ ] **Step 1: Tulis test yang gagal**

  Tambahkan ke `backend/tests/cashAdvance/calc.test.ts` (pola file sudah ada — `describe` + `it` + import dari `@/services/cashAdvance/calc`):

  ```ts
  describe("itemTotal", () => {
    it("menghitung total baris item dari jumlah dikali harga satuan", () => {
      expect(String(itemTotal(2, 184500))).toBe("369000");
    });

    it("membulatkan ke rupiah terdekat", () => {
      // 1,5 Glu x 184.500 = 276.750 -> sudah bulat; pakai harga pecahan agar
      // pembulatan benar-benar terjadi.
      expect(String(itemTotal(3, 33333.33))).toBe("99999.99");
    });

    it("menangani jumlah desimal tanpa kehilangan presisi", () => {
      // 1,5 x 184.500 = 276.750 — qty desimal wajib tidak terpotong jadi 1.
      expect(String(itemTotal(1.5, 184500))).toBe("276750");
    });

    it("menganggap nilai kosong sebagai nol", () => {
      expect(String(itemTotal(0, null))).toBe("0");
    });
  });

  describe("reconciliation", () => {
    it("memisahkan pemakaian site dan office serta menghitung sisa", () => {
      const hasil = reconciliation(
        [
          { total: 369000, allocation: "SITE" },
          { total: 42000, allocation: "SITE" },
          { total: 50000, allocation: "OFFICE" },
          { total: 10000, allocation: null },
        ],
        754000,
        100000,
      );

      expect(String(hasil.usedSite)).toBe("411000");
      expect(String(hasil.usedOffice)).toBe("50000");
      expect(String(hasil.remainingSite)).toBe("343000");
      expect(String(hasil.remainingOffice)).toBe("50000");
      expect(String(hasil.saldoLapangan)).toBe("343000");
    });

    it("item tanpa alokasi tidak dihitung sebagai pemakaian site maupun office", () => {
      const hasil = reconciliation([{ total: 10000, allocation: null }], 50000, 0);
      expect(String(hasil.usedSite)).toBe("0");
      expect(String(hasil.usedOffice)).toBe("0");
      expect(String(hasil.remainingSite)).toBe("50000");
    });

    it("sisa negatif bila pemakaian melampaui anggaran", () => {
      const hasil = reconciliation([{ total: 900000, allocation: "SITE" }], 754000, 0);
      expect(String(hasil.remainingSite)).toBe("-146000");
    });
  });
  ```

- [ ] **Step 2: Jalankan test — harus gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance/calc.test.ts
  ```

  Expected: GAGAL dengan pesan `itemTotal is not a function` / import error.

- [ ] **Step 3: Implementasikan helper di `backend/src/services/cashAdvance/calc.ts`**

  Tambahkan dua fungsi eksport dengan tanda tangan persis di blok "Interfaces". `itemTotal` memakai `money(toDecimal(quantity).mul(toDecimal(unitPrice)))`. `reconciliation` menyaring item per `allocation` dengan perbandingan `"SITE"`/`"OFFICE"` (bukan `toUpperCase`, supaya alokasi yang tak dikenal diabaikan, bukan dianggap site).

  Koma desimal memakai titik — sudah begitu di `toDecimal`.

- [ ] **Step 4: Jalankan test — harus hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvance/calc.test.ts
  ```

  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add backend/src/services/cashAdvance/calc.ts backend/tests/cashAdvance/calc.test.ts
  git commit -m "feat(cash-advance): tambah helper perhitungan item dan rekonsiliasi"
  ```

---

### Task 3: Service Rincian Item DBM

**Files:**
- Create: `backend/src/services/cashAdvanceItem.service.ts`
- Create: `backend/src/validators/cashAdvanceItem.validator.ts`
- Test: `backend/tests/cashAdvanceItem.service.test.ts`

**Interfaces:**
- Consumes: model `CashAdvance` (id, status, requestedById), model `CashAdvanceItem` (Task 1), `ApiError`, `money`/`toDecimal`, `itemTotal` dari `@/services/cashAdvance/calc`.
- Produces:
  - `backend/src/validators/cashAdvanceItem.validator.ts`:
    - `cashAdvanceItemSchema` — `itemDate` (YYYY-MM-DD opsional), `description` (wajib, ≤200), `post?` (≤40), `category?` (≤40), `quantity` (number ≥ 0, ≤ 3 desimal), `unit` (wajib ≤20), `unitPrice` (number ≥ 0), `allocation?` (`"SITE" | "OFFICE"`), `accommodation?` (≤120), `otherAmount?` (number ≥ 0), `itemStatus?` (≤40), `evidence?` (≤120), `note?` (≤500).
    - `cashAdvanceDocumentSchema` — `documentNumber?` (pola `^\d{3}/DBM/[A-Z0-9-]+$`), `rmDate?`, `invoiceDueDate?`, `signerName?` (≤120), `signerTitle?` (≤120), `approverName?`, `approverTitle?`, `directorName?`, `directorTitle?`, `signPlace?` (≤80), `signatureDate?`.
    - Tipe: `CashAdvanceItemInput`, `CashAdvanceDocumentInput`.
  - `backend/src/services/cashAdvanceItem.service.ts`:
    - `listCashAdvanceItems(cashAdvanceId: string)` — array item terurut `order`.
    - `createCashAdvanceItem(cashAdvanceId: string, input: CashAdvanceItemInput, actor: CashAdvanceActor)` — `total` dihitung server; `order` = max(order)+1.
    - `updateCashAdvanceItem(itemId: string, input: CashAdvanceItemInput, actor: CashAdvanceActor)`.
    - `deleteCashAdvanceItem(itemId: string, actor: CashAdvanceActor)`.
    - `updateCashAdvanceDocument(cashAdvanceId: string, input: CashAdvanceDocumentInput, actor: CashAdvanceActor)` — metadata cetak; nomor PDF dicek keunikannya di service.

**Aturan yang dijaga service (sumber kebenaran, bukan frontend):**

1. **Item hanya boleh disunting saat DBM `DRAFT` atau `REJECTED`.** Setelah `SUBMITTED`, rincian terkunci — sama seperti aturan isi DBM yang sudah ada.
2. **Hanya pengaju DBM itu atau `ADMIN` yang boleh menyunting** (pola `assertOwnership` yang sudah ada di `cashAdvance.service.ts` —iru, jangan diduplikasi jadi aturan berbeda).
3. **`total` selalu dihitung server** = `itemTotal(quantity, unitPrice)`. Nilai `total` dari klien diabaikan.
4. **`documentNumber` unik** — dicek di service dengan pesan galat yang menyebut nomornya; kolomnya juga `@unique` di DB sebagai penjamin terakhir.

- [ ] **Step 1: Tulis test yang gagal — service item**

  Buat `backend/tests/cashAdvanceItem.service.test.ts`. Pola mock Prisma wajib `vi.hoisted()` — contoh lengkap ada di `backend/tests/cashAdvance.service.test.ts` (baca pola `prismaMock.$transaction` yang mengoper/mock transaksi dengan objek yang sama).

  Mock yang dibutuhkan: `cashAdvance.findUnique`, `cashAdvance.update`, `cashAdvanceItem.findMany`, `cashAdvanceItem.findUnique`, `cashAdvanceItem.create`, `cashAdvanceItem.update`, `cashAdvanceItem.delete`, `cashAdvanceItem.aggregate` (untuk `max(order)`), plus `prismaMock.$transaction` dan `prismaMock.$queryRaw`.

  Test yang wajib ada:

  ```ts
  describe("createCashAdvanceItem", () => {
    it("menghitung total dari jumlah dikali harga satuan, mengabaikan total dari klien", async () => {
      // DBM DRAFT milik pemohon
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });
      mocks.cashAdvanceItemAggregate.mockResolvedValue({ _max: { order: 3 } });
      mocks.cashAdvanceItemCreate.mockImplementation(async ({ data }: any) => ({
        id: "item-1", ...data,
      }));

      const hasil = await createCashAdvanceItem(
        "dbm-1",
        {
          description: "Lem Prima D",
          quantity: 2,
          unit: "Gln",
          unitPrice: 184500,
          // total sengaja dikirimi nilai ngawur — harus diabaikan server
          total: 999999999,
        } as any,
        { id: "user-1", role: "EDITOR" }
      );

      expect(String(hasil.total)).toBe("369000");
      expect(hasil.order).toBe(4);
    });

    it("menolak penyuntingan item setelah DBM dikirim", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "SUBMITTED", requestedById: "user-1",
      });

      await expect(
        createCashAdvanceItem(
          "dbm-1",
          { description: "x", quantity: 1, unit: "pcs", unitPrice: 1000 } as any,
          { id: "user-1", role: "EDITOR" }
        )
      ).rejects.toThrow(/tidak dapat diubah/i);
    });

    it("menolak editor yang menyunting rincian DBM milik orang lain", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });

      await expect(
        createCashAdvanceItem(
          "dbm-1",
          { description: "x", quantity: 1, unit: "pcs", unitPrice: 1000 } as any,
          { id: "user-2", role: "EDITOR" }
        )
      ).rejects.toThrow(/milik pengaju lain/i);
    });
  });

  describe("updateCashAdvanceItem", () => {
    it("menghitung ulang total ketika harga satuan berubah", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });
      mocks.cashAdvanceItemFindUnique.mockResolvedValue({
        id: "item-1", cashAdvanceId: "dbm-1", order: 1,
      });
      mocks.cashAdvanceItemUpdate.mockImplementation(async ({ data }: any) => ({
        id: "item-1", ...data,
      }));

      const hasil = await updateCashAdvanceItem(
        "item-1",
        { description: "Lem", quantity: 1.5, unit: "Gln", unitPrice: 184500 } as any,
        { id: "user-1", role: "EDITOR" }
      );
      expect(String(hasil.total)).toBe("276750");
    });
  });

  describe("deleteCashAdvanceItem", () => {
    it("menghapus item pada DBM draf", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });
      mocks.cashAdvanceItemFindUnique.mockResolvedValue({
        id: "item-1", cashAdvanceId: "dbm-1",
      });
      mocks.cashAdvanceItemDelete.mockResolvedValue({ id: "item-1" });

      await expect(
        deleteCashAdvanceItem("item-1", { id: "user-1", role: "EDITOR" })
      ).resolves.toBeUndefined();
      expect(mocks.cashAdvanceItemDelete).toHaveBeenCalledWith({ where: { id: "item-1" } });
    });
  });

  describe("updateCashAdvanceDocument", () => {
    it("menyimpan metadata dokumen cetak", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });
      mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: any) => ({
        id: "dbm-1", ...data,
      }));

      const hasil = await updateCashAdvanceDocument(
        "dbm-1",
        {
          documentNumber: "001/DBM/SNT-RSP-PP",
          signerName: "Maulana Hasbi Hambali",
          signerTitle: "Penerima Dana di Lapangan",
          signPlace: "Tangerang",
        } as any,
        { id: "user-1", role: "EDITOR" }
      );
      expect(hasil.documentNumber).toBe("001/DBM/SNT-RSP-PP");
      expect(hasil.signerName).toBe("Maulana Hasbi Hambali");
    });

    it("menolak nomor PDF yang bentrok dengan DBM lain", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });
      mocks.cashAdvanceFindFirst.mockResolvedValue({ id: "dbm-2" });

      await expect(
        updateCashAdvanceDocument(
          "dbm-1",
          { documentNumber: "001/DBM/SNT-RSP-PP" } as any,
          { id: "user-1", role: "EDITOR" }
        )
      ).rejects.toThrow(/001\/DBM\/SNT-RSP-PP/);
    });

    it("menolak nomor PDF dengan format salah", async () => {
      mocks.cashAdvanceFindUnique.mockResolvedValue({
        id: "dbm-1", status: "DRAFT", requestedById: "user-1",
      });

      await expect(
        updateCashAdvanceDocument(
          "dbm-1",
          { documentNumber: "DBM-001" } as any,
          { id: "user-1", role: "EDITOR" }
        )
      ).rejects.toThrow();
    });
  });
  ```

  Catatan: `mocks.cashAdvanceFindFirst` dipakai untuk memeriksa keunikan `documentNumber` (cari DBM lain yang punya nomor sama).

- [ ] **Step 2: Jalankan test — harus gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvanceItem.service.test.ts
  ```

  Expected: GAGAL — modul `@/services/cashAdvanceItem.service` belum ada.

- [ ] **Step 3: Tulis validator**

  Buat `backend/src/validators/cashAdvanceItem.validator.ts` dengan Zod. Perhatikan:
  - `dateOnly` — salin pola `dateOnly` dari `backend/src/validators/cashAdvance.validator.ts` (sudah ada di sana; **jangan** tulis ulang, cukup import dari sana bila sudah diekspor — kalau tidak diekspor, salin polanya persis, Termeut dengan validasi tanggal kalender).
  - `quantity` boleh desimal (mis. 1,5) — batasnya 3 desimal.
  - `allocation` hanya `"SITE"` atau `"OFFICE"`.
  - `documentNumber` harus cocok pola `^\d{3}/DBM/[A-Z0-9-]+$`.

- [ ] **Step 4: Implementasikan service**

  Buat `backend/src/services/cashAdvanceItem.service.ts`:
  - `assertEditable(dbm)`: lempar `ApiError.badRequest` bila status bukan `DRAFT`/`REJECTED` dengan pesan yang mengandung frasa "tidak dapat diubah".
  - `assertOwnership`: pesan mengandung frasa "milik pengaju lain" (pola `assertOwnership` di `cashAdvance.service.ts`).
  - `createCashAdvanceItem`: dalam transaksi, baca DBM (`cashAdvance.findUnique`), kunci status, `order` = `(aggregate._max.order ?? 0) + 1`, `total` = `itemTotal(input.quantity, input.unitPrice)`.
  - `updateCashAdvanceItem`: baca item (`cashAdvanceItem.findUnique`) → DBM induknya (`cashAdvance.findUnique`) → kunci status & kepemilikan → hitung ulang `total`.
  - `deleteCashAdvanceItem`: pola sama, lalu `cashAdvanceItem.delete`.
  - `updateCashAdvanceDocument`: kunci status & kepemilikan; bila `documentNumber` diisi, cek `cashAdvance.findFirst({ where: { documentNumber, id: { not: cashAdvanceId } } })` → bila ketemu, lempar `ApiError.conflict` dengan pesan yang menyebut nomornya.
  - Semua angka dikembalikan sebagai **string** (`toDecimal(...).toString()`).

- [ ] **Step 5: Jalankan test — harus hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvanceItem.service.test.ts
  ```

  Expected: PASS.

- [ ] **Step 6: Typecheck**

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: PASS tanpa error.

- [ ] **Step 7: Commit**

  ```bash
  git add backend/src/services/cashAdvanceItem.service.ts backend/src/validators/cashAdvanceItem.validator.ts backend/tests/cashAdvanceItem.service.test.ts
  git commit -m "feat(cash-advance): tambah service rincian item dan metadata dokumen cetak"
  ```

---

### Task 4: Rute & Controller Item DBM

**Files:**
- Modify: `backend/src/controllers/cashAdvance.controller.ts`
- Modify: `backend/src/routes/cashAdvance.routes.ts`
- Modify: `backend/src/services/cashAdvance.service.ts` (sertakan `items` pada `serialize`/`getCashAdvance`)
- Test: `backend/tests/cashAdvance.routes.test.ts` (modify — pola file sudah ada)

**Interfaces:**
- Produces rute (semua di bawah `/api/cash-advances`):
  - `POST /:id/items` → buat item
  - `PUT /:id/items/:itemId` → ubah item
  - `DELETE /:id/items/:itemId` → hapus item
  - `PUT /:id/document` → simpan metadata dokumen cetak
  - `GET /:id/pdf` → unduh PDF (Task 5)

  Semua rute `items`/`document`/`pdf` didaftarkan **di atas** `router.get("/:id")`? Tidak wajib — `/:id/items` adalah dua segmen dan tak akan tertangkap `/:id`. Yang wajib: `/:id/items/:itemId` (tiga segmen) juga aman. Yang WAJIB di atas `/:id` hanyalah rute statis satu segmen seperti `/template` — tidak ada di sini. Tetap, penulisan rute dipisah kelompok dengan komentar agar urutannya jelas.

- **Controller** memakai `asyncHandler` + `recordAudit` (entity `"CashAdvanceItem"` untuk item, `"CashAdvance"` untuk metadata).

- **`getCashAdvance` (service) menyertakan `items`** — relasi `items` di-`include` dengan `orderBy: { order: "asc" }`, dan `serialize` menambahkan `items: [...]` dengan angka sebagai string.

- **Test rute (modify `backend/tests/cashAdvance.routes.test.ts`)**: tambahkan test yang memanggil controller handler dengan `req`/`res` palsu dan memastikan:
  - `POST /:id/items` meneruskan `total` yang dihitung server (payload klien `total` diabaikan) — `mocks.cashAdvanceItemCreate` harus dipanggil dengan `total` yang benar.
  - `PUT /:id/document` mengembalikan metadata yang tersimpan.
  - `GET /:id/pdf` (Task 5) mengembalikan PDF.

- [ ] **Step 1: Tulis test yang gagal — controller meneruskan ke service**
- [ ] **Step 2: Jalankan test — harus gagal**
- [ ] **Step 3: Implementasikan handler controller + rute + `items` pada `getCashAdvance`**
- [ ] **Step 4: Jalankan test — harus hijau** (`cd backend && npx vitest run tests/cashAdvance.routes.test.ts tests/cashAdvanceItem.service.test.ts`)
- [ ] **Step 5: Typecheck** (`cd backend && npm run typecheck`)
- [ ] **Step 6: Commit** (`feat(cash-advance): tambah endpoint rincian item dan metadata dokumen`)

---

### Task 5: Generator PDF "DEKLARASI CASH ADVANCE"

**Files:**
- Create: `backend/src/services/cashAdvancePdf.service.ts`
- Test: `backend/tests/cashAdvance.pdf.test.ts`

**Interfaces:**
- Consumes: `pdfkit` (terpasang, diimpor **dinamis**), `prisma`, `reconciliation` + `itemTotal` dari `@/services/cashAdvance/calc`, `money`/`toDecimal`.
- Produces:
  - `export async function renderCashAdvancePdf(cashAdvanceId: string): Promise<Buffer>` — membaca ulang DBM + item dari database, lalu mengembalikan buffer PDF.
  - `export const CASH_ADVANCE_PDF_MARGIN = 28` — margin A4 landscape 28 pt.

**Bentuk dokumen (meniru PDF acuan, spec §3):**

- A4 **landscape**, margin 28 pt.
- Header: judul `DEKLARASI CASH ADVANCE` di tengah; di kanan atas `RM Number`, `RM Date`, `Invoice Due Date`; `Page x of y` di bawah header (jumlah halaman ditulis akhir — pakai `bufferPages: true`).
- Baris identitas: nama proyek (`rab.title`), catatan DBM, nomor PDF (`documentNumber`) dan nomor internal (`number`).
- **Tabel item** dengan kolom (urutan & lebar pt mengikuti spec §3.3):
  `NO` 23.6 | `u` 120 | `DESKRIPSI` 135.9 | `POST` 95.9 | `CATEGORY` 54.1 | `QTY` 36.8 | `SATUAN` 70.5 | `NILAI` 94.1 | `AKOMODASI` 105.9 | `OTHER` 85 | `TOTAL` 78.6 | `Status` 56.8 | `Evidence` 115.5 | `KETERANGAN` 66.8.
  - Kolom `Status` memuat **alokasi** (`By Site`/`By Office`) — kolom `AKOMODASI` memuat kolom `accommodation` terpisah (spec D4).
  - **Header tabel mengulang di setiap halaman** (gambar ulang header saat `y` melewati batas bawah).
  - Baris yang tak muat satu halaman dipindah ke halaman berikutnya (baris tak boleh terpotong).
- **Blok budget** 2 baris: `SITE` dan `OFFICE` — kolom `DELIVERY`, nomor SBM (kosong di Fase 1), `NILAI`, `TAMBAHAN CA`, `TOTAL MATERIAL`, `APPROVED`, `KETERANGAN`. Fase 1: SITE memakai `amount` DBM sebagai budget, OFFICE 0 (spec §5).
- **Blok RECAP**: `Budget SBM`, `Digunakan sesuai DBM`, `Remaining`, `UANG di SITE`, `SISA UANG di OFFICE`, `SALDO LAPANGAN` — semua **dihitung** saat render dari `reconciliation` (spec D6).
- **Blok tanda tangan**: tiga kolom (pemohon & penerima dana / disetujui / disetujui) dengan kota + tanggal di atas nama dan garis bawah.
- **`LAMPIRAN NOTA`**: halaman terakhir berisi nomor `Evidence` unik (tanpa berkas nota).

- [ ] **Step 1: Tulis test yang gagal — isi PDF**

  Buat `backend/tests/cashAdvance.pdf.test.ts`. Prisma di-mock `vi.hoisted()` dengan `cashAdvance.findUnique` (mengembalikan DBM + `items`) dan `cashAdvanceItem` tak perlu karena item sudah comes nested.

  Cara memeriksa isi PDF: PDFKit menulis teks dalam aliran Bytes; easiest adalah me-render ke string lewat `doc.on("data")` — tapi service mengembalikan Buffer. Cara yang andal: ekstrak teks dari PDF dengan `pdf-parse`? Tidak terpasang. Alternatif tanpa dependensi baru: **service juga mengekspor fungsi penyusun baris** yang mengembalikan array of string — lalu test memeriksa array itu, sementara test terpisah memastikan PDF yang dihasilkan valid (header `%PDF-` dan ukuran > 1 KB, jumlah halaman lewat `doc.bufferedPageRange()`).

  Ruling: PDF diuji pada dua lapis —
  1. **Fungsi susun baris** (murni, tanpa I/O) `buildCashAdvancePdfModel(dbm, items)` → mengembalikan model dokumen (baris item, kolom, ringkasan rekonsiliasi). Test memeriksa: kolom `Status` berisi `By Site`, kolom `AKOMODASI` memuat `accommodation`, `TOTAL` = qty × harga, ringkasan `Remaining` = budget − dipakai, `LAMPIRAN NOTA` berisi nomor evidence unik.
  2. **PDF sungguhan** — test memanggil `renderCashAdvancePdf` dengan mock Prisma dan memeriksa buffer: diawali `%PDF-`, panjang > 1000 byte, dan jumlah halaman ≥ 1.

  `buildCashAdvancePdfModel` adalah helper murni di berkas yang sama dengan `cashAdvancePdf.service.ts` agar tidak menambah berkas baru.

- [ ] **Step 2: Jalankan test — harus gagal**
- [ ] **Step 3: Implementasikan `buildCashAdvancePdfModel` lalu `renderCashAdvancePdf`**
  - Tabel digambar manual dengan primitive pdfkit (`rect`, `text`, `moveTo/lineTo/stroke`) — **tanpa dependensi baru** (lihat ruling di bawah).
  - Lebar kolom mengikuti spec §3.3; tinggi baris dihitung dari tinggi teks terbungkus.
  - `bufferPages: true`, lalu di akhir `switchToPage` menulis `Page x of y` untuk tiap halaman.
- [ ] **Step 4: Jalankan test — harus hijau**
- [ ] **Step 5: Typecheck**
- [ ] **Step 6: Commit** (`feat(cash-advance): tambah generator PDF deklarasi cash advance`)

---

### Task 6: Panel Admin — Rincian Item, Metadata, Unduh PDF

**Files:**
- Modify: `frontend-next/src/lib/cashAdvance.ts` (tipe `CashAdvanceItem` + field metadata)
- Modify: `frontend-next/src/lib/cashAdvanceApi.ts` (bila perlu)
- Modify: `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` (aksi item & metadata)
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceItemEditor.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceForm.tsx` (field metadata + editor item)
- Modify: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` (tombol unduh PDF)
- Create: `frontend-next/src/app/api/admin/cash-advances/[id]/pdf/route.ts` (proxy PDF ke backend)

**Interfaces:**
- `frontend-next/src/lib/cashAdvance.ts`:
  - `export interface CashAdvanceItem { id, order, itemDate, description, post, category, quantity, unit, unitPrice, total, allocation, accommodation, otherAmount, itemStatus, evidence, note }` — semua angka uang/bilangan sebagai **string**.
  - `CashAdvance` menambah field metadata: `documentNumber`, `rmDate`, `invoiceDueDate`, `signerName`, `signerTitle`, `approverName`, `approverTitle`, `directorName`, `directorTitle`, `signPlace`, `signatureDate`, dan `items: CashAdvanceItem[]`.
- `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts`:
  - `createCashAdvanceItemAction(cashAdvanceId, payload)`, `updateCashAdvanceItemAction(cashAdvanceId, itemId, payload)`, `deleteCashAdvanceItemAction(cashAdvanceId, itemId)`, `updateCashAdvanceDocumentAction(cashAdvanceId, payload)`.
- `frontend-next/src/app/api/admin/cash-advances/[id]/pdf/route.ts`:
  - Route handler Next yang membaca cookie `admin_access`, memanggil `GET {API_URL}/cash-advances/{id}/pdf` dengan header `Authorization: Bearer`, lalu meneruskan body PDF apa adanya (`Content-Type: application/pdf`).

  Alasan route handler: PDF tak bisa diunduh lewat `<a href>` ke backend karena token disimpan di cookie httpOnly milik Next, bukan milik backend. Route handler meneruskan cookie itu secara eksplisit.

- [ ] **Step 1: Tulis test yang gagal — aksi server item** (frontend-next `vitest`; pola test service DBM yang sudah ada — baca `CashAdvanceBoard.test.tsx` untuk pola mocks `adminFetch`)
- [ ] **Step 2: Jalankan test — harus gagal** (`cd frontend-next && ../node_modules/.bin/vitest run <path>`)
- [ ] **Step 3: Implementasikan tipe + API + actions + route handler PDF**
- [ ] **Step 4: Implementasikan `CashAdvanceItemEditor.tsx` dan integrasi ke `CashAdvanceForm.tsx`**
- [ ] **Step 5: Tombol unduh PDF di `CashAdvanceBoard.tsx`**
- [ ] **Step 6: Lint + typecheck**
  ```bash
  cd frontend-next && npm run lint && npx tsc --noEmit
  ```
- [ ] **Step 7: Build Next.js** (`cd frontend-next && npx next build` — `BUILD_ID` harus berubah; build tak boleh paralel)
- [ ] **Step 8: Commit** (`feat(cash-advance): tambah editor rincian item, metadata dokumen, dan unduh PDF`)

---

## Catatan Eksekusi (untuk executor)

- Plan ini menyelesaikan **Fase 1** sesuai spec §5. Fase 2 (tabel budget sebagai entri, lampiran berkas nota, tanda tangan digital, import Excel, hubungan DBM dengan termin) TIDAK dikerjakan di sini.
- Plan `2026-12-06-penyesuaian-dbm.md` adalah dokumen **terpisah** dan belum dieksekusi; jangan mencampur keduanya dalam satu commit.
- Pemeriksaan visual PDF (spec §9) dilakukan setelah Task 5: generate PDF lewat HTTP nyata, render ke gambar, periksa tabel/signaturanya.
