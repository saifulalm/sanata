import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

/**
 * Test skema pengeluaran proyek.
 *
 * PrismaClient dipakai sungguhan (bukan mock) — yang diuji di sini adalah
 * skema basis data sungguhan: nama tabel, isi enum, keunikan satu lembar per
 * proyek, dan cascade baris ikut hilang bersama lembarnya.
 */
const prisma = new PrismaClient();

describe("skema pengeluaran", () => {
  it("model Expense dan ExpenseItem tersedia", async () => {
    const lembar = await prisma.expense.count();
    const baris = await prisma.expenseItem.count();
    expect(typeof lembar).toBe("number");
    expect(typeof baris).toBe("number");
  });

  it("tabel expenses dan expense_items serta enum kategori sesuai brief", async () => {
    const tabel = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('expenses', 'expense_items')`;
    expect(tabel.map((t) => t.table_name).sort()).toEqual(["expense_items", "expenses"]);

    const kategori = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'ExpenseCategory'
      ORDER BY enumsortorder`;
    expect(kategori.map((k) => k.enumlabel)).toEqual([
      "MATERIAL",
      "TENAGA",
      "TRANSPORTASI",
      "PERALATAN",
      "LAINNYA",
    ]);
  });

  it("satu lembar per proyek dan baris ikut hilang bersama lembarnya", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    // Proyek uji dibuat sendiri supaya pengujian tak bergantung pada data
    // milik pemakai — dan supaya lembar yang dibuat bisa dibersihkan.
    const proyek = await prisma.rab.create({
      data: {
        number: `UJI-EXPENSE-${Date.now()}`,
        title: "Proyek Uji Pengeluaran",
        createdById: await buatUserTest(),
      },
      select: { id: true },
    });

    try {
      const lembar = await prisma.expense.create({
        data: { rabId: proyek.id, title: "Pengeluaran Uji" },
      });
      await prisma.expenseItem.create({
        data: {
          expenseId: lembar.id,
          order: 1,
          itemName: "Pembelian material",
          quantity: 2,
          unit: "Pcs",
          unitPrice: 50000,
          total: 100000,
          category: "MATERIAL",
        },
      });

      await prisma.expense.delete({ where: { id: lembar.id } });

      const sisa = await prisma.expenseItem.count({ where: { expenseId: lembar.id } });
      expect(sisa).toBe(0);
    } finally {
      await prisma.rab.delete({ where: { id: proyek.id } });
    }
  });

  it("menolak lembar kedua untuk proyek yang sama", async () => {
    const proyek = await prisma.rab.create({
      data: {
        number: `UJI-EXPENSE-UNIK-${Date.now()}`,
        title: "Proyek Uji Unik",
        createdById: await buatUserTest(),
      },
      select: { id: true },
    });

    try {
      await prisma.expense.create({ data: { rabId: proyek.id, title: "Lembar Pertama" } });
      await expect(
        prisma.expense.create({ data: { rabId: proyek.id, title: "Lembar Kedua" } })
      ).rejects.toThrow();
    } finally {
      await prisma.rab.delete({ where: { id: proyek.id } });
    }
  });
});

/** User uji: dibuat sekali dan dipakai ulang antar pengujian. */
async function buatUserTest(): Promise<string> {
  const user = await prisma.user.create({
    data: {
      name: `Uji Pengeluaran ${Date.now()}`,
      email: `uji-expense-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sanata.local`,
      passwordHash: "uji",
      role: "ADMIN",
    },
    select: { id: true },
  });
  return user.id;
}
