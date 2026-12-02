import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Building2 } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { GlassPanel, EmptyState } from "@/components/ui/Surface";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { getProducts, type ProductItem } from "@/lib/api";
import { mediaSrc } from "@/lib/media";

function ProjectCard({ project }: { project: ProductItem }) {
  const imageUrl = project.images[0]?.url ?? null;

  return (
    <Link href={`/projects/${project.slug}`} className="group block h-full">
      <GlassPanel className="flex h-full flex-col overflow-hidden transition-colors duration-300 group-hover:border-desert-400/35">
        {/* Media — gambar CMS bila ada, ilustrasi desert sebagai cadangan */}
        <div className="relative aspect-[4/3] overflow-hidden">
          {imageUrl ? (
            <Image
              src={mediaSrc(imageUrl)}
              alt={project.name}
              fill
              sizes="(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,var(--public-surface-1)_0%,var(--public-surface-3)_100%)]">
              <Building2 size={40} className="text-desert-400/40" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--public-surface-3)]/85 via-transparent to-transparent" aria-hidden="true" />
          {project.category && (
            <span className="absolute left-4 top-4 rounded-full border border-desert-400/30 bg-[var(--public-surface-3)]/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-desert-200 backdrop-blur-xl">
              {project.category.name}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col p-6">
          <p className="font-display text-lg font-semibold leading-snug text-white">
            {project.name}
          </p>
          <p className="mt-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-desert-300">
            Lihat Detail
            <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
          </p>
        </div>
      </GlassPanel>
    </Link>
  );
}

/**
 * Section portofolio: maksimal 6 proyek terbaru dari API.
 * Semua panggilan API diakhiri `.catch()` agar halaman tetap tampil
 * meski backend offline — kosong = EmptyState, bukan placeholder palsu.
 */
export async function HomeWireProjects() {
  const result = await getProducts({ pageSize: 6 }).catch(() => null);
  const projects = (result?.data ?? []).slice(0, 6);

  return (
    <section className="py-24">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            eyebrow="Portofolio"
            title="Proyek Pilihan Kami"
            description="Pekerjaan nyata yang menunjukkan bagaimana standar SANATA diterapkan di lapangan."
          />
          <Link
            href="/projects"
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-desert-300 transition hover:text-desert-200"
          >
            Lihat Semua Proyek <ArrowRight size={14} />
          </Link>
        </div>

        {projects.length === 0 ? (
          <EmptyState>
            Belum ada proyek untuk ditampilkan. Silakan kembali lagi nanti.
          </EmptyState>
        ) : (
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project, index) => (
              <RevealOnScroll key={project.id} delay={index * 0.06} className="h-full">
                <ProjectCard project={project} />
              </RevealOnScroll>
            ))}
          </div>
        )}
      </Container>
    </section>
  );
}