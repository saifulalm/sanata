import type { Metadata } from "next";
import Link from "next/link";
import { getIndexableCatalogEntries, getSitemapEntries } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Peta Situs",
  description: "Daftar seluruh halaman yang tersedia di situs SANATA GROUP.",
  alternates: { canonical: "/sitemap" },
};

/**
 * Cache halaman mengikuti peta XML di `app/sitemap.ts` (1 jam). Isi katalog
 * dan artikel berubah jauh lebih lambat dari satu jam, jadi tidak perlu
 * merender ulang tiap permintaan.
 */
export const revalidate = 3600;

/**
 * Peta Situs versi HTML.
 *
 * Sitemap XML-nya dilayani oleh metadata route `app/sitemap.ts` (alamat
 * /sitemap.xml). Halaman ini adalah padanannya yang bisa diklik pembaca —
 * sebelumnya footer menaut ke /sitemap yang tak pernah ada, jadi tautannya
 * selalu 404.
 *
 * Daftar halaman memakai sumber yang SAMA dengan `app/sitemap.ts`: halaman
 * statik, artikel journal, dan katalog layanan/proyek. Kalau sumbernya
 * berbeda, peta HTML dan peta XML akan saling bertentangan.
 */

/**
 * Halaman statis — cerminan `STATIC_ROUTES` di `app/sitemap.ts`.
 * Label mengikuti penamaan yang dipakai di navigasi & footer publik.
 */
const STATIC_PATHS: { path: string; label: string }[] = [
  { path: "/", label: "Beranda" },
  { path: "/about", label: "About Us" },
  { path: "/services", label: "Layanan" },
  { path: "/projects", label: "Portofolio" },
  { path: "/process", label: "Proses" },
  { path: "/journal", label: "Journal" },
  { path: "/clients", label: "Sektor Klien" },
  { path: "/testimonials", label: "Testimonial" },
  { path: "/gallery", label: "Galeri" },
  { path: "/career", label: "Karier" },
  { path: "/faq", label: "FAQ" },
  { path: "/contact", label: "Contact Us" },
  { path: "/privacy", label: "Privasi" },
  { path: "/terms", label: "Syarat & Ketentuan" },
];

export default async function SitemapPage() {
  const [contents, products] = await Promise.all([
    getSitemapEntries(),
    getIndexableCatalogEntries(),
  ]);

  const sections: { title: string; links: { href: string; label: string }[] }[] = [
    {
      title: "Halaman",
      links: STATIC_PATHS.map((item) => ({ href: item.path, label: item.label })),
    },
    {
      // Artikel journal. Sumber data (`SitemapEntry`) hanya membawa slug,
      // jadi slug itulah yang dipakai sebagai label tautan.
      title: "Journal",
      links: contents.map((item) => ({ href: `/journal/${item.slug}`, label: item.slug })),
    },
    {
      // Katalog layanan & proyek. Nama katalog dipakai kalau ada; kalau tidak
      // (item lama / API gagal), slug dipakai sebagai pengganti.
      title: "Layanan",
      links: products.map((item) => ({
        href: `/services/${item.slug}`,
        label: item.name ?? item.slug,
      })),
    },
    {
      title: "Proyek",
      links: products.map((item) => ({
        href: `/projects/${item.slug}`,
        label: item.name ?? item.slug,
      })),
    },
  ].filter((section) => section.links.length > 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6 lg:px-8">
      <p className="text-xs uppercase tracking-[0.28em] text-desert-400">Navigasi</p>
      <h1 className="mt-3 text-3xl font-semibold uppercase tracking-[0.08em] text-white sm:text-4xl">
        Peta Situs
      </h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-charcoal-300">
        Daftar lengkap halaman yang tersedia di SANATA GROUP. Gunakan menu di
        atas atau tautan di bawah untuk menjelajah situs.
      </p>

      <nav
        aria-label="Peta situs"
        className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4"
      >
        {sections.map((section) => (
          <section key={section.title}>
            {/* Judul seksi memakai `charcoal-200` (#9AA9AD): rasio kontras
                terhadap latar gelap `.public-theme` (#1A1F22) = 6.85:1, jauh
                di atas ambang 4.5:1. `charcoal-500` (1.41:1) praktis tak
                terbaca dan tak boleh dipakai di tema gelap. */}
            <h2 className="font-accent text-xs font-semibold uppercase tracking-[0.22em] text-charcoal-200">
              {section.title}
            </h2>
            <ul className="mt-3 space-y-2">
              {section.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-charcoal-200 transition hover:text-desert-300"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
