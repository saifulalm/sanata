import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Peta situs publik.
 *
 * Footer menaut "Peta Situs" ke /sitemap, tapi sebelumnya hanya ada metadata
 * route /sitemap.xml — jadi tautan footer selalu 404. Test ini mengunci bahwa
 * halaman /sitemap ada dan memuat tautan halaman publik.
 *
 * Bentuk data di sini mengikuti bentuk SEBENARNYA `@/lib/seo`:
 * - `getSitemapEntries()` → `SitemapEntry` = { slug, type, updatedAt, publishedAt }
 * - `getIndexableCatalogEntries()` → `IndexableProduct` = { slug, updatedAt, name? }
 */

const getSitemapEntries = vi.fn(async () => [
  {
    slug: "renovasi-rumah",
    type: "POST" as const,
    updatedAt: "2026-12-01T00:00:00.000Z",
    publishedAt: "2026-12-01T00:00:00.000Z",
  },
]);

const getIndexableCatalogEntries = vi.fn(async () => [
  {
    slug: "sanata-services",
    name: "SANATA Services",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
]);

vi.mock("@/lib/seo", () => ({
  getSitemapEntries: () => getSitemapEntries(),
  getIndexableCatalogEntries: () => getIndexableCatalogEntries(),
}));

import SitemapPage from "./page";

describe("halaman Peta Situs", () => {
  test("merender tautan ke halaman statis, artikel, layanan, dan proyek", async () => {
    const ui = await SitemapPage();
    render(ui);

    expect(screen.getByText(/peta situs/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About Us" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "renovasi-rumah" })).toBeTruthy();
    // Katalog muncul di dua seksi (Layanan & Proyek), jadi ada dua tautan.
    const catalogLinks = screen.getAllByRole("link", { name: "SANATA Services" });
    expect(catalogLinks.length).toBe(2);
    expect(catalogLinks.map((el) => el.getAttribute("href")).sort()).toEqual([
      "/projects/sanata-services",
      "/services/sanata-services",
    ]);
  });

  test("mengelompokkan tautan di dalam landmark navigasi", async () => {
    const ui = await SitemapPage();
    render(ui);

    // Pembaca layar harus bisa mengidentifikasi daftar tautan peta situs
    // sebagai landmark navigasi, bukan sekadar daftar biasa.
    const nav = screen.getByRole("navigation", { name: /peta situs/i });
    expect(nav).toBeTruthy();
    expect(nav.querySelectorAll("h2").length).toBe(4);
  });

  test("entri katalog tanpa nama tetap tampil dengan label slug", async () => {
    getIndexableCatalogEntries.mockResolvedValueOnce([
      { slug: "proyek-tanpa-nama", updatedAt: "2026-12-01T00:00:00.000Z" },
    ] as never);

    const ui = await SitemapPage();
    render(ui);

    const fallbackLinks = screen.getAllByRole("link", { name: "proyek-tanpa-nama" });
    expect(fallbackLinks.length).toBe(2);
    expect(fallbackLinks.map((el) => el.getAttribute("href")).sort()).toEqual([
      "/projects/proyek-tanpa-nama",
      "/services/proyek-tanpa-nama",
    ]);
  });
});
