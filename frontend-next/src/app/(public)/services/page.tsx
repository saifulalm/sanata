import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { Building2, Search, Sofa } from "lucide-react";
import clsx from "clsx";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/ui/Container";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { EmptyState, FilterPill, GlassPanel, inputClass } from "@/components/ui/Surface";
import { getCategories, getProducts } from "@/lib/api";
import { getSiteContent, setting } from "@/lib/siteContent";
import { collectionPageJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Layanan",
  description: "Layanan konstruksi, renovasi, dan desain arsitektur dari Sanata Construction.",
};

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const params = await searchParams;
  const [categories, content, productsResult] = await Promise.all([
    getCategories(),
    getSiteContent(),
    getProducts({ pageSize: 100 }).catch(() => ({ data: [], meta: { page: 1, pageSize: 100, total: 0, totalPages: 0 } })),
  ]);
  const activeCategory = categories.find((c) => c.slug === params.category);
  const { data: services, meta } = productsResult;

  // Filter based on search params
  let filteredServices = services;
  if (params.q) {
    const q = params.q.toLowerCase();
    filteredServices = services.filter(
      (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
    );
  }
  if (activeCategory) {
    filteredServices = filteredServices.filter((s) => s.category?.id === activeCategory.id);
  }

  // Generate CollectionPage schema
  const servicesSchema = collectionPageJsonLd(
    "services",
    services.slice(0, 50).map((s) => ({ name: s.name, slug: s.slug }))
  );

  return (
    <>
      {/* Collection Page Schema untuk Services listing */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(servicesSchema) }}
      />
      <PageHero
        eyebrow={setting(content, "services.hero.eyebrow", "Layanan Kami")}
        title={setting(content, "services.hero.title", "Layanan Konstruksi Sanata")}
        description={setting(
          content,
          "services.hero.description",
          "Paket jasa konstruksi, renovasi, dan desain yang dapat disesuaikan dengan kebutuhan proyek Anda."
        )}
      />

      {/* Pilih brand layanan */}
      <section className="py-16">
        <Container>
          <RevealOnScroll>
            <SectionHeading
              eyebrow={setting(content, "services.brand.eyebrow", "Pilih Brand Kami")}
              title={setting(content, "services.brand.title", "Choose Your Brand")}
              description={setting(
                content,
                "services.brand.description",
                "SANATA menangani rekayasa konstruksi dan sipil, sementara RUMAMESRA berfokus pada interior fit out & finishing. Pilih brand sesuai kebutuhan proyek Anda."
              )}
              accentLine
            />
          </RevealOnScroll>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {[
              {
                href: "/services/sanata",
                icon: Building2,
                tag: "Construction & Engineering",
                title: "SANATA",
                body: "Layanan structural engineering, civil engineering, dan sport facilities yang dikerjakan presisi oleh tim insinyur berpengalaman.",
                cta: "Lihat Layanan SANATA",
              },
              {
                href: "/services/rumamesra",
                icon: Sofa,
                tag: "Interior Fit Out & Finishing",
                title: "RUMAMESRA",
                body: "Layanan desain interior, eksekusi fit out, dan finishing styling untuk ruang yang rapi, fungsional, dan berkarakter.",
                cta: "Lihat Layanan RUMAMESRA",
              },
            ].map((b, i) => (
              <RevealOnScroll key={b.href} delay={i * 0.1}>
                <Link href={b.href} className="group block h-full">
                  <GlassPanel className="flex h-full flex-col p-8 transition duration-500 hover:-translate-y-1 hover:border-desert-400/40">
                    <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-desert-400/25 bg-desert-400/10 text-desert-300">
                      <b.icon size={28} />
                    </span>
                    <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.22em] text-desert-400">
                      {b.tag}
                    </p>
                    <h2 className="mt-2 font-display text-2xl font-semibold tracking-[0.04em] text-white">
                      {b.title}
                    </h2>
                    <p className="mt-3 flex-1 text-sm leading-7 text-charcoal-300">{b.body}</p>
                    <span className="mt-6 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-desert-200">
                      {b.cta}
                      <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>
                    </span>
                  </GlassPanel>
                </Link>
              </RevealOnScroll>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <form method="get" className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
              <input
                type="text"
                name="q"
                defaultValue={params.q}
                placeholder="Cari layanan..."
                aria-label="Cari layanan"
                className={clsx(inputClass, "pl-9")}
              />
            </div>
            {params.category && <input type="hidden" name="category" value={params.category} />}
            <button className="rounded-xl border border-desert-400/35 bg-desert-400/10 px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-desert-200 transition hover:bg-desert-400/20">
              Cari
            </button>
          </form>

          <div className="mt-6 flex flex-wrap gap-2">
            <FilterPill href="/services" active={!activeCategory}>
              Semua
            </FilterPill>
            {categories.map((c) => (
              <FilterPill key={c.id} href={`/services?category=${c.slug}`} active={activeCategory?.id === c.id}>
                {c.name}
              </FilterPill>
            ))}
          </div>

          {services.length > 0 ? (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((s, i) => (
                <RevealOnScroll key={s.id} delay={(i % 3) * 0.06}>
                  <Link
                    href={`/services/${s.slug}`}
                    className="group flex h-full flex-col overflow-hidden rounded-[1.8rem] border border-white/10 bg-white/[0.04] backdrop-blur-xl transition duration-500 hover:-translate-y-1 hover:border-desert-400/35"
                  >
                    <div className="relative flex h-44 items-center justify-center overflow-hidden border-b border-white/10 bg-charcoal-800/70 text-desert-400/60">
                      {s.images[0] ? (
                        <Image
                          src={s.images[0].url}
                          alt={s.name}
                          fill
                          sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw"
                          className="object-cover opacity-80"
                        />
                      ) : (
                        <Building2 size={28} />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-6">
                      {s.category && (
                        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-desert-400">{s.category.name}</p>
                      )}
                      <p className="mt-2 font-display text-lg font-semibold text-white">{s.name}</p>
                      <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-charcoal-300">{s.description}</p>
                      <p className="mt-4 text-sm font-semibold uppercase tracking-[0.14em] text-desert-200">
                        Estimasi mulai Rp {Number(s.price).toLocaleString("id-ID")}
                      </p>
                    </div>
                  </Link>
                </RevealOnScroll>
              ))}
            </div>
          ) : (
            <EmptyState>Layanan tidak ditemukan untuk filter ini.</EmptyState>
          )}

          {meta.totalPages > 1 && (
            <p className="mt-10 text-center text-sm text-charcoal-300">
              Menampilkan {services.length} dari {meta.total} layanan
            </p>
          )}
        </Container>
      </section>
    </>
  );
}
