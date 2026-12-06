import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { GlassPanel } from "@/components/ui/Surface";

/**
 * Kartu "Ringkasan Layanan" beranda — sumbernya koleksi `home_services`.
 */
export interface HomeServiceItem {
  title: string;
  subtitle: string | null;
  body: string | null;
  icon: LucideIcon;
  href: string | null;
}

export function HomeWireServiceGrid({
  services,
}: {
  services: HomeServiceItem[];
}) {
  // Tanpa isi dari CMS, seksi ini tak ditampilkan — placeholder layanan
  // bisa menyesatkan karena terlihat seperti offerings asli.
  if (services.length === 0) return null;

  return (
    <section className="py-24">
      <Container>
        <RevealOnScroll>
          <SectionHeading
            eyebrow="Layanan"
            title="Ringkasan Layanan"
            description="Lini layanan utama yang kami kerjakan — dari perencanaan hingga penyelesaian."
            align="center"
            className="mx-auto"
          />
        </RevealOnScroll>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((service, index) => (
            <RevealOnScroll key={`${service.title}-${index}`} delay={index * 0.08}>
              <GlassPanel className="group flex h-full flex-col p-7 transition-colors duration-300 hover:border-desert-400/35">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-desert-400/20 bg-desert-400/10 text-desert-300">
                  <service.icon size={22} />
                </div>
                {service.subtitle ? (
                  <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-desert-300">
                    {service.subtitle}
                  </p>
                ) : null}
                <p className="font-display mt-2 text-lg font-semibold text-white">
                  {service.title}
                </p>
                {service.body ? (
                  <p className="mt-2 text-sm leading-7 text-charcoal-300">
                    {service.body}
                  </p>
                ) : null}
                {service.href ? (
                  <Link
                    href={service.href}
                    className="mt-auto inline-flex items-center gap-2 pt-6 text-xs font-semibold uppercase tracking-[0.22em] text-desert-300 transition hover:text-desert-200"
                  >
                    Selengkapnya
                    <ArrowRight
                      size={14}
                      className="transition-transform group-hover:translate-x-1"
                    />
                  </Link>
                ) : null}
              </GlassPanel>
            </RevealOnScroll>
          ))}
        </div>
      </Container>
    </section>
  );
}
