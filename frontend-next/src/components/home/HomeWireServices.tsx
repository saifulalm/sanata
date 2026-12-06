import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { BrandPillars } from "@/components/home/BrandPillars";

/**
 * Section layanan: kartu brand SANATA + RUMAMESRA lewat <BrandPillars />
 * (sudah berisi dropdown item layanan dan CTA clickable per wireframe).
 *
 * Daftar layanan di dalam dropdown berasal dari koleksi `sanata_services` &
 * `rumahesra_services`. Bila kosong, `BrandPillars` memakai daftar bawaan.
 */
export function HomeWireServices({
  sanataItems,
  rumahesraItems,
}: {
  /** Judul layanan SANATA dari koleksi `sanata_services`. */
  sanataItems: string[];
  /** Judul layanan RUMAMESRA dari koleksi `rumahesra_services`. */
  rumahesraItems: string[];
}) {
  return (
    <section className="border-y border-white/10 bg-charcoal-800/40 py-24">
      <Container>
        <RevealOnScroll>
          <SectionHeading
            eyebrow="Our Services"
            title="Dua Brand, Satu Standar"
            description="Dari struktur bangunan hingga interior ruangan — seluruh lini dikerjakan dengan standar mutu yang sama."
            align="center"
            className="mx-auto"
          />
        </RevealOnScroll>
      </Container>
      <RevealOnScroll className="mt-14">
        <BrandPillars
          sanataItems={sanataItems}
          rumahesraItems={rumahesraItems}
        />
      </RevealOnScroll>
    </section>
  );
}