/**
 * REGRESI CHECKER SOCIAL SEO.
 *
 * Modul murni: tanpa Prisma, tanpa jaringan, tanpa fs.
 */

import { describe, expect, it } from "vitest";
import {
  analyzeSocialSeo,
  socialSeoAllPlatforms,
  socialSeoPlatformSpecs,
} from "@/services/socialSeo.service";

describe("socialSeoPlatformSpecs", () => {
  it("mencakup enam platform", () => {
    expect(socialSeoAllPlatforms()).toHaveLength(6);
  });

  it("Instagram punya field caption, alt text, name field, dan bio", () => {
    const keys = socialSeoPlatformSpecs("instagram").map((s) => s.key);
    expect(keys).toContain("caption");
    expect(keys).toContain("altText");
    expect(keys).toContain("nameField");
    expect(keys).toContain("bio");
  });

  it("Instagram membatasi hashtag di 5", () => {
    const spec = socialSeoPlatformSpecs("instagram").find((s) => s.key === "caption");
    expect(spec?.maxHashtags).toBe(5);
  });

  it("Threads membatasi hashtag di 3", () => {
    const spec = socialSeoPlatformSpecs("threads").find((s) => s.key === "postBody");
    expect(spec?.maxHashtags).toBe(3);
  });

  it("YouTube wajibkan title dan description", () => {
    const keys = socialSeoPlatformSpecs("youtube").map((s) => s.key);
    expect(keys).toContain("title");
    expect(keys).toContain("description");
  });

  it("LinkedIn wajibkan headline dan about", () => {
    const keys = socialSeoPlatformSpecs("linkedin").map((s) => s.key);
    expect(keys).toContain("headline");
    expect(keys).toContain("about");
  });
});

describe("analyzeSocialSeo — kelengkapan field", () => {
  it("menandai field wajib kosong sebagai bad", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    const altText = hasil.checks.find((c) => c.id === "altText");
    expect(altText?.status).toBe("bad");
  });

  it("menandai field opsional kosong sebagai warning", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur",
      altText: "Dapur sebelum dan sesudah renovasi",
    });
    const nameField = hasil.checks.find((c) => c.id === "nameField");
    expect(nameField?.status).toBe("warning");
  });

  it("memberi bad bila caption kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "" });
    const caption = hasil.checks.find((c) => c.id === "caption");
    expect(caption?.status).toBe("bad");
  });

  it("memberi bad bila postBody Threads kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "threads" });
    const postBody = hasil.checks.find((c) => c.id === "postBody");
    expect(postBody?.status).toBe("bad");
  });

  it("memberi bad bila caption hanya berisi emoji", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "🏠✨🔥" });
    const caption = hasil.checks.find((c) => c.id === "caption");
    expect(caption?.status).toBe("bad");
  });
});

describe("analyzeSocialSeo — batas hashtag", () => {
  it("memberi warning bila hashtag melebihi 5 di Instagram", () => {
    const caption = "Renovasi dapur #a #b #c #d #e #f";
    const hasil = analyzeSocialSeo({ platform: "instagram", caption });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("warning");
  });

  it("tidak memberi warning bila hashtag tepat 5 di Instagram", () => {
    const caption = "Renovasi dapur #a #b #c #d #e";
    const hasil = analyzeSocialSeo({ platform: "instagram", caption });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("good");
  });

  it("memberi warning bila hashtag melebihi 3 di Threads", () => {
    const hasil = analyzeSocialSeo({ platform: "threads", postBody: "Renovasi dapur #a #b #c #d" });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("warning");
  });
});

describe("analyzeSocialSeo — fokus keyword", () => {
  it("memberi warning bila caption membahas lebih dari satu topik", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai. Sekarang giliran renovasi kamar.",
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordFocus");
    expect(check?.status).toBe("warning");
  });

  it("memberi good bila caption satu frasa utama", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai 12 hari, Rp 8 juta.",
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordFocus");
    expect(check?.status).toBe("good");
  });

  it("tidak memunculkan check keyword bila primaryKeyword kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    expect(hasil.checks.some((c) => c.id === "keywordFocus")).toBe(false);
  });
});

describe("analyzeSocialSeo — batas panjang YouTube", () => {
  it("memberi warning bila description di bawah 140 karakter", () => {
    const hasil = analyzeSocialSeo({
      platform: "youtube",
      title: "Renovasi Dapur 12 Hari",
      description: "Pendek.",
    });
    const check = hasil.checks.find((c) => c.id === "description");
    expect(check?.status).toBe("warning");
  });

  it("memberi warning bila keyword tak ada di 5 kata pertama title", () => {
    const hasil = analyzeSocialSeo({
      platform: "youtube",
      title: "Proses renovasi dapur sederhana 2026",
      description: "x".repeat(150),
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordInTitle");
    expect(check?.status).toBe("warning");
  });
});

describe("analyzeSocialSeo — subtitle wajib untuk TikTok", () => {
  it("memberi bad bila subtitle kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "tiktok", caption: "Proses renovasi" });
    const check = hasil.checks.find((c) => c.id === "subtitle");
    expect(check?.status).toBe("bad");
  });
});

describe("analyzeSocialSeo — skor & grade", () => {
  it("skor berada di rentang 0-100", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    expect(hasil.score).toBeGreaterThanOrEqual(0);
    expect(hasil.score).toBeLessThanOrEqual(100);
  });

  it("skor konten lengkap lebih tinggi dari konten kosong", () => {
    const lengkap = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai 12 hari, Rp 8 juta. #renovasi #dapur #rumah #interior #proyek",
      altText: "Dapur sebelum dan sesudah renovasi di Bekasi",
      nameField: "Sanata Construction",
      bio: "Kontraktor rumah & renovasi di Bekasi",
      primaryKeyword: "renovasi dapur",
    });
    const kosong = analyzeSocialSeo({ platform: "instagram" });
    expect(lengkap.score).toBeGreaterThan(kosong.score);
  });
});
