import type { LucideIcon } from "lucide-react";
import {
  Building2,
  Hammer,
  HardHat,
  Ruler,
  ClipboardList,
  ShieldCheck,
  Clock,
  Award,
  Users2,
  type LucideIcon as LucideIconType,
} from "lucide-react";
import { resolveIcon, type SiteContentItem } from "@/lib/siteContent";
import { mediaSrc } from "@/lib/media";
import {
  SCENE_ACCENT_CLASSES,
  isSceneVariant,
  sceneAccentClass,
  sceneVariantAt,
} from "@/components/home/SceneArtwork";
import type { HeroCarouselScene } from "@/components/home/HeroSceneCarousel";

/**
 * Normalisasi data konten situs dari CMS ke bentuk yang siap dipakai komponen.
 *
 * Modul ini dipisah dari `components/home/FuturisticHomePage.tsx` supaya
 * beranda, halaman detail, dan komponen lain memakai aturan parsing yang
 * sama — dan supaya tak ada dua salinan aturan yang bisa berbeda.
 *
 * Catatan: modul ini mengimpor dari `components/home/SceneArtwork`, jadi ia
 * TIDAK boleh diletakkan di `lib/siteContent.ts` (akan terjadi siklus import
 * `components/home` → `lib/siteContent` → `components/home`).
 */

/**
 * Aksen versi lama yang masih tersimpan di baris `building_floors`.
 *
 * Backend kini hanya menawarkan `desert | sand | amber | bronze` (sesuai key
 * `SCENE_ACCENT_CLASSES`), tapi baris lama masih memakai nama warna generik.
 * Dipetakan ke kelas yang ada supaya data lama tidak menghasilkan slide atau
 * lantai tanpa gaya.
 */
const LEGACY_ACCENT_ALIASES: Record<string, keyof typeof SCENE_ACCENT_CLASSES> = {
  cyan: "desert",
  indigo: "bronze",
  emerald: "sand",
};

/**
 * Terjemahkan nilai aksen dari database menjadi kelas gradien yang ada.
 *
 * Mengembalikan `fallback` bila nilainya tidak dikenal — slide tanpa gaya
 * lebih baik daripada kelas yang tidak ter-render.
 */
export function resolveAccentClass(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;

  const normalized = value.trim().toLowerCase();
  const aliased = LEGACY_ACCENT_ALIASES[normalized] ?? normalized;

  return sceneAccentClass(aliased, fallback);
}

/** Slide hero dari koleksi `home_hero_scenes`. */
export function normalizeHeroScenes(
  items: SiteContentItem[],
  fallback: readonly HeroCarouselScene[],
): HeroCarouselScene[] {
  if (items.length === 0) {
    return fallback.map((scene, index) => ({
      ...scene,
      variant: sceneVariantAt(index),
    }));
  }

  return items.map((item, index) => {
    const base = fallback[index % fallback.length];
    return {
      title: item.title ?? base.title,
      subtitle: item.subtitle ?? item.body ?? base.subtitle,
      imageUrl: item.imageUrl?.trim() ? mediaSrc(item.imageUrl.trim()) : null,
      // Pilihan admin menang; urutan slide hanya jadi cadangan agar data lama
      // yang belum punya `meta` tetap tampil seperti sebelumnya.
      variant: isSceneVariant(item.meta?.variant) ? item.meta.variant : sceneVariantAt(index),
      href: item.href ?? base.href,
      accentClass: resolveAccentClass(item.meta?.accent, base.accentClass),
    };
  });
}

/** Statistik beranda dari koleksi `home_stats`. */
export interface StatItem {
  value: number;
  suffix: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Nama ikon bawaan untuk statistik.
 *
 * WAJIB diambil dari `ICON_NAMES` (`lib/siteContent`) — `resolveIcon` akan
 * jatuh ke fallback bila namanya tak dikenal, jadi nama seperti "Briefcase"
 * (yang tak ada di peta ikon) tak akan pernah dipakai.
 */
const STAT_ICON_NAMES = ["Building2", "Users2", "Award", "TrendingUp"] as const;

/**
 * Statistik beranda.
 *
 * Format isi koleksi `home_stats`: `title` berisi angka (mis. "120+"),
 * `subtitle` berisi sufiks (mis. "+" atau "%"), `body` berisi label
 * (mis. "Proyek Selesai"). Angka di-parse dari `title` karena admin mengetik
 * angka bebas, misalnya "120+".
 */
export function normalizeStats(items: SiteContentItem[]): StatItem[] {
  if (items.length === 0) return [];

  return items.map((item, index) => {
    const parsed = Number.parseInt((item.title ?? "").replace(/\D/g, ""), 10);
    const fallbackIcon = STAT_ICON_NAMES[index % STAT_ICON_NAMES.length];
    return {
      value: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
      suffix: item.subtitle ?? "",
      label: item.body ?? item.title ?? "",
      // Nama ikon harus salah satu dari `ICON_NAMES` (lihat `lib/siteContent`).
      icon: resolveIcon(item.icon, resolveIcon(fallbackIcon, HardHat)),
    };
  });
}

/** Kartu layanan ringkas dari koleksi `home_services` / `sanata_services` / `rumahesra_services`. */
export interface ServiceCardItem {
  title: string;
  subtitle: string | null;
  body: string | null;
  icon: LucideIcon;
  href: string | null;
}

export function normalizeServiceItems(items: SiteContentItem[]): ServiceCardItem[] {
  return items.map((item) => ({
    title: item.title ?? "",
    subtitle: item.subtitle,
    body: item.body,
    icon: resolveIcon(item.icon, Building2),
    href: item.href,
  }));
}

/**
 * Daftar judul layanan saja — dipakai untuk dropdown di `BrandPillars`.
 *
 * Hanya judul yang diambil: dropdown menampilkan nama layanan, bukan
 * deskripsi panjangnya. Baris tanpa judul diabaikan.
 */
export function normalizeServiceTitles(items: SiteContentItem[]): string[] {
  return items
    .map((item) => (item.title ?? "").trim())
    .filter((title) => title.length > 0);
}

/** Poin "Kenapa Memilih Kami" dari koleksi `home_why`. */
export interface WhyItem {
  title: string;
  body: string | null;
  icon: LucideIcon;
}

export function normalizeWhyItems(items: SiteContentItem[]): WhyItem[] {
  return items.map((item) => ({
    title: item.title ?? "",
    body: item.body,
    icon: resolveIcon(item.icon, ShieldCheck),
  }));
}

/**
 * Ikon bawaan untuk kartu brand (SANATA / RUMAMESRA).
 *
 * Dipisah supaya `BrandPillars` dan halaman Tentang memakai ikon yang sama.
 */
export const BRAND_ICONS = {
  sanata: Building2,
  rumamesra: HardHat,
} satisfies Record<string, LucideIconType>;

/** Ikon bawaan untuk kartu "Ringkasan Layanan". */
export const SERVICE_CARD_ICONS = [
  Building2,
  Hammer,
  Ruler,
  ClipboardList,
] satisfies LucideIcon[];

/** Ikon bawaan untuk poin "Kenapa Memilih Kami". */
export const WHY_ICONS = [ShieldCheck, Clock, Award, Users2] satisfies LucideIcon[];
