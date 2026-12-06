import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test service rincian item DBM.
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - total item selalu dihitung server dari jumlah × harga satuan, bukan dari
 *   nilai yang dikirim klien;
 * - rincian item terkunci begitu DBM dikirim, sama seperti aturan isi DBM;
 * - hanya pengaju DBM itu atau Admin yang boleh menyunting rincian;
 * - nomor PDF pada dokumen cetak harus unik dan formatnya dijaga.
 */

const mocks = vi.hoisted(() => {
  const cashAdvanceFindUnique = vi.fn();
  const cashAdvanceFindFirst = vi.fn();
  const cashAdvanceUpdate = vi.fn();
  const cashAdvanceItemFindMany = vi.fn();
  const cashAdvanceItemFindUnique = vi.fn();
  const cashAdvanceItemCreate = vi.fn();
  const cashAdvanceItemUpdate = vi.fn();
  const cashAdvanceItemDelete = vi.fn();
  const cashAdvanceItemAggregate = vi.fn();

  const prismaMock = {
    cashAdvance: {
      findUnique: cashAdvanceFindUnique,
      findFirst: cashAdvanceFindFirst,
      update: cashAdvanceUpdate,
    },
    cashAdvanceItem: {
      findMany: cashAdvanceItemFindMany,
      findUnique: cashAdvanceItemFindUnique,
      create: cashAdvanceItemCreate,
      update: cashAdvanceItemUpdate,
      delete: cashAdvanceItemDelete,
      aggregate: cashAdvanceItemAggregate,
    },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
  };

  // Callback transaksi menerima objek mock yang sama, sehingga pemanggilan
  // di dalam transaksi dapat diperiksa seperti pemanggilan biasa.
  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prismaMock)
  );

  return {
    cashAdvanceFindUnique,
    cashAdvanceFindFirst,
    cashAdvanceUpdate,
    cashAdvanceItemFindMany,
    cashAdvanceItemFindUnique,
    cashAdvanceItemCreate,
    cashAdvanceItemUpdate,
    cashAdvanceItemDelete,
    cashAdvanceItemAggregate,
    prismaMock,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mocks.prismaMock,
}));

import {
  createCashAdvanceItem,
  deleteCashAdvanceItem,
  updateCashAdvanceDocument,
  updateCashAdvanceItem,
} from "@/services/cashAdvanceItem.service";

/** Pelaku tiruan untuk test: pengaju DBM dan Admin. */
const PENGAJU = { id: "user-1", role: "EDITOR" };
const EDITOR_LAIN = { id: "user-2", role: "EDITOR" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cashAdvanceItemAggregate.mockResolvedValue({ _max: { order: null } });
  mocks.cashAdvanceFindFirst.mockResolvedValue(null);
});

describe("createCashAdvanceItem", () => {
  it("menghitung total dari jumlah dikali harga satuan, mengabaikan total dari klien", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceItemAggregate.mockResolvedValue({ _max: { order: 3 } });
    mocks.cashAdvanceItemCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "item-1",
      ...data,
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
      } as never,
      PENGAJU
    );

    expect(String(hasil.total)).toBe("369000");
    expect(hasil.order).toBe(4);
  });

  it("menolak penyuntingan item setelah DBM dikirim", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "SUBMITTED",
      requestedById: "user-1",
    });

    await expect(
      createCashAdvanceItem(
        "dbm-1",
        { description: "x", quantity: 1, unit: "pcs", unitPrice: 1000 } as never,
        PENGAJU
      )
    ).rejects.toThrow(/tidak dapat diubah/i);
  });

  it("menolak editor yang menyunting rincian DBM milik orang lain", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });

    await expect(
      createCashAdvanceItem(
        "dbm-1",
        { description: "x", quantity: 1, unit: "pcs", unitPrice: 1000 } as never,
        EDITOR_LAIN
      )
    ).rejects.toThrow(/milik pengaju lain/i);
  });
});

describe("updateCashAdvanceItem", () => {
  it("menghitung ulang total ketika harga satuan berubah", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceItemFindUnique.mockResolvedValue({
      id: "item-1",
      cashAdvanceId: "dbm-1",
      order: 1,
    });
    mocks.cashAdvanceItemUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "item-1",
      ...data,
    }));

    const hasil = await updateCashAdvanceItem(
      "item-1",
      { description: "Lem", quantity: 1.5, unit: "Gln", unitPrice: 184500 } as never,
      PENGAJU
    );
    expect(String(hasil.total)).toBe("276750");
  });
});

describe("deleteCashAdvanceItem", () => {
  it("menghapus item pada DBM draf", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceItemFindUnique.mockResolvedValue({
      id: "item-1",
      cashAdvanceId: "dbm-1",
    });
    mocks.cashAdvanceItemDelete.mockResolvedValue({ id: "item-1" });

    await expect(deleteCashAdvanceItem("item-1", PENGAJU)).resolves.toBeUndefined();
    expect(mocks.cashAdvanceItemDelete).toHaveBeenCalledWith({ where: { id: "item-1" } });
  });
});

describe("updateCashAdvanceDocument", () => {
  it("menyimpan metadata dokumen cetak", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "dbm-1",
      ...data,
    }));

    const hasil = await updateCashAdvanceDocument(
      "dbm-1",
      {
        documentNumber: "001/DBM/SNT-RSP-PP",
        signerName: "Maulana Hasbi Hambali",
        signerTitle: "Penerima Dana di Lapangan",
        signPlace: "Tangerang",
      } as never,
      PENGAJU
    );
    expect(hasil.documentNumber).toBe("001/DBM/SNT-RSP-PP");
    expect(hasil.signerName).toBe("Maulana Hasbi Hambali");
  });

  it("menolak nomor PDF yang bentrok dengan DBM lain", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceFindFirst.mockResolvedValue({ id: "dbm-2" });

    await expect(
      updateCashAdvanceDocument(
        "dbm-1",
        { documentNumber: "001/DBM/SNT-RSP-PP" } as never,
        PENGAJU
      )
    ).rejects.toThrow(/001\/DBM\/SNT-RSP-PP/);
  });

  it("menolak nomor PDF dengan format salah", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });

    await expect(
      updateCashAdvanceDocument("dbm-1", { documentNumber: "DBM-001" } as never, PENGAJU)
    ).rejects.toThrow();
  });

  it("menyimpan tabel anggaran per lokasi", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "dbm-1",
      ...data,
    }));

    const hasil = await updateCashAdvanceDocument(
      "dbm-1",
      {
        budgetEntries: {
          SITE: {
            deliveryDate: "2026-11-21",
            sbmNumber: "001/SBM/SNT-SNT-RSP-PP",
            category: "PROJECT",
            nilai: 754000,
            approved: 754000,
          },
          OFFICE: null,
        },
      } as never,
      PENGAJU
    );

    expect(hasil.budgetEntries?.SITE?.sbmNumber).toBe("001/SBM/SNT-SNT-RSP-PP");
    expect(hasil.budgetEntries?.SITE?.nilai).toBe("754000");
    expect(hasil.budgetEntries?.OFFICE).toBeNull();
  });

  it("mempertahankan tabel anggaran yang sudah ada saat field lain dikirim", async () => {
    // Tabel anggaran dan metadata cetak disimpan lewat endpoint yang sama.
    // Jadi metadata yang diperbarui tak boleh menghapus tabel budget.
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "dbm-1",
      ...data,
    }));

    await updateCashAdvanceDocument(
      "dbm-1",
      { documentNumber: "001/DBM/SNT-RSP-PP" } as never,
      PENGAJU
    );

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    expect(data.budgetEntries).toBeUndefined();
  });

  it("mempertahankan metadata lama saat field-nya tak dikirim", async () => {
    // Pola "tak dikirim = tak diubah" menjaga agar layar tabel anggaran tak
    // menghapus nomor PDF yang sudah tersimpan.
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "dbm-1",
      status: "DRAFT",
      requestedById: "user-1",
      documentNumber: "001/DBM/SNT-RSP-PP",
      rmDate: null,
      invoiceDueDate: null,
      signerName: "Maulana Hasbi Hambali",
      signerTitle: "Penerima Dana di Lapangan",
      approverName: null,
      approverTitle: null,
      directorName: null,
      directorTitle: null,
      signPlace: "Tangerang",
      signatureDate: null,
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "dbm-1",
      ...data,
    }));

    await updateCashAdvanceDocument(
      "dbm-1",
      {
        budgetEntries: {
          SITE: { sbmNumber: "001/SBM/A" },
          OFFICE: null,
        },
      } as never,
      PENGAJU
    );

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    expect(data.documentNumber).toBeUndefined();
    expect(data.signerName).toBe("Maulana Hasbi Hambali");
    expect(data.signPlace).toBe("Tangerang");
  });
});
