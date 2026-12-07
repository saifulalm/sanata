import { describe, expect, it } from "vitest";
import { expenseCategoryTotals, expenseLineTotal } from "@/services/expense/calc";

describe("perhitungan pengeluaran", () => {
  it("menghitung total baris dari jumlah dikali harga satuan", () => {
    expect(expenseLineTotal(2, 50000).toString()).toBe("100000");
  });

  it("membulatkan jumlah pecah ke rupiah terdekat", () => {
    // 1,5 x 3.333,33 = 4.999,995 -> 5.000
    expect(expenseLineTotal(1.5, 3333.33).toString()).toBe("5000");
    // 3 x 3.333,33 = 9.999,99
    expect(expenseLineTotal(3, 3333.33).toString()).toBe("9999.99");
  });

  it("menghasilkan nol untuk jumlah nol", () => {
    expect(expenseLineTotal(0, 50000).toString()).toBe("0");
  });

  it("mengelompokkan jumlah per kategori dan menghitung jumlah barisnya", () => {
    const rekap = expenseCategoryTotals([
      { category: "MATERIAL", total: expenseLineTotal(2, 50000) },
      { category: "MATERIAL", total: expenseLineTotal(1, 100000) },
      { category: "TRANSPORTASI", total: expenseLineTotal(1, 25000) },
    ]);

    expect(rekap.MATERIAL.itemCount).toBe(2);
    expect(rekap.MATERIAL.amount).toBe("200000");
    expect(rekap.TRANSPORTASI.itemCount).toBe(1);
    expect(rekap.TRANSPORTASI.amount).toBe("25000");
    expect(Object.keys(rekap).sort()).toEqual(["MATERIAL", "TRANSPORTASI"]);
  });

  it("menghasilkan rekap kosong bila tak ada baris", () => {
    expect(expenseCategoryTotals([])).toEqual({});
  });
});
