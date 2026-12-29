import { describe, expect, it } from "vitest";
import {
  APPEARANCE_FALLBACKS,
  buildAppearanceOverrides,
  buildAppearanceStyle,
} from "@/lib/appearanceOverrides";

/**
 * Test untuk override "Tampilan & Latar".
 *
 * Fokusnya dua hal:
 *  1. Sanitasi — nilai dari database tak boleh bocor ke CSS mentah.
 *  2. Bentuk output — CSS yang dihasilkan harus valid dan mencakup token
 *     yang diharapkan `globals.css`.
 */

describe("buildAppearanceOverrides", () => {
  it("memakai fallback saat setting kosong", () => {
    const result = buildAppearanceOverrides({});

    expect(result.defaultTheme).toBe(APPEARANCE_FALLBACKS.defaultTheme);
    expect(result.surfaceBase).toBe(APPEARANCE_FALLBACKS.surfaceBase);
    expect(result.surfaceElevated).toBe(APPEARANCE_FALLBACKS.surfaceElevated);
    expect(result.surfaceDeep).toBe(APPEARANCE_FALLBACKS.surfaceDeep);
    expect(result.pattern).toBe(APPEARANCE_FALLBACKS.pattern);
    expect(result.patternOpacity).toBe(APPEARANCE_FALLBACKS.patternOpacity);
    expect(result.radius).toBe(APPEARANCE_FALLBACKS.radius);
  });

  it("menerima nilai yang sah apa adanya", () => {
    const result = buildAppearanceOverrides({
      "appearance.default_theme": "light",
      "appearance.surface_base": "#101418",
      "appearance.surface_elevated": "#1A1F22",
      "appearance.surface_deep": "#0C1012",
      "appearance.pattern": "dots",
      "appearance.pattern_opacity": "0.12",
      "appearance.radius": "18",
    });

    expect(result.defaultTheme).toBe("light");
    expect(result.surfaceBase).toBe("#101418");
    expect(result.surfaceElevated).toBe("#1A1F22");
    expect(result.surfaceDeep).toBe("#0C1012");
    expect(result.pattern).toBe("dots");
    expect(result.patternOpacity).toBe(0.12);
    expect(result.radius).toBe(18);
  });

  it("menolak warna yang bukan hex 6 digit", () => {
    const result = buildAppearanceOverrides({
      "appearance.surface_base": "red;} body{display:none",
      "appearance.surface_elevated": "#12345",
      "appearance.surface_deep": "rgb(1,2,3)",
    });

    expect(result.surfaceBase).toBe(APPEARANCE_FALLBACKS.surfaceBase);
    expect(result.surfaceElevated).toBe(APPEARANCE_FALLBACKS.surfaceElevated);
    expect(result.surfaceDeep).toBe(APPEARANCE_FALLBACKS.surfaceDeep);
  });

  it("menolak enum di luar daftar yang diizinkan", () => {
    const result = buildAppearanceOverrides({
      "appearance.default_theme": "neon",
      "appearance.pattern": "evil",
    });

    expect(result.defaultTheme).toBe(APPEARANCE_FALLBACKS.defaultTheme);
    expect(result.pattern).toBe(APPEARANCE_FALLBACKS.pattern);
  });

  it("menolak angka di luar rentang dan non-angka", () => {
    expect(
      buildAppearanceOverrides({ "appearance.pattern_opacity": "9" })
        .patternOpacity,
    ).toBe(APPEARANCE_FALLBACKS.patternOpacity);
    expect(
      buildAppearanceOverrides({ "appearance.radius": "999" }).radius,
    ).toBe(APPEARANCE_FALLBACKS.radius);
    expect(
      buildAppearanceOverrides({ "appearance.radius": "abc" }).radius,
    ).toBe(APPEARANCE_FALLBACKS.radius);
  });

  it("memotong spasi di sekeliling nilai", () => {
    const result = buildAppearanceOverrides({
      "appearance.surface_base": "  #101418  ",
      "appearance.pattern": " dots ",
    });

    expect(result.surfaceBase).toBe("#101418");
    expect(result.pattern).toBe("dots");
  });
});

describe("buildAppearanceStyle", () => {
  it("menghasilkan CSS yang memuat token permukaan dan radius", () => {
    const css = buildAppearanceStyle(
      buildAppearanceOverrides({
        "appearance.surface_base": "#101418",
        "appearance.surface_elevated": "#1A1F22",
        "appearance.surface_deep": "#0C1012",
        "appearance.radius": "18",
      }),
    );

    expect(css).toContain("--public-surface-1: #101418");
    expect(css).toContain("--public-surface-0: #1A1F22");
    expect(css).toContain("--public-surface-2: #0C1012");
    expect(css).toContain("--radius-3xl: 18px");
    // Skala radius mengikuti proporsi token Tailwind v4.
    expect(css).toContain("--radius-xl: 9px");
    expect(css).toContain("--radius-sm: 3px");
  });

  it("memakai gradient radial untuk pola dots", () => {
    const css = buildAppearanceStyle(
      buildAppearanceOverrides({
        "appearance.pattern": "dots",
        "appearance.pattern_opacity": "0.12",
      }),
    );

    expect(css).toContain("radial-gradient(circle at center");
    expect(css).toContain("--public-pattern-size: 24px 24px");
  });

  it("memakai dua gradient linear untuk pola grid", () => {
    const css = buildAppearanceStyle(
      buildAppearanceOverrides({ "appearance.pattern": "grid" }),
    );

    expect(css).toContain("linear-gradient(to right");
    expect(css).toContain("linear-gradient(to bottom");
    expect(css).toContain("--public-pattern-size: 48px 48px");
  });

  it("tidak menghasilkan layer pola saat pattern none", () => {
    const css = buildAppearanceStyle(
      buildAppearanceOverrides({ "appearance.pattern": "none" }),
    );

    expect(css).toContain("--public-pattern-image: none");
    expect(css).not.toContain("linear-gradient(to right");
    expect(css).not.toContain("radial-gradient(circle at center");
  });

  it("tidak pernah memuntahkan nilai mentah ke CSS", () => {
    const css = buildAppearanceStyle(
      buildAppearanceOverrides({
        "appearance.surface_base": "</style><script>alert(1)</script>",
        "appearance.pattern": "evil",
        "appearance.radius": "10px",
      }),
    );

    expect(css).not.toContain("script");
    expect(css).not.toContain("</style>");
    expect(css).toContain(APPEARANCE_FALLBACKS.surfaceBase);
  });
});
