import { describe, expect, it } from "vitest";
import {
  BRAND_FALLBACKS,
  buildBrandOverrides,
  buildBrandStyle,
} from "@/lib/brandOverrides";

/**
 * Token warna asli di `app/globals.css` (blok `@theme`).
 *
 * Nilai ini adalah kontrak: kalau override brand mengubah salah satunya,
 * tampilan situs berubah padahal admin belum menyentuh apa pun.
 */
const CSS_SCALE: Record<number, string> = {
  50: "#FAF6F0",
  100: "#F2E6D6",
  200: "#E6CEAF",
  300: "#D4B98C",
  400: "#C9AD82",
  500: "#B89A6F",
  600: "#9A7D54",
  700: "#7C6343",
  800: "#5E4932",
  900: "#402F21",
  950: "#221810",
};

/** Warna teks mode terang yang ada di `app/globals.css`. */
const CSS_LIGHT_TEXT = {
  text100: "#3B2C16",
  text200: "#6E5630",
  text300: "#5F4A28",
  text400: "#4A381F",
  alpha20: "#8A6E3F",
  alpha40: "#6E5630",
  alpha60: "#5A4526",
  alpha80: "#4A381F",
  hover400: "#2A1E0D",
  hover300: "#3B2C16",
  hover200: "#4A381F",
};

describe("buildBrandOverrides", () => {
  it("menghasilkan skala aksen yang identik dengan token CSS saat warna bawaan dipakai", () => {
    const result = buildBrandOverrides({});

    for (const [step, expected] of Object.entries(CSS_SCALE)) {
      expect(result.accentScale[Number(step)]).toBe(expected);
    }
  });

  it("menghasilkan warna teks mode terang yang identik dengan CSS saat warna bawaan dipakai", () => {
    const result = buildBrandOverrides({});

    for (const [key, expected] of Object.entries(CSS_LIGHT_TEXT)) {
      expect(
        result.lightTextAccent[key as keyof typeof CSS_LIGHT_TEXT],
      ).toBe(expected);
    }
  });

  it("menurunkan seluruh skala aksen ketika warna dasar diganti", () => {
    const result = buildBrandOverrides({ "brand.primary_color": "#ABCDEF" });

    // Token dasar harus persis warna yang diminta admin.
    expect(result.accentScale[400]).toBe("#ABCDEF");

    // Token lain harus ikut berubah — kalau tidak, teks aksen (yang memakai
    // `text-desert-200`/`300`) tetap memakai warna desert lama.
    const otherSteps = Object.keys(CSS_SCALE)
      .map(Number)
      .filter((step) => step !== 400);
    for (const step of otherSteps) {
      expect(result.accentScale[step]).not.toBe(CSS_SCALE[step]);
    }
  });

  it("menurunkan warna teks mode terang ketika warna dasar diganti", () => {
    const result = buildBrandOverrides({ "brand.primary_color": "#ABCDEF" });

    for (const [key, expected] of Object.entries(CSS_LIGHT_TEXT)) {
      expect(result.lightTextAccent[key as keyof typeof CSS_LIGHT_TEXT]).not.toBe(
        expected,
      );
    }
  });

  it("menolak warna tak valid dan kembali ke nilai bawaan", () => {
    const result = buildBrandOverrides({
      "brand.primary_color": "red; } body { display:none",
    });

    expect(result.primaryColor).toBe(BRAND_FALLBACKS.primaryColor);
  });

  it("menerjemahkan hex 3 digit ke bentuk 6 digit", () => {
    const result = buildBrandOverrides({ "brand.primary_color": "#ABC" });
    expect(result.primaryColor).toBe("#AABBCC");
  });

  it("menolak bobot font di luar rentang CSS", () => {
    expect(
      buildBrandOverrides({ "brand.font_weight_headline": "9999" })
        .fontWeightHeadline,
    ).toBe(BRAND_FALLBACKS.fontWeightHeadline);

    expect(
      buildBrandOverrides({ "brand.font_weight_headline": "0" })
        .fontWeightHeadline,
    ).toBe(BRAND_FALLBACKS.fontWeightHeadline);

    expect(
      buildBrandOverrides({ "brand.font_weight_headline": "900" })
        .fontWeightHeadline,
    ).toBe("900");
  });

  it("membersihkan nama font dari karakter berbahaya", () => {
    const result = buildBrandOverrides({
      "brand.font_display": 'Arial"; } body { display:none; } .x { font-family: "X',
    });

    expect(result.fontDisplay).not.toContain('"');
    expect(result.fontDisplay).not.toContain("}");
    expect(result.fontDisplay).not.toContain(";");
  });
});

describe("buildBrandStyle", () => {
  it("menuliskan seluruh token skala aksen", () => {
    const style = buildBrandStyle(buildBrandOverrides({}));

    for (const [step, expected] of Object.entries(CSS_SCALE)) {
      expect(style).toContain(`--color-desert-${step}: ${expected};`);
    }
  });

  it("menuliskan override warna teks mode terang", () => {
    const style = buildBrandStyle(buildBrandOverrides({}));

    expect(style).toContain(".text-desert-300");
    expect(style).toContain(CSS_LIGHT_TEXT.text300);
    expect(style).toContain(CSS_LIGHT_TEXT.hover400);
  });

  it("menuliskan override di luar .public-layout supaya tak ditimpa blok mode terang", () => {
    const style = buildBrandStyle(buildBrandOverrides({}));

    // Override token harus di blok `:root`, bukan di dalam `.public-layout`.
    expect(style).toMatch(/:root\s*\{[\s\S]*--color-desert-400/);
    expect(style).not.toMatch(/\.public-layout\s*\{[^}]*--color-desert-400/);
  });
});
