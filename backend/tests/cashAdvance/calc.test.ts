import { describe, expect, it } from "vitest";
import {
  advanceLimitError,
  computeAdvanceAmount,
  contractValueOf,
  disbursedAdvanceTotal,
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
