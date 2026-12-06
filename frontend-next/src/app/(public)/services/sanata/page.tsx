import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, DraftingCompass, HardHat, Trophy } from "lucide-react";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/ui/Container";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { DesertTileLg, GlassPanel } from "@/components/ui/Surface";
import { getProducts } from "@/lib/api";
import { collection, getSiteContent, resolveIcon, setting } from "@/lib/siteContent";

export const metadata: Metadata = {
  title: "SANATA Services",
  description:
    "Layanan SANATA: Structural Engineering, Civil Engineering, dan Sport Facilities yang dikerjakan oleh tim insinyur berpengalaman dan terukur.",
};

interface ServiceItem {
  icon: LucideIcon;
  title: string;
  body: string;
}

const FALLBACK_SERVICES: ServiceItem[] = [
  {
    icon: DraftingCompass,
    title: "Structural Engineering",
    body: "Analisis dan desain struktur bangunan — dari fondasi, rangka, hingga atap — dihitung dengan teliti agar aman, hemat material, dan sesuai standar mutu yang berlaku.",
  },
  {
    icon: HardHat,
    title: "Civil Engineering",
    body: "Pekerjaan sipil meliputi persiapan lahan, pondasi, jalan, saluran, dan infrastruktur pendukung lainnya yang dikerjakan rapi, tertib, dan tepat waktu.",
  },
  {
    icon: Trophy,
    title: "Sport Facilities",
    body: "Pembangunan dan renovasi fasilitas olahraga seperti lapangan, tribun, dan area pendukung dengan perhatian khusus pada keamanan, kenyamanan, dan daya tahan pakai.",
  },
];

export default async function SanataServicesPage() {
  const [content, productsResult] = await Promise.all([
    getSiteContent(),
    getProducts({ pageSize: 12 }).catch(() => ({
      data: [],
      meta: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
    })),
  ]);

  // Layanan — override dari CMS bila tersedia, fallback ke teks Indonesia.
  const cmsItems = collection(content, "sanata_services");
  const services: ServiceItem[] =
    cmsItems.length > 0
      ? cmsItems.map((item, i) => ({
          icon: resolveIcon(item.icon, FALLBACK_SERVICES[i % FALLBACK_SERVICES.length].icon),
          title: item.title || FALLBACK_SERVICES[i % FALLBACK_SERVICES.length].title,
          body: item.body || FALLBACK_SERVICES[i % FALLBACK_SERVICES.length].body,
        }))
      : FALLBACK_SERVICES;

  // Produk terkait (opsional) — backend mungkin offline, sudah di-.catch() di atas.
  const related = productsResult.data.filter((p) => {
    const cat = p.category?.name?.toLowerCase() ?? "";
    return (
      cat.includes("sanata") ||
      cat.includes("engineering") ||
      cat.includes("struktur") ||
      cat.includes("konstruksi")
    );
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "SANATA Services",
    provider: { "@type": "Organization", name: "SANATA" },
    serviceType: services.map((s) => s.title).join(", "),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <PageHero
        eyebrow={setting(content, "services.sanata.hero.eyebrow", "Our Services")}
        title={setting(content, "services.sanata.hero.title", "SANATA Services")}
        description={setting(
          content,
          "services.sanata.hero.description",
          "Solusi rekayasa struktur, sipil, dan fasilitas olahraga yang dikerjakan presisi oleh tim insinyur SANATA."
        )}
      />

      {/* Daftar lini layanan SANATA */}
      <section className="py-16">
        <Container>
          <RevealOnScroll>
            <SectionHeading
              eyebrow={setting(content, "services.sanata.section.eyebrow", "Lini Layanan")}
              title={setting(content, "services.sanata.section.title", "Layanan Engineering Kami")}
              description={setting(
                content,
                "services.sanata.section.description",
                "Setiap lini layanan dikerjakan dengan perhitungan yang cermat, pengawasan mutu, dan komunikasi proyek yang transparan."
              )}
              accentLine
            />
          </RevealOnScroll>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {services.map((s, i) => (
              <RevealOnScroll key={s.title} delay={(i % 3) * 0.08}>
                <GlassPanel className="flex h-full flex-col p-7">
                  <DesertTileLg>
                    <s.icon size={24} />
                  </DesertTileLg>
                  <h2 className="mt-5 font-display text-xl font-semibold tracking-[0.03em] text-white">
                    {s.title}
                  </h2>
                  <p className="mt-3 flex-1 text-sm leading-7 text-charcoal-300">{s.body}</p>

                  {/* CTA bergaya dropdown/select */}
                  <Link
                    href="/contact"
                    className="group mt-6 flex items-center justify-between rounded-xl border border-desert-400/35 bg-desert-400/10 px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-desert-200 transition hover:bg-desert-400/20"
                  >
                    Ajukan Permintaan
                    <ChevronDown size={16} className="transition group-hover:translate-y-0.5" />
                  </Link>
                </GlassPanel>
              </RevealOnScroll>
            ))}
          </div>
        </Container>
      </section>

      {/* Produk terkait (opsional) — hanya tampil bila ada data */}
      {related.length > 0 && (
        <section className="pb-20 pt-4">
          <Container>
            <RevealOnScroll>
              <SectionHeading
                eyebrow={setting(content, "services.sanata.related.eyebrow", "Pekerjaan Terkait")}
                title={setting(content, "services.sanata.related.title", "Proyek & Produk SANATA")}
              />
            </RevealOnScroll>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.slice(0, 6).map((p, i) => (
                <RevealOnScroll key={p.id} delay={(i % 3) * 0.06}>
                  <Link
                    href={`/services/${p.slug}`}
                    className="group flex h-full flex-col rounded-[1.8rem] border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl transition duration-500 hover:-translate-y-1 hover:border-desert-400/35"
                  >
                    {p.category && (
                      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-desert-400">
                        {p.category.name}
                      </p>
                    )}
                    <p className="mt-2 font-display text-lg font-semibold text-white">{p.name}</p>
                    <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-charcoal-300">
                      {p.description}
                    </p>
                  </Link>
                </RevealOnScroll>
              ))}
            </div>
          </Container>
        </section>
      )}
    </>
  );
}
