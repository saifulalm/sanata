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

/**
 * Nilai bawaan — sama persis dengan token CSS bawaan, jadi nol perubahan visual.
 *
 * Bobot mengikuti pairing guideline kedua brand (SANATA hal. "PAIRING OPTIONS",
 * RUMAMESRA hal. 16 "Styles"): Headline = Avenir Black (900),
 * Sub-headline = Avenir Heavy (800), Body = Avenir Roman (400).
 *
 * Nilai lama (800/600/400) tidak sesuai guideline — `600` bahkan bukan salah
 * satu dari lima bobot Avenir yang dipakai (Light 300, Book 400, Medium 500,
 * Heavy 800, Black 900).
 */
export const BRAND_FALLBACKS = {
  primaryColor: "#C9AD82",
  secondaryColor: "#20282C",
  fontDisplay: "Avenir",
  fontWeightHeadline: "900",
  fontWeightSubheadline: "800",
  fontWeightBody: "400",
} as const;

/**
 * Nilai bawaan RUMAMESRA.
 *
 * Warna dari Brand Guideline RUMAMESRA hal. 18 "Color Palette":
 *   Sage     #4E524C  (RGB 78 82 76, CMYK 66% 53% 62% 36%)
 *   Charcoal #22282C  (RGB 34 40 44, CMYK 78% 66% 60% 66%)
 */
export const RUMAMESRA_FALLBACKS = {
  primaryColor: "#4E524C",
  secondaryColor: "#22282C",
  fontDisplay: "Avenir",
  fontWeightHeadline: "900",
  fontWeightSubheadline: "800",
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
 * Acuan skala SAGE (RUMAMESRA).
 *
 * PENTING — skala Sage TIDAK bisa memakai acuan Desert. Sage #4E524C jauh
 * lebih gelap (OKLab L=0.433) daripada Desert #C9AD82 (L=0.769), sehingga
 * offset sebesar yang dipakai Desert akan mendorong langkah terang ke biru
 * (#7591AD) dan langkah gelap ke hitam (#000000) — hasilnya bukan "skala
 * warna" sama sekali.
 *
 * Jadi skala Sage punya acuan luminansi sendiri dengan hue tetap di Sage.
 * Mekanisme runtime-nya tetap sama: offset dari `REFERENCE_SAGE_SCALE[400]`.
 */
const REFERENCE_SAGE_SCALE: Record<number, string> = {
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

/**
 * Warna eyebrow di mode terang.
 *
 * `.eyebrow-desert` (label overline di atas judul seksi) memakai
 * `--color-brand-accent` LANGSUNG, bukan kelas `.text-desert-*`. Akibatnya
 * override mode terang di bawah tak menjangkau elemen itu, dan warnanya
 * tetap Desert terang di atas latar terang — rasio kontras cuma ~2.0:1,
 * jauh di bawah ambang WCAG AA 4.5:1 untuk teks 12px.
 *
 * Nilai diambil dari `text300` — tinta aksen yang sudah dipakai untuk teks
 * aksen lain di mode terang, jadi konsisten dengan sisa halaman.
 */
const LIGHT_EYEBROW = "#5F4A28";

/**
 * Warna teks aksen SAGE di mode terang.
 *
 * Tinta gelap dengan hue tetap Sage — polanya sama dengan
 * `LIGHT_TEXT_ACCENT`, hanya berbeda rujukan luminansi.
 */
const LIGHT_TEXT_SAGE = {
  text100: "#333632",
  text200: "#272A25",
  text300: "#20231E",
  text400: "#181A16",
  alpha20: "#464944",
  alpha40: "#31342F",
  alpha60: "#242723",
  alpha80: "#181A16",
  hover400: "#0C0E0A",
  hover300: "#141713",
  hover200: "#181A16",
} as const;

/**
 * Warna eyebrow Sage di mode terang.
 *
 * Sama seperti versi Desert: tinta gelap dengan hue tetap Sage, diambil
 * dari `text300` supaya konsisten dengan teks aksen lain di scope RUMAMESRA.
 */
const LIGHT_EYEBROW_SAGE = "#20231E";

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
  /**
   * Warna eyebrow di mode terang, turunan dari `primaryColor`.
   *
   * Pisah dari `lightTextAccent` karena `.eyebrow-desert` bukan kelas
   * `.text-desert-*` — ia memakai `--color-brand-accent` langsung, jadi
   * override mode terang tak pernah menjangkau. Lihat `buildBrandStyle`.
   */
  lightEyebrow: string;
}

export interface RumamesraOverrides {
  primaryColor: string;
  secondaryColor: string;
  fontDisplay: string;
  fontWeightHeadline: string;
  fontWeightSubheadline: string;
  fontWeightBody: string;
  /** Skala warna aksen turunan dari `primaryColor`. */
  accentScale: Record<number, string>;
  /** Warna teks aksen di mode terang, turunan dari `primaryColor`. */
  lightTextAccent: Record<keyof typeof LIGHT_TEXT_SAGE, string>;
  /** Warna eyebrow di mode terang, turunan dari `primaryColor`. */
  lightEyebrow: string;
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

  // Eyebrow mode terang: tinta yang sama dengan `text300`, tapi diturunkan
  // sendiri karena `.eyebrow-desert` bukan kelas `.text-desert-*`.
  const lightEyebrow = applyOffset(
    primaryColor,
    offsetFrom(REFERENCE_ACCENT_SCALE[400], LIGHT_EYEBROW),
  );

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
    lightEyebrow,
  };
}

/**
 * Bangun override brand RUMAMESRA dari setting CMS.
 *
 * Memakai prefix `rumamesra.*` dan acuan skala SAGE — bukan skala Desert,
 * karena luminansi kedua warna itu terlalu jauh berbeda untuk memakai
 * offset yang sama (lihat `REFERENCE_SAGE_SCALE`).
 */
export function buildRumamesraOverrides(
  settings: Record<string, string>,
): RumamesraOverrides {
  const primaryColor = sanitizeHex(
    settings["rumamesra.primary_color"],
    RUMAMESRA_FALLBACKS.primaryColor,
  );
  const secondaryColor = sanitizeHex(
    settings["rumamesra.secondary_color"],
    RUMAMESRA_FALLBACKS.secondaryColor,
  );

  const accentScale = {} as Record<number, string>;
  for (const step of ACCENT_SCALE) {
    accentScale[step] = applyOffset(
      primaryColor,
      offsetFrom(REFERENCE_SAGE_SCALE[400], REFERENCE_SAGE_SCALE[step]),
    );
  }

  const lightTextAccent = {} as Record<keyof typeof LIGHT_TEXT_SAGE, string>;
  for (const [key, value] of Object.entries(LIGHT_TEXT_SAGE) as [
    keyof typeof LIGHT_TEXT_SAGE,
    string,
  ][]) {
    lightTextAccent[key] = applyOffset(
      primaryColor,
      offsetFrom(REFERENCE_SAGE_SCALE[400], value),
    );
  }

  const lightEyebrow = applyOffset(
    primaryColor,
    offsetFrom(REFERENCE_SAGE_SCALE[400], LIGHT_EYEBROW_SAGE),
  );

  return {
    primaryColor,
    secondaryColor,
    fontDisplay: sanitizeFontFamily(
      settings["rumamesra.font_display"],
      RUMAMESRA_FALLBACKS.fontDisplay,
    ),
    fontWeightHeadline: sanitizeWeight(
      settings["rumamesra.font_weight_headline"],
      RUMAMESRA_FALLBACKS.fontWeightHeadline,
    ),
    fontWeightSubheadline: sanitizeWeight(
      settings["rumamesra.font_weight_subheadline"],
      RUMAMESRA_FALLBACKS.fontWeightSubheadline,
    ),
    fontWeightBody: sanitizeWeight(
      settings["rumamesra.font_weight_body"],
      RUMAMESRA_FALLBACKS.fontWeightBody,
    ),
    accentScale,
    lightTextAccent,
    lightEyebrow,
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
export function buildBrandStyle(
  overrides: BrandOverrides,
  rumamesra: RumamesraOverrides,
): string {
  const scale = overrides.accentScale;
  const light = overrides.lightTextAccent;
  const sageScale = rumamesra.accentScale;
  const sageLight = rumamesra.lightTextAccent;

  const scaleVars = ACCENT_SCALE.map(
    (step) => `  --color-desert-${step}: ${scale[step]};`,
  ).join("\n");

  const sageVars = ACCENT_SCALE.map(
    (step) => `    --color-sage-${step}: ${sageScale[step]};`,
  ).join("\n");

  /*
   * Halaman RUMAMESRA masih memakai class `desert-*` (dari komponen yang
   * dipakai bersama dengan SANATA). Jadi di dalam scope RUMAMESRA, token
   * `desert-*` juga diarahkan ke skala Sage — tanpa ini, halaman RUMAMESRA
   * akan tampil memakai aksen Desert walau berada di dalam scope brand
   * RUMAMESRA.
   */
  const desertAsSageVars = ACCENT_SCALE.map(
    (step) => `    --color-desert-${step}: ${sageScale[step]};`,
  ).join("\n");

  /*
   * Komponen RGB dari warna aksen — dipakai pola latar ("Tampilan & Latar")
   * supaya garis/titiknya bisa diberi alpha tanpa menulis ulang warnanya.
   */
  const [accentR, accentG, accentB] = hexToRgb(overrides.primaryColor);

  return `
:root {
${scaleVars}
  --color-charcoal-600: ${overrides.secondaryColor};
  --color-brand-accent: ${overrides.primaryColor};
  --public-pattern-ink-rgb: ${accentR} ${accentG} ${accentB};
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

/*
 * Warna EYEBROW di mode terang.
 *
 * \`.eyebrow-desert\` (label overline di atas judul seksi) memakai
 * \`--color-brand-accent\` LANGSUNG, bukan kelas \`.text-desert-*\`. Karena itu
 * override di atas tak menjangkau elemen itu, dan warnanya tetap Desert
 * terang di atas latar terang — rasio kontras cuma ~2.0:1, di bawah ambang
 * WCAG AA 4.5:1 untuk teks 12px.
 *
 * Nilai diambil dari tinta \`text300\` yang sama, jadi otomatis mengikuti
 * \`brand.primary_color\` — persis seperti override teks aksen lain di atas.
 */
[data-theme="light"] .public-layout .eyebrow-desert,
[data-theme="light"] .public-layout .eyebrow-brand {
  color: ${overrides.lightEyebrow};
}

/*
 * Warna teks aksen SAGE di mode terang — di luar scope RUMAMESRA.
 *
 * Kelas \`.text-sage-*\` dipakai komponen BERSAMA (\`BrandPillars\`) yang
 * dirender di beranda SANATA juga, bukan cuma di halaman RUMAMESRA. Tanpa
 * blok ini, teks aksen Sage di beranda tetap terang di atas latar terang
 * (rasio ~3.1:1 — di bawah ambang WCAG AA 4.5:1 untuk teks 12px).
 *
 * Nilai diambil dari tinta Sage yang sama; blok di scope RUMAMESRA (lebih
 * spesifik) tetap yang menang di dalam scope.
 */
[data-theme="light"] .public-layout .text-sage-100 {
  color: ${rumamesra.lightTextAccent.text100};
}
[data-theme="light"] .public-layout .text-sage-200 {
  color: ${rumamesra.lightTextAccent.text200};
}
[data-theme="light"] .public-layout .text-sage-300 {
  color: ${rumamesra.lightTextAccent.text300};
}
[data-theme="light"] .public-layout .text-sage-400 {
  color: ${rumamesra.lightTextAccent.text400};
}
[data-theme="light"] .public-layout .hover\\:text-sage-300:hover,
[data-theme="light"] .public-layout .group-hover\\:text-sage-300:hover {
  color: ${rumamesra.lightTextAccent.hover300};
}
[data-theme="light"] .public-layout .hover\\:text-sage-200:hover,
[data-theme="light"] .public-layout .group-hover\\:text-sage-200:hover {
  color: ${rumamesra.lightTextAccent.hover200};
}

/*
 * ── Scope RUMAMESRA ─────────────────────────────────────────────────
 *
 * Palet Sage hanya berlaku di dalam elemen berclass \`.brand-rumamesra\`.
 * Halaman SANATA dan panel admin tetap memakai Desert.
 *
 * Override ditulis di \`html\` (bukan di dalam scope) karena blok
 * \`[data-theme="light"] .public-layout\` punya spesifisitas lebih tinggi dan
 * akan menimpa token yang ditulis di dalam scope.
 */
.brand-rumamesra {
${sageVars}
${desertAsSageVars}
  --color-brand-accent: ${rumamesra.primaryColor};
  --font-display: "${rumamesra.fontDisplay}", var(--font-avenir), ui-sans-serif, system-ui, sans-serif;
  --font-body: "${rumamesra.fontDisplay}", var(--font-avenir), ui-sans-serif, system-ui, sans-serif;
  --brand-weight-headline: ${rumamesra.fontWeightHeadline};
  --brand-weight-subheadline: ${rumamesra.fontWeightSubheadline};
  --brand-weight-body: ${rumamesra.fontWeightBody};
}

/*
 * Warna teks aksen Sage di mode terang — tinta gelap dengan hue tetap Sage.
 *
 * Class .text-sage-* dipakai oleh komponen khusus RUMAMESRA.
 */
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-100 {
  color: ${sageLight.text100};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-200 {
  color: ${sageLight.text200};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-300 {
  color: ${sageLight.text300};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-400 {
  color: ${sageLight.text400};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-400\\/20 {
  color: ${sageLight.alpha20};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-400\\/40 {
  color: ${sageLight.alpha40};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-400\\/60 {
  color: ${sageLight.alpha60};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-sage-400\\/80 {
  color: ${sageLight.alpha80};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-sage-400:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-sage-400:hover {
  color: ${sageLight.hover400};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-sage-300:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-sage-300:hover {
  color: ${sageLight.hover300};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-sage-200:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-sage-200:hover {
  color: ${sageLight.hover200};
}

/*
 * Class .text-desert-* dipakai komponen BERSAMA (PageHero, SectionHeading,
 * kartu Surface) yang dirender di dalam scope RUMAMESRA. Di mode terang,
 * tinta teks aksen ikut harus Sage — token .desert-*-nya sudah diarahkan ke
 * skala Sage, jadi teksnya harus konsisten dengan token itu.
 *
 * Selektor di bawah lebih spesifik daripada blok .text-desert-* mode terang
 * (karena menambah .brand-rumamesra), jadi aturan ini yang menang.
 */
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-100 {
  color: ${sageLight.text100};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-200 {
  color: ${sageLight.text200};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-300 {
  color: ${sageLight.text300};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-400 {
  color: ${sageLight.text400};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-400\\/20 {
  color: ${sageLight.alpha20};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-400\\/40 {
  color: ${sageLight.alpha40};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-400\\/60 {
  color: ${sageLight.alpha60};
}
[data-theme="light"] .public-layout .brand-rumamesra .text-desert-400\\/80 {
  color: ${sageLight.alpha80};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-desert-400:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-desert-400:hover {
  color: ${sageLight.hover400};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-desert-300:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-desert-300:hover {
  color: ${sageLight.hover300};
}
[data-theme="light"] .public-layout .brand-rumamesra .hover\\:text-desert-200:hover,
[data-theme="light"] .public-layout .brand-rumamesra .group-hover\\:text-desert-200:hover {
  color: ${sageLight.hover200};
}

/*
 * Eyebrow di scope RUMAMESRA — tinta Sage, bukan Desert.
 *
 * Selektor ini lebih spesifik daripada blok \`.eyebrow-desert\` mode terang
 * di atas (karena menambah \`.brand-rumamesra\`), jadi aturan ini yang menang.
 */
[data-theme="light"] .public-layout .brand-rumamesra .eyebrow-desert,
[data-theme="light"] .public-layout .brand-rumamesra .eyebrow-brand {
  color: ${rumamesra.lightEyebrow};
}
`.trim();
}
