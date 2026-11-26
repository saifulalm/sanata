import { describe, expect, it } from "vitest";
import {
  expandKeywords,
  hasSpecificKeywordPhrase,
  isConstructionRelevant,
  scoreResearchRelevance,
} from "@/services/socialResearch/keywords";

describe("expandKeywords", () => {
  it("memuat kata kunci asli di awal daftar", () => {
    const result = expandKeywords("bangun rumah");
    expect(result[0]).toBe("bangun rumah");
  });

  it("menghasilkan variasi biaya dan anggaran", () => {
    const result = expandKeywords("bangun rumah");
    expect(result).toContain("biaya bangun rumah");
    expect(result).toContain("anggaran bangun rumah");
  });

  it("menghasilkan variasi RAB, renovasi, dan lantai", () => {
    const result = expandKeywords("bangun rumah");
    expect(result).toContain("RAB bangunan");
    expect(result).toContain("renovasi rumah");
    expect(result).toContain("bangun rumah 2 lantai");
  });

  it("tidak menghasilkan duplikat", () => {
    const result = expandKeywords("bangun rumah");
    expect(new Set(result).size).toBe(result.length);
  });

  it("mengembalikan hanya kata kunci bila tidak ada tema yang cocok", () => {
    const result = expandKeywords("kucing Persia");
    expect(result).toEqual(["kucing Persia"]);
  });
});

describe("isConstructionRelevant", () => {
  it("menerima teks yang menyebut bangun rumah", () => {
    expect(isConstructionRelevant("Tips bangun rumah Budget 3 Juta")).toBe(true);
  });

  it("menerima teks yang hanya menyebut renovasi", () => {
    expect(isConstructionRelevant("Renovasi dapur jadi lebih luas")).toBe(true);
  });

  it("menolak teks yang tidak ada hubungannya dengan konstruksi", () => {
    expect(isConstructionRelevant("Resep nasi goreng ayam")).toBe(false);
  });

  it("menolak teks kosong", () => {
    expect(isConstructionRelevant("")).toBe(false);
  });

  it("tidak menganggap kata yang hanya memuat istilah sebagai substring", () => {
    // Regression: "dapur" mengandung "apu", sehingga pencocokan substring
    // membuat teks">(resep) dapur" lolos sebagai relevan konstruksi.
    expect(isConstructionRelevant("Resep nasi goreng ayam")).toBe(false);
    expect(isConstructionRelevant("Resep dapur")).toBe(false);
  });

  it("menerima varian turunan dari kata dasar", () => {
    expect(isConstructionRelevant("Rencana bangunnya sudah final")).toBe(true);
    expect(isConstructionRelevant("Panduan membangun rumah modern")).toBe(true);
    expect(isConstructionRelevant("Belum dibangun sama sekali")).toBe(true);
  });

  it("menerima topik rumah yang sah", () => {
    // "rumah" tetap istilah kuat — "Rumah Minimal 30 Juta" adalah topik
    // konstruksi yang sah dan tak boleh terbuang.
    expect(isConstructionRelevant("RUMAH MINIMAL 30 JUTA")).toBe(true);
  });

  it("menolak istilah umum yang bukan konteks konstruksi", () => {
    // Istilah lemah ("desain", "listrik", "atap") tak cukup untuk menyatakan
    // teks relevan konstruksi.
    expect(isConstructionRelevant("Desain ulang logo perusahaan")).toBe(false);
    expect(isConstructionRelevant("Tagihan listrik PLN naik")).toBe(false);
    expect(isConstructionRelevant("Resep Spam buat Keto")).toBe(false);
  });
});

describe("hasSpecificKeywordPhrase", () => {
  it("menerima frasa keyword yang panjang", () => {
    expect(
      hasSpecificKeywordPhrase("Panduan biaya bangun rumah lengkap", [
        "biaya bangun rumah",
      ])
    ).toBe(true);
  });

  it("menolak frasa keyword pendek", () => {
    // "dapur" terlalu umum — frasa pendek tak boleh dianggap spesifik.
    expect(hasSpecificKeywordPhrase("Resep Spam di dapur", ["dapur"])).toBe(false);
  });

  it("menolak teks yang tak memuat frasa keyword", () => {
    expect(
      hasSpecificKeywordPhrase("Berita tidak terkait", ["biaya bangun rumah"])
    ).toBe(false);
  });
});

describe("scoreResearchRelevance", () => {
  it("memberi skor lebih tinggi pada kecocokan frasa lengkap", () => {
    const exact = scoreResearchRelevance("biaya bangun rumah 2026", ["biaya bangun rumah"]);
    const partial = scoreResearchRelevance("rumah convenient", ["biaya bangun rumah"]);
    expect(exact).toBeGreaterThan(partial);
  });

  it("memberi skor 0 bila tidak ada kata kunci yang cocok", () => {
    expect(scoreResearchRelevance("resep nasi goreng", ["biaya bangun rumah"])).toBe(0);
  });

  it("tidak melebihi 100", () => {
    const text = "biaya bangun rumah anggaran bangun rumah RAB bangunan renovasi rumah";
    expect(scoreResearchRelevance(text, ["biaya bangun rumah", "anggaran bangun rumah", "RAB bangunan", "renovasi rumah"])).toBeLessThanOrEqual(100);
  });
});
