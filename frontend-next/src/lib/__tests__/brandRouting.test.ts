import { describe, expect, it } from "vitest";
import { isRumamesraPath } from "@/components/ui/BrandLogo";

/**
 * Penentuan brand dari route.
 *
 * Header dan footer dirender sekali di layout publik dan dipakai bersama
 * semua halaman, jadi brand aktif hanya bisa ditentukan dari URL. Fungsi ini
 * adalah sumber kebenaran tunggal untuk keputusan "halaman ini RUMAMESRA atau
 * SANATA" — dipakai `BrandLogo` (ganti berkas logo) dan `BrandScope` (ganti
 * palet).
 */
describe("isRumamesraPath", () => {
  it("mengenali halaman RUMAMESRA", () => {
    expect(isRumamesraPath("/services/rumamesra")).toBe(true);
  });

  it("mengenali sub-halaman RUMAMESRA", () => {
    expect(isRumamesraPath("/services/rumamesra/proyek")).toBe(true);
    expect(isRumamesraPath("/services/rumamesra/")).toBe(true);
  });

  it("mengenali halaman SANATA sebagai bukan RUMAMESRA", () => {
    expect(isRumamesraPath("/services/sanata")).toBe(false);
  });

  it("tidak tertangkap prefix yang mirip", () => {
    // `/services/rumamesrafoo` adalah route berbeda — `startsWith` mentah
    // akan ikut menandainya RUMAMESRA.
    expect(isRumamesraPath("/services/rumamesrafoo")).toBe(false);
    expect(isRumamesraPath("/services/rumamesra-arsitektur")).toBe(false);
  });

  it("menganggap halaman lain sebagai SANATA", () => {
    expect(isRumamesraPath("/")).toBe(false);
    expect(isRumamesraPath("/about")).toBe(false);
    expect(isRumamesraPath("/services")).toBe(false);
  });

  it("menangani pathname kosong atau null sebagai SANATA", () => {
    expect(isRumamesraPath("")).toBe(false);
    expect(isRumamesraPath(null)).toBe(false);
  });
});
