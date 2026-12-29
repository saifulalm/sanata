/**
 * Override "Tampilan & Latar" (Appearance) dari setting CMS.
 *
 * Berbeda dengan `brandOverrides.ts` yang Barrera brand (warna aksen, font),
 * modul ini menangani HAL HAL YANG BERSIFAT PRESENTASI: warna permukaan
 * (latar), pola latar, dan radius sudut.
 *
 * Semua nilai coming dari database, jadi SETIAP nilai disanitasi di sini
 * sebelum masuk ke CSS:
 *   - warna → hex 6 digit (`#RRGGBB`) atau `transparent`,
 *   - angka → dalam rentang yang diizinkan,
 *   - pilihan → salah satu dari daftar enum.
 *
 * Nilai yang tak sah jatuh ke fallback, tak pernah diteruskan mentah.
 */

/** Nilai bawaan bila setting kosong / tak sah. */
export const APPEARANCE_FALLBACKS = {
  defaultTheme: "dark" as const,
  surfaceBase: "#12181B",
  surfaceElevated: "#1A1F22",
  surfaceDeep: "#0C1012",
  pattern: "grid" as const,
  patternOpacity: 0.06,
  radius: 24,
};

/** Pola latar yang dikenali. */
export const APPEARANCE_PATTERNS = ["grid", "dots", "none"] as const;
export type AppearancePattern = (typeof APPEARANCE_PATTERNS)[number];

/** Tema bawaan yang dikenali. */
export const APPEARANCE_THEMES = ["dark", "light"] as const;
export type AppearanceTheme = (typeof APPEARANCE_THEMES)[number];

export interface AppearanceOverrides {
  /** Tema yang dipakai pengunjung yang belum pernah memilih mode. */
  defaultTheme: AppearanceTheme;
  /** Latar utama halaman. */
  surfaceBase: string;
  /** Latar elevasi (kartu, panel). */
  surfaceElevated: string;
  /** Latar dalam (footer, area gelap). */
  surfaceDeep: string;
  /** Pola latar. */
  pattern: AppearancePattern;
  /** Kepekatan pola (0–0.3). */
  patternOpacity: number;
  /** Radius sudut (px). */
  radius: number;
}

/** Sanitasi warna: hanya hex 6 digit atau `transparent`. */
function sanitizeColor(value: string | undefined, fallback: string): string {
  const candidate = (value ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(candidate)) return candidate;
  return fallback;
}

/** Sanitasi angka dalam rentang tertentu. */
function sanitizeNumber(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const candidate = (value ?? "").trim();
  if (!candidate) return fallback;
  const parsed = Number(candidate);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed < min || parsed > max) return fallback;
  return parsed;
}

/** Sanitasi nilai enum. */
function sanitizeEnum<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T
): T {
  const candidate = (value ?? "").trim();
  return (allowed as readonly string[]).includes(candidate)
    ? (candidate as T)
    : fallback;
}

/**
 * Bangun override tampilan dari setting CMS.
 *
 * Mengembalikan objek nilai bersih — belum jadi CSS.
 */
export function buildAppearanceOverrides(
  settings: Record<string, string>
): AppearanceOverrides {
  return {
    defaultTheme: sanitizeEnum(
      settings["appearance.default_theme"],
      APPEARANCE_THEMES,
      APPEARANCE_FALLBACKS.defaultTheme
    ),
    surfaceBase: sanitizeColor(
      settings["appearance.surface_base"],
      APPEARANCE_FALLBACKS.surfaceBase
    ),
    surfaceElevated: sanitizeColor(
      settings["appearance.surface_elevated"],
      APPEARANCE_FALLBACKS.surfaceElevated
    ),
    surfaceDeep: sanitizeColor(
      settings["appearance.surface_deep"],
      APPEARANCE_FALLBACKS.surfaceDeep
    ),
    pattern: sanitizeEnum(
      settings["appearance.pattern"],
      APPEARANCE_PATTERNS,
      APPEARANCE_FALLBACKS.pattern
    ),
    patternOpacity: sanitizeNumber(
      settings["appearance.pattern_opacity"],
      APPEARANCE_FALLBACKS.patternOpacity,
      0,
      0.3
    ),
    radius: sanitizeNumber(
      settings["appearance.radius"],
      APPEARANCE_FALLBACKS.radius,
      0,
      64
    ),
  };
}

/**
 * Layer CSS untuk pola latar.
 *
 * Pola digambar lewat gradient — bukan SVG data-URI — supaya ukurannya
 * kecil dan tak perlu base64.
 *
 * Nilainya disimpan sebagai custom property, bukan digariskan langsung ke
 * `background`, supaya `globals.css` yang menggabungkannya dengan gradient
 * utama tetap punya kendali atas urutan layer.
 */
function buildPatternLayer(
  pattern: AppearancePattern,
  opacity: number
): string {
  if (pattern === "none" || opacity <= 0) return "none";
  // `rgb(201 173 130 / <alpha>)` — warna aksen brand dengan alpha rendah.
  // Aksen brand diambil dari `brand.primary_color` lewat CSS var, jadi
  // pola dan tombol selalu selaras.
  const ink = "rgb(var(--public-pattern-ink-rgb) / %ALPHA%)";
  if (pattern === "dots") {
    return `radial-gradient(circle at center, ${ink.replace("%ALPHA%", opacity.toFixed(3))} 1px, transparent 1.2px)`;
  }
  // Grid halus: dua set garis (vertikal + horizontal) yang saling menumpuk.
  const line = ink.replace("%ALPHA%", opacity.toFixed(3));
  return `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`;
}

/**
 * Bangun stylesheet override tampilan.
 *
 * Dikembalikan sebagai string CSS biasa yang disisipkan ke `<head>`.
 *
 * Cakupannya hanya `.public-layout` — panel admin dan portal klien punya
 * token sendiri dan tidak boleh ikut berubah.
 */
export function buildAppearanceStyle(
  overrides: AppearanceOverrides
): string {
  const {
    surfaceBase,
    surfaceElevated,
    surfaceDeep,
    pattern,
    patternOpacity,
    radius,
  } = overrides;

  // Warna tinta pola mengikuti warna aksen brand, bukan hex baru, supaya
  // pola dan aksen selalu selaras.
  const patternLayer = buildPatternLayer(pattern, patternOpacity);
  const patternSize = pattern === "dots" ? "24px 24px" : "48px 48px";

  /*
   * Skala radius mengikuti token radius bawaan Tailwind v4
   * (sm 4px, md 6px, lg 8px, xl 12px, 2xl 16px, 3xl 24px) yang diskalakan
   * dari radius yang/admin pilih. Jadi `rounded-3xl` di situs publik jadi
   * radius yang sama dengan nilai yang dipilih admin.
   */
  const base = radius;
  const scale = {
    sm: Math.round(base * 0.167),
    md: Math.round(base * 0.25),
    lg: Math.round(base * 0.333),
    xl: Math.round(base * 0.5),
    "2xl": Math.round(base * 0.667),
    "3xl": base,
  };

  return `
.public-layout {
  --public-surface-0: ${surfaceElevated};
  --public-surface-1: ${surfaceBase};
  --public-surface-2: ${surfaceDeep};
  --public-surface-3: ${surfaceDeep};
  --public-radius: ${radius}px;

  /*
   * Override token radius Tailwind di dalam scope situs publik saja.
   * Panel admin dan portal klien punya skala sendiri dan tidak ikut berubah.
   */
  --radius-sm: ${scale.sm}px;
  --radius-md: ${scale.md}px;
  --radius-lg: ${scale.lg}px;
  --radius-xl: ${scale.xl}px;
  --radius-2xl: ${scale["2xl"]}px;
  --radius-3xl: ${scale["3xl"]}px;

  /* Layer pola latar - disusun globals.css saat membuat background. */
  --public-pattern-image: ${patternLayer};
  --public-pattern-size: ${patternSize};
}
`;
}
