import type { Metadata } from "next";
import { HomeWireHero, DEFAULT_HERO_SCENES, DEFAULT_HERO_HEADLINE, DEFAULT_HERO_SUBHEADLINE } from "@/components/home/HomeWireHero";
import { HomeWireAbout } from "@/components/home/HomeWireAbout";
import { HomeWireServices } from "@/components/home/HomeWireServices";
import { HomeWireStats } from "@/components/home/HomeWireStats";
import { HomeWireServiceGrid } from "@/components/home/HomeWireServiceGrid";
import { HomeWireWhy } from "@/components/home/HomeWireWhy";
import { HomeWireProjects } from "@/components/home/HomeWireProjects";
import { HomeWireNews } from "@/components/home/HomeWireNews";
import { collection, getSiteContent, setting } from "@/lib/siteContent";
import {
  normalizeHeroScenes,
  normalizeServiceItems,
  normalizeServiceTitles,
  normalizeStats,
  normalizeWhyItems,
} from "@/lib/siteContentNormalize";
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

  // ── Konten CMS untuk beranda ────────────────────────────────────────────
  // Semua seksi di bawah membaca dari koleksi & setting yang sama, jadi
  // perubahan di panel admin langsung terlihat di halaman publik.
  const heroScenes = normalizeHeroScenes(
    collection(content, "home_hero_scenes"),
    DEFAULT_HERO_SCENES,
  );
  const stats = normalizeStats(collection(content, "home_stats"));
  const serviceCards = normalizeServiceItems(collection(content, "home_services"));
  const whyItems = normalizeWhyItems(collection(content, "home_why"));
  const sanataServiceTitles = normalizeServiceTitles(
    collection(content, "sanata_services"),
  );
  const rumahesraServiceTitles = normalizeServiceTitles(
    collection(content, "rumahesra_services"),
  );

  // Poin "Kenapa Memilih Kami" juga mengisi panel highlight di seksi About.
  const aboutHighlights = whyItems.map((item) => ({
    icon: item.icon,
    label: item.title,
    desc: item.body ?? "",
  }));

  // Jeda carousel hero dari CMS. Nilai tak valid (bukan angka, negatif)
  // jatuh ke bawaan 4500 ms.
  const carouselIntervalRaw = Number.parseInt(
    setting(content, "home.hero.carousel_interval_ms", "4500"),
    10,
  );
  const carouselIntervalMs =
    Number.isFinite(carouselIntervalRaw) && carouselIntervalRaw >= 0
      ? carouselIntervalRaw
      : 4500;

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
      <HomeWireHero
        scenes={heroScenes}
        headline={setting(content, "home.hero.headline", DEFAULT_HERO_HEADLINE)}
        subheadline={setting(
          content,
          "home.hero.subheadline",
          DEFAULT_HERO_SUBHEADLINE,
        )}
        label={setting(content, "home.hero.carousel_label", "SANATA Highlights")}
        intervalMs={carouselIntervalMs}
      />

      {/* 2. About Us */}
      <HomeWireAbout
        heading={setting(content, "home.about.heading", FALLBACK_ABOUT_HEADING)}
        description={setting(content, "home.about.body", FALLBACK_ABOUT_BODY)}
        highlights={aboutHighlights}
      />

      {/* 3. Our Services — kartu brand SANATA + RUMAMESRA */}
      <HomeWireServices
        sanataItems={sanataServiceTitles}
        rumahesraItems={rumahesraServiceTitles}
      />

      {/* 4. Statistik pencapaian (koleksi `home_stats`) */}
      <HomeWireStats stats={stats} />

      {/* 5. Ringkasan Layanan (koleksi `home_services`) */}
      <HomeWireServiceGrid services={serviceCards} />

      {/* 6. Kenapa Memilih Kami (koleksi `home_why`) */}
      <HomeWireWhy items={whyItems} />

      {/* 7. Projects / Portofolio */}
      <HomeWireProjects />

      {/* 8. News / Jurnal */}
      <HomeWireNews />
    </>
  );
}
