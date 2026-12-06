import { describe, expect, it } from "vitest";
import { normalizeSiteUrl } from "@/lib/seo";

/**
 * Normalisasi URL kanonik situs.
 *
 * Nilai `seo.site_url` dari CMS dipakai `new URL()` di root layout
 * (`metadataBase`). Nilai yang tak bisa di-parse membuat root layout melempar
 * `TypeError: Invalid URL` — yang menjatuhkan SELURUH situs (halaman publik
 * DAN panel admin membalas 500), sehingga admin tak bisa memperbaikinya dari
 * panel karena panelnya ikut mati.
 */
describe("normalizeSiteUrl", () => {
  const fallback = "https://sanatagroup.id";

  it("mempertahankan URL https yang sudah sah", () => {
    expect(normalizeSiteUrl("https://sanatagroup.id", fallback)).toBe("https://sanatagroup.id");
  });

  it("menambahkan skema https pada domain polos", () => {
    // Inilah bentuk yang menjatuhkan situs: `new URL("sanatagroup.id")` melempar.
    expect(() => new URL("sanatagroup.id")).toThrow();
    expect(normalizeSiteUrl("sanatagroup.id", fallback)).toBe("https://sanatagroup.id");
  });

  it("mempertahankan skema http yang eksplisit", () => {
    expect(normalizeSiteUrl("http://localhost:5001", fallback)).toBe("http://localhost:5001");
  });

  it("membuang slash akhir", () => {
    expect(normalizeSiteUrl("https://sanatagroup.id/", fallback)).toBe("https://sanatagroup.id");
    expect(normalizeSiteUrl("https://sanatagroup.id///", fallback)).toBe("https://sanatagroup.id");
  });

  it("mempertahankan path untuk instalasi di sub-path", () => {
    expect(normalizeSiteUrl("https://example.com/site/", fallback)).toBe("https://example.com/site");
  });

  it("jatuh ke nilai bawaan saat nilai kosong", () => {
    expect(normalizeSiteUrl("", fallback)).toBe(fallback);
    expect(normalizeSiteUrl("   ", fallback)).toBe(fallback);
  });

  it("jatuh ke nilai bawaan untuk skema berbahaya", () => {
    // `javascript:` bisa jadi vektor XSS bila masuk ke metadata/canonical.
    expect(normalizeSiteUrl("javascript:alert(1)", fallback)).toBe(fallback);
    expect(normalizeSiteUrl("data:text/html,<script>", fallback)).toBe(fallback);
  });

  it("jatuh ke nilai bawaan untuk host tak valid", () => {
    expect(normalizeSiteUrl("https://", fallback)).toBe(fallback);
    expect(normalizeSiteUrl("https:// ", fallback)).toBe(fallback);
  });

  it("jatuh ke nilai bawaan untuk skema tanpa host", () => {
    // Tanpa cek host, `new URL("https:")` menjadi `https://https`.
    expect(normalizeSiteUrl("https:", fallback)).toBe(fallback);
    expect(normalizeSiteUrl("https://https", fallback)).toBe(fallback);
  });

  it("menerima localhost dan alamat IP", () => {
    expect(normalizeSiteUrl("http://localhost:5001", fallback)).toBe("http://localhost:5001");
    expect(normalizeSiteUrl("http://127.0.0.1:5000", fallback)).toBe("http://127.0.0.1:5000");
  });

  it("selalu menghasilkan URL yang bisa di-parse untuk input apa pun", () => {
    const inputs = [
      "sanatagroup.id",
      "https://sanatagroup.id",
      "http://localhost:5001",
      "javascript:alert(1)",
      "",
      "   ",
      "https://",
      "  https://sanatagroup.id/  ",
    ];
    for (const input of inputs) {
      const result = normalizeSiteUrl(input, fallback);
      expect(() => new URL(result)).not.toThrow();
      expect(result.startsWith("http://") || result.startsWith("https://")).toBe(true);
    }
  });
});
