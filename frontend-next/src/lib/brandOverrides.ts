/**
 * Override brand global dari CMS.
 *
 * Panel admin menyimpan beberapa setelan yang sebelumnya TIDAK PERNAH dipakai
 * kode mana pun: `brand.primary_color`, `brand.secondary_color`,
 * `brand.font_display`, dan tiga bobot font. Modul ini menerjemahkannya
 * menjadi CSS variable yang bisa dipakai Tailwind tanpa menulis ulang
 * utility class.
 *
 * Cara kerjanya:
 * - Warna: override ditulis pada elemen `html`, BUKAN di dalam
 *   `.public-layout`. Alasannya, blok `[data-theme="light"] .public-layout`
 *   menetapkan ulang beberapa token dengan spesifisitas lebih tinggi,
 *   sehingga override di dalam `.public-layout` akan ditimpanya di mode
 *   terang. Override di luar `.public-layout` tidak tersentuh blok itu.
 * - Skala warna: `brand.primary_color` adalah warna DASAR. Seluruh token
 *   `desert-*` lain diturunkan darinya lewat offset ruang OKLab — bukan
 *   hanya satu token yang diganti. Kalau hanya `--color-desert-400` yang
 *   ditimpa, teks aksen (yang memakai `text-desert-200`/`300`) tetap
 *   memakai warna lama, sehingga perubahan admin nyaris tak terlihat.
 * - Font: `brand.font_display` DISISIPKAN ke rantai `--font-display` yang
 *   sudah ada (bukan menggantinya), supaya fallback tetap utuh. Bobot font
 *   ditulis sebagai class utility terpisah — bukan menimpa
 *   `--font-weight-bold` global, karena utility `font-bold`/`font-semibold`
 *   dipakai di seluruh situs dan override global akan mengubah tipografi
 *   semua halaman, bukan cuma headline.
 */

/** Nilai bawaan — sama persis dengan token CSS bawaan, jadi nol perubahan visual. */
export const BRAND_FALLBACKS = {
  primaryColor: "#C9AD82",
  secondaryColor: "#20282C",
  fontDisplay: "Avenir",
  fontWeightHeadline: "800",
  fontWeightSubheadline: "600",
  fontWeightBody: "400",
} as const;

/** Anak tangga skala warna aksen (prefix `desert`). */
const ACCENT_SCALE = [
  50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
] as const;

/**
 * Warna asli skala desert — dipakai sebagai acuan offset.
 *
 * Token `--color-desert-400` di `globals.css` adalah warna DASAR; sisanya
 * diturunkan darinya. Acuan ini harus selalu sama dengan nilai di CSS.
 */
const REFERENCE_ACCENT_SCALE: Record<number, string> = {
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

/**
 * Warna teks aksen di mode terang.
 *
 * Mode terang memakai tinta gelap di atas latar terang, jadi override class
 * `.text-desert-*` memakai nilai tersendiri — bukan token scale. Semua nilai
 * di sini diturunkan dari warna dasar yang sama lewat offset OKLab, agar
 * tetap konsisten kalau admin mengganti warna brand.
 */
const LIGHT_TEXT_ACCENT = {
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
} as const;

/* ── Ruang warna OKLab ──────────────────────────────────────────────────
 *
 * Dipakai karena ruang ini perseptual: offset lightness yang sama
 * menghasilkan jarak visual yang sama untuk warna apa pun. Ruang HSL akan
 * membuat turunan terang/gelap jadi tak seimbang kalau hue-nya berubah.
 * ──────────────────────────────────────────────────────────────────────── */

type Oklab = readonly [number, number, number];

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  // Huruf besar supaya hasilnya identik byte-per-byte dengan token di
  // `globals.css` — beda kapital saja sudah cukup untuk gagal di perbandingan.
  return `#${[r, g, b]
    .map((v) => clamp(v).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel: number): number {
  const c = channel;
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return v * 255;
}

function hexToOklab(hex: string): Oklab {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear) as [
    number,
    number,
    number,
  ];

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  return [
    0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot,
    1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot,
    0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot,
  ];
}

function oklabToHex([L, a, b]: Oklab): string {
  const lRoot = L + 0.3963377774 * a + 0.2158037573 * b;
  const mRoot = L - 0.1055613458 * a - 0.0638541728 * b;
  const sRoot = L - 0.0894841775 * a - 1.291485548 * b;

  const l = lRoot ** 3;
  const m = mRoot ** 3;
  const s = sRoot ** 3;

  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return rgbToHex(linearToSrgb(r), linearToSrgb(g), linearToSrgb(bl));
}

/** Offset warna terhadap acuan, dalam ruang OKLab. */
function offsetFrom(reference: string, color: string): Oklab {
  const [rL, rA, rB] = hexToOklab(reference);
  const [cL, cA, cB] = hexToOklab(color);
  return [cL - rL, cA - rA, cB - rB];
}

/** Terapkan offset terhadap warna baru. */
function applyOffset(color: string, offset: Oklab): string {
  const [L, a, b] = hexToOklab(color);
  return oklabToHex([L + offset[0], a + offset[1], b + offset[2]]);
}

/**
 * Validasi warna hex.
 *
 * Nilai dari database disisipkan ke dalam tag `<style>`, jadi harus dibatasi
 * ketat — string sembarang bisa menutup blok CSS dan menyisipkan aturan lain.
 */
function sanitizeHex(value: string | undefined, fallback: string): string {
  const candidate = (value ?? "").trim();
  if (/^#[0-9a-fA-F]{3}$/.test(candidate)) {
    // Bentuk 3 digit (`#ABC`) diperluas ke 6 digit.
    return `#${candidate
      .slice(1)
      .split("")
      .map((c) => c + c)
      .join("")}`;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(candidate)) return candidate;
  return fallback;
}

/**
 * Validasi bobot font.
 *
 * Hanya angka bulat 1–1000 yang sah (rentang bobot CSS). Nilai lain
 * diabaikan agar CSS tetap valid.
 */
function sanitizeWeight(value: string | undefined, fallback: string): string {
  const candidate = (value ?? "").trim();
  if (/^\d{1,4}$/.test(candidate)) {
    const numeric = Number.parseInt(candidate, 10);
    if (numeric >= 1 && numeric <= 1000) return String(numeric);
  }
  return fallback;
}

/**
 * Bersihkan nama font.
 *
 * Nama font disisipkan ke dalam `font-family`, jadi kutip tunggal dan
 * karakter khusus yang bisa menutup nilai perlu dibuang. Huruf, angka, spasi,
 * dan tanda hubung saja yang dipertahankan.
 */
function sanitizeFontFamily(value: string | undefined, fallback: string): string {
  const candidate = (value ?? "").trim();
  const cleaned = candidate.replace(/[^A-Za-z0-9\s\-_]/g, " ").trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export interface BrandOverrides {
  primaryColor: string;
  secondaryColor: string;
  fontDisplay: string;
  fontWeightHeadline: string;
  fontWeightSubheadline: string;
  fontWeightBody: string;
  /** Skala warna aksen turunan dari `primaryColor`. */
  accentScale: Record<number, string>;
  /** Warna teks aksen di mode terang, turunan dari `primaryColor`. */
  lightTextAccent: Record<keyof typeof LIGHT_TEXT_ACCENT, string>;
}

/**
 * Bangun override brand dari setting CMS.
 *
 * Semua nilai disanitasi — data dari database tak pernah masuk ke CSS
 * tanpa diperiksa lebih dulu.
 */
export function buildBrandOverrides(
  settings: Record<string, string>,
): BrandOverrides {
  const primaryColor = sanitizeHex(
    settings["brand.primary_color"],
    BRAND_FALLBACKS.primaryColor,
  );
  const secondaryColor = sanitizeHex(
    settings["brand.secondary_color"],
    BRAND_FALLBACKS.secondaryColor,
  );

  // Skala aksen: tiap token diturunkan dari warna DASAR memakai offset
  // terhadap palet desert asli. Dengan warna bawaan hasilnya identik
  // persis dengan `globals.css` — nol perubahan visual.
  const accentScale = {} as Record<number, string>;
  for (const step of ACCENT_SCALE) {
    accentScale[step] = applyOffset(
      primaryColor,
      offsetFrom(REFERENCE_ACCENT_SCALE[400], REFERENCE_ACCENT_SCALE[step]),
    );
  }

  // Warna teks mode terang: diturunkan dari warna dasar yang sama.
  const lightTextAccent = {} as Record<
    keyof typeof LIGHT_TEXT_ACCENT,
    string
  >;
  for (const [key, value] of Object.entries(LIGHT_TEXT_ACCENT) as [
    keyof typeof LIGHT_TEXT_ACCENT,
    string,
  ][]) {
    lightTextAccent[key] = applyOffset(
      primaryColor,
      offsetFrom(REFERENCE_ACCENT_SCALE[400], value),
    );
  }

  return {
    primaryColor,
    secondaryColor,
    fontDisplay: sanitizeFontFamily(
      settings["brand.font_display"],
      BRAND_FALLBACKS.fontDisplay,
    ),
    fontWeightHeadline: sanitizeWeight(
      settings["brand.font_weight_headline"],
      BRAND_FALLBACKS.fontWeightHeadline,
    ),
    fontWeightSubheadline: sanitizeWeight(
      settings["brand.font_weight_subheadline"],
      BRAND_FALLBACKS.fontWeightSubheadline,
    ),
    fontWeightBody: sanitizeWeight(
      settings["brand.font_weight_body"],
      BRAND_FALLBACKS.fontWeightBody,
    ),
    accentScale,
    lightTextAccent,
  };
}

/**
 * Susun blok `<style>` untuk override brand.
 *
 * Override ditulis pada `html` (bukan `.public-layout`) supaya berlaku untuk
 * situs publik DAN panel admin sekaligus, dan tak ditimpa blok mode terang.
 *
 * Blok mode terang (`.text-desert-*`) ditulis ulang di sini karena nilai
 * hardcoded di `globals.css` tak bisa mengikuti `brand.primary_color`.
 */
export function buildBrandStyle(overrides: BrandOverrides): string {
  const scale = overrides.accentScale;
  const light = overrides.lightTextAccent;

  const scaleVars = ACCENT_SCALE.map(
    (step) => `  --color-desert-${step}: ${scale[step]};`,
  ).join("\n");

  return `
:root {
${scaleVars}
  --color-charcoal-600: ${overrides.secondaryColor};
  --color-brand-accent: ${overrides.primaryColor};
  --font-display: "${overrides.fontDisplay}", var(--font-avenir), ui-sans-serif, system-ui, sans-serif;
  --font-body: "${overrides.fontDisplay}", var(--font-avenir), ui-sans-serif, system-ui, sans-serif;
  --brand-weight-headline: ${overrides.fontWeightHeadline};
  --brand-weight-subheadline: ${overrides.fontWeightSubheadline};
  --brand-weight-body: ${overrides.fontWeightBody};
}

/*
 * Warna TEKS aksen di mode terang.
 *
 * Block ini menggantikan nilai hardcoded di globals.css supaya tinta gelap
 * yang dipakai di atas latar terang ikut mengikuti \`brand.primary_color\`.
 * Tanpa ini, teks aksen di mode terang tetap memakai warna desert lama
 * walau token scale-nya sudah diganti.
 */
[data-theme="light"] .public-layout .text-desert-100 {
  color: ${light.text100};
}
[data-theme="light"] .public-layout .text-desert-200 {
  color: ${light.text200};
}
[data-theme="light"] .public-layout .text-desert-300 {
  color: ${light.text300};
}
[data-theme="light"] .public-layout .text-desert-400 {
  color: ${light.text400};
}
[data-theme="light"] .public-layout .text-desert-400\\/20 {
  color: ${light.alpha20};
}
[data-theme="light"] .public-layout .text-desert-400\\/40 {
  color: ${light.alpha40};
}
[data-theme="light"] .public-layout .text-desert-400\\/60 {
  color: ${light.alpha60};
}
[data-theme="light"] .public-layout .text-desert-400\\/80 {
  color: ${light.alpha80};
}
[data-theme="light"] .public-layout .hover\\:text-desert-400:hover,
[data-theme="light"] .public-layout .group-hover\\:text-desert-400:hover {
  color: ${light.hover400};
}
[data-theme="light"] .public-layout .hover\\:text-desert-300:hover,
[data-theme="light"] .public-layout .group-hover\\:text-desert-300:hover {
  color: ${light.hover300};
}
[data-theme="light"] .public-layout .hover\\:text-desert-200:hover,
[data-theme="light"] .public-layout .group-hover\\:text-desert-200:hover {
  color: ${light.hover200};
}
`.trim();
}
