import { describe, expect, it } from "vitest";
import {
  budgetEntriesToJson,
  budgetEntryForPdf,
  normalisasiBudgetEntries,
} from "@/services/cashAdvance/budget";

/**
 * Test tabel anggaran per lokasi pada dokumen cetak DBM.
 *
 * Kolomnya JSONB, jadi bentuk yang tersimpan bisa apa saja tergantung apa
 * yang pernah diisi. Normalisasi ada di satu modul supaya service, serializer,
 * dan generator PDF tak masing-masing mengarang bentuknya sendiri — test ini
 * menjaga perilaku-normalisasi itu.
 */

describe("normalisasiBudgetEntries", () => {
  it("menghasilkan kedua kunci meski isinya kosong", () => {
    const hasil = normalisasiBudgetEntries(null);
    expect(hasil.SITE).toBeNull();
    expect(hasil.OFFICE).toBeNull();
  });

  it("menjaga baris yang punya isi", () => {
    const hasil = normalisasiBudgetEntries({
      SITE: {
        deliveryDate: "2026-11-21",
        sbmNumber: "001/SBM/SNT-SNT-RSP-PP",
        category: "PROJECT",
        nilai: 754000,
        approved: 754000,
      },
    });

    expect(hasil.SITE?.sbmNumber).toBe("001/SBM/SNT-SNT-RSP-PP");
    expect(hasil.SITE?.nilai).toBe("754000");
    expect(hasil.SITE?.approved).toBe("754000");
    expect(hasil.OFFICE).toBeNull();
  });

  it("membuang baris yang seluruhnya kosong", () => {
    // Baris hampa tak berguna: dokumen harus mencetaknya sebagai "Rp -" pada
    // kolom nominal, bukan menampilkan baris kosong yang seolah berisi data.
    const hasil = normalisasiBudgetEntries({
      SITE: {
        deliveryDate: "",
        sbmNumber: null,
        category: null,
        project: null,
        qty: null,
        satuan: null,
        nilai: null,
        tambahanCa: null,
        totalMaterial: null,
        totalMaterialDelivery: null,
        approved: null,
        keterangan: null,
      },
    });
    expect(hasil.SITE).toBeNull();
  });

  it("menormalisasi nominal menjadi string desimal", () => {
    const hasil = normalisasiBudgetEntries({ SITE: { nilai: 754000.5 } });
    expect(hasil.SITE?.nilai).toBe("754000.5");
  });

  it("membuang nominal yang bukan angka", () => {
    // Nominal tak bisa diurai → dianggap tak terisi. Karena itu baris itu
    // jadi kosong seluruhnya dan dibuang, bukan disimpan dengan isian rusak.
    const hasil = normalisasiBudgetEntries({ SITE: { nilai: "bukan angka" } });
    expect(hasil.SITE).toBeNull();
  });
});

describe("budgetEntriesToJson", () => {
  it("menyimpan kedua kunci dengan null untuk lokasi yang kosong", () => {
    const json = budgetEntriesToJson({ SITE: { sbmNumber: "001/SBM/A" } });
    expect(json).toEqual({
      SITE: expect.objectContaining({ sbmNumber: "001/SBM/A" }),
      OFFICE: null,
    });
  });

  it("menyimpan null untuk seluruhnya kosong", () => {
    const json = budgetEntriesToJson({});
    expect(json).toEqual({ SITE: null, OFFICE: null });
  });
});

describe("budgetEntryForPdf", () => {
  it("mengurai tanggal ke Date untuk dicetak", () => {
    const hasil = budgetEntryForPdf({
      deliveryDate: "2026-11-21",
      sbmNumber: "001/SBM/A",
      category: null,
      project: null,
      qty: null,
      satuan: null,
      nilai: "754000",
      tambahanCa: null,
      totalMaterial: null,
      totalMaterialDelivery: null,
      approved: null,
      keterangan: null,
    });

    expect(hasil?.deliveryDate?.toISOString().slice(0, 10)).toBe("2026-11-21");
    expect(hasil?.nilai).toBe("754000");
  });

  it("mengembalikan null untuk baris yang tak ada", () => {
    expect(budgetEntryForPdf(null)).toBeNull();
  });
});
