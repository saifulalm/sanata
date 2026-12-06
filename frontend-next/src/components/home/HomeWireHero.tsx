import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { EnhancedHeroCarousel } from "@/components/home/EnhancedHeroCarousel";
import type { HeroCarouselScene } from "@/components/home/HeroSceneCarousel";
import { SCENE_ACCENT_CLASSES } from "@/components/home/SceneArtwork";

/**
 * Slide hero bawaan.
 *
 * Dipakai hanya bila admin belum mengisi koleksi `home_hero_scenes`, atau
 * sebagai sumber nilai cadangan saat normalisasi slide dari CMS.
 */
export const DEFAULT_HERO_SCENES: HeroCarouselScene[] = [
  {
    title: "Proyek yang Kami Kerjakan",
    subtitle:
      "Lihat hasil kerja SANATA pada structural, civil, dan fasilitas olahraga di berbagai proyek di Indonesia.",
    imageUrl: null,
    variant: "tower",
    href: "/projects",
    accentClass: SCENE_ACCENT_CLASSES.desert,
  },
  {
    title: "Engineering & Construction",
    subtitle:
      "Structural engineering, civil engineering, dan sport facilities — dikerjakan dengan standar teknik yang terukur.",
    imageUrl: null,
    variant: "transit",
    href: "/services/sanata",
    accentClass: SCENE_ACCENT_CLASSES.sand,
  },
  {
    title: "Interior Fit Out & Finishing",
    subtitle:
      "RUMAMESRA menuntaskan ruang interior Anda dengan fit out dan finishing yang rapi dan presisi.",
    imageUrl: null,
    variant: "subsea",
    href: "/services/rumamesra",
    accentClass: SCENE_ACCENT_CLASSES.bronze,
  },
];

/** Subjudul hero bawaan — dipakai bila `home.hero.subheadline` kosong. */
export const DEFAULT_HERO_SUBHEADLINE =
  "Partner konstruksi Anda untuk structural engineering, civil engineering, dan fasilitas olahraga — dilengkapi RUMAMESRA untuk interior fit out & finishing hingga tuntas.";

/** Judul hero bawaan — sama persis dengan H1 yang sebelumnya tertanam di kode. */
export const DEFAULT_HERO_HEADLINE = "SANATA - Your Building Partner";

/**
 * Pisahkan judul hero menjadi baris.
 *
 * Admin memisahkan baris dengan tanda `|` (sesuai label di form pengaturan).
 * Teks tanpa `|` tetap dipakai apa adanya sebagai satu baris.
 */
export function splitHeadline(value: string): string[] {
  return value
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Pisahkan satu baris judul menjadi bagian utama dan tagline beraksen.
 *
 * Aturannya: teks setelah tanda " - " pertama dijadikan bagian beraksen
 * (warna desert). Ini mempertahankan tampilan H1 yang lama —
 * "SANATA - Your Building Partner" dengan "SANATA" polos dan sisanya aksen —
 * tanpa perlu hardcode kata "SANATA" di dalam komponen.
 *
 * Baris tanpa " - " tidak dipecah; seluruhnya dianggap bagian utama.
 */
function splitAccent(line: string): { plain: string; accent: string | null } {
  const dashIndex = line.indexOf(" - ");
  if (dashIndex === -1) return { plain: line, accent: null };

  const plain = line.slice(0, dashIndex).trim();
  const accent = line.slice(dashIndex).trim();
  return { plain, accent: accent.length > 0 ? accent : null };
}

export function HomeWireHero({
  scenes,
  headline,
  subheadline,
  label,
  intervalMs,
}: {
  /** Slide hero dari koleksi `home_hero_scenes` (sudah dinormalisasi). */
  scenes: HeroCarouselScene[];
  /** Isi `home.hero.headline`; baris dipisah `|`. */
  headline: string;
  /** Isi `home.hero.subheadline`. */
  subheadline: string;
  /** Isi `home.hero.carousel_label`. */
  label: string;
  /** Isi `home.hero.carousel_interval_ms` — 0 mematikan pergantian otomatis. */
  intervalMs: number;
}) {
  // Baris judul: teks admin, atau bawaan bila admin mengosongkan field.
  const rawLines = splitHeadline(headline);
  const headlineLines = rawLines.length > 0 ? rawLines : [DEFAULT_HERO_HEADLINE];

  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top,_rgba(201,173,130,0.1),_transparent_28%),radial-gradient(circle_at_78%_20%,_rgba(201,173,130,0.08),_transparent_22%),linear-gradient(180deg,var(--public-surface-1)_0%,var(--public-surface-2)_100%)] pb-20 pt-36 text-white">
      {/* Desert grid pattern — konsisten dengan PageHero */}
      <div
        className="absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(201,173,130,0.25) 1px, transparent 1px), linear-gradient(90deg, rgba(201,173,130,0.25) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
        }}
        aria-hidden="true"
      />
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-desert-400/50 to-transparent" aria-hidden="true" />

      <Container className="relative">
        {/* Heading brand */}
        <div className="max-w-3xl">
          <p className="eyebrow-desert">Engineering &amp; Construction</p>
          {/*
            `font-display-heading` membaca bobot dari CMS
            (`brand.font_weight_headline`) lewat variable CSS, bukan utility
            `font-bold` global — jadi mengubah bobot ini tak mengubah
            tipografi seluruh situs.
          */}
          <h1 className="font-display-heading mt-3 text-4xl leading-tight tracking-[0.04em] text-charcoal-50 md:text-5xl lg:text-6xl">
            {headlineLines.map((line, index) => {
              const { plain, accent } = splitAccent(line);
              return (
                <span key={`${line}-${index}`} className="block">
                  {plain}
                  {accent ? (
                    <span className="text-desert-300"> {accent}</span>
                  ) : null}
                </span>
              );
            })}
          </h1>
          <p className="font-body mt-5 max-w-2xl text-base leading-8 text-charcoal-200/85 md:text-lg">
            {subheadline}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/projects"
              className="inline-flex items-center gap-2 rounded-full border border-desert-400/45 bg-desert-400/12 px-6 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-desert-200 transition hover:bg-desert-400/22"
            >
              Lihat Proyek <ArrowRight size={14} />
            </Link>
            <Link
              href="/about"
              className="inline-flex items-center gap-2 rounded-full border border-white/12 px-6 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-charcoal-200 transition hover:border-desert-400/35 hover:text-desert-200"
            >
              Tentang Kami
            </Link>
          </div>
        </div>

        {/* Carousel banner */}
        <div className="mt-12">
          <EnhancedHeroCarousel
            scenes={scenes}
            label={label}
            intervalMs={intervalMs}
          />
        </div>
      </Container>
    </section>
  );
}