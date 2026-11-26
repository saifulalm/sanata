import { describe, expect, it } from "vitest";
import {
  buildContactName,
  mergeContactNotes,
  mergeContactTags,
  mergeLeadNotes,
  mergeLeadScore,
  phoneSuffixMatches,
} from "@/services/socialResearch/leadBridge/merge";

describe("buildContactName", () => {
  it("memberi awalan Riset pada nama kontak hasil riset", () => {
    expect(buildContactName("budi")).toBe("Riset: budi");
  });

  it("membuang tanda @ dari nama penulis", () => {
    expect(buildContactName("@budi")).toBe("Riset: budi");
  });

  it("membuang tanda # dari nama penulis", () => {
    expect(buildContactName("#bangunrumah")).toBe("Riset: bangunrumah");
  });

  it("memangkas spasi berlebih", () => {
    expect(buildContactName("  budi  ")).toBe("Riset: budi");
  });
});

describe("mergeContactTags", () => {
  it("menggabungkan tag lama dan tag baru tanpa duplikat", () => {
    const hasil = mergeContactTags(["manual", "prospek"], [
      "riset-konstruksi",
      "lead-HOT_LEAD",
    ]);
    expect(hasil).toEqual(["manual", "prospek", "riset-konstruksi", "lead-HOT_LEAD"]);
  });

  it("tidak menggandakan tag yang sudah ada", () => {
    const hasil = mergeContactTags(["riset-konstruksi"], [
      "riset-konstruksi",
      "lead-HOT_LEAD",
    ]);
    expect(hasil).toEqual(["riset-konstruksi", "lead-HOT_LEAD"]);
  });

  it("menangani kontak tanpa tag", () => {
    expect(mergeContactTags(null, ["riset-konstruksi"])).toEqual([
      "riset-konstruksi",
    ]);
  });
});

describe("mergeLeadScore", () => {
  it("mempertahankan skor tertinggi", () => {
    expect(mergeLeadScore(80, 20)).toBe(80);
  });

  it("menaikkan skor bila nilai baru lebih besar", () => {
    expect(mergeLeadScore(20, 80)).toBe(80);
  });
});

describe("mergeContactNotes", () => {
  it("menambahkan baris baru di bawah catatan lama", () => {
    const hasil = mergeContactNotes("Catatan admin.", "Riset: bangun rumah — url");
    expect(hasil).toBe("Catatan admin.\nRiset: bangun rumah — url");
  });

  it("membuat catatan dari nol bila kontak belum punya catatan", () => {
    expect(mergeContactNotes(null, "Riset: bangun rumah")).toBe(
      "Riset: bangun rumah"
    );
  });

  it("membuang catatan kosong agar tak ada baris kosong", () => {
    expect(mergeContactNotes("Catatan admin.", "")).toBe("Catatan admin.");
  });

  it("tak menambah baris yang isinya sudah ada", () => {
    // Promotion yang dijalankan dua kali menambah catatan yang sama persis.
    // Tanpa dedup, catatan kontak menumpuk baris identik — admin jadi
    // tak tahu mana yang relevan.
    const hasil = mergeContactNotes(
      "Riset: bangun rumah — url",
      "Riset: bangun rumah — url"
    );
    expect(hasil).toBe("Riset: bangun rumah — url");
  });

  it("tetap menambahkan baris berbeda", () => {
    const hasil = mergeContactNotes(
      "Riset: bangun rumah — url1",
      "Riset: biaya renovasi — url2"
    );
    expect(hasil).toBe("Riset: bangun rumah — url1\nRiset: biaya renovasi — url2");
  });
});

describe("mergeLeadNotes", () => {
  it("menambahkan baris baru di bawah catatan lama", () => {
    const hasil = mergeLeadNotes("Skor intensi: 2", "Skor intensi: 6");
    expect(hasil).toBe("Skor intensi: 2\nSkor intensi: 6");
  });

  it("membuat catatan dari nol bila lead belum punya catatan", () => {
    expect(mergeLeadNotes(null, "Skor intensi: 6")).toBe("Skor intensi: 6");
  });
});

describe("phoneSuffixMatches", () => {
  it("mencocokkan nomor dengan format berbeda tapi digit sama", () => {
    // Format berbeda: 0812…, +62 812…, dan 62812… adalah orang yang sama.
    expect(phoneSuffixMatches("081234567890", "6281234567890")).toBe(true);
    expect(phoneSuffixMatches("+62 812-3456-7890", "6281234567890")).toBe(true);
  });

  it("mencocokkan nomor 10 digit terakhir yang sama", () => {
    expect(phoneSuffixMatches("081234567890", "6281234567890")).toBe(true);
    expect(phoneSuffixMatches("6289991234567890", "6281234567890")).toBe(true);
  });

  it("tidak mencocokkan nomor yang berbeda", () => {
    expect(phoneSuffixMatches("081299999999", "6281234567890")).toBe(false);
  });

  it("tidak mencocokkan bila salah satu nomor kosong", () => {
    expect(phoneSuffixMatches(null, "6281234567890")).toBe(false);
    expect(phoneSuffixMatches("6281234567890", null)).toBe(false);
    expect(phoneSuffixMatches("", "6281234567890")).toBe(false);
  });

  it("tidak mencocokkan nomor yang terlalu pendek", () => {
    expect(phoneSuffixMatches("123", "6281234567890")).toBe(false);
  });
});
