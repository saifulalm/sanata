import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { navGroups, findNavHref, searchNav } from "./navRegistry";

/**
 * Berkas list QC dibaca statis supaya tersinkron dengan implementasi nyata.
 * Rute detail QC ada di /(dashboard)/workforce/qc/[id], jadi polanya ditulis
 * longgar terhadap prefiks path.
 */
const qcListSource = readFileSync(
  join(process.cwd(), "src/app/admin/(dashboard)/workforce/qc", "QcList.tsx"),
  "utf-8"
);
const qcPageContainsDetailLink = /href=\{`\/admin\/(?:workforce\/)?qc\/\$\{[^}]+\}`\}/.test(
  qcListSource
);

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
    expect(item?.label).toBe("Publikasi Sosial");
  });

  test("findNavHref mengembalikan undefined untuk href asing", () => {
    expect(findNavHref("/admin/tidak-ada")).toBeUndefined();
  });

  test("searchNav mencocokkan label dan keywords", () => {
    const byLabel = searchNav("publikasi sosial");
    expect(byLabel.some((item) => item.href === "/admin/social-media")).toBe(true);

    // Alias lama harus tetap menemukan halaman publikasi, bukan hanya
    // Konektivitas, supaya admin lama tidak tersesat.
    const byAlias = searchNav("media sosial");
    expect(byAlias.some((item) => item.href === "/admin/social-media")).toBe(true);
    expect(byAlias.some((item) => item.href === "/admin/devices")).toBe(true);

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

  test("memuat entri Peminjaman Alat dan detail QC yang punya halaman", () => {
    const peminjaman = findNavHref("/admin/workforce/loans");
    expect(peminjaman).toBeDefined();
    expect(peminjaman?.label).toBe("Peminjaman Alat");

    // Detail QC punya halaman (/admin/qc/:id) tapi tak bisa dijangkau
    // dari daftar QC — tanpa tautan di situ, halaman itu effectively mati.
    expect(findNavHref("/admin/qc")).toBeUndefined();
  });

  test("halaman QC punya tautan ke detail QC", () => {
    expect(qcPageContainsDetailLink).toBe(true);
  });

  test("konektivitas hanya memakai satu tujuan pengelolaan", () => {
    const devices = findNavHref("/admin/devices");
    expect(devices?.label).toBe("Konektivitas");
    expect(searchNav("konektivitas").some((item) => item.href === "/admin/devices")).toBe(true);
  });
});
