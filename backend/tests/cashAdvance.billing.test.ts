import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test integrasi DBM (Dana Builders Management / uang muka) dengan termin billing.
 *
 * Fokus yang diuji:
 * - DBM yang benar-benar dicairkan (status `CAIR`) diperlakukan sebagai "sudah
 *   ditagih", sehingga termin berikutnya otomatis berkurang sebesar DBM;
 * - DBM yang baru disetujui atasan (`APPROVED_INTERNAL`) belum pernah diterima
 *   kontraktor sehingga tidak boleh memotong termin — kalau memotong, klien
 *   ditagih kurang dari yang seharusnya;
 * - termin yang sudah ditagih sebelumnya dan DBM dicairkan dijumlahkan satu
 *   sama lain dihitung sebagai "sudah ditagih";
 * - rinciannya dipisah: termin sebelumnya vs uang muka DBM, supaya UI dan
 *   berita acara tidak menampilkan uang muka seolah-olah tagihan termin;
 * - pembuatan termin berjalan di dalam transaksi yang mengunci baris RAB,
 *   sehingga DBM yang dicairkan di tengah jalan tidak luput terpotong.
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Mock `findMany`
 * untuk DBM MENYARING fixture berdasarkan `where.status`, jadi test benar-benar
 * membuktikan filter status dipakai: kalau filter itu dilepas, DBM berstatus
 * lain ikut masuk dan test ini gagal.
 */

const mocks = vi.hoisted(() => ({
  progressBillingFindMany: vi.fn(),
  progressBillingCreate: vi.fn(),
  cashAdvanceFindMany: vi.fn(),
  rabFindUnique: vi.fn(),
  queryRaw: vi.fn(),
  allocateDocumentNumber: vi.fn(),
}));

/** Klien transaksi tiruan — dipakai `prisma.$transaction` di bawah. */
const txClient = {
  $queryRaw: mocks.queryRaw,
  rab: { findUnique: mocks.rabFindUnique },
  progressBilling: {
    findMany: mocks.progressBillingFindMany,
    create: mocks.progressBillingCreate,
  },
  cashAdvance: { findMany: mocks.cashAdvanceFindMany },
};

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb(txClient),
    progressBilling: {
      findMany: mocks.progressBillingFindMany,
      create: mocks.progressBillingCreate,
    },
    cashAdvance: { findMany: mocks.cashAdvanceFindMany },
    rab: { findUnique: mocks.rabFindUnique },
  },
}));

vi.mock("@/services/documentNumber.service", () => ({
  allocateDocumentNumber: mocks.allocateDocumentNumber,
}));

import { billingToCsv, createBilling, previewBilling } from "@/services/billing.service";

/** RAB tanpa section: subtotal progres 0, jadi angka yang diperiksa murni termin + DBM. */
const RAB_KOSONG = {
  id: "rab-1",
  number: "RAB/001/2026",
  title: "Proyek uji",
  sections: [],
};

/** RAB dengan satu item terpasang 100% — nilai kumulatifnya Rp 10.000.000. */
const RAB_PROGRES = {
  id: "rab-1",
  number: "RAB/001/2026",
  title: "Proyek uji",
  sections: [
    {
      name: "Struktur",
      items: [
        {
          id: "item-1",
          description: "Pengecoran sloof",
          unit: "m3",
          volume: "10",
          amount: "10000000",
          progress: [{ percent: "100" }],
        },
      ],
    },
  ],
};

/**
 * Fixture DBM dengan status beragam. Mock `findMany` menyaringnya memakai
 * `where.status`, sehingga hanya baris `CAIR` yang boleh ikut terpotong.
 */
const FIXTURE_DBM = [
  { status: "DRAFT", amount: "3000000" },
  { status: "APPROVED_INTERNAL", amount: "10000000" },
  { status: "CAIR", amount: "5000000" },
];

describe("pemotongan DBM dari termin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rabFindUnique.mockResolvedValue(RAB_KOSONG);
    mocks.progressBillingFindMany.mockResolvedValue([]);
    mocks.cashAdvanceFindMany.mockImplementation(
      ({ where }: { where: { status?: string } }) =>
        FIXTURE_DBM.filter((d) => d.status === where.status)
    );
    mocks.progressBillingCreate.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "billing-1", createdAt: new Date("2026-12-05"), ...data })
    );
    mocks.allocateDocumentNumber.mockResolvedValue("BAP/001/2026");
    mocks.queryRaw.mockResolvedValue([{ id: "rab-1" }]);
  });

  it("DBM berstatus CAIR mengurangi nilai termin", async () => {
    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("5000000");
  });

  it("DBM berstatus APPROVED_INTERNAL tidak memotong termin", async () => {
    // Fixture memuat DBM `APPROVED_INTERNAL` Rp 10.000.000 — kalau filter
    // status dilepas, angka ini ikut masuk dan test ini gagal.
    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("5000000");
    expect(hasil.advanceOffset).toBe("5000000");
  });

  it("hanya DBM CAIR yang diambil dari database", async () => {
    await previewBilling("rab-1", "2026-12-31", 5, 11);

    const where = mocks.cashAdvanceFindMany.mock.calls[0][0].where;
    expect(where.rabId).toBe("rab-1");
    expect(where.status).toBe("CAIR");
  });

  it("termin yang sudah ditagih dan DBM dicairkan dijumlahkan", async () => {
    mocks.progressBillingFindMany.mockResolvedValue([{ currentValue: "25000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("30000000");
  });

  it("rincian termin sebelumnya dan potongan DBM dipisahkan", async () => {
    mocks.progressBillingFindMany.mockResolvedValue([{ currentValue: "25000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousBillingValue).toBe("25000000");
    expect(hasil.advanceOffset).toBe("5000000");
    // Total tetap sama: termin sebelumnya + uang muka DBM.
    expect(hasil.previousValue).toBe("30000000");
  });
});

describe("penyimpanan termin (createBilling)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rabFindUnique.mockResolvedValue(RAB_PROGRES);
    mocks.progressBillingFindMany.mockResolvedValue([{ currentValue: "2000000" }]);
    mocks.cashAdvanceFindMany.mockImplementation(
      ({ where }: { where: { status?: string } }) =>
        FIXTURE_DBM.filter((d) => d.status === where.status)
    );
    mocks.progressBillingCreate.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "billing-1", createdAt: new Date("2026-12-05"), ...data })
    );
    mocks.allocateDocumentNumber.mockResolvedValue("BAP/001/2026");
    mocks.queryRaw.mockResolvedValue([{ id: "rab-1" }]);
  });

  it("previousValue tersimpan = termin sebelumnya + DBM cair", async () => {
    await createBilling("rab-1", { periodEnd: "2026-12-31" }, "user-1");

    const data = mocks.progressBillingCreate.mock.calls[0][0].data;
    // Termin sebelumnya 2.000.000 + uang muka DBM cair 5.000.000.
    expect(data.previousValue).toBe("7000000");
  });

  it("currentValue tersimpan = subtotal - previousValue", async () => {
    await createBilling("rab-1", { periodEnd: "2026-12-31" }, "user-1");

    const data = mocks.progressBillingCreate.mock.calls[0][0].data;
    // Subtotal 10.000.000 - 7.000.000.
    expect(data.currentValue).toBe("3000000");
  });

  it("snapshot menyimpan rincian termin sebelumnya dan potongan DBM", async () => {
    await createBilling("rab-1", { periodEnd: "2026-12-31" }, "user-1");

    const data = mocks.progressBillingCreate.mock.calls[0][0].data;
    const snapshot = data.snapshot as {
      previousBillingValue: string;
      advanceOffset: string;
    };
    expect(snapshot.previousBillingValue).toBe("2000000");
    expect(snapshot.advanceOffset).toBe("5000000");
  });

  it("pembuatan termin berjalan di dalam transaksi yang mengunci baris RAB", async () => {
    await createBilling("rab-1", { periodEnd: "2026-12-31" }, "user-1");

    // Kunci baris RAB dijalankan lewat `$queryRaw` di dalam transaksi.
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
  });

  it("nomor BAP dialokasikan di dalam transaksi", async () => {
    await createBilling("rab-1", { periodEnd: "2026-12-31" }, "user-1");

    expect(mocks.allocateDocumentNumber).toHaveBeenCalledWith("BAP", txClient);
  });
});

describe("berita acara (CSV BAP)", () => {
  const billing = {
    id: "billing-1",
    rabId: "rab-1",
    number: "BAP/001/2026",
    status: "ISSUED" as const,
    periodEnd: "2026-12-31",
    cumulativeValue: "10000000",
    previousValue: "7000000",
    previousBillingValue: "2000000",
    advanceOffset: "5000000",
    currentValue: "3000000",
    retentionPct: "5",
    retentionAmount: "150",
    taxPct: "11",
    taxAmount: "314.35",
    netAmount: "3164.35",
    notes: null,
    createdAt: "2026-12-05T00:00:00.000Z",
    lines: [],
    rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien", location: null },
  };

  it("uang muka DBM ditulis sebagai baris terpisah dari tagihan termin", () => {
    const csv = billingToCsv(billing);

    expect(csv).toContain('"Sudah ditagih sebelumnya (termin)"');
    expect(csv).toContain('"Uang muka DBM yang sudah dicairkan"');
    // Baris lama yang ambigu sudah tidak ada lagi.
    expect(csv).not.toContain('"Sudah ditagih sebelumnya"');
  });

  it("angka kedua baris sesuai rinciannya", () => {
    const csv = billingToCsv(billing);

    expect(csv).toContain('"Sudah ditagih sebelumnya (termin)","","","","","2000000"');
    expect(csv).toContain('"Uang muka DBM yang sudah dicairkan","","","","","5000000"');
  });
});
