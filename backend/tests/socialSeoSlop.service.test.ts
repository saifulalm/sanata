/**
 * REGRESI DETEKSI AI SLOP.
 *
 * Heuristik murni & deterministik — tanpa LLM, tanpa jaringan.
 */

import { describe, expect, it } from "vitest";
import { detectSlop } from "@/services/socialSeoSlop.service";

describe("detectSlop — caption bersih", () => {
  it("tidak menandai caption spesifik sebagai generik", () => {
    const hasil = detectSlop(
      "Renovasi dapur rumah Ibu di Bekasi selesai 12 hari, biaya Rp 8 juta, garansi 2 tahun."
    );
    expect(hasil.flagged).toBe(false);
    expect(hasil.level).toBe("bersih");
  });

  it("tidak menandai caption yang menyebut angka dan kota", () => {
    const hasil = detectSlop("Pengecoran lantai 2 rumah di Bandung, 45 juta, 3 minggu.");
    expect(hasil.findings.some((f) => f.id === "noSpecificDetail")).toBe(false);
  });
});

describe("detectSlop — pembuka generik", () => {
  it("menandai pembuka generik", () => {
    const hasil = detectSlop("Here's what nobody tells you about renovasi rumah. Biaya 5 juta.");
    const finding = hasil.findings.find((f) => f.id === "openingGeneric");
    expect(finding).toBeTruthy();
  });

  it("menandai pembuka 'In today's world'", () => {
    const hasil = detectSlop("In today's world, everyone knows rumah harus nyaman. Biaya 5 juta.");
    expect(hasil.findings.some((f) => f.id === "openingGeneric")).toBe(true);
  });
});

describe("detectSlop — frasa filler AI", () => {
  it("menandai frasa filler generik", () => {
    const hasil = detectSlop(
      "Dalam dunia konstruksi yang semakin berkembang, kami hadir untuk membantu Anda."
    );
    expect(hasil.findings.some((f) => f.id === "genericPhrase")).toBe(true);
  });
});

describe("detectSlop — tanpa detail spesifik", () => {
  it("menandai caption tanpa angka, nominal, atau objek bangunan", () => {
    const hasil = detectSlop("Kami menyediakan jasa konstruksi terbaik untuk Anda.");
    expect(hasil.findings.some((f) => f.id === "noSpecificDetail")).toBe(true);
  });
});

describe("detectSlop — kemiripan dengan post terbaik", () => {
  it("menandai caption yang terlalu mirip post sebelumnya", () => {
    const caption =
      "Renovasi dapur rumah Ibu di Bekasi selesai 12 hari dengan biaya Rp 8 juta dan garansi 2 tahun.";
    const hasil = detectSlop(caption, {
      bestPreviousCaptions: [caption],
    });
    expect(hasil.findings.some((f) => f.id === "tooUniform")).toBe(true);
  });

  it("tidak menandai caption yang berbeda dari post sebelumnya", () => {
    const hasil = detectSlop("Pengecoran lantai 2 rumah di Bandung, 45 juta, 3 minggu.", {
      bestPreviousCaptions: ["Renovasi dapur rumah Ibu di Bekasi selesai 12 hari, biaya Rp 8 juta."],
    });
    expect(hasil.findings.some((f) => f.id === "tooUniform")).toBe(false);
  });
});

describe("detectSlop — level & skor", () => {
  it("skor berada di rentang 0-100", () => {
    const hasil = detectSlop("Halo dunia");
    expect(hasil.score).toBeGreaterThanOrEqual(0);
    expect(hasil.score).toBeLessThanOrEqual(100);
  });

  it("caption generik mendapat level generik", () => {
    const hasil = detectSlop(
      "Dalam dunia konstruksi yang semakin berkembang, kami hadir untuk membantu Anda. Here's what nobody tells you about renovasi."
    );
    expect(hasil.level).toBe("generik");
    expect(hasil.flagged).toBe(true);
  });

  it("tidak melempar error untuk caption kosong", () => {
    const hasil = detectSlop("");
    expect(hasil.level).toBe("bersih");
  });
});
