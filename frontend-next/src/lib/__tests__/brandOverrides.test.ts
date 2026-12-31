import { describe, expect, it } from "vitest";
import {
  BRAND_FALLBACKS,
  RUMAMESRA_FALLBACKS,
  buildBrandOverrides,
  buildBrandStyle,
  buildRumamesraOverrides,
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
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    for (const [step, expected] of Object.entries(CSS_SCALE)) {
      expect(style).toContain(`--color-desert-${step}: ${expected};`);
    }
  });

  it("menuliskan override warna teks mode terang", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain(".text-desert-300");
    expect(style).toContain(CSS_LIGHT_TEXT.text300);
    expect(style).toContain(CSS_LIGHT_TEXT.hover400);
  });

  it("menuliskan override di luar .public-layout supaya tak ditimpa blok mode terang", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    // Override token harus di blok `:root`, bukan di dalam `.public-layout`.
    expect(style).toMatch(/:root\s*\{[\s\S]*--color-desert-400/);
    expect(style).not.toMatch(/\.public-layout\s*\{[^}]*--color-desert-400/);
  });
});

/**
 * Token warna asli di `app/globals.css` untuk skala Sage (brand RUMAMESRA).
 *
 * Nilai ini adalah kontrak: kalau override RUMAMESRA mengubah salah satunya,
 * halaman RUMAMESRA berubah padahal admin belum menyentuh apa pun.
 */
const CSS_SAGE_SCALE: Record<number, string> = {
  50: "#EFF1EE",
  100: "#D9DBD8",
  200: "#BCBFBA",
  300: "#8F948E",
  400: "#4E524C",
  500: "#343732",
  600: "#252823",
  700: "#171A15",
  800: "#0E110D",
  900: "#060905",
  950: "#020302",
};

describe("buildRumamesraOverrides", () => {
  it("menghasilkan skala Sage yang identik dengan token CSS saat warna bawaan dipakai", () => {
    const result = buildRumamesraOverrides({});

    for (const [step, expected] of Object.entries(CSS_SAGE_SCALE)) {
      expect(result.accentScale[Number(step)]).toBe(expected);
    }
  });

  it("tidak memakai skala Desert sebagai acuan", () => {
    // Aksen Desert #C9AD82 jauh lebih terang; offset sebesar itu akan
    // menghasilkan langkah terang biru dan langkah gelap hitam — bukan skala.
    const result = buildRumamesraOverrides({});
    expect(result.accentScale[50]).toBe(CSS_SAGE_SCALE[50]);
    expect(result.accentScale[950]).toBe(CSS_SAGE_SCALE[950]);
    expect(result.accentScale[50]).not.toBe(CSS_SCALE[50]);
  });

  it("menurunkan seluruh skala Sage ketika warna dasar diganti", () => {
    const result = buildRumamesraOverrides({
      "rumamesra.primary_color": "#123456",
    });

    expect(result.accentScale[400]).toBe("#123456");

    const otherSteps = Object.keys(CSS_SAGE_SCALE)
      .map(Number)
      .filter((step) => step !== 400);
    for (const step of otherSteps) {
      expect(result.accentScale[step]).not.toBe(CSS_SAGE_SCALE[step]);
    }
  });

  it("menolak warna tak valid dan kembali ke nilai bawaan", () => {
    const result = buildRumamesraOverrides({
      "rumamesra.primary_color": "sage; } body { display:none",
    });

    expect(result.primaryColor).toBe(RUMAMESRA_FALLBACKS.primaryColor);
  });

  it("tidak ikut terpengaruh oleh perubahan brand SANATA", () => {
    const result = buildRumamesraOverrides({
      "brand.primary_color": "#ABCDEF",
    });

    expect(result.primaryColor).toBe(RUMAMESRA_FALLBACKS.primaryColor);
  });
});

describe("buildBrandStyle — scope RUMAMESRA", () => {
  it("menuliskan token Sage di dalam scope .brand-rumamesra", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain(".brand-rumamesra {");
    for (const [step, expected] of Object.entries(CSS_SAGE_SCALE)) {
      expect(style).toContain(`--color-sage-${step}: ${expected};`);
    }
  });

  it("mengarahkan token desert di scope RUMAMESRA ke skala Sage", () => {
    // Komponen bersama masih memakai class `desert-*`; tanpa pengarahan ini
    // halaman RUMAMESRA akan tampil memakai aksen Desert.
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    const scope = style.slice(style.indexOf(".brand-rumamesra {"));
    expect(scope).toContain(`--color-desert-400: ${CSS_SAGE_SCALE[400]};`);
  });

  it("menuliskan tinta teks mode terang Sage untuk class desert dan sage", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain(".brand-rumamesra .text-sage-300");
    expect(style).toContain(".brand-rumamesra .text-desert-300");
  });
});

/**
 * Eyebrow (label overline di atas judul seksi).
 *
 * `.eyebrow-desert` memakai `--color-brand-accent` LANGSUNG, bukan kelas
 * `.text-desert-*`. Sebelum ada override mode terang, warnanya tetap
 * Desert terang di atas latar terang — rasio kontras ~2.0:1, di bawah
 * ambang WCAG AA 4.5:1 untuk teks 12px.
 */
describe("eyebrow di mode terang", () => {
  it("menulis override mode terang untuk .eyebrow-desert", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain('[data-theme="light"] .public-layout .eyebrow-desert');
  });

  it("memakai tinta teks mode terang, bukan warna aksen terang", () => {
    const overrides = buildBrandOverrides({});

    // Warna aksen Desert yang terang (#C9AD82) — terlalu terang untuk
    // latar terang.
    expect(overrides.lightEyebrow).not.toBe("#C9AD82");
    // Sama dengan tinta `text300` yang dipakai teks aksen lain.
    expect(overrides.lightEyebrow).toBe(overrides.lightTextAccent.text300);
  });

  it("mengikuti brand.primary_color ketika warnanya diganti", () => {
    const bawaan = buildBrandOverrides({});
    const ganti = buildBrandOverrides({ "brand.primary_color": "#ABCDEF" });

    expect(ganti.lightEyebrow).not.toBe(bawaan.lightEyebrow);
  });

  it("memakai tinta Sage di dalam scope RUMAMESRA", () => {
    const overrides = buildRumamesraOverrides({});

    expect(overrides.lightEyebrow).toBe(overrides.lightTextAccent.text300);
    expect(overrides.lightEyebrow).not.toBe("#4E524C");
  });

  it("menulis override scope RUMAMESRA yang lebih spesifik", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain(
      '[data-theme="light"] .public-layout .brand-rumamesra .eyebrow-desert',
    );
  });
});

/**
 * Teks aksen Sage di luar scope RUMAMESRA.
 *
 * `BrandPillars` dirender di beranda SANATA juga, dan memakai kelas
 * `.text-sage-*`. Tanpa override mode terang di luar scope, teks itu
 * tetap terang di atas latar terang (rasio ~3.1:1).
 */
describe("teks aksen Sage di luar scope RUMAMESRA", () => {
  it("menulis override mode terang untuk .text-sage-300", () => {
    const style = buildBrandStyle(
      buildBrandOverrides({}),
      buildRumamesraOverrides({}),
    );

    expect(style).toContain('[data-theme="light"] .public-layout .text-sage-300');
  });

  it("memakai tinta teks mode terang Sage", () => {
    const overrides = buildRumamesraOverrides({});

    expect(overrides.lightTextAccent.text300).toBe("#20231E");
  });
});
