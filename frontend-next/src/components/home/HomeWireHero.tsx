import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { EnhancedHeroCarousel } from "@/components/home/EnhancedHeroCarousel";
import type { HeroCarouselScene } from "@/components/home/HeroSceneCarousel";
import { SCENE_ACCENT_CLASSES } from "@/components/home/SceneArtwork";

/**
 * Hero utama homepage: heading brand + carousel 3 scene.
 * `imageUrl: null` agar ilustrasi lokal (building bars/circuit lines milik
 * EnhancedHeroCarousel) yang dipakai — halaman tetap tampil penuh tanpa backend.
 */
const HERO_SCENES: HeroCarouselScene[] = [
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

export function HomeWireHero() {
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
          <h1 className="mt-3 font-display text-4xl font-semibold leading-tight tracking-[0.04em] text-charcoal-50 md:text-5xl lg:text-6xl">
            SANATA <span className="text-desert-300">- Your Building Partner</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-8 text-charcoal-200/85 md:text-lg">
            Partner konstruksi Anda untuk structural engineering, civil engineering, dan
            fasilitas olahraga — dilengkapi RUMAMESRA untuk interior fit out &
            finishing hingga tuntas.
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
          <EnhancedHeroCarousel scenes={HERO_SCENES} label="SANATA Highlights" />
        </div>
      </Container>
    </section>
  );
}