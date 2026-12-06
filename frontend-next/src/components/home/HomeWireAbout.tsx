import Link from "next/link";
import { ArrowRight, Building2, HardHat, Sofa } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { GlassPanel } from "@/components/ui/Surface";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";

export interface AboutHighlight {
  icon: LucideIcon;
  label: string;
  desc: string;
}

/**
 * Highlight bawaan seksi "About Us".
 *
 * Diganti oleh isi koleksi `home_why` (poin "Kenapa Memilih Kami") bila
 * admin sudah mengisinya.
 */
const HIGHLIGHTS: AboutHighlight[] = [
  { icon: Building2, label: "SANATA", desc: "Structural & Civil Engineering" },
  { icon: HardHat, label: "Sport Facilities", desc: "Konstruksi fasilitas olahraga" },
  { icon: Sofa, label: "RUMAMESRA", desc: "Interior Fit Out & Finishing" },
];

/**
 * Section "About Us" — ringkasan singkat dua brand.
 * Teks fallback Bahasa Indonesia; judul/paragraf bisa di-override dari admin
 * lewat site-content (koleksi settings `home.about.*`).
 *
 * `highlights` berisi poin "Kenapa Memilih Kami" dari koleksi `home_why`.
 * Kalau kosong, daftar bawaan di atas yang dipakai.
 */
export function HomeWireAbout({
  heading,
  description,
  highlights,
}: {
  heading: string;
  description: string;
  /** Poin "Kenapa Memilih Kami" dari koleksi `home_why`. */
  highlights?: AboutHighlight[];
}) {
  // Poin dari CMS yang benar-benar punya isi. Baris kosong diabaikan supaya
  // panel tak pernah menampilkan kartu tanpa teks.
  const usable = (highlights ?? []).filter(
    (item) => item.label.trim().length > 0 || item.desc.trim().length > 0,
  );
  const items = usable.length > 0 ? usable : HIGHLIGHTS;

  return (
    <section className="py-24">
      <Container>
        <div className="grid items-start gap-12 lg:grid-cols-2">
          <RevealOnScroll>
            <SectionHeading
              eyebrow="About Us"
              title={heading}
              description={description}
            />
            <Link
              href="/about"
              className="mt-8 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-desert-300 transition hover:text-desert-200"
            >
              Selengkapnya Tentang Kami <ArrowRight size={14} />
            </Link>
          </RevealOnScroll>

          <RevealOnScroll delay={0.12}>
            <GlassPanel className="divide-y divide-white/[0.06] p-2">
              {items.map((item) => (
                <div key={item.label} className="flex items-center gap-4 p-6">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-desert-400/20 bg-desert-400/10 text-desert-300">
                    <item.icon size={22} />
                  </div>
                  <div>
                    <p className="font-display text-lg font-semibold tracking-[0.06em] text-white">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-sm text-charcoal-300">{item.desc}</p>
                  </div>
                </div>
              ))}
            </GlassPanel>
          </RevealOnScroll>
        </div>
      </Container>
    </section>
  );
}