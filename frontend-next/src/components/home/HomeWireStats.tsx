import type { LucideIcon } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { GlassPanel } from "@/components/ui/Surface";

/**
 * Seksi statistik beranda — sumbernya koleksi `home_stats`.
 *
 * Format isi koleksi: `title` berisi angka ("120+"), `subtitle` berisi
 * sufiks ("+"), `body` berisi label ("Proyek Selesai").
 */
export interface HomeStatItem {
  value: number;
  suffix: string;
  label: string;
  icon: LucideIcon;
}

export function HomeWireStats({ stats }: { stats: HomeStatItem[] }) {
  // Tanpa isi dari CMS, seksi ini tak ditampilkan sama sekali — lebih baik
  // seksi kosong daripada angka-placeholder yang tak berasal dari data.
  if (stats.length === 0) return null;

  return (
    <section className="border-y border-white/10 bg-charcoal-800/40 py-20">
      <Container>
        <RevealOnScroll>
          <SectionHeading
            eyebrow="Dalam Angka"
            title="Capaian Kami"
            align="center"
            className="mx-auto"
          />
        </RevealOnScroll>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat, index) => (
            <RevealOnScroll key={`${stat.label}-${index}`} delay={index * 0.08}>
              <GlassPanel className="h-full p-7 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-desert-400/20 bg-desert-400/10 text-desert-300">
                  <stat.icon size={22} />
                </div>
                <p className="font-display-heading mt-5 text-4xl text-white">
                  {stat.value}
                  <span className="text-desert-300">{stat.suffix}</span>
                </p>
                <p className="mt-2 text-sm text-charcoal-300">{stat.label}</p>
              </GlassPanel>
            </RevealOnScroll>
          ))}
        </div>
      </Container>
    </section>
  );
}
