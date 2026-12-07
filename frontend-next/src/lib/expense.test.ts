import { describe, expect, it } from "vitest";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
} from "./expense";

describe("kategori pengeluaran", () => {
  it("memiliki lima kategori sesuai brief", () => {
    expect([...EXPENSE_CATEGORIES]).toEqual([
      "MATERIAL", "TENAGA", "TRANSPORTASI", "PERALATAN", "LAINNYA",
    ]);
  });

  it("memberi label Indonesia untuk setiap kategori", () => {
    for (const kategori of EXPENSE_CATEGORIES) {
      expect(EXPENSE_CATEGORY_LABEL[kategori]).toBeTruthy();
    }
    expect(EXPENSE_CATEGORY_LABEL.MATERIAL).toBe("Material");
    expect(EXPENSE_CATEGORY_LABEL.TENAGA).toBe("Tenaga Kerja");
    expect(EXPENSE_CATEGORY_LABEL.TRANSPORTASI).toBe("Transportasi");
    expect(EXPENSE_CATEGORY_LABEL.PERALATAN).toBe("Peralatan");
    expect(EXPENSE_CATEGORY_LABEL.LAINNYA).toBe("Lainnya");
  });

  it("mengenali kategori yang sah dan menolak yang lain", () => {
    expect(isExpenseCategory("MATERIAL")).toBe(true);
    expect(isExpenseCategory("TRANSPORTAS")).toBe(false);
    expect(isExpenseCategory(undefined)).toBe(false);
  });
});
