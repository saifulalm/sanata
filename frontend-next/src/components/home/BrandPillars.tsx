"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ArrowRight, Building2, Sofa } from "lucide-react";
import { cn } from "@/lib/utils";
import { Container } from "@/components/ui/Container";
import { GlassPanel } from "@/components/ui/Surface";

interface BrandPillar {
  key: "sanata" | "rumamesra";
  brand: string;
  tagline: string;
  icon: typeof Building2;
  href: string;
  items: string[];
  /**
   * Token aksen brand ini.
   *
   * SANATA memakai skala `desert-*`, RUMAMESRA memakai skala `sage-*` — dua
   * palet terpisah sesuai brand guideline masing-masing.
   */
  accent: "desert" | "sage";
}

/**
 * Kartu brand bawaan.
 *
 * Daftar layanannya dipakai sebagai cadangan — begitu admin mengisi koleksi
 * `sanata_services` / `rumahesra_services`, isi CMS yang menggantikan.
 */
const DEFAULT_PILLARS: BrandPillar[] = [
  {
    key: "sanata",
    brand: "SANATA",
    tagline: "Engineering & Construction",
    icon: Building2,
    href: "/services/sanata",
    items: ["Structural Engineering", "Civil Engineering", "Sport Facilities"],
    accent: "desert",
  },
  {
    key: "rumamesra",
    brand: "RUMAMESRA",
    tagline: "Interior Fit Out & Finishing",
    icon: Sofa,
    href: "/services/rumamesra",
    items: ["Interior Fit Out", "Finishing"],
    accent: "sage",
  },
];

function PillarCard({ pillar }: { pillar: BrandPillar }) {
  const [open, setOpen] = useState(false);
  const Icon = pillar.icon;

  // Prefix token: `desert-*` untuk SANATA, `sage-*` untuk RUMAMESRA.
  const a = pillar.accent;

  return (
    <GlassPanel className="group relative overflow-hidden p-8 lg:p-10">
      {/* Accent gradient — warna aksen sesuai brand */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-60 transition-opacity duration-500 group-hover:opacity-100",
          a === "sage"
            ? "from-sage-300/20 via-sage-400/10 to-transparent"
            : "from-desert-400/25 via-desert-500/10 to-transparent",
        )}
      />

      <div className="relative">
        {/* Brand head */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-2xl border bg-white/[0.04]",
                a === "sage"
                  ? "border-sage-400/25 bg-sage-400/10 text-sage-300"
                  : "border-desert-400/25 bg-desert-400/10 text-desert-300",
              )}
            >
              <Icon size={26} />
            </div>
            <div>
              <p className="font-display text-2xl font-semibold tracking-[0.12em] text-white">
                {pillar.brand}
              </p>
              <p className="mt-1 text-sm text-charcoal-300">{pillar.tagline}</p>
            </div>
          </div>

          {/* Dropdown toggle — wireframe: "Dropdown" */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={`${open ? "Tutup" : "Buka"} daftar layanan ${pillar.brand}`}
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-charcoal-200 transition",
              a === "sage"
                ? "hover:border-sage-400/40 hover:text-sage-300"
                : "hover:border-desert-400/40 hover:text-desert-300",
            )}
          >
            <ChevronDown
              size={18}
              className={cn("transition-transform duration-300", open && "rotate-180")}
            />
          </button>
        </div>

        {/* Expandable item list */}
        <div
          className={cn(
            "grid transition-all duration-400 ease-out",
            open ? "mt-6 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <ul className="overflow-hidden space-y-3">
            {pillar.items.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-charcoal-200">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    a === "sage" ? "bg-sage-400" : "bg-desert-400",
                  )}
                />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* CTA — wireframe: "Clickable" */}
        <Link
          href={pillar.href}
          className={cn(
            "mt-8 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] transition",
            a === "sage"
              ? "text-sage-300 hover:text-sage-200"
              : "text-desert-300 hover:text-desert-200",
          )}
        >
          Lihat Layanan {pillar.brand}
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </GlassPanel>
  );
}

/**
 * Dua kartu brand sesuai wireframe:
 * * SANATA : Structural Engineering / Civil Engineering / Sport Facilities
 * * RUMAMESRA : Interior Fit Out Finishing
 *
 * Dipakai di Homepage (section layanan) dan halaman About.
 *
 * `sanataItems` / `rumamesraItems` berasal dari koleksi CMS. Kalau kosong,
 * daftar bawaan di atas yang dipakai — jadi halaman tak pernah tampil kartu
 * dengan dropdown kosong.
 */
export function BrandPillars({
  className,
  sanataItems,
  rumahesraItems,
}: {
  className?: string;
  /** Judul layanan SANATA dari koleksi `sanata_services`. */
  sanataItems?: string[];
  /** Judul layanan RUMAMESRA dari koleksi `rumahesra_services`. */
  rumahesraItems?: string[];
}) {
  const pillars: BrandPillar[] = DEFAULT_PILLARS.map((pillar) => {
    const cmsItems =
      pillar.key === "sanata" ? sanataItems : rumahesraItems;
    // Hanya isi CMS yang dipakai bila punya judul yang benar-benar terisi —
    // baris dengan judul kosong akan membuat dropdown yang isinya tak terbaca.
    const usable = (cmsItems ?? []).filter((item) => item.trim().length > 0);

    return {
      ...pillar,
      items: usable.length > 0 ? usable : pillar.items,
    };
  });

  return (
    <Container className={className}>
      <div className="grid gap-6 lg:grid-cols-2">
        {pillars.map((pillar) => (
          <PillarCard key={pillar.key} pillar={pillar} />
        ))}
      </div>
    </Container>
  );
}
