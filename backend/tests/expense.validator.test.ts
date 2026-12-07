import { describe, expect, it } from "vitest";
import { expenseDocumentSchema, expenseItemSchema } from "@/validators/expense.validator";

describe("validasi pengeluaran", () => {
  it("menerima baris lengkap dengan kolom tabel acuan", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "Pembelian material",
      usage: "Semen untuk pondasi",
      quantity: 2,
      unit: "Pcs",
      unitPrice: 50000,
      category: "MATERIAL",
      note: "Gudang proyek",
    });
    expect(hasil.success).toBe(true);
  });

  it("menolak kategori di luar daftar", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "Transportasi",
      quantity: 1,
      unit: "Kali",
      unitPrice: 100000,
      category: "TRANSPORTAS",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak jumlah negatif dan jumlah lebih dari 3 desimal", () => {
    const negatif = expenseItemSchema.safeParse({
      itemName: "x", quantity: -1, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(negatif.success).toBe(false);

    const desimal = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1.2345, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(desimal.success).toBe(false);
  });

  it("menolak nama kebutuhan dan satuan kosong", () => {
    const namaKosong = expenseItemSchema.safeParse({
      itemName: "", quantity: 1, unit: "Pcs", unitPrice: 1, category: "LAINNYA",
    });
    expect(namaKosong.success).toBe(false);

    const satuanKosong = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1, unit: "", unitPrice: 1, category: "LAINNYA",
    });
    expect(satuanKosong.success).toBe(false);
  });

  it("menolak harga satuan negatif", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1, unit: "Pcs", unitPrice: -5, category: "LAINNYA",
    });
    expect(hasil.success).toBe(false);
  });

  it("tidak menerima field total dari klien", () => {
    const hasil = expenseItemSchema.safeParse({
      itemName: "x", quantity: 1, unit: "Pcs", unitPrice: 1,
      category: "LAINNYA", total: 999999,
    });
    // Field `total` tak dikenal: payload yang menyisipkannya harus ditolak,
    // supaya angka total dari klien tak pernah ikut ke hitungan server.
    expect(hasil.success).toBe(false);
  });

  it("menerima lembar dengan judul dan catatan opsional", () => {
    const hasil = expenseDocumentSchema.safeParse({ title: "Pengeluaran Proyek", notes: null });
    expect(hasil.success).toBe(true);
  });

  it("menolak lembar tanpa judul", () => {
    const hasil = expenseDocumentSchema.safeParse({ title: "", notes: null });
    expect(hasil.success).toBe(false);
  });
});
