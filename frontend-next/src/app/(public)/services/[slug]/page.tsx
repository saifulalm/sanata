import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CheckCircle2, Clock, Home } from "lucide-react";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/index";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { Eyebrow, GlassPanel } from "@/components/ui/Surface";
import { getProductBySlug } from "@/lib/api";
import {
  getSeoConfig,
  buildProductMetadata,
  serviceJsonLd,
  breadcrumbsJsonLd,
} from "@/lib/seo";
import { collection, getSiteContent, resolveIcon, setting } from "@/lib/siteContent";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const [service, seo] = await Promise.all([getProductBySlug(slug), getSeoConfig()]);
    // Metadata diambil dari kolom SEO produk bila diisi, dengan jatuh-balik ke
    // nama & deskripsi produk. `siteUrl` dari CMS dipakai sebagai basis URL
    // kanonik supaya domain produksi tidak tertinggal dari konstanta.
    return buildProductMetadata(
      {
        name: service.name,
        metaTitle: service.metaTitle,
        metaDescription: service.metaDescription,
        description: service.description,
        ogImage: service.ogImage,
        coverImage: service.images?.[0]?.url,
        canonicalUrl: service.canonicalUrl,
        noIndex: service.noIndex,
      },
      `/services/${service.slug}`,
      seo.siteUrl
    );
  } catch {
    return { title: "Layanan" };
  }
}

export default async function ServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [service, content, seo] = await Promise.all([
    getProductBySlug(slug).catch(() => null),
    getSiteContent(),
    getSeoConfig(),
  ]);
  if (!service) notFound();

  // Build breadcrumb items
  const breadcrumbItems = [
    { name: "Beranda", url: "/" },
    { name: "Layanan", url: "/services" },
    ...(service.category ? [{ name: service.category.name, url: `/services?category=${service.category.slug}` }] : []),
    { name: service.name, url: `/services/${service.slug}` },
  ];

  const advantageItems = collection(content, "service_detail_advantages");
  const advantages =
    advantageItems.length > 0
      ? advantageItems.map((item) => ({
          icon: resolveIcon(item.icon, CheckCircle2),
          title: item.title ?? "",
          body: item.body ?? "",
        }))
      : [
          { icon: CheckCircle2, title: "Tim Ahli Berpengalaman", body: "Tim insinyur dan tukang berpengalaman." },
          { icon: CheckCircle2, title: "Material Berkualitas", body: "Material berkualitas dengan garansi." },
          { icon: CheckCircle2, title: "Pengawasan Mutu", body: "Pengawasan mutu di setiap tahap." },
          { icon: CheckCircle2, title: "Laporan Transparan", body: "Laporan progres berkala dan transparan." },
        ];

  const timelineItems = collection(content, "service_detail_timeline");
  const timelineSteps =
    timelineItems.length > 0
      ? timelineItems.map((item) => ({
          label: item.title ?? "",
          duration: item.subtitle ?? "",
          body: item.body ?? "",
        }))
      : [
          { label: "Konsultasi & Survei Lokasi", duration: "1–3 hari", body: "" },
          { label: "Desain & Penyusunan RAB", duration: "3–7 hari", body: "" },
          { label: "Pengerjaan Konstruksi", duration: "Sesuai skala proyek", body: "" },
          { label: "Quality Check & Serah Terima", duration: "1–2 hari", body: "" },
        ];

  const faqItems = collection(content, "service_detail_faq");
  const faqs =
    faqItems.length > 0
      ? faqItems.map((item) => ({ q: item.title ?? "", a: item.body ?? "" }))
      : [
          {
            q: "Apakah harga sudah termasuk material?",
            a: "Estimasi harga yang ditampilkan adalah harga dasar jasa; rincian material dan RAB final diberikan setelah survei lokasi.",
          },
          {
            q: "Berapa lama garansi pengerjaan?",
            a: "Kami memberikan garansi struktur dan pengerjaan sesuai kesepakatan kontrak, umumnya 1–3 tahun tergantung jenis layanan.",
          },
          {
            q: "Apakah bisa custom sesuai kebutuhan?",
            a: "Tentu — setiap proyek dimulai dengan konsultasi untuk menyesuaikan lingkup kerja dengan kebutuhan Anda.",
          },
        ];

  return (
    <>
      {/* Service Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            serviceJsonLd({
              name: service.name,
              description: service.description,
              slug: service.slug,
              image: service.images?.[0]?.url,
              price: service.price,
              category: service.category?.name,
              canonicalUrl: service.canonicalUrl,
              siteUrl: seo.siteUrl,
              locale: seo.locale,
            })
          ),
        }}
      />
      {/* Breadcrumbs Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbsJsonLd(breadcrumbItems, { siteUrl: seo.siteUrl })),
        }}
      />
      <PageHero
        eyebrow={service.category?.name ?? "Layanan"}
        title={service.name}
        description={`Estimasi mulai Rp ${Number(service.price).toLocaleString("id-ID")}`}
      />

      {/* Breadcrumb Navigation */}
      <div className="border-b border-white/10 bg-charcoal-800/50">
        <Container>
          <nav aria-label="Breadcrumb" className="py-3">
            <ol className="flex items-center gap-2 text-xs text-charcoal-300">
              <li>
                <Link href="/" className="flex items-center gap-1 hover:text-desert-400 transition-colors">
                  <Home size={12} />
                  Beranda
                </Link>
              </li>
              <li className="text-slate-600">/</li>
              <li>
                <Link href="/services" className="hover:text-desert-400 transition-colors">
                  Layanan
                </Link>
              </li>
              {service.category && (
                <>
                  <li className="text-slate-600">/</li>
                  <li>
                    <Link href={`/services?category=${service.category.slug}`} className="hover:text-desert-400 transition-colors">
                      {service.category.name}
                    </Link>
                  </li>
                </>
              )}
              <li className="text-slate-600">/</li>
              <li className="text-slate-200" aria-current="page">
                {service.name}
              </li>
            </ol>
          </nav>
        </Container>
      </div>

      <section className="py-20">
        <Container className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <RevealOnScroll className="relative flex h-72 items-center justify-center overflow-hidden rounded-[1.8rem] border border-white/10 bg-charcoal-800/70 text-desert-400/60 md:h-96">
              {service.images[0] ? (
                <Image
                  src={service.images[0].url}
                  alt={service.name}
                  fill
                  sizes="(min-width: 1024px) 55vw, 100vw"
                  className="object-cover opacity-85"
                />
              ) : (
                <Building2 size={48} />
              )}
            </RevealOnScroll>

            <RevealOnScroll delay={0.1} className="mt-10">
              <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.06em] text-white">Deskripsi Layanan</h2>
              <p className="mt-4 leading-8 text-charcoal-200">{service.description}</p>
            </RevealOnScroll>

            <RevealOnScroll delay={0.15} className="mt-10">
              <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.06em] text-white">Keunggulan</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {advantages.map((a) => (
                  <li key={a.title} className="flex items-start gap-2.5 rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-4 text-sm">
                    <a.icon size={18} className="mt-0.5 shrink-0 text-desert-400" />
                    <span>
                      <span className="font-medium text-white">{a.title}</span>
                      {a.body ? <span className="mt-0.5 block leading-6 text-charcoal-300">{a.body}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </RevealOnScroll>

            <RevealOnScroll delay={0.2} className="mt-10">
              <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.06em] text-white">Estimasi Timeline</h2>
              <div className="mt-4 space-y-3">
                {timelineSteps.map((t, i) => (
                  <div
                    key={t.label}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[1.2rem] border border-white/10 bg-white/[0.03] px-5 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-desert-400/30 bg-desert-400/10 text-xs font-bold text-desert-300">
                        {i + 1}
                      </span>
                      <div>
                        <span className="text-sm font-medium text-white">{t.label}</span>
                        {t.body ? <p className="mt-0.5 text-xs leading-5 text-charcoal-300">{t.body}</p> : null}
                      </div>
                    </div>
                    <span className="flex items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-charcoal-300">
                      <Clock size={13} /> {t.duration}
                    </span>
                  </div>
                ))}
              </div>
            </RevealOnScroll>

            <RevealOnScroll delay={0.25} className="mt-10">
              <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.06em] text-white">Pertanyaan Umum</h2>
              <div className="mt-4 space-y-4">
                {faqs.map((f) => (
                  <div key={f.q} className="rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-5">
                    <p className="font-semibold text-white">{f.q}</p>
                    <p className="mt-1.5 text-sm leading-7 text-charcoal-300">{f.a}</p>
                  </div>
                ))}
              </div>
            </RevealOnScroll>
          </div>

          <RevealOnScroll delay={0.1} className="h-fit">
            <GlassPanel className="p-7">
              <Eyebrow>Estimasi Biaya</Eyebrow>
              <p className="mt-2 font-display text-3xl font-bold tracking-[0.04em] text-white">
                Rp {Number(service.price).toLocaleString("id-ID")}
              </p>
              <p className="mt-1 text-sm leading-6 text-charcoal-300">
                {setting(content, "service.detail.price_note", "Harga dapat berubah sesuai hasil survei lokasi")}
              </p>
              <Button href="/contact" className="mt-6 w-full justify-center">
                Minta Penawaran
              </Button>
            </GlassPanel>
          </RevealOnScroll>
        </Container>
      </section>
    </>
  );
}
