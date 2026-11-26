import { describe, expect, it } from "vitest";
import {
  researchSearchSchema,
  researchSourceCreateSchema,
  researchSourceUpdateSchema,
} from "@/validators/socialResearch.validator";

/**
 * Test validator endpoint riset konstruksi.
 *
 * Validasi adalah lapisan pertama yang menahan input buruk sebelum
 * sampai ke service — jadi diuji langsung tanpa mock.
 */
describe("researchSearchSchema", () => {
  it("menerima kata kunci yang valid", () => {
    const parsed = researchSearchSchema.parse({ keyword: "biaya bangun rumah" });
    expect(parsed.keyword).toBe("biaya bangun rumah");
  });

  it("menolak kata kunci terlalu pendek", () => {
    expect(() => researchSearchSchema.parse({ keyword: "a" })).toThrow();
  });

  it("menolak kata kunci kosong", () => {
    expect(() => researchSearchSchema.parse({ keyword: "" })).toThrow();
  });

  it("mengubah limit string menjadi angka", () => {
    const parsed = researchSearchSchema.parse({ keyword: "bangun", limit: "25" });
    expect(parsed.limit).toBe(25);
  });

  it("menolak limit di luar rentang", () => {
    expect(() =>
      researchSearchSchema.parse({ keyword: "bangun", limit: 500 })
    ).toThrow();
  });

  it("memakai ekspansi sebagai default", () => {
    const parsed = researchSearchSchema.parse({ keyword: "bangun" });
    expect(parsed.expand).toBe(true);
  });

  it("menerima daftar id sumber", () => {
    const parsed = researchSearchSchema.parse({
      keyword: "bangun",
      sourceIds: ["a", "b"],
    });
    expect(parsed.sourceIds).toHaveLength(2);
  });
});

describe("researchSourceCreateSchema", () => {
  it("menerima sumber Telegram", () => {
    const parsed = researchSourceCreateSchema.parse({
      kind: "TELEGRAM_CHANNEL",
      name: "Sudutsipil",
      identifier: "@sudutsipil",
    });
    expect(parsed.kind).toBe("TELEGRAM_CHANNEL");
  });

  it("menolak jenis sumber yang tidak dikenal", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "TIKTOK",
        name: "X",
        identifier: "x",
      })
    ).toThrow();
  });

  it("menolak nama kosong", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "RSS_FEED",
        name: "",
        identifier: "https://contoh.id/feed",
      })
    ).toThrow();
  });

  it("menolak identifier kosong", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "RSS_FEED",
        name: "Feed",
        identifier: "",
      })
    ).toThrow();
  });

  it("menolak feed RSS yang bukan URL http/https", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "RSS_FEED",
        name: "Feed",
        identifier: "bukan-url",
      })
    ).toThrow();
  });

  it("menolak feed RSS dengan skema berbahaya", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "RSS_FEED",
        name: "Feed",
        identifier: "file:///etc/passwd",
      })
    ).toThrow();
  });

  it("menerima feed RSS yang berupa URL lengkap", () => {
    const parsed = researchSourceCreateSchema.parse({
      kind: "RSS_FEED",
      name: "Feed Bangun Rumah",
      identifier: "https://www.bangunrumah.com/feed/",
    });
    expect(parsed.identifier).toBe("https://www.bangunrumah.com/feed/");
  });

  it("menolak identifier handle yang tak valid", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "TELEGRAM_CHANNEL",
        name: " channel ",
        identifier: "https://t.me/s/channel",
      })
    ).toThrow();
  });

  it("menolak penambahan Bing News sebagai sumber terkonfigurasi", () => {
    expect(() =>
      researchSourceCreateSchema.parse({
        kind: "BING_NEWS",
        name: "Bing",
        identifier: "bing",
      })
    ).toThrow();
  });
});

describe("researchSourceUpdateSchema", () => {
  it("menerima pembaruan sebagian", () => {
    const parsed = researchSourceUpdateSchema.parse({ isEnabled: false });
    expect(parsed.isEnabled).toBe(false);
  });

  it("menerima pembaruan kosong", () => {
    expect(() => researchSourceUpdateSchema.parse({})).not.toThrow();
  });
});
