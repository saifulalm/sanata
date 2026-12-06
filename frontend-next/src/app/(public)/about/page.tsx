import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ShieldCheck,
  HardHat,
  Sparkles,
  Target,
  Eye,
  Award,
  Phone,
  FileText,
  Handshake,
  Wrench,
  CheckCircle2,
  LifeBuoy,
  ArrowRight,
} from "lucide-react";
import { PageHero } from "@/components/layout/PageHero";
import { BrandPillars } from "@/components/home/BrandPillars";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { GlassPanel, IconTile } from "@/components/ui/Surface";
import { collection, getSiteContent, resolveIcon, setting } from "@/lib/siteContent";
import { mediaSrc } from "@/lib/media";
import { aboutJsonLd, getSeoConfig } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Tentang Kami",
  description: "Profil, visi & misi, proses kerja, sejarah, dan nilai-nilai inti SANATA Construction.",
};

const DEFAULT_VALUES = [
  { icon: ShieldCheck, title: "Transparansi", desc: "Quotation detail, breakdown lingkup & material yang jelas. Tidak ada proses tersembunyi." },
  { icon: Sparkles, title: "Pendidikan Klien", desc: "Panduan klien langkah demi langkah agar mereka memahami keputusan teknis dan alasan di baliknya." },
  { icon: HardHat, title: "Kualitas Berbasis Engineering", desc: "Implementasi SOP ketat berdasarkan standar SNI / ASTM dengan fokus pada durabilitas jangka panjang." },
  { icon: Target, title: "Fleksibel", desc: "Partial work (struktur saja, interior saja) hingga full project (0-100%). Kolaborasi adaptif sesuai kebutuhan." },
];

const DEFAULT_TIMELINE = [
  { year: "2010", title: "Pendirian Sanata", desc: "Memulai sebagai studio konstruksi kecil di Jakarta." },
  { year: "2014", title: "Ekspansi Komersial", desc: "Mulai menangani proyek ruko dan gedung komersial." },
  { year: "2019", title: "Sertifikasi ISO 9001", desc: "Meraih sertifikasi manajemen mutu internasional." },
  { year: "2024", title: "120+ Proyek Selesai", desc: "Melayani klien residensial dan komersial di seluruh Jabodetabek." },
];

const DEFAULT_LEADERSHIP = [
  { name: "Rangga Arya Madini Djasa", role: "Founder and Director" },
  { name: "Ir. Marudut Sagala S.T.", role: "Project Manager" },
  { name: "Radiansyah Hamdan", role: "Site / QC Engineer" },
  { name: "Mesya Putri Zararosa S.E.", role: "Business Development" },
  { name: "Sabiq Alfarisy", role: "Visual Artist / Sculptor" },
  { name: "Nanda Rachmawan S.T.", role: "Architect" },
  { name: "Desi Sri Sukmawati S.E.", role: "Accounting & Finance" },
  { name: "Hadi Fathu Masykuri S.E.", role: "Document Control & Technical Admin" },
];

const DEFAULT_AWARDS = ["ISO 9001:2015", "Sertifikasi K3 Konstruksi", "SBU Jasa Konstruksi", "LPJK Terdaftar", "Anugerah Kontraktor Terbaik 2023"];

interface ProcessTeaserStep {
  phase: string;
  title: string;
  desc: string;
  icon: LucideIcon;
}

/** Ringkasan langkah proses — lihat /process untuk detail lengkap. */
const PROCESS_TEASER_STEPS: ProcessTeaserStep[] = [
  { phase: "01", title: "Konsultasi", desc: "Kami mendengarkan kebutuhan dan visi proyek Anda sejak awal.", icon: Phone },
  { phase: "02", title: "Konsep & Anggaran", desc: "Konsep desain awal dan perhitungan anggaran yang detail.", icon: FileText },
  { phase: "03", title: "Proposal & Kontrak", desc: "Penawaran resmi berisi lingkup kerja, timeline, dan pembayaran transparan.", icon: Handshake },
  { phase: "04", title: "Pelaksanaan", desc: "Eksekusi konstruksi dengan supervisi ketat dan kontrol kualitas.", icon: Wrench },
  { phase: "05", title: "Serah Terima", desc: "Serah terima formal dengan dokumentasi lengkap dan panduan pemeliharaan.", icon: CheckCircle2 },
  { phase: "06", title: "After-sales", desc: "Layanan maintenance dan konsultasi teknis setelah proyek selesai.", icon: LifeBuoy },
];

export default async function AboutPage() {
  // Config SEO ikut diambil supaya schema halaman memakai domain & bahasa
  // yang sama dengan metadata di seluruh situs.
  const [content, seo] = await Promise.all([getSiteContent(), getSeoConfig()]);

  const valueItems = collection(content, "about_values");
  const values =
    valueItems.length > 0
      ? valueItems.map((i) => ({ icon: resolveIcon(i.icon, ShieldCheck), title: i.title ?? "", desc: i.body ?? "" }))
      : DEFAULT_VALUES;

  const timelineItems = collection(content, "about_timeline");
  const timeline =
    timelineItems.length > 0
      ? timelineItems.map((i) => ({ year: i.title ?? "", title: i.subtitle ?? "", desc: i.body ?? "" }))
      : DEFAULT_TIMELINE;

  const leadershipItems = collection(content, "about_leadership");
  const leadership =
    leadershipItems.length > 0
      ? leadershipItems.map((i) => ({ name: i.title ?? "", role: i.subtitle ?? "", imageUrl: i.imageUrl }))
      : DEFAULT_LEADERSHIP.map((l) => ({ ...l, imageUrl: null as string | null }));

  const awardItems = collection(content, "about_awards");
  const awards = awardItems.length > 0 ? awardItems.map((i) => i.title ?? "") : DEFAULT_AWARDS;

  // Sertifikasi — badge legalitas & standar mutu. Koleksi `certificates`
  // terpisah dari `about_awards` karena jenisnya berbeda: award = penghargaan,
  // certificate = bukti sertifikasi yang sah.
  const certificateItems = collection(content, "certificates");
  const certificates = certificateItems
    .map((item) => ({
      title: item.title ?? "",
      icon: resolveIcon(item.icon, ShieldCheck),
    }))
    .filter((item) => item.title.trim().length > 0);

  return (
    <>
      {/* About Page Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            aboutJsonLd(
              leadership.map((l) => ({ name: l.name, role: l.role })),
              { siteUrl: seo.siteUrl, locale: seo.locale }
            )
          ),
        }}
      />
      <PageHero
        eyebrow={setting(content, "about.hero.eyebrow", "Tentang Kami")}
        title={setting(content, "about.hero.title", "SANATA - Your Building Partner")}
        description={setting(
          content,
          "about.hero.description",
          "SANATA Construction adalah kontraktor konstruksi, renovasi, dan desain arsitektur kelas enterprise sejak 2010 — didukung RUMAMESRA untuk interior fit out dan finishing."
        )}
      />

      {/* 2. Visi & Misi */}
      <section className="py-24">
        <Container>
          <SectionHeading
            eyebrow="Visi & Misi"
            title="Mitra Bangun yang Tepercaya"
            align="center"
            className="mx-auto"
          />
          <div className="mt-14 grid gap-6 lg:grid-cols-2">
            <RevealOnScroll>
              <GlassPanel className="h-full p-8">
                <IconTile>
                  <Eye size={22} />
                </IconTile>
                <p className="mt-5 font-display text-xl font-semibold text-white">Visi</p>
                <p className="mt-3 leading-8 text-charcoal-300">
                  {setting(
                    content,
                    "about.visi",
                    "Menjadi mitra bangun tepercaya di Indonesia — penyedia solusi structural, civil, dan sport facilities kelas enterprise, sekaligus specialist interior fit out dan finishing melalui RUMAMESRA."
                  )}
                </p>
              </GlassPanel>
            </RevealOnScroll>
            <RevealOnScroll delay={0.1}>
              <GlassPanel className="h-full p-8">
                <IconTile>
                  <Target size={22} />
                </IconTile>
                <p className="mt-5 font-display text-xl font-semibold text-white">Misi</p>
                <p className="mt-3 leading-8 text-charcoal-300">
                  {setting(
                    content,
                    "about.misi",
                    "Menghadirkan solusi konstruksi presisi dengan standar keselamatan dan kualitas tertinggi: melayani kebutuhan structural, civil, dan sport facilities melalui SANATA, serta interior fit out dan finishing melalui RUMAMESRA."
                  )}
                </p>
              </GlassPanel>
            </RevealOnScroll>
          </div>
        </Container>
      </section>

      {/* 3. Brand pillars: SANATA & RUMAMESRA */}
      <BrandPillars />

      {/* 4. Our Process teaser */}
      <section className="py-24">
        <Container>
          <SectionHeading
            eyebrow="Proses Kerja"
            title="Langkah Menuju Proyek Anda"
            align="center"
            className="mx-auto"
          />
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {PROCESS_TEASER_STEPS.map((step, i) => (
              <RevealOnScroll key={step.phase} delay={i * 0.08}>
                <Link href="/process" className="group block h-full">
                  <GlassPanel className="h-full p-7 transition-colors duration-300 hover:border-desert-400/40">
                    <div className="flex items-start justify-between gap-4">
                      <IconTile>
                        <step.icon size={20} />
                      </IconTile>
                      <span className="font-display text-2xl font-bold tracking-[0.08em] text-desert-400/40">
                        {step.phase}
                      </span>
                    </div>
                    <p className="mt-5 font-display text-lg font-semibold text-white">{step.title}</p>
                    <p className="mt-2 text-sm leading-7 text-charcoal-300">{step.desc}</p>
                    <span className="mt-5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-desert-300 transition group-hover:text-desert-200">
                      Lihat Detail
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                    </span>
                  </GlassPanel>
                </Link>
              </RevealOnScroll>
            ))}
          </div>
          <RevealOnScroll className="mt-12 flex justify-center">
            <Link
              href="/process"
              className="inline-flex items-center gap-2 rounded-xl border border-desert-400/40 bg-desert-400/15 px-6 py-3.5 text-sm font-semibold text-desert-200 transition hover:bg-desert-400/25"
            >
              Lihat Proses Lengkap <ArrowRight size={16} />
            </Link>
          </RevealOnScroll>
        </Container>
      </section>

      <section className="border-y border-white/10 bg-charcoal-800/60 py-24">
        <Container>
          <SectionHeading eyebrow="Nilai Inti" title="Prinsip yang Kami Pegang" align="center" className="mx-auto" />
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {values.map((v, i) => (
              <RevealOnScroll key={`${v.title}-${i}`} delay={i * 0.08}>
                <GlassPanel className="h-full p-7">
                  <IconTile>
                    <v.icon size={22} />
                  </IconTile>
                  <p className="mt-5 font-display text-lg font-semibold text-white">{v.title}</p>
                  <p className="mt-2 text-sm leading-7 text-charcoal-300">{v.desc}</p>
                </GlassPanel>
              </RevealOnScroll>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-24">
        <Container>
          <SectionHeading eyebrow="Perjalanan Kami" title="Sejarah Sanata Construction" />
          <div className="relative mt-14 space-y-10 border-l border-desert-400/25 pl-8">
            {timeline.map((t, i) => (
              <RevealOnScroll key={`${t.year}-${i}`} delay={i * 0.08} className="relative">
                <span className="absolute -left-[38px] flex h-4 w-4 items-center justify-center rounded-full border border-desert-400/50 bg-desert-400/25 shadow-[0_0_20px_rgba(201,173,130,0.35)]" />
                <p className="font-display text-2xl font-bold tracking-[0.06em] text-white">{t.year}</p>
                <p className="mt-1 font-semibold uppercase tracking-[0.14em] text-desert-200">{t.title}</p>
                <p className="mt-1 text-sm leading-7 text-charcoal-300">{t.desc}</p>
              </RevealOnScroll>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-y border-white/10 bg-charcoal-800/60 py-24">
        <Container>
          <SectionHeading eyebrow="Kepemimpinan" title="Tim di Balik Sanata" align="center" className="mx-auto" />
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {leadership.map((l, i) => (
              <RevealOnScroll key={`${l.name}-${i}`} delay={i * 0.08}>
                <GlassPanel className="h-full p-6 text-center">
                  {l.imageUrl ? (
                    <div className="relative mx-auto h-16 w-16 overflow-hidden rounded-full border border-desert-400/25">
                      <Image src={mediaSrc(l.imageUrl)} alt={l.name} fill sizes="64px" className="object-cover" />
                    </div>
                  ) : (
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-desert-400/25 bg-desert-400/10 font-display text-xl font-bold text-desert-300">
                      {l.name.charAt(0)}
                    </div>
                  )}
                  <p className="mt-4 font-display font-semibold text-white">{l.name}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-charcoal-300">{l.role}</p>
                </GlassPanel>
              </RevealOnScroll>
            ))}
          </div>
        </Container>
      </section>

      {/*
        Sertifikasi — badge legalitas dari koleksi `certificates`.
        Seksi ini hanya tampil kalau admin sudah mengisi koleksinya; kalau
        kosong, badge Tak muncul (lebih baik kosong daripada menampilkan
        klaim sertifikasi yang tak pernah diisi).
      */}
      {certificates.length > 0 && (
        <section className="border-y border-white/10 bg-charcoal-800/60 py-24">
          <Container>
            <SectionHeading
              eyebrow="Sertifikasi"
              title="Legalitas & Standar Mutu"
              align="center"
              className="mx-auto"
            />
            <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {certificates.map((cert, i) => (
                <RevealOnScroll key={`${cert.title}-${i}`} delay={i * 0.08}>
                  <GlassPanel className="h-full p-7 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-desert-400/25 bg-desert-400/10 text-desert-300">
                      <cert.icon size={26} />
                    </div>
                    <p className="font-display mt-5 text-base font-semibold text-white">
                      {cert.title}
                    </p>
                  </GlassPanel>
                </RevealOnScroll>
              ))}
            </div>
          </Container>
        </section>
      )}

      <section className="py-24">
        <Container>
          <SectionHeading eyebrow="Sertifikasi & Penghargaan" title="Diakui Standar Industri" align="center" className="mx-auto" />
          <RevealOnScroll className="mt-12 flex flex-wrap justify-center gap-4">
            {awards.map((a, i) => (
              <span
                key={`${a}-${i}`}
                className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-slate-200 backdrop-blur-xl"
              >
                <Award size={16} className="text-amber-300" /> {a}
              </span>
            ))}
          </RevealOnScroll>
        </Container>
      </section>
    </>
  );
}
