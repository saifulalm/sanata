import { describe, expect, it } from "vitest";
import { canonicalizeUrl } from "@/services/socialResearch/url";

/**
 * Test kanonikalisasi URL untuk dedup.
 *
 * Tanpa kanonikalisasi, satu artikel yang muncul dari dua keyword dengan
 * parameter berbeda akan terhitung dua item —_panel admin jadi penuh
 * artikel kembar.
 */
describe("canonicalizeUrl", () => {
  it("membuang parameter pelacak", () => {
    const result = canonicalizeUrl("https://contoh.id/berita?utm_source=wa&utm_medium=share");
    expect(result).toBe("https://contoh.id/berita");
  });

  it("membuang slash di akhir path", () => {
    expect(canonicalizeUrl("https://contoh.id/berita/")).toBe(
      "https://contoh.id/berita"
    );
  });

  it("menyamakan huruf besar pada host", () => {
    expect(canonicalizeUrl("https://CONTOH.id/berita")).toBe(
      "https://contoh.id/berita"
    );
  });

  it("membuang hash", () => {
    expect(canonicalizeUrl("https://contoh.id/berita#bagian")).toBe(
      "https://contoh.id/berita"
    );
  });

  it("menyamakan URL yang berbeda tracker", () => {
    const a = canonicalizeUrl("https://contoh.id/berita?utm_source=wa");
    const b = canonicalizeUrl("https://contoh.id/berita?fbclid=abc");
    expect(a).toBe(b);
  });

  it("mempertahankan parameter bermakna", () => {
    expect(canonicalizeUrl("https://contoh.id/berita?id=123")).toBe(
      "https://contoh.id/berita?id=123"
    );
  });

  it("mengembalikan input apa adanya bila URL tak valid", () => {
    expect(canonicalizeUrl("bukan-url")).toBe("bukan-url");
  });

  it("mempertahankan skema", () => {
    expect(canonicalizeUrl("http://contoh.id/a")).toBe("http://contoh.id/a");
  });
});
