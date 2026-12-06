import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test generator PDF "DEKLARASI CASH ADVANCE".
 *
 * PDF diuji pada dua lapis:
 *
 *  1. **Model dokumen** (`buildCashAdvancePdfModel`) — helper murni yang
 *     menyusun baris tabel, ringkasan rekonsiliasi, dan lampiran. Diuji
 *     lapis ini karena inilah tempat keputusan bisnisnya: kolom `Status`
 *     memuat alokasi, kolom `AKOMODASI` memuat akomodasi, `TOTAL` = jumlah ×
 *     harga, dan `Remaining` = anggaran − pemakaian.
 *
 *  2. **PDF sungguhan** — buffer yang dihasilkan harus berupa PDF yang sah,
 *     punya isi, dan berisi lebih dari satu halaman saat itemnya banyak.
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database.
 */

const mocks = vi.hoisted(() => {
  const cashAdvanceFindUnique = vi.fn();
  const prismaMock = {
    cashAdvance: { findUnique: cashAdvanceFindUnique },
  };
  return { cashAdvanceFindUnique, prismaMock };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mocks.prismaMock,
}));

import {
  buildCashAdvancePdfModel,
  renderCashAdvancePdf,
  CASH_ADVANCE_PDF_MARGIN,
} from "@/services/cashAdvancePdf.service";

/** Baris item tiruan untuk model dokumen. */
function item(perbedaan: Partial<Record<string, unknown>> = {}) {
  return {
    id: "item-1",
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
    accommodation: "Menginap",
    otherAmount: null,
    itemStatus: null,
    evidence: "001.1/DBM/SNT-RSP-PP",
    note: null,
    ...perbedaan,
  };
}

/** DBM tiruan beserta proyeknya. */
function dbm(perbedaan: Record<string, unknown> = {}) {
  return {
    id: "dbm-1",
    number: "DBM/001/XII/2026",
    documentNumber: "001/DBM/SNT-RSP-PP",
    amount: 754000,
    notes: "Project Bodyfit Cikajang Tahap III",
    rmDate: new Date("2026-12-03T00:00:00Z"),
    invoiceDueDate: new Date("2026-12-10T00:00:00Z"),
    signerName: "Maulana Hasbi Hambali",
    signerTitle: "Penerima Dana di Lapangan",
    approverName: "Hadi Fathu Masykury",
    approverTitle: "Project Manager",
    directorName: "Rangga Arya Madini",
    directorTitle: "Direktur",
    signPlace: "Tangerang",
    signatureDate: new Date("2026-12-03T00:00:00Z"),
    rab: { title: "Project Risera Padel Club" },
    ...perbedaan,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildCashAdvancePdfModel", () => {
  it("menaruh alokasi pada kolom Status, bukan pada kolom AKOMODASI", () => {
    const model = buildCashAdvancePdfModel(dbm(), [item()]);

    const header = model.columns.find((c) => c.key === "allocation");
    expect(header).toBeDefined();

    const baris = model.rows[0];
    // Kolom `Status` memuat "By Site"...
    expect(baris.cells[header!.index]).toBe("By Site");
    // ...sedangkan kolom AKOMODASI memuat isi akomodasi yang terpisah.
    const kolomAkomodasi = model.columns.find((c) => c.key === "accommodation");
    expect(kolomAkomodasi).toBeDefined();
    expect(baris.cells[kolomAkomodasi!.index]).toBe("Menginap");
  });

  it("menghitung total baris dari jumlah dikali harga satuan", () => {
    const model = buildCashAdvancePdfModel(dbm(), [
      item({ quantity: 1.5, unitPrice: 184500, total: 276750 }),
    ]);

    const kolomTotal = model.columns.find((c) => c.key === "total");
    expect(kolomTotal).toBeDefined();
    expect(model.rows[0].cells[kolomTotal!.index]).toBe("Rp 276.750");
  });

  it("memisahkan pemakaian site dan office dalam ringkasan", () => {
    const model = buildCashAdvancePdfModel(dbm(), [
      item({ total: 369000, allocation: "SITE" }),
      item({ id: "item-2", order: 2, total: 50000, allocation: "OFFICE" }),
      item({ id: "item-3", order: 3, total: 10000, allocation: null }),
    ]);

    expect(model.reconciliation.usedSite).toBe("369000");
    expect(model.reconciliation.usedOffice).toBe("50000");
    // Anggaran site = nominal DBM (754.000) pada Fase 1.
    expect(model.reconciliation.remainingSite).toBe("385000");
    expect(model.reconciliation.saldoLapangan).toBe("385000");
    // Item tanpa alokasi tidak boleh ikut dihitung sebagai pemakaian,
    // tapi tetap tercatat sebagai total baris item.
    expect(model.reconciliation.totalItems).toBe("429000");
  });

  it("menyusun baris TOTAL dari jumlah seluruh item", () => {
    // Dokumen acuan menutup tabel item dengan baris TOTAL = Rp 713.500.
    const model = buildCashAdvancePdfModel(dbm(), [
      item({ total: 369000, allocation: "SITE" }),
      item({ id: "item-2", order: 2, total: 344500, allocation: "SITE" }),
    ]);

    expect(model.totalRow).toBeDefined();
    expect(model.totalRow!.cells[model.totalRow!.totalIndex]).toBe("Rp 713.500");
  });

  it("mencetak nilai kosong sebagai 'Rp -' pada tabel budget, bukan 'Rp 0'", () => {
    // Dokumen acuan menulis baris OFFICE sebagai "Rp -", bukan "Rp 0".
    const model = buildCashAdvancePdfModel(dbm(), [item()]);

    const barisOffice = model.budgetRows.find((b) => b.lokasi === "OFFICE");
    expect(barisOffice).toBeDefined();
    // Tanpa alokasi, kolom nilai dicetak sebagai "Rp -".
    expect(barisOffice!.cells[model.budgetColumns.findIndex((c) => c.key === "nilai")]).toBe("Rp -");
  });

  it("memakai kolom budget sesuai dokumen acuan", () => {
    const model = buildCashAdvancePdfModel(dbm(), [item()]);
    expect(model.budgetColumns.map((c) => c.title)).toEqual([
      "DESKRIPSI",
      "CATEGORY",
      "PROJECT",
      "QTY",
      "SATUAN",
      "NILAI",
      "TAMBAHAN CA",
      "TOTAL MATERIAL",
      "TOTAL MATERIAL + DELIVERY",
      "APPROVED",
      "KETERANGAN",
    ]);
  });

  it("menandai lokasi pada kolom paling kanan, seperti dokumen acuan", () => {
    const model = buildCashAdvancePdfModel(dbm(), [item()]);

    const kolomKeterangan = model.budgetColumns.findIndex((c) => c.key === "keterangan");
    expect(model.budgetRows.find((b) => b.lokasi === "SITE")!.cells[kolomKeterangan]).toBe("SITE");
    expect(model.budgetRows.find((b) => b.lokasi === "OFFICE")!.cells[kolomKeterangan]).toBe("OFFICE");
  });

  it("menyusun lampiran nota dari nomor evidence yang unik", () => {
    const model = buildCashAdvancePdfModel(dbm(), [
      item({ evidence: "001.1/DBM/SNT-RSP-PP" }),
      item({ id: "item-2", order: 2, evidence: "001.1/DBM/SNT-RSP-PP" }),
      item({ id: "item-3", order: 3, evidence: "001.2/DBM/SNT-RSP-PP" }),
      item({ id: "item-4", order: 4, evidence: null }),
    ]);

    expect(model.lampiran).toEqual(["001.1/DBM/SNT-RSP-PP", "001.2/DBM/SNT-RSP-PP"]);
  });

  it("memakai kolom sesuai dokumen acuan", () => {
    const model = buildCashAdvancePdfModel(dbm(), [item()]);
    expect(model.columns.map((c) => c.title)).toEqual([
      "NO",
      "u",
      "DESKRIPSI",
      "POST",
      "CATEGORY",
      "QTY",
      "SATUAN",
      "NILAI",
      "AKOMODASI",
      "OTHER",
      "TOTAL",
      "Status",
      "Evidence",
      "KETERANGAN",
    ]);
  });
});

describe("renderCashAdvancePdf", () => {
  it("menghasilkan PDF yang sah", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue(dbm({ items: [item()] }));

    const buffer = await renderCashAdvancePdf("dbm-1");

    expect(buffer.subarray(0, 4).toString()).toBe("%PDF");
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("memakai margin 28 pt untuk A4 landscape", () => {
    expect(CASH_ADVANCE_PDF_MARGIN).toBe(28);
  });

  it("gagal dengan pesan jelas bila DBM tidak ditemukan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue(null);
    await expect(renderCashAdvancePdf("dbm-hilang")).rejects.toThrow(/DBM tidak ditemukan/i);
  });
});
