import { describe, expect, it } from "vitest";
import {
  adjustmentLowerBoundError,
  advanceLimitError,
  computeAdvanceAmount,
  contractValueOf,
  derivePercent,
  disbursedAdvanceTotal,
  effectiveAdvanceOffset,
  itemTotal,
  quotaAdvanceTotal,
  reconciliation,
  signedAdjustment,
} from "@/services/cashAdvance/calc";

describe("computeAdvanceAmount", () => {
  it("menghitung 10% dari nilai kontrak sebelum PPN", () => {
    expect(computeAdvanceAmount("100000000", "10").toString()).toBe("10000000");
  });

  it("membulatkan ke 2 desimal, setengah ke atas", () => {
    expect(computeAdvanceAmount("1000", "3.33").toString()).toBe("33.3");
    expect(computeAdvanceAmount("1000", "0.005").toString()).toBe("0.05");
  });

  it("nol persen menghasilkan nominal nol", () => {
    expect(computeAdvanceAmount("5000000", "0").toString()).toBe("0");
  });
});

describe("contractValueOf", () => {
  it("memakai subtotal RAB, bukan total setelah PPN", () => {
    expect(contractValueOf({ subtotal: "88000000" }).toString()).toBe("88000000");
  });
});

describe("advanceLimitError", () => {
  it("menyebut sisa batas dan nominal yang diminta", () => {
    const pesan = advanceLimitError("5000000", "8000000");
    expect(pesan).toContain("DBM");
    expect(pesan).toContain("5.000.000");
    expect(pesan).toContain("8.000.000");
  });
});

describe("disbursedAdvanceTotal", () => {
  it("menjumlahkan nominal baris yang diberikan", () => {
    expect(disbursedAdvanceTotal([{ amount: "1000000" }, { amount: "2500000" }]).toString()).toBe("3500000");
  });

  it("nol bila tidak ada baris", () => {
    expect(disbursedAdvanceTotal([]).toString()).toBe("0");
  });
});

describe("itemTotal", () => {
  it("menghitung total baris item dari jumlah dikali harga satuan", () => {
    expect(String(itemTotal(2, 184500))).toBe("369000");
  });

  it("membulatkan ke rupiah terdekat", () => {
    // 3 x 33.333,33 = 99.999,99 — pembulatan ke 2 desimal uang.
    expect(String(itemTotal(3, 33333.33))).toBe("99999.99");
  });

  it("menangani jumlah desimal tanpa kehilangan presisi", () => {
    // 1,5 x 184.500 = 276.750 — qty desimal wajib tidak terpotong jadi 1.
    expect(String(itemTotal(1.5, 184500))).toBe("276750");
  });

  it("menganggap nilai kosong sebagai nol", () => {
    expect(String(itemTotal(0, null))).toBe("0");
  });
});

describe("reconciliation", () => {
  it("memisahkan pemakaian site dan office serta menghitung sisa", () => {
    const hasil = reconciliation(
      [
        { total: 369000, allocation: "SITE" },
        { total: 42000, allocation: "SITE" },
        { total: 50000, allocation: "OFFICE" },
        { total: 10000, allocation: null },
      ],
      754000,
      100000,
    );

    expect(String(hasil.usedSite)).toBe("411000");
    expect(String(hasil.usedOffice)).toBe("50000");
    expect(String(hasil.remainingSite)).toBe("343000");
    expect(String(hasil.remainingOffice)).toBe("50000");
    expect(String(hasil.saldoLapangan)).toBe("343000");
  });

  it("item tanpa alokasi tidak dihitung sebagai pemakaian site maupun office", () => {
    const hasil = reconciliation([{ total: 10000, allocation: null }], 50000, 0);
    expect(String(hasil.usedSite)).toBe("0");
    expect(String(hasil.usedOffice)).toBe("0");
    expect(String(hasil.remainingSite)).toBe("50000");
  });

  it("sisa negatif bila pemakaian melampaui anggaran", () => {
    const hasil = reconciliation([{ total: 900000, allocation: "SITE" }], 754000, 0);
    expect(String(hasil.remainingSite)).toBe("-146000");
  });
});

describe("derivePercent", () => {
  it("menurunkan persentase dari nominal terhadap nilai kontrak", () => {
    // Rp 754.000 dari nilai kontrak Rp 12.500.000.000 = 0,006032%.
    expect(derivePercent("754000", "12500000000").toString()).toBe("0.006");
  });

  it("memakai presisi 4 desimal agar persentase sangat kecil tak hilang", () => {
    // 1 desimal akan jadi 0,0 — catatan turunan kehilangan makna.
    expect(derivePercent("1", "20000").toString()).toBe("0.005");
  });

  it("nol bila nilai kontrak nol", () => {
    // Nilai kontrak nol membuat pembagian tak terdefinisi; catatan turunan
    // yang tak ada lebih jujur daripada galat.
    expect(derivePercent("754000", "0").toString()).toBe("0");
  });

  it("nol bila nominal nol", () => {
    expect(derivePercent("0", "100000000").toString()).toBe("0");
  });
});

describe("signedAdjustment", () => {
  it("menjaga tanda sesuai arah", () => {
    expect(signedAdjustment("TAMBAH", "250000").toString()).toBe("250000");
    expect(signedAdjustment("KURANG", "250000").toString()).toBe("-250000");
  });

  it("membulatkan nominal sebagai uang", () => {
    expect(signedAdjustment("TAMBAH", "1000.005").toString()).toBe("1000.01");
  });
});

describe("effectiveAdvanceOffset", () => {
  it("menjumlahkan nominal DBM dengan penyesuaian bertanda", () => {
    const hasil = effectiveAdvanceOffset("3000000", [
      { direction: "KURANG", amount: "250000" },
      { direction: "TAMBAH", amount: "100000" },
    ]);
    expect(hasil.toString()).toBe("2850000");
  });

  it("nol penyesuaian berarti offset sama dengan nominal DBM", () => {
    expect(effectiveAdvanceOffset("3000000", []).toString()).toBe("3000000");
  });
});

describe("adjustmentLowerBoundError", () => {
  it("menyebut nominal DBM dan nominal koreksi", () => {
    const pesan = adjustmentLowerBoundError("3000000", "3500000");
    expect(pesan).toContain("3.000.000");
    expect(pesan).toContain("3.500.000");
  });
});

describe("quotaAdvanceTotal", () => {
  it("menjumlahkan offset efektif seluruh DBM", () => {
    const hasil = quotaAdvanceTotal([
      { amount: "3000000", adjustments: [{ direction: "KURANG", amount: "500000" }] },
      { amount: "1000000", adjustments: [] },
    ]);
    expect(hasil.toString()).toBe("3500000");
  });
});
