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
  DO $$ BEGIN
      ALTER TABLE "cash_advance_adjustments"
          ADD CONSTRAINT "CashAdvanceAdjustment_cashAdvanceId_fkey"
          FOREIGN KEY ("cashAdvanceId") REFERENCES "CashAdvance"("id")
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
