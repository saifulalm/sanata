import type { LucideIcon } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { GlassPanel } from "@/components/ui/Surface";

/**
 * Seksi "Kenapa Memilih Kami" beranda — sumbernya koleksi `home_why`.
 */
export interface HomeWhyItem {
  title: string;
  body: string | null;
  icon: LucideIcon;
}

export function HomeWireWhy({ items }: { items: HomeWhyItem[] }) {
  // Tanpa isi dari CMS, seksi ini tak ditampilkan — alasan yang dikarang
  // sendiri bisa jadi klaim yang tak pernah disetujui perusahaan.
  if (items.length === 0) return null;

  return (
    <section className="border-y border-white/10 bg-charcoal-800/40 py-24">
      <Container>
        <RevealOnScroll>
          <SectionHeading
            eyebrow="Kenapa Memilih Kami"
            title="Alasan Klien Memilih Kami"
            align="center"
            className="mx-auto"
          />
        </RevealOnScroll>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, index) => (
            <RevealOnScroll key={`${item.title}-${index}`} delay={index * 0.08}>
              <GlassPanel className="h-full p-7">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-desert-400/20 bg-desert-400/10 text-desert-300">
                  <item.icon size={22} />
                </div>
                <p className="font-display mt-5 text-lg font-semibold text-white">
                  {item.title}
                </p>
                {item.body ? (
                  <p className="mt-2 text-sm leading-7 text-charcoal-300">
                    {item.body}
                  </p>
                ) : null}
              </GlassPanel>
            </RevealOnScroll>
          ))}
        </div>
      </Container>
    </section>
  );
}
