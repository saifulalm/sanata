import { Container } from "@/components/ui/Container";

/**
 * Hero halaman.
 *
 * Aksen warna diambil dari `--color-brand-accent`, yang menunjuk ke
 * `brand.primary_color` untuk SANATA dan `rumamesra.primary_color` untuk
 * RUMAMESRA. Jadi satu komponen ini otomatis mengikuti brand aktifnya —
 * tanpa perlu membuat dua versi terpisah.
 *
 * `color-mix()` dipakai supaya intensitas opacity bisa diatur dalam satu
 * nilai warna, baik warna Desert (#C9AD82) maupun Sage (#4E524C).
 */
export function PageHero({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top,color-mix(in_srgb,var(--color-brand-accent)_10%,transparent),_transparent_28%),radial-gradient(circle_at_78%_20%,color-mix(in_srgb,var(--color-brand-accent)_8%,transparent),_transparent_22%),linear-gradient(180deg,var(--public-surface-1)_0%,var(--public-surface-2)_100%)] pb-16 pt-36 text-white">
      {/* Grid aksen brand */}
      <div
        className="absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(color-mix(in srgb, var(--color-brand-accent) 25%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-brand-accent) 25%, transparent) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
        }}
      />
      {/* Garis aksen di dasar */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[color:var(--color-brand-accent)]/50 to-transparent" />
      <Container className="relative">
        <div className="max-w-4xl rounded-[2rem] border border-white/10 bg-white/[0.03] px-6 py-8 shadow-[0_30px_90px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:px-8">
          {/*
           * Eyebrow — warna aksen brand aktif (Desert untuk SANATA, Sage untuk
           * RUMAMESRA).
           *
           * Warnanya lewat kelas `.eyebrow-brand`, bukan arbitrary value
           * `text-[color:var(--color-brand-accent)]`, karena kelas itu bisa
           * di-override di mode terang — lihat `brandOverrides.ts`. Dengan
           * arbitrary value, warna aksen tetap terang di atas latar terang
           * dan kontrasnya jatuh di bawah ambang WCAG AA.
           */}
          <p className="eyebrow-brand font-accent text-xs font-semibold uppercase tracking-[0.28em]">
            {eyebrow}
          </p>
          <h1 className="font-display-heading mt-3 max-w-3xl text-4xl leading-tight tracking-[0.04em] md:text-5xl">
            {title}
          </h1>
          {/* Charcoal text */}
          {description && <p className="mt-4 max-w-2xl text-charcoal-200">{description}</p>}
        </div>
      </Container>
    </section>
  );
}
