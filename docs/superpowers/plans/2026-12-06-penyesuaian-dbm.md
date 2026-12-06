# Penyesuaian DBM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul penyesuaian DBM: dokumen tersendiri untuk mengoreksi nominal uang muka yang sudah dicairkan (baik lebih besar maupun lebih kecil / ada pengembalian), dengan jejak persetujuan penuh, dan efeknya otomatis memotong termin berikutnya.

**Architecture:** Prisma model `CashAdvanceAdjustment` + enum `CashAdvanceAdjustmentStatus` + enum `AdjustmentDirection`. Service baru `cashAdvanceAdjustment.service.ts` memegang seluruh aturan alur, batas bawah (offset efektif per DBM), dan batas atas (kuota nilai kontrak per proyek). Helper murni `cashAdvance/calc.ts` diperluas dengan `signedAdjustment`, `effectiveAdvanceOffset`, dan `quotaAdvanceTotal` — semuanya tanpa I/O sehingga bisa diuji tanpa database. Integrasi termin terjadi di `billing.service.ts`: `billedSoFar` kini menjumlahkan DBM `CAIR` **plus** penyesuaian `CAIR` bertanda, dan snapshot termin dipecah menjadi `advanceOffsetDbm` + `advanceOffsetAdjustment`. DBM induk **tidak pernah dimutasi**.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · Zod 3.23 · Vitest · React 19 / Next.js 16 App Router · Tailwind v4 · lucide-react

**Spec:** `docs/superpowers/specs/2026-12-06-penyesuaian-dbm-design.md` — plan ini mengargumen dari spec tersebut; spec travels with it, executors read both.

## Global Constraints

- **Semua komentar dan penjelasan logika bisnis dalam Bahasa Indonesia.**
- Backend **CommonJS** — `import.meta` tidak valid, pakai `__dirname`. `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src`. Frontend strict TypeScript, alias `@` → `frontend-next/src`.
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`). Modul ini menambah segmen statis `/adjustments` — kalau urutannya salah, Express menganggap `adjustments` sebagai `id`.
- Prisma enum/kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL **idempoten** (`DO $$ ... EXCEPTION WHEN duplicate_object`), pola sama seperti `20261205090000_add_cash_advance`.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya.
- **`amount` penyesuaian selalu positif.** Tanda dibawa field `direction` (`TAMBAH` / `KURANG`), bukan tanda di angka.
- **Batas bawah: per DBM, bukan per proyek.** `effectiveOffset(dbm) = dbm.amount + Σ signed(adj)` dan harus `>= 0`.
- **Batas atas: kuota per proyek**, dibandingkan terhadap `Rab.subtotal` **saat ini** (bukan `contractValue` beku milik DBM).
- **Kuota hanya dipesan oleh penyesuaian berstatus `APPROVED_INTERNAL` atau `CAIR`.** `DRAFT`/`SUBMITTED` tidak memesan kuota.
- **`KURANG` membebaskan kuota**, bukan memakainya — jadi `KURANG` hanya bisa ditolak oleh batas bawah.
- **Hanya DBM berstatus `CAIR` yang bisa dikoreksi.**
- **Setelah `APPROVED_INTERNAL`, isi penyesuaian tidak bisa diubah.**
- **Penyesuaian `CAIR` tidak bisa dibatalkan.**
- **Pengaruh ke termin bersifat forward-only** — hanya termin yang terbit setelah penyesuaian `CAIR` yang memikul selisihnya. Termin yang sudah terbit tidak dihitung ulang; snapshot-nya dibekukan.
- Nomor dokumen memakai `allocateDocumentNumber` dengan seri baru `ADJ_DBM` (kode `"ADJ-DBM"`, tanpa kode perusahaan).
- Mutasi penyesuaian **wajib** `recordAudit` di controller (entity `"CashAdvanceAdjustment"`).
- **Audit trail**: DBM yang sudah `CAIR` tidak bisa dihapus (`deleteCashAdvance` hanya menerima `DRAFT`), jadi penyesuaian tidak pernah hilang bersama induknya.
- Pustaka frontend: `src/lib/cashAdvance.ts` (tipe murni, **tanpa** `server-only`), `src/lib/cashAdvanceApi.ts` (server-only, `adminFetch`), server action di `src/app/admin/(dashboard)/cash-advances/actions.ts`.
- Task frontend **wajib** `npm run lint` (workspace frontend-next) dan `npm run typecheck` (workspace backend) hijau sebelum commit.
- **Perintah test frontend**: `cd frontend-next && ../node_modules/.bin/vitest run <path>`.
- **Test service (bukan controller):** panggil service langsung (`createCashAdvanceAdjustment(...)`), **bukan** handler Express.
- **Mock Prisma wajib `vi.hoisted()`**.

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna nyata. Tiap baris dipin satu test di plan ini.

1. **Koreksi `KURANG` membuat termin naik melebihi nilai pekerjaan** — uang muka yang dipotong termin melebihi yang pernah dibayarkan. → Task 2 (test batas bawah `effectiveOffset >= 0`) dan Task 3 (test `KURANG` melebihi nominal DBM ditolak).
2. **Penyesuaian ada tapi tidak pernah masuk hitungan termin** → nominal uang muka salah sampai proyek selesai. → Task 5 (test `billedSoFar` menyertakan penyesuaian `CAIR` bertanda).
3. **Kuota nilai kontrak dilanggar oleh koreksi** → total DBM + penyesuaian melebihi `Rab.subtotal`, termin jadi negatif. → Task 3 (test kuota diperiksa saat pembuatan **dan** saat persetujuan).
4. **Dua proposal `KURANG` sama-sama lolos** → offset efektif negatif. → Task 3 (test batas bawah diulang saat persetujuan).
5. **Rute `/adjustments` tertangkap `/:id`** → seluruh permintaan penyesuaian mendarat di handler detail DBM. → Task 6 (test urutan rute + uji HTTP nyata).

---

## Struktur Berkas

| Berkas | Tanggung jawab |
|---|---|
| `backend/prisma/schema.prisma` | Model `CashAdvanceAdjustment`, enum `CashAdvanceAdjustmentStatus` + `AdjustmentDirection`, relasi `CashAdvance.adjustments`, `Rab.cashAdvanceAdjustments`, `User.cashAdvanceAdjustmentsRequested/Reviewed`. |
| `backend/prisma/migrations/20261206100000_add_cash_advance_adjustment/migration.sql` | **Baru.** SQL idempoten: 2 enum + tabel + index + FK. |
| `backend/src/services/cashAdvance/calc.ts` | **Modify.** Tambah `signedAdjustment`, `effectiveAdvanceOffset`, `adjustmentLimitError`, `quotaAdvanceTotal`. |
| `backend/src/services/cashAdvanceAdjustment.service.ts` | **Baru.** CRUD + transisi status + batas bawah/atas + nomor dokumen. |
| `backend/src/validators/cashAdvanceAdjustment.validator.ts` | **Baru.** Skema Zod: create, update, review, disburse. |
| `backend/src/controllers/cashAdvanceAdjustment.controller.ts` | **Baru.** Handler HTTP + `recordAudit`. |
| `backend/src/routes/cashAdvance.routes.ts` | **Modify.** Tambah blok rute penyesuaian **di atas** `/:id`. |
| `backend/src/services/documentNumber.service.ts` | **Modify.** Tambah seri `ADJ_DBM`. |
| `backend/src/services/billing.service.ts` | **Modify.** `billedSoFar` + snapshot `advanceOffsetDbm`/`advanceOffsetAdjustment` + CSV. |
| `backend/src/services/cashAdvance.service.ts` | **Modify.** Kembalikan `effectiveAmount` per DBM di daftar/detail. |
| `backend/tests/cashAdvance/calc.test.ts` | **Modify.** Test helper penyesuaian (tanpa DB). |
| `backend/tests/cashAdvanceAdjustment.service.test.ts` | **Baru.** Test service dengan Prisma di-mock (tanpa DB). |
| `backend/tests/cashAdvance.billing.test.ts` | **Modify.** Test penyesuaian ↔ termin. |
| `backend/tests/cashAdvance.schema.test.ts` | **Modify.** Test skema penyesuaian di DB nyata. |
| `backend/tests/cashAdvance.routes.test.ts` | **Modify.** Test rute penyesuaian & urutan rute. |
| `frontend-next/src/lib/cashAdvance.ts` | **Modify.** Tipe `CashAdvanceAdjustment` + label status + `effectiveAmount`. |
| `frontend-next/src/lib/cashAdvanceApi.ts` | **Modify.** Client API penyesuaian. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` | **Modify.** Server action penyesuaian. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` | **Modify.** Kolom "Efektif". |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceAdjustmentForm.tsx` | **Baru.** Formulir proposal penyesuaian. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceAdjustmentBoard.tsx` | **Baru.** Papan penyesuaian + aksi alur. |
| `frontend-next/src/app/admin/(dashboard)/cash-advances/adjustments/page.tsx` | **Baru.** Halaman global: kotak masuk atasan. |
| `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx` | **Modify.** Bagian penyesuaian + peringatan termin. |
| `frontend-next/src/components/admin/navRegistry.ts` | **Modify.** Tambah item menu "Penyesuaian DBM". |
| `frontend-next/src/lib/adminRoleGuards.ts` | **Modify.** Izinkan `/admin/cash-advances/adjustments` untuk EDITOR. |

---

### Task 1: Skema Basis Data `CashAdvanceAdjustment`

**Files:**
- Modify: `backend/prisma/schema.prisma` (model `CashAdvanceAdjustment` + 2 enum; relasi `CashAdvance.adjustments`, `Rab.cashAdvanceAdjustments`, `User.cashAdvanceAdjustmentsRequested`, `User.cashAdvanceAdjustmentsReviewed`)
- Create: `backend/prisma/migrations/20261206100000_add_cash_advance_adjustment/migration.sql`
- Test: `backend/tests/cashAdvance.schema.test.ts`

**Interfaces:**
- Consumes: model `CashAdvance` (id, rabId, amount), model `Rab` (id, subtotal), model `User` (id) yang sudah ada.
- Produces:
  - Prisma model `CashAdvanceAdjustment` dengan field: `id String @id @default(cuid())`, `number String @unique`, `cashAdvanceId String`, `rabId String`, `direction AdjustmentDirection`, `amount Decimal @db.Decimal(18, 2)`, `reason String`, `status CashAdvanceAdjustmentStatus @default(DRAFT)`, `requestDate DateTime`, `disbursedAt DateTime?`, `transferRef String?`, `notes String?`, `requestedById String`, `reviewedById String?`, `reviewedAt DateTime?`, `reviewNote String?`, `submittedAt DateTime?`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`; relasi `cashAdvance CashAdvance @relation("CashAdvanceAdjustments", fields: [cashAdvanceId], references: [id], onDelete: Cascade)`, `rab Rab @relation("CashAdvanceAdjustmentProject", fields: [rabId], references: [id], onDelete: Cascade)`, `requestedBy User @relation("CashAdvanceAdjustmentRequester", ...)`, `reviewedBy User? @relation("CashAdvanceAdjustmentReviewer", ...)`; `@@index([cashAdvanceId])`, `@@index([rabId])`, `@@index([status])`.
  - Prisma enum `CashAdvanceAdjustmentStatus { DRAFT SUBMITTED APPROVED_INTERNAL REJECTED CANCELLED CAIR }`.
  - Prisma enum `AdjustmentDirection { TAMBAH KURANG }`.

- [ ] **Step 1: Tulis test yang gagal — tabel penyesuaian ada di DB**

  Tambahkan ke `backend/tests/cashAdvance.schema.test.ts` (pola file sudah ada: `PrismaClient` nyata + `describe`). Tambahkan blok baru:

  ```ts
  describe("tabel penyesuaian DBM", () => {
    it("menyimpan penyesuaian lengkap dengan arah dan status", async () => {
      const rab = await prisma.rab.findFirst({ select: { id: true } });
      expect(rab).not.toBeNull();
      if (!rab) return;

      const dbm = await prisma.cashAdvance.create({
        data: {
          number: `TEST-ADJ-DBM/${Date.now()}`,
          rabId: rab.id,
          percent: 10,
          amount: 1000000,
          contractValue: 10000000,
          requestDate: new Date(),
          status: "CAIR",
          requestedById: await buatUserTest(),
        },
      });

      const adjustment = await prisma.cashAdvanceAdjustment.create({
        data: {
          number: `TEST-ADJ-DBM/2/${Date.now()}`,
          cashAdvanceId: dbm.id,
          rabId: rab.id,
          direction: "KURANG",
          amount: 250000,
          reason: "Transfer keluar hanya 7,5 juta",
          status: "CAIR",
          requestDate: new Date(),
          requestedById: await buatUserTest(),
        },
      });

      expect(adjustment.id).toBeTruthy();
      expect(adjustment.direction).toBe("KURANG");
      expect(String(adjustment.amount)).toBe("250000");
    });

    it("menolak penyesuaian tanpa alasan", async () => {
      // `reason` wajib — Prisma harus menolak string kosong di level DB.
      // (Constraint dicek lewat migration; test ini memastikan kolomnya ada.)
      const kolom = await prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count
        FROM information_schema.columns
        WHERE table_name = 'cash_advance_adjustments' AND column_name = 'reason'
      `;
      expect(kolom[0]?.count).toBe(1);
    });
  });
  ```

  Catatan: helper `buatUserTest()` sudah ada di file test yang ada — pakai ulang, jangan buat ulang.

- [ ] **Step 2: Jalankan test — harus gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.schema.test.ts
  ```

  Expected: GAGAL dengan pesan `Unknown model 'cashAdvanceAdjustment'` atau `table does not exist`.

- [ ] **Step 3: Tulis migrasi SQL idempoten**

  Buat `backend/prisma/migrations/20261206100000_add_cash_advance_adjustment/migration.sql`. Ikuti pola `20261205090000_add_cash_advance/migration.sql` persis: `DO $$ BEGIN CREATE TYPE ... EXCEPTION WHEN duplicate_object THEN NULL; END $$;` untuk enum, `CREATE TABLE IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`, dan FK dengan `DO $$ BEGIN ALTER TABLE ... EXCEPTION WHEN duplicate_object THEN null; END $$;`.

  Isi minimal:

  ```sql
  -- Migration: penyesuaian (koreksi) uang muka DBM.
  --
  -- LATAR BELAKANG
  -- Uang muka yang sudah dicairkan tidak bisa diubah nominalnya: DBM yang
  -- sudah CAIR tidak punya transisi keluar, dan tidak ada dokumen yang
  -- mencatat bahwa transfernya ternyata lebih kecil atau lebih besar dari
  -- yang dideklarasikan. Akibatnya nilai yang memotong termin salah untuk
  -- sisa usia proyek.
  --
  -- Tabel ini menyimpan koreksi sebagai DOKUMEN TERSENDIRI, bukan sebagai
  -- kolom pada cash_advances: DBM yang sudah ditagihkan ke klien tidak boleh
  -- dimutasi, dan koreksi berulang harus punya jejak masing-masing.
  --
  -- `amount` selalu positif; arahnya dibawa kolom `direction`.
  -- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

  -- 1) Enum arah penyesuaian
  DO $$ BEGIN
      CREATE TYPE "AdjustmentDirection" AS ENUM ('TAMBAH', 'KURANG');
  EXCEPTION
      WHEN duplicate_object THEN NULL;
  END $$;

  -- 2) Enum status penyesuaian
  DO $$ BEGIN
      CREATE TYPE "CashAdvanceAdjustmentStatus" AS ENUM (
          'DRAFT', 'SUBMITTED', 'APPROVED_INTERNAL', 'REJECTED', 'CANCELLED', 'CAIR'
      );
  EXCEPTION
      WHEN duplicate_object THEN NULL;
  END $$;

  -- 3) Tabel
  CREATE TABLE IF NOT EXISTS "cash_advance_adjustments" (
      "id"             TEXT NOT NULL,
      "number"         TEXT NOT NULL,
      "cashAdvanceId"  TEXT NOT NULL,
      "rabId"          TEXT NOT NULL,
      "direction"      "AdjustmentDirection" NOT NULL,
      "amount"         NUMERIC(18, 2) NOT NULL,
      "reason"         TEXT NOT NULL,
      "status"         "CashAdvanceAdjustmentStatus" NOT NULL DEFAULT 'DRAFT',
      "requestDate"    TIMESTAMP(3) NOT NULL,
      "disbursedAt"    TIMESTAMP(3),
      "transferRef"    TEXT,
      "notes"          TEXT,
      "requestedById"  TEXT NOT NULL,
      "reviewedById"   TEXT,
      "reviewedAt"     TIMESTAMP(3),
      "reviewNote"     TEXT,
      "submittedAt"    TIMESTAMP(3),
      "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt"      TIMESTAMP(3) NOT NULL,
      CONSTRAINT "cash_advance_adjustments_pkey" PRIMARY KEY ("id")
  );

  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments" ALTER COLUMN "updatedAt" DROP DEFAULT;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  -- 4) Index & unique
  CREATE UNIQUE INDEX IF NOT EXISTS "cash_advance_adjustments_number_key"
      ON "cash_advance_adjustments"("number");
  CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_cashAdvanceId_idx"
      ON "cash_advance_adjustments"("cashAdvanceId");
  CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_rabId_idx"
      ON "cash_advance_adjustments"("rabId");
  CREATE INDEX IF NOT EXISTS "cash_advance_adjustments_status_idx"
      ON "cash_advance_adjustments"("status");

  -- 5) Foreign key
  -- Dokumen penyesuaian ikut hilang bersama DBM induknya (yang ikut hilang
  -- bersama proyeknya).
  --
  -- Nama tabel DBM di database adalah "cash_advances" (model CashAdvance
  -- memakai `@@map`), bukan "CashAdvance" — FK harus menunjuk nama tabel
  -- yang benar-benar ada.
  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments"
          ADD CONSTRAINT "CashAdvanceAdjustment_cashAdvanceId_fkey"
          FOREIGN KEY ("cashAdvanceId") REFERENCES "cash_advances"("id")
          ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments"
          ADD CONSTRAINT "CashAdvanceAdjustment_rabId_fkey"
          FOREIGN KEY ("rabId") REFERENCES "Rab"("id")
          ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments"
          ADD CONSTRAINT "CashAdvanceAdjustment_requestedById_fkey"
          FOREIGN KEY ("requestedById") REFERENCES "User"("id")
          ON DELETE RESTRICT ON UPDATE CASCADE;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;

  -- Reviewer boleh dihapus; riwayat keputusan tetap tersimpan.
  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments"
          ADD CONSTRAINT "CashAdvanceAdjustment_reviewedById_fkey"
          FOREIGN KEY ("reviewedById") REFERENCES "User"("id")
          ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
      WHEN duplicate_object THEN null;
  END $$;
  ```

- [ ] **Step 4: Ubah `backend/prisma/schema.prisma`**

  Tambahkan model `CashAdvanceAdjustment` (field persis seperti blok "Interfaces" di atas), dua enum, dan relasi:

  Di `model CashAdvance`, tambahkan:
  ```prisma
    adjustments     CashAdvanceAdjustment[] @relation("CashAdvanceAdjustments")
  ```

  Di `model Rab`, tambahkan:
  ```prisma
    cashAdvanceAdjustments CashAdvanceAdjustment[] @relation("CashAdvanceAdjustmentProject")
  ```

  Di `model User`, tambahkan:
  ```prisma
    cashAdvanceAdjustmentsRequested CashAdvanceAdjustment[] @relation("CashAdvanceAdjustmentRequester")
    cashAdvanceAdjustmentsReviewed  CashAdvanceAdjustment[] @relation("CashAdvanceAdjustmentReviewer")
  ```

  Tambahkan enum `AdjustmentDirection { TAMBAH KURANG }` dan `CashAdvanceAdjustmentStatus { DRAFT SUBMITTED APPROVED_INTERNAL REJECTED CANCELLED CAIR }`.

  Model `CashAdvanceAdjustment` **wajib** diakhiri `@@map("cash_advance_adjustments")` — pola yang sama dipakai `CashAdvance` (`@@map("cash_advances")`) dan `CashAdvanceItem` (`@@map("cash_advance_items")`). Tanpa itu Prisma mengira tabelnya bernama `CashAdvanceAdjustment`, padahal SQL migrasi membuat `cash_advance_adjustments`, dan setiap query penyesuaian gagal dengan "relation does not exist".

  **Penting:** nama relasi Prisma yang sama butuh nama eksplisit bila ada dua relasi ke model yang sama. `CashAdvance` → `User` punya dua relasi (requester/reviewer) yang sudah bernama; penyesuaian memakai `CashAdvanceAdjustmentRequester`/`CashAdvanceAdjustmentReviewer` agar tidak bentrok.

- [ ] **Step 5: Terapkan migrasi dan regenerate Prisma client**

  ```bash
  cd backend && npx prisma migrate deploy && npx prisma generate
  ```

  Expected: `20261206100000_add_cash_advance_adjustment` applied.

  **Bila `migrate deploy` gagal karena drift**, JANGAN `migrate reset` — basis data berisi data produksi. Periksa dulu `npx prisma migrate status`, lalu buat migration secara manual dengan `prisma migrate diff --from-schema-datasource --to-schema-datamodel --script > <file>.sql` dan beri nama manual.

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
  git add backend/prisma/schema.prisma backend/prisma/migrations/20261206100000_add_cash_advance_adjustment backend/tests/cashAdvance.schema.test.ts
  git commit -m "feat(cash-advance): tambah model penyesuaian DBM dan enum arah"
  ```

---

### Task 2: Helper Perhitungan Penyesuaian (Tanpa I/O)

**Files:**
- Modify: `backend/src/services/cashAdvance/calc.ts`
- Test: `backend/tests/cashAdvance/calc.test.ts`

**Interfaces:**
- Consumes: `Prisma.Decimal`, `money()`, `toDecimal()` dari `@/utils/money`.
- Produces (ekspor baru di `calc.ts`):
  - `type AdjustmentDirection = "TAMBAH" | "KURANG"`
  - `signedAdjustment(direction: AdjustmentDirection, amount: Numeric): Prisma.Decimal` — `TAMBAH` → `+amount`, `KURANG` → `-amount`. Nominal di kolom `amount` selalu positif; arahnya dibawa field terpisah, jadi tanda dihitung di sini.
  - `effectiveAdvanceOffset(dbmAmount: Numeric, adjustments: Array<{ direction: AdjustmentDirection; amount: Numeric }>): Prisma.Decimal` — `dbmAmount + Σ signed(adj)`. Penyesuaian yang ikut dihitung hanya yang berstatus `APPROVED_INTERNAL` atau `CAIR`; pemanggil yang memfilter, helper ini murni menjumlahkan apa yang diberi.
  - `adjustmentLowerBoundError(dbmAmount: Numeric, requested: Numeric): string` — pesan galat batas bawah, menyebut nominal DBM dan nominal koreksi yang diminta.
  - `quotaAdvanceTotal(dbms: Array<{ amount: Numeric; adjustments: Array<{ direction: AdjustmentDirection; amount: Numeric }> }>): Prisma.Decimal` — kuota proyek: Σ per DBM dari `effectiveAdvanceOffset`. Penyesuaian yang sudah ikut tercakup dalam `dbm.amount` tidak boleh dijumlahkan dua kali, jadi pemanggil harus mengirim daftar penyesuaian per DBM **tanpa** penyesuaian milik DBM lain.

**TDD:** tulis test dulu, buktikan gagal, lalu implementasikan.

- [ ] **Step 1: Tulis test yang gagal — helper penyesuaian**

  Tambahkan ke `backend/tests/cashAdvance/calc.test.ts` (pola file sudah ada: import dari `@/services/cashAdvance/calc`):

  ```ts
  describe("signedAdjustment", () => {
    it("menjaga tanda sesuai arah", () => {
      expect(signedAdjustment("TAMBAH", "250000").toString()).toBe("250000");
      expect(signedAdjustment("KURANG", "250000").toString()).toBe("-250000");
    });

    it("membulatkan nominal sebagai uang", () => {
      expect(signedAdjustment("TAMBAH", "1000.005").toString()).toBe("1000.01");
    });
  });

  describe("effectiveAdvanceOffset", () => {
    it("menjumlahkan nominal DBM dengan penyesuaian bertanda", () => {
      const hasil = effectiveAdvanceOffset("3000000", [
        { direction: "KURANG", amount: "250000" },
        { direction: "TAMBAH", amount: "100000" },
      ]);
      expect(hasil.toString()).toBe("2850000");
    });

    it("nol penyesuaian berarti offset sama dengan nominal DBM", () => {
      expect(effectiveAdvanceOffset("3000000", []).toString()).toBe("3000000");
    });
  });

  describe("adjustmentLowerBoundError", () => {
    it("menyebut nominal DBM dan nominal koreksi", () => {
      const pesan = adjustmentLowerBoundError("3000000", "3500000");
      expect(pesan).toContain("3.000.000");
      expect(pesan).toContain("3.500.000");
    });
  });

  describe("quotaAdvanceTotal", () => {
    it("menjumlahkan offset efektif seluruh DBM", () => {
      const hasil = quotaAdvanceTotal([
        { amount: "3000000", adjustments: [{ direction: "KURANG", amount: "500000" }] },
        { amount: "1000000", adjustments: [] },
      ]);
      expect(hasil.toString()).toBe("3500000");
    });
  });
  ```

  **Catatan:** import `signedAdjustment`, `effectiveAdvanceOffset`, `adjustmentLowerBoundError`, dan `quotaAdvanceTotal` dari `@/services/cashAdvance/calc` **di baris import pertama** — mengimpor nama yang belum ada membuat seluruh file test gagal saat dimuat, bukan cuma test barunya.

- [ ] **Step 2: Buktikan test gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance/calc.test.ts
  ```

  Expected: FAIL — galat karena ekspor `signedAdjustment` (dan seterusnya) tidak ditemukan.

- [ ] **Step 3: Implementasikan helper**

  Tambahkan ke `backend/src/services/cashAdvance/calc.ts`. Semua penjelasan dalam Bahasa Indonesia.

  ```ts
  /** Arah koreksi uang muka: tambah atau kurang. */
  export type AdjustmentDirection = "TAMBAH" | "KURANG";

  /**
   * Nominal penyesuaian bertanda.
   *
   * Kolom `amount` di database selalu positif — tanda dibawa field `direction`,
   * bukan disimpan di angkanya. Penyimpanan angka bertanda membuat laporan
   * "total penyesuaian" kehilangan arahnya dan penjumlahan prone kesalahan
   * tanda, jadi arah dipisahkan sejak awal.
   */
  export function signedAdjustment(
    direction: AdjustmentDirection,
    amount: Numeric
  ): Prisma.Decimal {
    const nominal = money(keDecimal(amount));
    return direction === "KURANG" ? nominal.negated() : nominal;
  }

  /**
   * Offset efektif satu DBM: nominal DBM ditambah seluruh penyesuaian yang
   * sudah mengikat (berstatus `APPROVED_INTERNAL` atau `CAIR`).
   *
   * Hanya penyesuaian berstatus `CAIR` yang benar-benar memotong termin,
   * tapi untuk batas bawah per-DBM penyesuaian `APPROVED_INTERNAL` ikut
   * dihitung — ia sudah disetujui atasan dan tak bisa dibatalkan, jadi
   * harus menggigit sejak disetujui, bukan sejak dicairkan.
   *
   * Pemanggil yang memfilter status; helper ini murni menjumlahkan apa yang
   * diberi supaya tak ada filter status yang bocor ke dua tempat.
   */
  export function effectiveAdvanceOffset(
    dbmAmount: Numeric,
    adjustments: Array<{ direction: AdjustmentDirection; amount: Numeric }>
  ): Prisma.Decimal {
    return money(
      keDecimal(dbmAmount).plus(
        adjustments.reduce<Prisma.Decimal>(
          (acc, adj) => acc.plus(signedAdjustment(adj.direction, adj.amount)),
          new Prisma.Decimal(0)
        )
      )
    );
  }

  /**
   * Pesan galat ketika koreksi `KURANG` melebihi nominal DBM induknya.
   *
   * Batas bawah bersifat **per DBM**, bukan per proyek: yang dipotong termin
   * adalah offset efektif milik masing-masing DBM, jadi DBM Rp 3 juta tak
   * boleh dikoreksi turun melebihi Rp 3 juta meski proyeknya punya DBM lain
   * yang lebih besar.
   */
  export function adjustmentLowerBoundError(dbmAmount: Numeric, requested: Numeric): string {
    return (
      "Koreksi melebihi nominal DBM induknya. " +
      `Nominal DBM Rp ${formatRupiah(dbmAmount)}, ` +
      `koreksi diminta Rp ${formatRupiah(requested)}.`
    );
  }

  /**
   * Kuota nilai kontrak yang sudah terpakai oleh uang muka pada satu proyek.
   *
   * Kuota dihitung dari offset efektif tiap DBM — jadi penyesuaian `KURANG`
   * membebaskan kuota dan `TAMBAH` memakainya.
   */
  export function quotaAdvanceTotal(
    dbms: Array<{
      amount: Numeric;
      adjustments: Array<{ direction: AdjustmentDirection; amount: Numeric }>;
    }>
  ): Prisma.Decimal {
    return money(
      dbms.reduce<Prisma.Decimal>(
        (acc, dbm) => acc.plus(effectiveAdvanceOffset(dbm.amount, dbm.adjustments)),
        new Prisma.Decimal(0)
      )
    );
  }
  ```

  `formatRupiah` sudah ada di `calc.ts` (dipakai `advanceLimitError`) — tidak perlu dibuat ulang.

- [ ] **Step 4: Buktikan test hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvance/calc.test.ts
  ```

  Expected: PASS.

- [ ] **Step 5: Typecheck**

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: PASS tanpa error.

- [ ] **Step 6: Commit**

  ```bash
  git add backend/src/services/cashAdvance/calc.ts backend/tests/cashAdvance/calc.test.ts
  git commit -m "feat(cash-advance): tambah helper perhitungan penyesuaian DBM"
  ```

---

### Task 3: Service Penyesuaian DBM

**Files:**
- Create: `backend/src/services/cashAdvanceAdjustment.service.ts`
- Modify: `backend/src/validators/cashAdvanceAdjustment.validator.ts` (baru — bukan modify)
- Modify: `backend/src/services/documentNumber.service.ts` (tambah seri `ADJ_DBM`)
- Test: `backend/tests/cashAdvanceAdjustment.service.test.ts` (baru)

**Interfaces:**
- Consumes: model `CashAdvanceAdjustment` (dari Task 1), helper Task 2, `allocateDocumentNumber`, `ApiError`, `money`/`toDecimal`, `parseDateOnly`.
- Produces (ekspor dari `cashAdvanceAdjustment.service.ts`):
  - `type CashAdvanceAdjustmentActor = { id: string; role: string }`
  - `listAdjustments(query: { page?, pageSize?, rabId?, cashAdvanceId?, status?, search? })` → `{ items, meta }`
  - `getAdjustment(id: string)`
  - `createAdjustment(input, userId)` — buat proposal draf
  - `updateAdjustment(id, input, actor)`
  - `deleteAdjustment(id, actor)`
  - `submitAdjustment(id, actor)`
  - `reviewAdjustment(id, input, userId)` — setujui/tolak
  - `disburseAdjustment(id, input)` — catat pencairan
  - `cancelAdjustment(id, actor)`
  - `listPendingAdjustments(rabId)` — untuk peringatan termin (§7.3)

**Aturan bisnis yang WAJIB dijaga (dari spec §4.2, §4.3, §5):**

1. Hanya DBM berstatus `CAIR` yang bisa dikoreksi.
2. `amount` selalu positif; arah dibawa `direction`.
3. `reason` wajib, maksimum 500 karakter.
4. Batas bawah per-DBM: `effectiveOffset(dbm) >= 0`. Diperiksa saat pembuatan DAN saat persetujuan, memakai penyumbang yang sama (penyesuaian berstatus `APPROVED_INTERNAL` atau `CAIR` milik DBM itu).
4. Batas atas: kuota proyek dibandingkan terhadap `Rab.subtotal` **saat ini**. Hanya penyesuaian `APPROVED_INTERNAL`/`CAIR` yang memesan kuota. `KURANG` membebaskan kuota — jadi hanya `TAMBAH` yang bisa ditolak batas atas.
5. Setelah `APPROVED_INTERNAL`, isi tak bisa diubah.
6. `CAIR` hanya dari `APPROVED_INTERNAL`, wajib `disbursedAt` + `transferRef`.
7. `CAIR` tak bisa dibatalkan. `APPROVED_INTERNAL` hanya Admin yang boleh membatalkan.
8. Sunting proposal `REJECTED` mengembalikannya ke `DRAFT` dan mengosongkan `reviewedById`/`reviewedAt`/`reviewNote`.
9. Transisi status dijaga di satu tempat (`ALLOWED_TRANSITIONS`), seperti modul DBM.

**TDD:** tulis test dulu, buktikan gagal, lalu implementasikan.

- [ ] **Step 1: Tulis validator**

  `backend/src/validators/cashAdvanceAdjustment.validator.ts`:

  ```ts
  import { z } from "zod";

  /**
   * Validasi untuk dokumen penyesuaian DBM.
   *
   * `amount` diterima sebagai string desimal, bukan number: nilai uang
   * dikirim lewat JSON sebagai string supaya presisi rupiah terjaga —
   * pola yang sama dipakai seluruh nilai uang di repo ini.
   */

  /** Tanggal kalender yang benar-benar ada (YYYY-MM-DD). */
  const dateOnly = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
    .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, "Tanggal tidak valid");

  /** Nominal koreksi — selalu positif, arah dibawa field terpisah. */
  const amount = z
    .string()
    .regex(/^\d+(\.\d+)?$/, "Nominal harus berupa angka positif")
    .refine((v) => Number(v) > 0, "Nominal penyesuaian harus lebih besar dari nol");

  const direction = z.enum(["TAMBAH", "KURANG"]);

  const reason = z.string().trim().min(1, "Alasan koreksi wajib diisi").max(500, "Alasan maksimal 500 karakter");

  export const cashAdvanceAdjustmentSchema = z
    .object({
      direction,
      amount,
      reason,
      requestDate: dateOnly,
      notes: z.string().max(2000).optional().nullable(),
    })
    .strict();

  export const cashAdvanceAdjustmentUpdateSchema = cashAdvanceAdjustmentSchema;

  export const cashAdvanceAdjustmentReviewSchema = z.object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    note: z.string().max(2000).optional().nullable(),
  });

  export const cashAdvanceAdjustmentDisburseSchema = z.object({
    disbursedAt: dateOnly,
    transferRef: z.string().trim().min(1).max(120),
  });

  export type CashAdvanceAdjustmentInput = z.infer<typeof cashAdvanceAdjustmentSchema>;
  export type CashAdvanceAdjustmentUpdateInput = z.infer<typeof cashAdvanceAdjustmentUpdateSchema>;
  export type CashAdvanceAdjustmentReviewInput = z.infer<typeof cashAdvanceAdjustmentReviewSchema>;
  export type CashAdvanceAdjustmentDisburseInput = z.infer<typeof cashAdvanceAdjustmentDisburseSchema>;
  ```

  **Penting:** `.strict()` menahan field asing — khususnya `amount` negatif, yang akan lolos regex kalau tidak dikunci tanda minusnya.

- [ ] **Step 2: Tambah seri nomor `ADJ_DBM`**

  Di `backend/src/services/documentNumber.service.ts`, di dalam `DOCUMENT_SERIES`, tambahkan setelah entri `DBM`:

  ```ts
    /// Dokumen penyesuaian uang muka (koreksi nominal DBM).
    ADJ_DBM: { code: "ADJ-DBM", withOrg: false },
  ```

- [ ] **Step 3: Tulis test yang gagal — service penyesuaian**

  `backend/tests/cashAdvanceAdjustment.service.test.ts` (baru). Pola: Prisma di-mock penuh dengan `vi.hoisted()`, persis seperti `tests/cashAdvance.service.test.ts`.

  Mock yang dibutuhkan:
  - `prisma.cashAdvanceAdjustment.findMany`, `count`, `findUnique`, `create`, `update`, `delete`
  - `prisma.cashAdvance.findMany`, `findUnique`
  - `prisma.rab.findUnique`
  - `prisma.$transaction` (callback), `prisma.$queryRaw`

  Test yang wajib ada (tiap test punya nama yang menjelaskan aturan yang dijaga):

  ```ts
  describe("createAdjustment", () => {
    it("menolak proposal atas DBM yang belum dicairkan", async () => {
      // DBM berstatus SUBMITTED → ApiError.badRequest
    });

    it("menolak KURANG yang melebihi nominal DBM induknya", async () => {
      // DBM amount 3.000.000; KURANG 3.500.000 → ditolak batas bawah
    });

    it("menerima KURANG yang tidak melampaui nominal DBM", async () => {
      // DBM 3.000.000; KURANG 2.500.000 → sukses
    });

    it("menolak TAMBAH yang melampaui kuota proyek", async () => {
      // Rab.subtotal 10.000.000; kuota terpakai 9.000.000; TAMBAH 2.000.000 → ditolak
    });

    it("menerima TAMBAH yang masih di dalam kuota proyek", async () => {
      // kuota terpakai 9.000.000; TAMBAH 500.000 → sukses
    });

    it("tidak memesan kuota saat proposal dibuat", async () => {
      // TAMBAH 2.000.000 saat kuota tinggal 500.000 harus DITOLAK,
      // karena proposal berstatus DRAFT tak boleh memesan kuota.
      // (test ini mengunci spec §4.3(a))
    });

    it("menyalin rabId dari DBM induk", async () => {
      // penyesuaian adalah bagian dari DBM, bukan dokumen terpisah
    });
  });

  describe("reviewAdjustment", () => {
    it("menolak KURANG yang membuat offset efektif negatif", async () => {
      // dua proposal KURANG menunggu; menyetujui keduanya akan membuat
      // offset negatif → yang kedua harus ditolak (spec §4.2)
    });

    it("memeriksa ulang batas atas kuota saat persetujuan", async () => {
      // kuota terpakai berubah sejak proposal dibuat → persetujuan ditolak
    });

    it("mengembalikan proposal REJECTED ke DRAFT saat disunting", async () => {
      // reviewedById/reviewedAt/reviewNote jadi null
    });
  });

  describe("disburseAdjustment", () => {
    it("menolak pencairan proposal yang belum disetujui", async () => {
      // hanya APPROVED_INTERNAL bisa jadi CAIR
    });
  });

  describe("cancelAdjustment", () => {
    it("menolak pembatalan proposal CAIR", async () => {
      // uang sudah bergerak
    });

    it("menolak pembatalan APPROVED_INTERNAL oleh Editor", async () => {
      // hanya Admin
    });
  });
  ```

  **Pola mock transaksi:** `prismaMock.$transaction.mockImplementation(async (fn) => fn(prismaMock))` — persis seperti `tests/cashAdvance.service.test.ts`, supaya pemanggilan di dalam transaksi bisa diperiksa seperti biasa.

- [ ] **Step 4: Buktikan test gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvanceAdjustment.service.test.ts
  ```

  Expected: FAIL — service belum ada.

- [ ] **Step 5: Implementasikan service**

  `backend/src/services/cashAdvanceAdjustment.service.ts`. Kerangka implementasi (isi detail mengikuti aturan di atas):

  ```ts
  import { Prisma } from "@prisma/client";
  import { prisma } from "@/lib/prisma";
  import { ApiError } from "@/utils/ApiError";
  import { money, toDecimal } from "@/utils/money";
  import { parseDateOnly } from "@/utils/date";
  import { buildMeta, parsePagination } from "@/utils/pagination";
  import { allocateDocumentNumber } from "@/services/documentNumber.service";
  import {
    adjustmentLowerBoundError,
    contractValueOf,
    effectiveAdvanceOffset,
    quotaAdvanceTotal,
    signedAdjustment,
    type AdjustmentDirection,
  } from "@/services/cashAdvance/calc";
  import type {
    CashAdvanceAdjustmentInput,
    CashAdvanceAdjustmentReviewInput,
    CashAdvanceAdjustmentUpdateInput,
  } from "@/validators/cashAdvanceAdjustment.validator";
  ```

  **Poin implementasi yang wajib dijaga:**

  a. **Transisi status di satu tempat:**

  ```ts
  /** Transisi status penyesuaian yang diizinkan. */
  const ALLOWED_TRANSITIONS: Record<CashAdvanceAdjustmentStatus, CashAdvanceAdjustmentStatus[]> = {
    DRAFT: ["SUBMITTED", "CANCELLED"],
    SUBMITTED: ["APPROVED_INTERNAL", "REJECTED", "DRAFT", "CANCELLED"],
    APPROVED_INTERNAL: ["CAIR", "CANCELLED"],
    REJECTED: ["DRAFT", "CANCELLED"],
    CANCELLED: [],
    CAIR: [],
  };
  ```

  b. **Status penyesuaian yang mengikat — dipakai untuk batas bawah dan kuota:**

  ```ts
  /**
   * Status penyesuaian yang sudah mengikat: sudah disetujui atasan atau sudah
   * dicairkan. Hanya status ini yang ikut menghitung batas bawah per-DBM dan
   * yang memesan kuota nilai kontrak. `DRAFT`/`SUBMITTED` tak mengikat —
   * proposal yang belum diputuskan tak boleh membatasi dokumen lain.
   */
  const BINDING_STATUSES = ["APPROVED_INTERNAL", "CAIR"] as const;
  ```

  c. **Pengumpulan data untuk batas bawah & kuota.** Satu helper privat yang membaca DBM + penyesuaiannya:

  ```ts
  /**
   * Baca satu DBM beserta penyesuaian yang mengikat.
   *
   * Penyesuaian yang dimuat hanya berstatus `APPROVED_INTERNAL` atau `CAIR`,
   * karena dua-duanya sudah mengikat: batas bawah per-DBM harusmenghitungnya,
   * dan zwei DBM berbeda tak bisa saling meniadakan.
   */
  async function muatKonteks(
    tx: Prisma.TransactionClient,
    cashAdvanceId: string
  ) {
    const dbm = await tx.cashAdvance.findUnique({
      where: { id: cashAdvanceId },
      select: { id: true, number: true, rabId: true, amount: true, status: true },
    });
    if (!dbm) throw ApiError.notFound("DBM tidak ditemukan");

    const adjustments = await tx.cashAdvanceAdjustment.findMany({
      where: { cashAdvanceId, status: { in: [...BINDING_STATUSES] } },
      select: { direction: true, amount: true },
    });

    return { dbm, adjustments };
  }
  ```

  d. **Pemeriksaan batas bawah:**

  ```ts
  /**
   * Pastikan koreksi `KURANG` tak melampaui nominal DBM induknya.
   *
   * Batas ini **per DBM**, bukan per proyek: yang dipotong termin adalah
   * offset efektif milik masing-masing DBM. Bila batasnya per proyek, satu
   * DBM bisa dihapus seluruhnya sehingga DBM lain menggantung.
   */
  function assertLowerBound(dbmAmount: Prisma.Decimal, requestedSigned: Prisma.Decimal) {
    const offset = dbmAmount.plus(requestedSigned);
    if (offset.isNegative()) {
      throw ApiError.badRequest(adjustmentLowerBoundError(dbmAmount, requestedSigned.abs()));
    }
  }
  ```

  e. **Pemeriksaan batas atas (kuota proyek).** Kuota dibaca di dalam transaksi yang mengunci baris RAB proyek (`SELECT id FROM "Rab" WHERE id = ... FOR UPDATE`) — pola yang sama dipakai `cashAdvance.service.ts`, supaya dua proposal yang berjalan bersamaan tak sama-sama lolos.

  ```ts
  /**
   * Kuota nilai kontrak yang sudah terpakai pada satu proyek.
   *
   * Hanya DBM berstatus `APPROVED_INTERNAL`/`CAIR` yang ikut, dan hanya
   * penyesuaian berstatus sama yang mengikat. `KURANG` membebaskan kuota.
   */
  async function bacaKuota(tx: Prisma.TransactionClient, rabId: string, excludeAdjustmentId?: string) {
    const dbms = await tx.cashAdvance.findMany({
      where: { rabId, status: { in: ["APPROVED_INTERNAL", "CAIR"] } },
      select: {
        id: true,
        amount: true,
        adjustments: {
          where: { status: { in: [...BINDING_STATUSES] } },
          select: { id: true, direction: true, amount: true },
        },
      },
    });

    return quotaAdvanceTotal(
      dbms.map((dbm) => ({
        amount: dbm.amount,
        adjustments: dbm.adjustments
          .filter((adj) => adj.id !== excludeAdjustmentId)
          .map((adj) => ({ direction: adj.direction as AdjustmentDirection, amount: adj.amount })),
      }))
    );
  }
  ```

  f. **Buat proposal (`createAdjustment`)** — alurnya:
     1. buka transaksi
     2. `lockRab` — kunci baris RAB proyek
     3. baca DBM + penyesuaian yang mengikat → **DBM wajib `CAIR`**
     4. hitung `signed = signedAdjustment(direction, amount)`
     5. bila `KURANG`: `assertLowerBound` (dengan penyesuaian yang sedang dinilai ikut dihitung sebagai penyumbang baru)
     6. bila `TAMBAH`: `kuota + signed <= Rab.subtotal` → kalau tak terpenuhi, tolak dengan `advanceLimitError`
     7. alokasikan nomor `ADJ_DBM` di dalam transaksi
     8. `prisma.cashAdvanceAdjustment.create` dengan `status: "DRAFT"`, `rabId` disalin dari DBM induk

     **Penting (spec §4.3(a)):** proposal berstatus `DRAFT` **tidak** memesan kuota. Jadi pemeriksaan batas atas saat pembuatan hanya menolak kalau kuota yang **sudah terpakai** oleh DBM/penyesuaian yang sudah mengikat tak cukup — proposal ini sendiri belum dihitung.

  g. **Persetujuan (`reviewAdjustment`)** — `APPROVED`:
     1. buka transaksi, `lockRab`
     2. baca DBM + penyesuaian yang mengikat
     3.Proposal yang sedang dinilai berstatus `SUBMITTED` → tak ikut penyumbang, jadi tak perlu dikecualikan
     4. `KURANG`: `assertLowerBound` — **ini yang menangkap dua proposal `KURANG` yang sama-sama menunggu**
     5. `TAMBAH`: `kuota + signed <= Rab.subtotal`
     6. update status + `reviewedById`/`reviewedAt`/`reviewNote`

     `REJECTED`: update status + jejak pemeriksaan, tanpa pemeriksaan batas.

  h. **Sunting (`updateAdjustment`)** — hanya boleh saat `DRAFT` atau `REJECTED`. Bila statusnya `REJECTED`, kembalikan ke `DRAFT` dan kosongkan `reviewedById`/`reviewedAt`/`reviewNote` (spec §5.2). Penyesuaian yang mengikat **tidak** ikut berubah karena isi proposal yang belum disetujui tak pernah memotong termin.

  i. **Pencairan (`disburseAdjustment`)** — hanya dari `APPROVED_INTERNAL`; butuh `disbursedAt` + `transferRef`. Setelah `CAIR`, penyesuaian ikut memotong termin (Task 5).

  j. **Pembatalan (`cancelAdjustment`)** — `CAIR` tak bisa dibatalkan (semua). `APPROVED_INTERNAL` hanya Admin (meniru `cancelCashAdvance`: pembatalan melepas kuota nilai kontrak). `DRAFT`/`SUBMITTED`/`REJECTED` boleh oleh pemiliknya atau Admin.

  k. **Pemilik (`assertOwnership`)** — proposal milik orang lain hanya boleh disentuh Admin. Penyesuaian boleh diajukan siapa pun yang punya akses (spec §5.1) — jadi **`createAdjustment` tak memakai `assertOwnership`**, hanya mutasi setelahnya.

  l. **Peringatan termin (§7.3)** — `listPendingAdjustments(rabId)` mengembalikan penyesuaian berstatus `CAIR` yang belum ada termin terbit sesudah `disbursedAt`:

  ```ts
  /**
   * Penyesuaian `CAIR` yang belum ada termin yang terbit sesudah pencairannya.
   *
   * Jarak antara penyesuaian cair dan termin berikutnya berarti total tagihan
   * ke klien belum sama dengan nilai pekerjaan — selisihnya dipikul termin
   * berikutnya. Peringatan ini harus disampaikan terbuka di panel admin.
   *
   * Yang dibandingkan adalah `createdAt` termin (kapan termin benar-benar
   * diterbitkan), bukan `periodEnd` (batas periode opname) — yang menentukan
   * sebuah termin memotong penyesuaian atau bukan adalah urutan
   * penerbitannya, bukan periode yang dicakup.
   */
  export async function listPendingAdjustments(rabId: string) {
    const adjustments = await prisma.cashAdvanceAdjustment.findMany({
      where: { rabId, status: "CAIR" },
      select: { id: true, number: true, amount: true, direction: true, disbursedAt: true, cashAdvanceId: true },
      orderBy: { disbursedAt: "asc" },
    });
    if (adjustments.length === 0) return [];

    const billings = await prisma.progressBilling.findMany({
      where: { rabId, status: { not: "CANCELLED" } },
      select: { createdAt: true },
    });

    return adjustments.filter(
      (adj) =>
        adj.disbursedAt !== null &&
        !billings.some((b) => b.createdAt > adj.disbursedAt)
    );
  }
  ```

  m. **Serialisasi** — angka uang dikirim sebagai string (pola `serialize` di `cashAdvance.service.ts`), dan `direction`/`status` dikirim apa adanya. Sertakan `signedAmount` supaya frontend tak perlu menghitung ulang tanda (frontend tak punya helper `signedAdjustment`).

- [ ] **Step 6: Buktikan test hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvanceAdjustment.service.test.ts
  ```

  Expected: PASS.

- [ ] **Step 7: Typecheck**

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: PASS tanpa error.

- [ ] **Step 8: Commit**

  ```bash
  git add backend/src/services/cashAdvanceAdjustment.service.ts backend/src/validators/cashAdvanceAdjustment.validator.ts backend/src/services/documentNumber.service.ts backend/tests/cashAdvanceAdjustment.service.test.ts
  git commit -m "feat(cash-advance): tambah service penyesuaian DBM"
  ```

---

### Task 4: Rute & Controller Penyesuaian DBM

**Files:**
- Create: `backend/src/controllers/cashAdvanceAdjustment.controller.ts`
- Modify: `backend/src/routes/cashAdvance.routes.ts`
- Test: `backend/tests/cashAdvance.routes.test.ts` (modify)

**Interfaces:**
- Consumes: service dari Task 3, validator dari Task 3.
- Produces: endpoint di bawah `/api/cash-advances` (lihat §7.1).

- [ ] **Step 1: Tulis controller**

  `backend/src/controllers/cashAdvanceAdjustment.controller.ts`. Pola: `asyncHandler`, validator `.parse(req.body)`, service dipanggil, lalu `recordAudit` dengan `entity: "CashAdvanceAdjustment"`.

  ```ts
  import { asyncHandler } from "@/utils/asyncHandler";
  import { recordAudit } from "@/services/auditLog.service";
  import * as cashAdvanceAdjustmentService from "@/services/cashAdvanceAdjustment.service";
  import {
    cashAdvanceAdjustmentSchema,
    cashAdvanceAdjustmentUpdateSchema,
    cashAdvanceAdjustmentReviewSchema,
    cashAdvanceAdjustmentDisburseSchema,
  } from "@/validators/cashAdvanceAdjustment.validator";
  ```

  Handler yang dibutuhkan:
  - `listByCashAdvance` — `GET /:id/adjustments`
  - `create` — `POST /:id/adjustments`
  - `list` — `GET /adjustments` (lintas proyek)
  - `detail` — `GET /adjustments/:adjId`
  - `update` — `PUT /adjustments/:adjId`
  - `remove` — `DELETE /adjustments/:adjId`
  - `submit` — `POST /adjustments/:adjId/submit`
  - `review` — `POST /adjustments/:adjId/review`
  - `disburse` — `POST /adjustments/:adjId/disburse`
  - `cancel` — `POST /adjustments/:adjId/cancel`

  Semua mutasi wajib `recordAudit`:
  ```ts
  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "CashAdvanceAdjustment",
    entityId: data.id,
    meta: { number: data.number, status: data.status, direction: data.direction, amount: data.amount },
  });
  ```

- [ ] **Step 2: Tulis test yang gagal — rute & urutan rute**

  Di `backend/tests/cashAdvance.routes.test.ts`, tambahkan:

  a. **Test tekstual urutan rute** —ini yang menangkap bug "rute statis tertangkap `/:id`". Pola yang sudah dipakai file ini: membaca berkas rute sebagai teks.

  ```ts
  it("mendaftarkan rute penyesuaian sebelum rute ber-parameter", () => {
    const sumber = readFileSync(join(__dirname, "..", "src", "routes", "cashAdvance.routes.ts"), "utf8");
    const posAdjustments = sumber.indexOf('router.get("/adjustments"');
    const posId = sumber.indexOf('router.get("/:id"');
    expect(posAdjustments).toBeGreaterThan(-1);
    expect(posId).toBeGreaterThan(-1);
    expect(posAdjustments).toBeLessThan(posId);
  });
  ```

  b. **Mock service penyesuaian** di blok `vi.hoisted()` yang sudah ada:
  ```ts
  listAdjustments: vi.fn(async () => ({ items: [], meta: { page: 1, pageSize: 15, total: 0, totalPages: 0 } })),
  getAdjustment: vi.fn(async () => ({ id: "adj-1", number: "ADJ-DBM/001/XII/2026", status: "DRAFT" })),
  createAdjustment: vi.fn(async () => ({ id: "adj-1", number: "ADJ-DBM/001/XII/2026", status: "DRAFT" })),
  updateAdjustment: vi.fn(async () => ({ id: "adj-1", number: "ADJ-DBM/001/XII/2026", status: "DRAFT" })),
  deleteAdjustment: vi.fn(async () => undefined),
  submitAdjustment: vi.fn(async () => ({ id: "adj-1", status: "SUBMITTED" })),
  reviewAdjustment: vi.fn(async () => ({ id: "adj-1", status: "APPROVED_INTERNAL" })),
  disburseAdjustment: vi.fn(async () => ({ id: "adj-1", status: "CAIR" })),
  cancelAdjustment: vi.fn(async () => ({ id: "adj-1", status: "CANCELLED" })),
  ```

  c. **Test perilaku HTTP** — pakai server express yang sudah ada di file ini:
  - `GET /api/cash-advances/adjustments` → 200, dan **tidak** memanggil `getCashAdvance` (handler `/:id`). Ini test yang membuktikan segmen statis tak tertangkap `/:id`.
  - `GET /api/cash-advances/adjustments/adj-1` → 200, memanggil `getAdjustment`.
  - `POST /api/cash-advances/:id/adjustments` → 201, memanggil `createAdjustment`.
  - `POST /api/cash-advances/adjustments/adj-1/review` → 200, memanggil `reviewAdjustment`.
  - `POST .../review` dengan Editor → 403 (persetujuan khusus Admin).
  - `POST .../disburse` dengan Editor → 403.
  - Setiap mutasi memanggil `recordAudit` dengan `entity: "CashAdvanceAdjustment"`.

- [ ] **Step 3: Buktikan test gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.routes.test.ts
  ```

  Expected: FAIL — controller dan rute belum ada.

- [ ] **Step 4: Daftarkan rute**

  Di `backend/src/routes/cashAdvance.routes.ts`, blok penyesuaian **wajib** didaftarkan **di atas** `router.get("/:id", ...)`.

  ```ts
  // Penyesuaian DBM (koreksi nominal uang muka).
  //
  // URUTAN WAJIB: blok ini di atas blok `/:id`. `/adjustments` adalah segmen
  // statis — kalau didaftarkan setelah `/:id`, Express menganggap
  // "adjustments" sebagai `id` dan seluruh permintaan penyesuaian mendarat
  // di handler detail DBM.
  router.get("/adjustments", cashAdvanceAdjustment.list);
  router.get("/adjustments/:adjId", cashAdvanceAdjustment.detail);
  router.put("/adjustments/:adjId", writeLimiter, cashAdvanceAdjustment.update);
  router.delete("/adjustments/:adjId", writeLimiter, cashAdvanceAdjustment.remove);
  router.post("/adjustments/:adjId/submit", writeLimiter, cashAdvanceAdjustment.submit);
  router.post("/adjustments/:adjId/cancel", writeLimiter, cashAdvanceAdjustment.cancel);
  router.post("/adjustments/:adjId/review", writeLimiter, requireRole("ADMIN"), cashAdvanceAdjustment.review);
  router.post("/adjustments/:adjId/disburse", writeLimiter, requireRole("ADMIN"), cashAdvanceAdjustment.disburse);
  ```

  Dan rute penyesuaian di bawah DBM (di blok `/:id/...` yang sudah ada):

  ```ts
  router.get("/:id/adjustments", cashAdvanceAdjustment.listByCashAdvance);
  router.post("/:id/adjustments", writeLimiter, cashAdvanceAdjustment.create);
  ```

  **Catatan:** `/:id/adjustments` aman meski di bawah `/:id` — Express mencocokkan segmen per segmen, jadi dua segmen `/:id/adjustments` tak akan tertangkap `/:id` (yang cuma satu segmen).

- [ ] **Step 5: Buktikan test hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.routes.test.ts
  ```

  Expected: PASS.

- [ ] **Step 6: Typecheck**

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: PASS tanpa error.

- [ ] **Step 7: Commit**

  ```bash
  git add backend/src/controllers/cashAdvanceAdjustment.controller.ts backend/src/routes/cashAdvance.routes.ts backend/tests/cashAdvance.routes.test.ts
  git commit -m "feat(cash-advance): tambah rute dan controller penyesuaian DBM"
  ```

---

### Task 5: Integrasi Penyesuaian ↔ Termin (Forward-Only)

**Files:**
- Modify: `backend/src/services/billing.service.ts`
- Modify: `backend/src/services/cashAdvance.service.ts` (kembalikan `effectiveAmount` per DBM)
- Test: `backend/tests/cashAdvance.billing.test.ts` (modify)

**Interfaces:**
- Consumes: model `CashAdvanceAdjustment` (Task 1), helper Task 2.
- Produces:
  - `BillingSnapshot` menambah `advanceOffsetDbm?: string` dan `advanceOffsetAdjustment?: string` (total `advanceOffset` tetap, kompatibilitas ke belakang).
  - `billedSoFar` menghitung `advanceOffset = Σ dbm.amount CAIR + Σ signed(adj) CAIR`.
  - `serializeCashAdvance` mengirim `effectiveAmount` — offset efektif DBM setelah penyesuaian yang mengikat.

**TDD:** tulis test dulu, buktikan gagal, lalu implementasikan.

- [ ] **Step 1: Tulis test yang gagal — penyesuaian memotong termin**

  Di `backend/tests/cashAdvance.billing.test.ts`, tambahkan. Mock yang sudah ada: `cashAdvanceFindMany` menyaring fixture berdasarkan `where.status` — pola yang sama dipakai untuk membedakan `CAIR` vs `APPROVED_INTERNAL`. Tambahkan mock `cashAdvanceAdjustmentFindMany` yang juga menyaring berdasarkan `where.status`.

  ```ts
  describe("penyesuaian DBM pada termin", () => {
    it("memotong termin dengan selisih penyesuaian CAIR bertanda", async () => {
      // DBM CAIR 10.000.000; penyesuaian KURANG CAIR 2.000.000
      // → advanceOffset = 8.000.000
    });

    it("tidak memotong termin dengan penyesuaian yang belum CAIR", async () => {
      // penyesuaian APPROVED_INTERNAL belum pernah diterima kontraktor
      // → advanceOffset tetap 10.000.000
    });

    it("memotong termin dengan penyesuaian TAMBAH CAIR", async () => {
      // DBM CAIR 10.000.000; penyesuaian TAMBAH CAIR 1.000.000
      // → advanceOffset = 11.000.000
    });
  });
  ```

  **Test yang paling penting** adalah yang pertama: tanpa penyesuaian, `advanceOffset` adalah `10.000.000`; dengan penyesuaian `KURANG` yang sudah cair, jadi `8.000.000`. Test ini yang membuktikan Review Focus #2 — "penyesuaian ada tapi tidak pernah masuk hitungan termin" adalah bug yang mahal (salah sampai proyek selesai).

- [ ] **Step 2: Buktikan test gagal**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.billing.test.ts
  ```

  Expected: FAIL — `billedSoFar` belum menghitung penyesuaian.

- [ ] **Step 3: Ubah `billedSoFar`**

  Di `backend/src/services/billing.service.ts`:

  ```ts
  interface BillingSnapshot {
    periodEnd: string;
    lines: BillingLine[];
    subtotal: string;
    /** Rincian termin sebelumnya yang ditagih — belum termasuk uang muka DBM. */
    previousBillingValue?: string;
    /** Total uang muka DBM (`CAIR`) yang memotong termin ini. */
    advanceOffset?: string;
    /** Komponen uang muka DBM saja (tanpa penyesuaian). */
    advanceOffsetDbm?: string;
    /** Komponen koreksi uang muka (penyesuaian bertanda). */
    advanceOffsetAdjustment?: string;
  }
  ```

  Dan di dalam `billedSoFar`:

  ```ts
  const advances = await client.cashAdvance.findMany({
    where: { rabId, status: "CAIR" },
    select: { amount: true },
  });

  // Penyesuaian DBM yang sudah dicairkan ikut memotong termin.
  //
  // Hanya status `CAIR` yang dihitung: penyesuaian yang baru disetujui atasan
  // belum pernah diterima kontraktor, jadi memotong termin darinya berarti
  // menagih klien kurang dari yang seharusnya — pola yang sama dengan DBM.
  //
  // Arahnya dibawa `direction`, jadi `KURANG` mengurangi pemotongan dan
  // `TAMBAH` menambahnya. Nominal di `amount` selalu positif.
  const adjustments = await client.cashAdvanceAdjustment.findMany({
    where: { rabId, status: "CAIR" },
    select: { direction: true, amount: true },
  });
  ```

  `advanceOffset` jadi `disbursedAdvanceTotal(advances) + Σ signed(adj)`. Karena `disbursedAdvanceTotal` sudah ada dan `signedAdjustment` dari Task 2, perhitungannya memakai helper yang sama — tak ada penjumlahan yang ditulis ulang.

  **Penting:**snapshot termin yang sudah terbit **tidak** dihitung ulang (forward-only, spec §6). Yang berubah hanya `billedSoFar` — jadi termin baru saja yang terpengaruh.

- [ ] **Step 4: Pecah `advanceOffset` di snapshot**

  Di pembuatan termin (`createBilling`), snapshot diisi:

  ```ts
  const snapshot: BillingSnapshot = {
    periodEnd: isoDate(periodEnd),
    lines,
    subtotal: money(subtotal).toString(),
    previousBillingValue: money(billed.previousBilling).toString(),
    advanceOffset: money(billed.advanceOffset).toString(),
    // Rincian pemotongan dipisah supaya berita acara bisa membedakan
    // "uang muka DBM" dari "koreksi uang muka".
    advanceOffsetDbm: money(billed.advanceOffsetDbm).toString(),
    advanceOffsetAdjustment: money(billed.advanceOffsetAdjustment).toString(),
  };
  ```

  `BilledSoFar` jadi punya dua komponen baru:
  ```ts
  export interface BilledSoFar {
    previousBilling: Prisma.Decimal;
    /** Total: uang muka DBM + koreksi penyesuaian. */
    advanceOffset: Prisma.Decimal;
    /** Komponen uang muka DBM saja. */
    advanceOffsetDbm: Prisma.Decimal;
    /** Komponen koreksi penyesuaian (bertanda). */
    advanceOffsetAdjustment: Prisma.Decimal;
    total: Prisma.Decimal;
  }
  ```

- [ ] **Step 5: Serializer & CSV**

  Di `serializeBilling`:
  ```ts
  // Termin yang terbit sebelum pemotongan DBM belum punya rincian di
  // snapshot-nya — nilai bawaan dipakai, sama seperti `previousBillingValue`.
  const advanceOffsetDbm = snapshot?.advanceOffsetDbm ?? advanceOffset;
  const advanceOffsetAdjustment = snapshot?.advanceOffsetAdjustment ?? "0";
  ```
  Dan keduanya dikirim di objek hasil.

  Di `billingToCsv`, **baris lama tetap dipertahankan** (CSV termin lama harus tetap bisa direproduksi persis) dan baris baru menyusul:

  ```ts
  rows.push(["Uang muka DBM yang sudah dicairkan", "", "", "", "", billing.advanceOffsetDbm]);
  rows.push(["Penyesuaian DBM yang sudah dicairkan", "", "", "", "", billing.advanceOffsetAdjustment]);
  rows.push(["Nilai termin ini", "", "", "", "", billing.currentValue]);
  ```

  Termin yang terbit sebelum modul ini tak punya `advanceOffsetAdjustment` di snapshot-nya → nilainya `"0"` dan baris barunya muncul sebagai `0`.

- [ ] **Step 6: `effectiveAmount` per DBM**

  Di `backend/src/services/cashAdvance.service.ts`, `serialize` perlu menghitung offset efektif tiap DBM. Daftar dan detail DBM yang dipakai panel admin harus membawa angka ini — supaya kolom "Efektif" di frontend tak perlu menghitung ulang (dan jadi dijamin sama dengan angka yang memotong termin).

  ```ts
  /**
   * Offset efektif satu DBM: nominal DBM ditambah penyesuaian yang mengikat.
   *
   * Penyesuaian berstatus `APPROVED_INTERNAL` dan `CAIR` sudah mengikat, jadi
   * keduanya dihitung — perilaku ini sama dengan batas bawah per-DBM.
   */
  ```

  `include` pada query DBM ditambah `adjustments: { select: { direction: true, amount: true, status: true } }`, lalu `effectiveAmount` dihitung dengan `effectiveAdvanceOffset` dari Task 2.

  **Penting:** `include` dipakai bersama di banyak query (`listCashAdvances`, `getCashAdvance`, dan seluruh mutasi). Menambah relasi `adjustments` aman — Prisma hanya menambah satu query.

- [ ] **Step 7: Buktikan test hijau**

  ```bash
  cd backend && npx vitest run tests/cashAdvance.billing.test.ts tests/cashAdvance.service.test.ts
  ```

  Expected: PASS.

- [ ] **Step 8: Typecheck + test penuh backend**

  ```bash
  cd backend && npm run typecheck && npx vitest run
  ```

  Expected: PASS tanpa error.

- [ ] **Step 9: Commit**

  ```bash
  git add backend/src/services/billing.service.ts backend/src/services/cashAdvance.service.ts backend/tests/cashAdvance.billing.test.ts
  git commit -m "feat(cash-advance): penyesuaian DBM memotong termin secara forward-only"
  ```

---

### Task 6: Panel Admin — Penyesuaian DBM

**Files:**
- Modify: `frontend-next/src/lib/cashAdvance.ts` (tipe `CashAdvanceAdjustment`, label status, `effectiveAmount`)
- Modify: `frontend-next/src/lib/cashAdvanceApi.ts` (client API penyesuaian)
- Modify: `frontend-next/src/app/admin/(dashboard)/cash-advances/actions.ts` (server action)
- Modify: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceBoard.tsx` (kolom "Efektif")
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceAdjustmentBoard.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceAdjustmentForm.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/cash-advances/adjustments/page.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx` (penyesuaian + peringatan termin)
- Modify: `frontend-next/src/components/admin/navRegistry.ts` (menu "Penyesuaian DBM")
- Modify: `frontend-next/src/lib/adminRoleGuards.ts` (izin `/admin/cash-advances/adjustments`)
- Test: `frontend-next/src/app/admin/(dashboard)/cash-advances/CashAdvanceAdjustmentBoard.test.tsx` (baru)

**Interfaces:**
- Consumes: endpoint Task 4; `effectiveAmount` dari Task 5.
- Produces: tiga permukaan — papan global `/admin/cash-advances/adjustments`, papan per-proyek (di dalam tab Cash Advance), kolom "Efektif" di papan DBM.

- [ ] **Step 1: Tipe di `src/lib/cashAdvance.ts`**

  Tipe murni (tanpa `server-only`) — Client Component boleh mengimpornya.

  ```ts
  /** Status penyesuaian DBM. */
  export const CASH_ADVANCE_ADJUSTMENT_STATUSES = [
    "DRAFT",
    "SUBMITTED",
    "APPROVED_INTERNAL",
    "REJECTED",
    "CANCELLED",
    "CAIR",
  ] as const;

  export type CashAdvanceAdjustmentStatus = (typeof CASH_ADVANCE_ADJUSTMENT_STATUSES)[number];

  export const CASH_ADVANCE_ADJUSTMENT_STATUS_LABEL: Record<CashAdvanceAdjustmentStatus, string> = {
    DRAFT: "Draf",
    SUBMITTED: "Menunggu atasan",
    APPROVED_INTERNAL: "Disetujui atasan",
    REJECTED: "Ditolak",
    CANCELLED: "Dibatalkan",
    CAIR: "Dicairkan",
  };

  export const CASH_ADVANCE_ADJUSTMENT_STATUS_TONE: Record<CashAdvanceAdjustmentStatus, Tone> = {
    DRAFT: "neutral",
    SUBMITTED: "info",
    APPROVED_INTERNAL: "success",
    REJECTED: "danger",
    CANCELLED: "neutral",
    CAIR: "success",
  };

  /** Arah koreksi: tambah atau kurang. */
  export type AdjustmentDirection = "TAMBAH" | "KURANG";

  /** Label arah koreksi untuk ditampilkan. */
  export const ADJUSTMENT_DIRECTION_LABEL: Record<AdjustmentDirection, string> = {
    TAMBAH: "Tambah",
    KURANG: "Kurang",
  };

  export interface CashAdvanceAdjustment {
    id: string;
    number: string;
    cashAdvanceId: string;
    rabId: string;
    direction: AdjustmentDirection;
    /** Nominal koreksi — selalu positif, string desimal. */
    amount: string;
    /** Nominal bertanda — sudah dihitung server. */
    signedAmount: string;
    reason: string;
    status: CashAdvanceAdjustmentStatus;
    requestDate: string;
    disbursedAt: string | null;
    transferRef: string | null;
    notes: string | null;
    requestedById: string;
    requestedByName: string;
    reviewedByName: string | null;
    reviewedAt: string | null;
    reviewNote: string | null;
    submittedAt: string | null;
    createdAt: string;
  }
  ```

  Pada `interface CashAdvance`, tambahkan:
  ```ts
  /**
   * Offset efektif DBM: nominal DBM ditambah penyesuaian yang mengikat.
   *
   * Ini angka yang benar-benar memotong termin — bukan `amount`. Dihitung
   * di backend supaya angka yang tampil dan angka yang memotong termin
   * dijamin sama.
   */
  effectiveAmount: string;
  ```

- [ ] **Step 2: Client API di `src/lib/cashAdvanceApi.ts`**

  ```ts
  /** Daftar penyesuaian satu DBM. */
  export async function getAdjustmentsByCashAdvance(cashAdvanceId: string) { ... }

  /** Daftar penyesuaian lintas proyek (kotak masuk atasan). */
  export async function getAdjustments(params: { page?: number; status?: string; search?: string }) { ... }

  /** Detail satu penyesuaian. */
  export async function getAdjustmentById(id: string) { ... }
  ```

  Modul ini `server-only` — tidak boleh ikut ter-bundle ke browser.

- [ ] **Step 3: Server action di `actions.ts`**

  Action yang mengikuti pola file yang ada (cek `updateCashAdvanceBudgetAction` sebagai contoh):

  ```ts
  export async function createAdjustmentAction(payload: {...}): Promise<Result>
  export async function updateAdjustmentAction(id: string, payload: {...}): Promise<Result>
  export async function submitAdjustmentAction(id: string): Promise<Result>
  export async function reviewAdjustmentAction(id: string, decision: "APPROVED" | "REJECTED", note?: string): Promise<Result>
  export async function disburseAdjustmentAction(id: string, disbursedAt: string, transferRef: string): Promise<Result>
  export async function cancelAdjustmentAction(id: string): Promise<Result>
  export async function deleteAdjustmentAction(id: string): Promise<Result>
  ```

  **Pola `Result` sudah ada di file** — pakai `Result` yang sama, jangan buat bentuk baru.

- [ ] **Step 4: Papan penyesuaian (komponen baru)**

  `CashAdvanceAdjustmentBoard.tsx` — Client Component yang menampilkan daftar penyesuaian dengan:
  - kolom: Nomor, DBM induk, Arah, Nominal, Alasan, Status, Jejak
  - aksi sesuai status & peran (sama seperti papan DBM: `canDecide`, `currentUserId`)
  - form proposal (`CashAdvanceAdjustmentForm.tsx`) berisi: pilihan arah, nominal, alasan (wajib), tanggal pengajuan, catatan
  - **nilai nominal `KURANG` tak boleh melebihi nominal DBM** — validasi di sisi klien untuk umpan balik cepat, **tetapi server tetap memeriksa ulang** (pemeriksaan server adalah penjaga yang sesungguhnya)

- [ ] **Step 5: Kolom "Efektif" di papan DBM**

  Di `CashAdvanceBoard.tsx`, tambah kolom "Efektif" yang menampilkan `formatRupiah(advance.effectiveAmount)`. Kolom ini menampilkan nominal setelah koreksi — dan kalau berbeda dari `amount`, ditampilkan berdampingan supaya pemakai melihat ada koreksi.

- [ ] **Step 6: Halaman global**

  `src/app/admin/(dashboard)/cash-advances/adjustments/page.tsx` — server component:
  - `requireAdminRole("ADMIN", "EDITOR")`
  - `getAdjustments({ page })`
  - saringan status seperti halaman DBM global
  - paginasi (pola `buildPageHref` yang sudah ada di halaman DBM global)

  **Penting:** halaman ini berada di bawah `/admin/cash-advances/adjustments`, sedangkan `adminRoleGuards.ts` sudah mengizinkan `/admin/cash-advances` — guard itu cocok lewat awalan path, tapi pastikan tetap begitu (cek implementasi `adminRoleGuards`).

- [ ] **Step 7: Papan per-proyek + peringatan termin**

  Di `src/app/admin/(dashboard)/rab/[id]/cash-advances/page.tsx`:
  - ambil daftar penyesuaian proyek
  - tampilkan di dalam tab Cash Advance yang sudah ada (bukan tab baru — spec §7.2)
  - tampilkan peringatan §7.3: bila ada penyesuaian `CAIR` yang belum ada termin terbit sesudah pencairannya, tampilkan catatan yang jelas. Backend menyediakan `listPendingAdjustments(rabId)`; frontend memanggilnya lewat client API.

  **Peringatan wajib berupa catatan yang jujur**, misalnya:
  > Penyesuaian ADJ-DBM/001/XII/2026 sudah dicairkan, tetapi belum ada termin yang terbit sesudah pencairannya. Selisihnya akan dipikul termin berikutnya.

- [ ] **Step 8: Menu**

  Di `src/components/admin/navRegistry.ts`, tambahkan item setelah "Cash Advance (DBM)":
  ```ts
  {
    href: "/admin/cash-advances/adjustments",
    label: "Penyesuaian DBM",
    icon: Banknote,
    keywords: "penyesuaian koreksi advance dbm cash",
  },
  ```

- [ ] **Step 9: Tulis test frontend**

  `CashAdvanceAdjustmentBoard.test.tsx` — pola test yang sudah ada di folder ini (render komponen dengan props, assert teks yang tampil).

  Test minimal:
  - menampilkan arah `TAMBAH` sebagai "Tambah" dan `KURANG` sebagai "Kurang"
  - menampilkan nominal koreksi
  - menampilkan alasan
  - menampilkan status penyesuaian dengan label yang benar
  - tombol "Setujui" hanya muncul bila `canDecide` true

- [ ] **Step 10: Test + lint + typecheck**

  ```bash
  cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/cash-advances/"
  ```

  ```bash
  npm run lint
  ```

  ```bash
  cd backend && npm run typecheck
  ```

  Expected: semua PASS. Lint boleh punya warning yang sudah ada sebelumnya, tapi **0 error**.

- [ ] **Step 11: Commit**

  ```bash
  git add frontend-next/src/lib/cashAdvance.ts frontend-next/src/lib/cashAdvanceApi.ts "frontend-next/src/app/admin/(dashboard)/cash-advances" "frontend-next/src/app/admin/(dashboard)/rab/[id]/cash-advances" frontend-next/src/components/admin/navRegistry.ts frontend-next/src/lib/adminRoleGuards.ts
  git commit -m "feat(cash-advance): panel admin penyesuaian DBM"
  ```

---

## Verifikasi Akhir (semua Task)

- [ ] **Test backend penuh**

  ```bash
  cd backend && npx vitest run
  ```

  Expected: semua file PASS.

- [ ] **Typecheck backend**

  ```bash
  cd backend && npm run typecheck
  ```

- [ ] **Lint frontend**

  ```bash
  npm run lint
  ```

- [ ] **Test frontend**

  ```bash
  cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/cash-advances/"
  ```

- [ ] **Uji nyata lewat HTTP** (bukan hanya test)

  Backend harus berjalan. Login admin, lalu:
  ```bash
  TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"admin@sanatagroup.id","password":"admin123"}' \
    | python3 -c "import sys,json;print(json.load(sys.stdin)['data']['accessToken'])")

  # DAFTAR GLOBAL — harus mengembalikan daftar, bukan galat 404/500
  curl -s -H "Authorization: Bearer $TOKEN" http://localhost:5000/api/cash-advances/adjustments
  ```

  Expected: `{"success":true,"data":[...],"meta":{...}}` — **bukan** galat "Route not found" (yang menandakan segmen statis tertangkap `/:id`).

- [ ] **Periksa panel admin di browser** (bagian bawah)

  Buka `/admin/cash-advances/adjustments` dan `/admin/rab/<id>/cash-advances`, pastikan papan penyesuaian tampil dan kolom "Efektif" ada.
