import type { Metadata } from "next";
import { avenir } from "@/lib/fonts";
import { getSeoConfig } from "@/lib/seo";
import { getSiteContent } from "@/lib/siteContent";
import {
  buildAppearanceOverrides,
  buildAppearanceStyle,
} from "@/lib/appearanceOverrides";
import {
  buildBrandOverrides,
  buildBrandStyle,
  buildRumamesraOverrides,
} from "@/lib/brandOverrides";
import "./globals.css";

/**
 * Metadata dasar seluruh situs diambil dari menu SEO di panel admin, sehingga
 * judul, deskripsi, gambar sosial, dan kode verifikasi bisa diubah tanpa deploy.
 */
export async function generateMetadata(): Promise<Metadata> {
  const config = await getSeoConfig();
  const images = config.ogImage ? [{ url: config.ogImage }] : undefined;

  return {
    metadataBase: new URL(config.siteUrl),
    icons: { icon: config.favicon },
    title: {
      default: config.defaultTitle,
      template: config.titleTemplate,
    },
    description: config.description,
    keywords: config.keywords,
    ...(config.allowIndexing ? {} : { robots: { index: false, follow: false } }),
    ...(config.googleVerification || config.bingVerification
      ? {
          verification: {
            ...(config.googleVerification ? { google: config.googleVerification } : {}),
            ...(config.bingVerification ? { other: { "msvalidate.01": config.bingVerification } } : {}),
          },
        }
      : {}),
    openGraph: {
      title: config.defaultTitle,
      description: config.description,
      siteName: config.companyName,
      url: config.siteUrl,
      locale: "id_ID",
      type: "website",
      ...(images ? { images } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: config.defaultTitle,
      description: config.description,
      ...(images ? { images } : {}),
    },
  };
}

/**
 * Root layout.
 *
 * Override brand (warna aksen, warna dasar, font display, bobot font) diambil
 * dari panel admin dan dipasang GLOBAL di sini — berlaku untuk situs publik
 * DAN panel admin, sesuai keputusan pemilik proyek.
 *
 * Kegagalan API tidak boleh merobohkan seluruh situs: bila konten tak bisa
 * diambil, override dilewati dan token CSS bawaan yang dipakai.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getSiteContent()
    .then((content) => content.settings)
    .catch(() => ({}) as Record<string, string>);

  /*
   * Tema awal untuk atribut `data-theme` pada `<html>`.
   *
   * Skrip tema di `app/(public)/layout.tsx` menulis atribut ini SEBELUM
   * React hidrasi (supaya pengunjung tidak melihat kedipan tema gelap lalu
   * terang). Tanpa nilai yang sama dirender server, React menemukan atribut
   * `data-theme` yang tidak ada di HTML server dan melaporkan:
   *
   *   "A tree hydrated but some attributes of the server rendered HTML
   *    didn't match the client properties."
   *
   * Dengan merender tema yang sama di server, atributnya sudah cocok sejak
   * awal; `suppressHydrationWarning` pada `<html>` menutup kasus ketika
   * pengunjung punya pilihan tersimpan di `localStorage` yang berbeda.
   *
   * Nilai sudah disanitasi di backend (hanya "dark" atau "light").
   */
  const defaultTheme =
    settings["appearance.default_theme"]?.trim() === "light" ? "light" : "dark";

  const brandStyle = buildBrandStyle(
    buildBrandOverrides(settings),
    buildRumamesraOverrides(settings),
  );

  // Override "Tampilan & Latar": warna permukaan, pola latar, dan radius.
  // Dipisah dari brand style karena cakupannya berbeda — brand override
  // berlaku global (situs publik + panel admin), sedangkan tampilan hanya
  // berlaku di `.public-layout`.
  const appearanceStyle = buildAppearanceStyle(buildAppearanceOverrides(settings));

  return (
    <html
      lang="id"
      className={avenir.variable}
      data-theme={defaultTheme}
      /*
       * Atribut `data-theme` bisa berbeda dari HTML server bila pengunjung
       * punya pilihan tema tersimpan di `localStorage` — skrip di
       * `app/(public)/layout.tsx` menulisnya sebelum React hidrasi.
       *
       * React hanya mengecek SATU level ke dalam pada elemen ini (teks dan
       * atributnya sendiri), jadi halaman di bawahnya tetap divalidasi
       * penuh — bukan jalan pintas untuk menyembunyikan masalah lain.
       */
      suppressHydrationWarning
    >
      <head>
        {/*
          Override brand dari CMS. Diletakkan di dalam `<head>` supaya
          berlaku sebelum halaman mana pun digambar — tidak ada kedipan
          warna accent lama di frame pertama.
        */}
        <style dangerouslySetInnerHTML={{ __html: brandStyle }} />
        {/* Override tampilan & latar — hanya untuk `.public-layout`. */}
        <style dangerouslySetInnerHTML={{ __html: appearanceStyle }} />
      </head>
      <body className="flex min-h-screen flex-col">{children}</body>
    </html>
  );
}
