import { describe, expect, test } from "vitest";
import { navGroups, findNavHref, searchNav } from "./navRegistry";

/**
 * Registry menu adalah SATU sumber kebenaran definisi navigasi admin.
 *
 * Test di sini menjaga agar:
 * - tiap href unik (duplikat bikin menu ber navigasi ambigu),
 * - semua href berada di bawah /admin,
 * - pencarian drawer mobile menemukan item lewat label/keywords.
 */
describe("navRegistry", () => {
  test("menyertakan seluruh grup menu admin", () => {
    const labels = navGroups.map((group) => group.label ?? "");
    expect(labels).toContain("Sistem");
    expect(labels).toContain("Prospek");
    expect(labels).toContain("SANTRA");
  });

  test("setiap href unik dan diawali /admin", () => {
    const hrefs = navGroups.flatMap((group) => group.items.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) {
      expect(href.startsWith("/admin")).toBe(true);
    }
  });

  test("findNavHref mengembalikan item yang cocok", () => {
    const item = findNavHref("/admin/social-media");
    expect(item).toBeDefined();
    expect(item?.label).toBe("Media Sosial");
  });

  test("findNavHref mengembalikan undefined untuk href asing", () => {
    expect(findNavHref("/admin/tidak-ada")).toBeUndefined();
  });

  test("searchNav mencocokkan label dan keywords", () => {
    const byLabel = searchNav("media sosial");
    expect(byLabel.some((item) => item.href === "/admin/social-media")).toBe(true);

    const byKeyword = searchNav("qrcode");
    expect(byKeyword.length).toBeGreaterThan(0);
  });

  test("searchNav mengabaikan query kosong mengembalikan semua item", () => {
    const all = navGroups.flatMap((group) => group.items);
    expect(searchNav("").length).toBe(all.length);
  });

  test("searchNav mengembalikan array kosong untuk query tak cocok", () => {
    expect(searchNav("zzzqqqxxx")).toEqual([]);
  });
});
