import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Newspaper } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { GlassPanel, EmptyState } from "@/components/ui/Surface";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { getArticles, type ContentItem } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { mediaSrc } from "@/lib/media";

function ArticleCard({ article }: { article: ContentItem }) {
  const published = article.publishedAt ? formatDate(article.publishedAt) : null;

  return (
    <Link href={`/journal/${article.slug}`} className="group block h-full">
      <GlassPanel className="flex h-full flex-col overflow-hidden transition-colors duration-300 group-hover:border-desert-400/35">
        {/* Cover — gambar CMS bila ada, ilustrasi desert sebagai cadangan */}
        <div className="relative aspect-[16/10] overflow-hidden">
          {article.coverImage ? (
            <Image
              src={mediaSrc(article.coverImage)}
              alt={article.title}
              fill
              sizes="(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,var(--public-surface-1)_0%,var(--public-surface-3)_100%)]">
              <Newspaper size={36} className="text-desert-400/40" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--public-surface-3)]/80 via-transparent to-transparent" aria-hidden="true" />
          {published && (
            <span className="absolute left-4 top-4 rounded-full border border-desert-400/30 bg-[var(--public-surface-3)]/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-desert-200 backdrop-blur-xl">
              {published}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col p-6">
          <p className="font-display text-lg font-semibold leading-snug text-white">
            {article.title}
          </p>
          {article.excerpt && (
            <p className="mt-3 line-clamp-3 text-sm leading-7 text-charcoal-300">
              {article.excerpt}
            </p>
          )}
          <p className="mt-auto inline-flex items-center gap-2 pt-5 text-xs font-semibold uppercase tracking-[0.2em] text-desert-300">
            Baca Artikel
            <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
          </p>
        </div>
      </GlassPanel>
    </Link>
  );
}

/**
 * Section berita/jurnal: maksimal 3 artikel terbaru dari API.
 * Panggilan API diakhiri `.catch()` — backend offline tetap aman,
 * kosong = EmptyState yang tulus, bukan konten palsu.
 */
export async function HomeWireNews() {
  const result = await getArticles({ pageSize: 3 }).catch(() => null);
  const articles = (result?.data ?? []).slice(0, 3);

  return (
    <section className="border-t border-white/10 bg-charcoal-800/40 py-24">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            eyebrow="Berita & Insight"
            title="Terbaru dari Jurnal"
            description="Update proyek, wawasan teknis, dan kabar terbaru dari SANATA & RUMAMESRA."
          />
          <Link
            href="/journal"
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-desert-300 transition hover:text-desert-200"
          >
            Lihat Semua Artikel <ArrowRight size={14} />
          </Link>
        </div>

        {articles.length === 0 ? (
          <EmptyState>
            Belum ada artikel yang diterbitkan. Silakan kembali lagi nanti.
          </EmptyState>
        ) : (
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((article, index) => (
              <RevealOnScroll key={article.id} delay={index * 0.06} className="h-full">
                <ArticleCard article={article} />
              </RevealOnScroll>
            ))}
          </div>
        )}
      </Container>
    </section>
  );
}