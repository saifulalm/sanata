import type { Metadata } from "next";
import { HomeWireHero } from "@/components/home/HomeWireHero";
import { HomeWireAbout } from "@/components/home/HomeWireAbout";
import { HomeWireServices } from "@/components/home/HomeWireServices";
import { HomeWireProjects } from "@/components/home/HomeWireProjects";
import { HomeWireNews } from "@/components/home/HomeWireNews";
import { getSiteContent, setting } from "@/lib/siteContent";
import { getSeoConfig, localBusinessJsonLd, organizationJsonLd } from "@/lib/seo";

/**
 * Metadata beranda diambil dari menu SEO di panel admin.
 *
 * Nilai sebelumnya ditulis langsung di kode, jadi setiap perubahan judul atau
 * deskripsi di CMS tidak pernah muncul di halaman utama — sumber kebenaran
 * ada di satu tempat, yaitu `seo.default_title` / `seo.default_description`.
 */
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeoConfig();
  return {
    title: seo.defaultTitle,
    description: seo.description,
    alternates: { canonical: `${seo.siteUrl}/` },
  };
}

const FALLBACK_ABOUT_HEADING = "Dua Brand, Satu Standar Pengerjaan";
const FALLBACK_ABOUT_BODY =
  "SANATA - Your Building Partner menangani structural engineering, civil engineering, dan pembangunan fasilitas olahraga dengan standar teknik yang terukur. Dilengkapi RUMAMESRA untuk interior fit out finishing, kami menuntaskan proyek dari struktur hingga detail ruangan.";
const EMPTY_SITE_CONTENT = { collections: {}, settings: {} };

/**
 * Homepage publik (wireframe baru) — menggantikan redirect under-construction.
 * Header, footer, dan WhatsApp float sudah disediakan (public)/layout.tsx.
 */
export default async function HomePage() {
  // Konten situs bisa di-override admin; kegagalan API memakai fallback Indonesia.
  const [content, seo] = await Promise.all([
    getSiteContent().catch(() => EMPTY_SITE_CONTENT),
    getSeoConfig(),
  ]);

  // Data kontak untuk schema organisasi & bisnis lokal. Kosong berarti
  // properti itu dilewati, bukan diisi nilai tebakan.
  const contact = {
    phone: setting(content, "contact.phone") || undefined,
    email: setting(content, "contact.email") || undefined,
    address: setting(content, "contact.address") || undefined,
    whatsapp: setting(content, "contact.whatsapp") || undefined,
  };

  return (
    <>
      {/*
        Schema organisasi + bisnis lokal.
        Tanpa ini, Google tidak punya sinyal bahwa situs ini milik kontraktor
        di wilayah tertentu — hasil pencarian lokal ("kontraktor tangerang")
        hampir tidak pernah memuat situs ini.
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd(contact, seo)),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(localBusinessJsonLd(seo, contact)),
        }}
      />

      {/* 1. Hero — carousel banner "SANATA - Your Building Partner" */}
      <HomeWireHero />

      {/* 2. About Us */}
      <HomeWireAbout
        heading={setting(content, "home.about.heading", FALLBACK_ABOUT_HEADING)}
        description={setting(content, "home.about.body", FALLBACK_ABOUT_BODY)}
      />

      {/* 3. Our Services — kartu brand SANATA + RUMAMESRA */}
      <HomeWireServices />

      {/* 4. Projects / Portofolio */}
      <HomeWireProjects />

      {/* 5. News / Jurnal */}
      <HomeWireNews />
    </>
  );
}
