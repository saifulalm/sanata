import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

/**
 * Test service pengeluaran proyek.
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - total baris selalu dihitung server dari jumlah × harga satuan, bukan dari
 *   nilai yang dikirim klien;
 * - baris hanya bisa disunting/dihapus lewat lembar induknya yang benar;
 * - rekap per kategori menjumlah baris yang benar.
 */

const mocks = vi.hoisted(() => {
  const rabFindUnique = vi.fn();
  const expenseFindUnique = vi.fn();
  const expenseFindFirst = vi.fn();
  const expenseCreate = vi.fn();
  const expenseUpdate = vi.fn();
  const expenseDelete = vi.fn();
  const itemFindMany = vi.fn();
  const itemFindUnique = vi.fn();
  const itemCreate = vi.fn();
  const itemUpdate = vi.fn();
  const itemDelete = vi.fn();
  const itemCount = vi.fn();

  const prismaMock = {
    rab: { findUnique: rabFindUnique },
    expense: {
      findUnique: expenseFindUnique,
      findFirst: expenseFindFirst,
      create: expenseCreate,
      update: expenseUpdate,
      delete: expenseDelete,
    },
    expenseItem: {
      findMany: itemFindMany,
      findUnique: itemFindUnique,
      create: itemCreate,
      update: itemUpdate,
      delete: itemDelete,
      count: itemCount,
    },
    $transaction: vi.fn(),
  };

  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prismaMock)
  );

  return {
    rabFindUnique,
    expenseFindUnique, expenseFindFirst, expenseCreate, expenseUpdate, expenseDelete,
    itemFindMany, itemFindUnique, itemCreate, itemUpdate, itemDelete, itemCount,
    prismaMock,
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prismaMock }));

import {
  createExpenseItem,
  deleteExpenseItem,
  listExpense,
  updateExpenseItem,
} from "@/services/expense.service";

/**
 * Baris item di database.
 *
 * Kolom numeriknya memakai `Prisma.Decimal` sungguhan, bukan object tiruan
 * dengan `toString` — service menjumlahkan `total` dengan `.plus()`, jadi
 * tiruan yang cuma punya `toString` akan membuat test gagal dengan galat
 * yang menyesatkan.
 */
function barisDb(perubahan: Record<string, unknown> = {}) {
  return {
    id: "item-1",
    expenseId: "exp-1",
    order: 1,
    itemName: "Pembelian material",
    usage: "Semen pondasi",
    quantity: new Prisma.Decimal("2"),
    unit: "Pcs",
    unitPrice: new Prisma.Decimal("50000"),
    total: new Prisma.Decimal("100000"),
    category: "MATERIAL",
    note: null,
    ...perubahan,
  };
}

/** Isi baris yang sah untuk(Create|Update)ExpenseItem. */
const INPUT_ITEM = {
  itemName: "Pembelian material",
  usage: null,
  quantity: 2,
  unit: "Pcs",
  unitPrice: 50000,
  category: "MATERIAL" as const,
  note: null,
};

describe("service pengeluaran", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.itemFindMany.mockResolvedValue([]);
  });

  it("menghitung total baris dari jumlah dan harga satuan, bukan dari nilai kiriman", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdBy: null,
    });
    mocks.itemCreate.mockResolvedValue(barisDb());
    mocks.itemCount.mockResolvedValue(0);

    await createExpenseItem("exp-1", INPUT_ITEM);

    const data = mocks.itemCreate.mock.calls[0][0].data;
    expect(data.total.toString()).toBe("100000");
    // Baris baru ditempatkan di urutan terakhir.
    expect(data.order).toBe(1);
  });

  it("menghitung total baris jumlah pecah dengan pembulatan ke rupiah", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemCreate.mockResolvedValue(barisDb());
    mocks.itemCount.mockResolvedValue(0);

    await createExpenseItem("exp-1", { ...INPUT_ITEM, quantity: 1.5, unitPrice: 3333.33 });

    const data = mocks.itemCreate.mock.calls[0][0].data;
    expect(data.total.toString()).toBe("5000");
  });

  it("menolak menyunting baris milik lembar lain", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindUnique.mockResolvedValue(barisDb({ expenseId: "exp-LAIN" }));

    await expect(updateExpenseItem("exp-1", "item-1", INPUT_ITEM)).rejects.toThrow(
      /tidak ditemukan|tidak milik/i
    );
    expect(mocks.itemUpdate).not.toHaveBeenCalled();
  });

  it("menolak menghapus baris milik lembar lain", async () => {
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindUnique.mockResolvedValue(barisDb({ expenseId: "exp-LAIN" }));

    await expect(deleteExpenseItem("exp-1", "item-1")).rejects.toThrow(
      /tidak ditemukan|tidak milik/i
    );
    expect(mocks.itemDelete).not.toHaveBeenCalled();
  });

  it("menyusun rekap per kategori dari baris yang tampil", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: "Klien X",
    });
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdBy: { id: "u-1", name: "Pengawas" },
    });
    mocks.itemFindMany.mockResolvedValue([
      barisDb({ id: "i1" }),
      barisDb({ id: "i2", category: "TRANSPORTASI", total: new Prisma.Decimal("25000") }),
    ]);

    const hasil = await listExpense("rab-1");

    expect(hasil.summary.totalAmount).toBe("125000");
    expect(hasil.summary.totalItems).toBe(2);
    expect(hasil.summary.byCategory.MATERIAL.amount).toBe("100000");
    expect(hasil.summary.byCategory.MATERIAL.itemCount).toBe(1);
    expect(hasil.summary.byCategory.TRANSPORTASI.amount).toBe("25000");
    expect(hasil.expense?.createdByName).toBe("Pengawas");
  });

  it("memfilter baris per kategori dan menjumlah hanya yang tampil", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null,
    });
    mocks.expenseFindUnique.mockResolvedValue({
      id: "exp-1", rabId: "rab-1", title: "Pengeluaran Proyek", notes: null, createdBy: null,
    });
    mocks.itemFindMany.mockResolvedValue([barisDb({ id: "i1" })]);

    const hasil = await listExpense("rab-1", { category: "MATERIAL" });

    expect(mocks.itemFindMany.mock.calls[0][0].where.category).toBe("MATERIAL");
    expect(hasil.summary.totalAmount).toBe("100000");
  });

  it("mengembalikan expense null dan rekap kosong bila proyek belum punya lembar", async () => {
    mocks.rabFindUnique.mockResolvedValue({
      id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null,
    });
    mocks.expenseFindUnique.mockResolvedValue(null);

    const hasil = await listExpense("rab-1");

    expect(hasil.expense).toBeNull();
    expect(hasil.summary.totalAmount).toBe("0");
    expect(hasil.summary.totalItems).toBe(0);
    expect(hasil.summary.byCategory).toEqual({});
  });

  it("menolak proyek yang tidak ada", async () => {
    mocks.rabFindUnique.mockResolvedValue(null);

    await expect(listExpense("rab-hantu")).rejects.toThrow(/tidak ditemukan/i);
  });
});
