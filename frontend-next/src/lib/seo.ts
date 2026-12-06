import { getSiteContent, setting } from "@/lib/siteContent";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

/**
 * Basis URL kanonik bawaan. Nilai dari CMS (`seo.site_url`) menimpanya lewat
 * `getSeoConfig()`; konstanta ini tetap ada sebagai cadangan untuk pemanggil
 * sinkron dan saat API konten tidak dapat dihubungi.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://sanatagroup.id").replace(/\/$/, "");

export interface SeoConfig {
  siteUrl: string;
  companyName: string;
  defaultTitle: string;
  titleTemplate: string;
  description: string;
  keywords: string[];
  ogImage: string | null;
  allowIndexing: boolean;
  googleVerification: string | null;
  bingVerification: string | null;
  organizationType: string;
  areaServed: string;
  /** URL favicon dari CMS (`brand.favicon_url`) — relatif terhadap situs sendiri. */
  favicon: string;
  /** Kode loci (mis. "id-ID") untuk properti `inLanguage` pada JSON-LD. */
  locale: string;
}

function boolSetting(value: string, fallback: boolean) {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return fallback;
  return !["false", "0", "no", "off"].includes(normalized);
}

/**
 * Menormalkan basis URL situs menjadi URL yang pasti bisa di-parse.
 *
 * Nilai `seo.site_url` berasal dari CMS dan dipakai `new URL()` di root layout
 * (`metadataBase`). Nilai yang tidak bisa di-parse — mis. domain polos tanpa
 * skema, atau `javascript:...` — membuat root layout melempar
 * `TypeError: Invalid URL`, dan itu menjatuhkan SELURUH situs: semua halaman
 * publik dan panel admin membalas 500. Akibatnya admin tak bisa memperbaiki
 * nilai itu dari panel, karena panelnya ikut mati.
 *
 * Backend sudah menormalkan & menolak nilai rusak saat penyimpanan, tapi nilai
 * lama di database atau cache yang sudah terpoison bisa saja masih terbawa.
 * Jadi lapisan ini melakukan normalisasi defensif: apa pun yang tak bisa di-parse
 * jatuh ke `SITE_URL` bawaan.
 */
export function normalizeSiteUrl(raw: string, fallback: string = SITE_URL): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Skema eksplisit dipertahankan; domain polos diasumsikan https.
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    if (!isValidHost(url.hostname)) return fallback;
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
    return `${url.origin}${path}`;
  } catch {
    return fallback;
  }
}

/**
 * Cek host minimum yang sah.
 *
 * Tanpa cek ini, nilai seperti `https:` (skema tanpa `//`) menjadi
 * `https://https` — URL yang technically valid tapi bukan domain. Host harus
 * punya titik (mis. `sanatagroup.id`), boleh `localhost`, atau berupa alamat
 * IP.
 */
function isValidHost(hostname: string): boolean {
  if (!hostname) return false;
  if (hostname === "localhost") return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(hostname);
}

/**
 * Setelan SEO global dari CMS. Semua kunci punya cadangan, sehingga situs tetap
 * punya metadata yang benar sebelum admin pernah membuka menu SEO.
 */
export async function getSeoConfig(): Promise<SeoConfig> {
  const content = await getSiteContent();
  const companyName = setting(content, "site.company_name", "Sanata Construction");
  const siteUrl = normalizeSiteUrl(setting(content, "seo.site_url", SITE_URL) || SITE_URL);
  const ogImage = setting(content, "seo.default_og_image").trim();

  return {
    siteUrl,
    companyName,
    defaultTitle: setting(
      content,
      "seo.default_title",
      `${companyName} — Mitra Konstruksi Terpercaya`
    ),
    titleTemplate: setting(content, "seo.title_template", `%s | ${companyName}`),
    description: setting(
      content,
      "seo.default_description",
      "Sanata Construction adalah kontraktor konstruksi, renovasi, dan desain arsitektur kelas enterprise yang mengutamakan kualitas, keselamatan kerja, dan ketepatan waktu."
    ),
    keywords: setting(content, "seo.keywords", "konstruksi, kontraktor, renovasi, arsitektur")
      .split(",")
      .map((keyword) => keyword.trim())
      .filter(Boolean),
    ogImage: ogImage ? (ogImage.startsWith("http") ? ogImage : `${siteUrl}${ogImage}`) : null,
    allowIndexing: boolSetting(setting(content, "seo.allow_indexing", "true"), true),
    googleVerification: setting(content, "seo.google_site_verification").trim() || null,
    bingVerification: setting(content, "seo.bing_site_verification").trim() || null,
    organizationType: setting(content, "seo.organization_type", "GeneralContractor"),
    areaServed: setting(content, "seo.area_served", "Jabodetabek"),
    favicon: setting(content, "brand.favicon_url", "/favicon.svg").trim() || "/favicon.svg",
    locale: setting(content, "seo.locale", "id-ID").trim() || "id-ID",
  };
}

export interface SitemapEntry {
  slug: string;
  type: "PAGE" | "POST";
  updatedAt: string;
  publishedAt: string | null;
}

/**
 * Konten terindeks untuk sitemap. Kegagalan API tidak boleh membuat
 * `/sitemap.xml` balas 500 — lebih baik sitemap berisi halaman statis saja.
 */
export async function getSitemapEntries(): Promise<SitemapEntry[]> {
  try {
    const res = await fetch(`${API_URL}/contents/sitemap-data`, { next: { revalidate: 3600 } });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data as SitemapEntry[]) ?? [];
  } catch {
    return [];
  }
}

export interface SeoFields {
  title: string;
  metaTitle?: string | null;
  metaDescription?: string | null;
  excerpt?: string | null;
  ogImage?: string | null;
  coverImage?: string | null;
  canonicalUrl?: string | null;
  noIndex?: boolean;
}

/**
 * Metadata Next dari field SEO konten, dengan urutan jatuh-balik yang sama
 * seperti yang dipakai mesin analisis di backend supaya pratinjau skor dan
 * keluaran nyata tidak pernah berbeda.
 *
 * `siteUrl` dipakai sebagai basis URL kanonik karena bisa berbeda dari
 * konstanta `SITE_URL` — CMS adalah sumber kebenaran untuk domain produksi.
 */
export function buildContentMetadata(content: SeoFields, path: string, siteUrl = SITE_URL) {
  const title = content.metaTitle?.trim() || content.title;
  const description = content.metaDescription?.trim() || content.excerpt?.trim() || undefined;
  const image = content.ogImage || content.coverImage || undefined;
  const url = content.canonicalUrl?.trim() || `${siteUrl}${path}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    ...(content.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title,
      description,
      url,
      type: "article" as const,
      ...(image ? { images: [{ url: image.startsWith("http") ? image : `${siteUrl}${image}` }] } : {}),
    },
    twitter: {
      card: "summary_large_image" as const,
      title,
      description,
      ...(image ? { images: [image.startsWith("http") ? image : `${siteUrl}${image}`] } : {}),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OPSI BERSAMA JSON-LD
//
// Setiap schema yang menempel ke halaman publik memakai domain dan bahasa dari
// CMS. Tanpa ini, JSON-LD tetap menunjuk ke domain bawaan walau admin sudah
// mengganti domain produksi — hasil rich snippet-nya bisa hilang.
// ─────────────────────────────────────────────────────────────────────────────

/** Opsi domain & bahasa untuk schema.org. */
export interface SchemaOptions {
  /** Basis URL situs; jatuh balik ke konstanta `SITE_URL`. */
  siteUrl?: string;
  /** Kode loci (mis. "id-ID") untuk properti `inLanguage`. */
  locale?: string;
}

/**
 * Menerapkan opsi bersama ke schema.
 *
 * `inLanguage` hanya dipasang bila locale tersedia — Google lebih suka
 * properti yang benar daripada yang menebak-nebak.
 */
function withSchemaOptions<T extends Record<string, unknown>>(
  schema: T,
  options?: SchemaOptions
): T & { inLanguage?: string } {
  const locale = options?.locale?.trim();
  return locale ? { ...schema, inLanguage: locale } : schema;
}

// ─────────────────────────────────────────────────────────────────────────────
// METADATA PRODUK / LAYANAN
//
// Entri katalog punya kolom SEO sendiri (metaTitle, metaDescription, ogImage,
// canonicalUrl, noIndex). Tanpa ini, setiap halaman /services/[slug] dan
// /projects/[slug] memakai nama produk apa adanya sebagai judul dan
// deskripsi produk mentah — sehingga semua entri berbagi cuplikan yang sama
// di hasil pencarian.
// ─────────────────────────────────────────────────────────────────────────────

export interface ProductSeoFields {
  name: string;
  metaTitle?: string | null;
  metaDescription?: string | null;
  description?: string | null;
  ogImage?: string | null;
  coverImage?: string | null;
  canonicalUrl?: string | null;
  noIndex?: boolean;
}

/**
 * Metadata untuk halaman detail layanan/proyek.
 *
 * `siteUrl` dipakai sebagai basis URL kanonik karena bisa berbeda dari
 * konstanta `SITE_URL` — CMS adalah sumber kebenaran untuk domain produksi.
 */
export function buildProductMetadata(product: ProductSeoFields, path: string, siteUrl = SITE_URL) {
  const title = product.metaTitle?.trim() || product.name;
  const description =
    product.metaDescription?.trim() || product.description?.trim() || undefined;
  const image = product.ogImage || product.coverImage || undefined;
  const url = product.canonicalUrl?.trim() || `${siteUrl}${path}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    ...(product.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title,
      description,
      url,
      type: "website" as const,
      ...(image ? { images: [{ url: image.startsWith("http") ? image : `${siteUrl}${image}` }] } : {}),
    },
    twitter: {
      card: "summary_large_image" as const,
      title,
      description,
      ...(image ? { images: [image.startsWith("http") ? image : `${siteUrl}${image}`] } : {}),
    },
  };
}

/** JSON-LD Article — membantu Google menampilkan hasil kaya. */
export function articleJsonLd(
  content: {
    title: string;
    metaDescription?: string | null;
    excerpt?: string | null;
    slug: string;
    coverImage?: string | null;
    ogImage?: string | null;
    publishedAt?: string | null;
    updatedAt?: string | null;
    author?: { name: string } | null;
  },
  options?: SchemaOptions
) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  const image = content.ogImage || content.coverImage;
  return withSchemaOptions(
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: content.title,
      description: content.metaDescription || content.excerpt || undefined,
      ...(image ? { image: [image.startsWith("http") ? image : `${siteUrl}${image}`] } : {}),
      datePublished: content.publishedAt ?? undefined,
      dateModified: content.updatedAt ?? content.publishedAt ?? undefined,
      author: { "@type": "Organization", name: content.author?.name ?? "Sanata Construction" },
      publisher: {
        "@type": "Organization",
        name: "Sanata Construction",
        logo: { "@type": "ImageObject", url: `${siteUrl}/icon` },
      },
      mainEntityOfPage: { "@type": "WebPage", "@id": `${siteUrl}/journal/${content.slug}` },
    },
    options
  );
}

/** JSON-LD organisasi — dipasang sekali di beranda. */
export function organizationJsonLd(
  contact: { phone?: string; email?: string; address?: string; whatsapp?: string },
  config?: SeoConfig
) {
  const siteUrl = config?.siteUrl ?? SITE_URL;
  return {
    "@context": "https://schema.org",
    "@type": config?.organizationType || "GeneralContractor",
    name: config?.companyName ?? "Sanata Construction",
    url: siteUrl,
    ...(config?.description ? { description: config.description } : {}),
    ...(config?.ogImage ? { image: config.ogImage } : {}),
    ...(contact.phone ? { telephone: contact.phone } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.address ? { address: { "@type": "PostalAddress", streetAddress: contact.address } } : {}),
    // Nomor WhatsApp diekspos sebagai kanal kontak khusus supaya hasil pencarian
    // bisa menawarkan aksi chat langsung.
    ...(contact.whatsapp
      ? {
          contactPoint: [
            {
              "@type": "ContactPoint",
              contactType: "customer service",
              telephone: `+${contact.whatsapp.replace(/\D/g, "")}`,
              availableLanguage: ["id", "en"],
              url: `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`,
            },
          ],
        }
      : {}),
    areaServed: config?.areaServed ?? "Jabodetabek",
    ...(config?.locale ? { inLanguage: config.locale } : {}),
  };
}

export interface IndexableProduct {
  slug: string;
  updatedAt: string;
  /**
   * Nama tampilan katalog (layanan/proyek). Opsional karena sumber berbeda:
   * `/products` tak pernah mengirim nama, sedangkan `/contents/sitemap-products`
   * mengirimkannya. Kalau kosong, konsumen memakai `slug` sebagai label.
   */
  name?: string;
}

/**
 * Slug layanan & proyek untuk sitemap. Keduanya memakai sumber data yang sama
 * (produk aktif) dan sebelumnya sama sekali tidak masuk sitemap.
 */
export async function getIndexableProducts(): Promise<IndexableProduct[]> {
  try {
    const res = await fetch(`${API_URL}/products?isActive=true&pageSize=200&page=1`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const json = await res.json();
    const rows = (json.data as Array<{ slug?: string; updatedAt?: string }>) ?? [];
    return rows
      .filter((row): row is { slug: string; updatedAt?: string } => Boolean(row.slug))
      .map((row) => ({ slug: row.slug, updatedAt: row.updatedAt ?? new Date().toISOString() }));
  } catch {
    return [];
  }
}

/**
 * Slug katalog yang benar-benar boleh diindeks.
 *
 * Endpoint publik `/products` tidak bisa memfilter `noIndex` (kolom itu tidak
 * ada di jalur publik), sehingga daftar di sini diambil dari endpoint
 * sitemap-data khusus katalog. Kegagalan API tidak boleh menggagalkan
 * `/sitemap.xml` — kembalikan daftar kosong.
 */
export async function getIndexableCatalogEntries(): Promise<IndexableProduct[]> {
  try {
    const res = await fetch(`${API_URL}/contents/sitemap-products`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const json = await res.json();
    const rows = (json.data as Array<{ slug?: string; updatedAt?: string; name?: string }>) ?? [];
    return rows
      .filter((row): row is { slug: string; updatedAt?: string; name?: string } => Boolean(row.slug))
      .map((row) => ({
        slug: row.slug,
        updatedAt: row.updatedAt ?? new Date().toISOString(),
        // Nama katalog dipakai sebagai label di peta situs HTML. Kalau backend
        // belum mengirimnya (item lama), `slug` dipakai sebagai pengganti.
        ...(row.name ? { name: row.name } : {}),
      }));
  } catch {
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// BREADCRUMBS JSON-LD
// Memudahkan Google memahami struktur hierarki halaman
// ─────────────────────────────────────────────────────────────────────────────

export interface BreadcrumbItem {
  name: string;
  url: string;
}

/**
 * Generate BreadcrumbList schema untuk halaman detail
 * @example
 * breadcrumbsJsonLd([
 *   { name: "Beranda", url: "/" },
 *   { name: "Layanan", url: "/services" },
 *   { name: "Renovasi Rumah", url: "/services/renovasi-rumah" }
 * ])
 */
export function breadcrumbsJsonLd(items: BreadcrumbItem[], options?: SchemaOptions) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": items.map((item, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": item.name,
      "item": `${siteUrl}${item.url}`,
    })),
  };
}

/**
 * Generate breadcrumb items untuk Journal article
 */
export function articleBreadcrumbs(categoryName?: string | null) {
  const items: BreadcrumbItem[] = [
    { name: "Beranda", url: "/" },
    { name: "Insight", url: "/journal" },
  ];
  if (categoryName) {
    items.push({ name: categoryName, url: `/journal?category=${categoryName.toLowerCase().replace(/\s+/g, '-')}` });
  }
  return items;
}

/**
 * Generate breadcrumb items untuk Services/Projects listing
 */
export function listingBreadcrumbs(type: "services" | "projects", categoryName?: string | null) {
  const typeName = type === "services" ? "Layanan" : "Proyek";
  const typeUrl = type === "services" ? "/services" : "/projects";

  const items: BreadcrumbItem[] = [
    { name: "Beranda", url: "/" },
    { name: typeName, url: typeUrl },
  ];
  if (categoryName) {
    items.push({ name: categoryName, url: `${typeUrl}?category=${categoryName.toLowerCase().replace(/\s+/g, '-')}` });
  }
  return items;
}

// ─────────────────────────────────────────────────────────────────────────────
// FAQ SCHEMA
// Membantu Google menampilkan FAQ di hasil pencarian
// ─────────────────────────────────────────────────────────────────────────────

export interface FaqItem {
  question: string;
  answer: string;
}

/**
 * Generate FAQPage schema untuk halaman FAQ
 */
export function faqJsonLd(faqs: FaqItem[], options?: SchemaOptions) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    ...(options?.locale ? { inLanguage: options.locale } : {}),
    "mainEntity": faqs.map((faq) => ({
      "@type": "Question",
      "name": faq.question,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": faq.answer,
      },
    })),
    "url": `${siteUrl}/faq`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// SERVICE/PRODUCT OFFER SCHEMA
// Untuk rich results pada layanan dengan harga
// ─────────────────────────────────────────────────────────────────────────────

export interface OfferData {
  price: string | number;
  priceCurrency?: string;
  availability?: string;
}

/**
 * Generate Offer schema untuk layanan
 */
export function offerJsonLd(offer: OfferData) {
  return {
    "@type": "Offer",
    "priceCurrency": offer.priceCurrency ?? "IDR",
    "price": offer.price,
    "availability": offer.availability ?? "https://schema.org/InStock",
    "url": SITE_URL, // Will be overridden by caller
  };
}

/**
 * Generate Product/Service schema untuk layanan
 */
export function serviceJsonLd(service: {
  name: string;
  description: string;
  slug: string;
  image?: string | null;
  price?: string | number;
  category?: string | null;
  /** URL kanonik dari CMS; bila kosong memakai basis `siteUrl`. */
  canonicalUrl?: string | null;
  /** Basis URL situs — dipakai agar JSON-LD tidak tertinggal dari domain produksi. */
  siteUrl?: string;
  /** Kode loci untuk properti `inLanguage`. */
  locale?: string;
}) {
  const siteUrl = service.siteUrl ?? SITE_URL;
  const url = service.canonicalUrl?.trim() || `${siteUrl}/services/${service.slug}`;
  const image = service.image?.startsWith("http") ? service.image : service.image ? `${siteUrl}${service.image}` : null;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Service",
    "name": service.name,
    "description": service.description,
    "url": url,
    ...(image ? { image } : {}),
    ...(service.category ? { "serviceType": service.category } : {}),
    ...(service.locale ? { inLanguage: service.locale } : {}),
  };

  // Add price specification if available
  if (service.price) {
    schema["hasOfferCatalog"] = {
      "@type": "OfferCatalog",
      "name": service.name,
      "hasOffer": {
        "@type": "Offer",
        "price": service.price,
        "priceCurrency": "IDR",
        "availability": "https://schema.org/InStock",
        "url": url,
      },
    };
  }

  // Add provider
  schema["provider"] = {
    "@type": "Organization",
    "name": "Sanata Construction",
    "url": siteUrl,
  };

  return schema;
}

/**
 * Generate Product/Service schema untuk proyek (portofolio)
 */
export function projectJsonLd(project: {
  name: string;
  description: string;
  slug: string;
  image?: string | null;
  category?: string | null;
  /** URL kanonik dari CMS; bila kosong memakai basis `siteUrl`. */
  canonicalUrl?: string | null;
  /** Basis URL situs — dipakai agar JSON-LD tidak tertinggal dari domain produksi. */
  siteUrl?: string;
  /** Kode loci untuk properti `inLanguage`. */
  locale?: string;
}) {
  const siteUrl = project.siteUrl ?? SITE_URL;
  const url = project.canonicalUrl?.trim() || `${siteUrl}/projects/${project.slug}`;
  const image = project.image?.startsWith("http") ? project.image : project.image ? `${siteUrl}${project.image}` : null;

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": project.name,
    "description": project.description,
    "url": url,
    ...(image ? { image } : {}),
    "brand": {
      "@type": "Organization",
      "name": "Sanata Construction",
    },
    ...(project.category ? { "category": project.category } : {}),
    ...(project.locale ? { inLanguage: project.locale } : {}),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CONTACT PAGE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

export interface ContactInfo {
  phone?: string;
  email?: string;
  address?: string;
  whatsapp?: string;
}

/**
 * Generate ContactPage schema
 */
export function contactJsonLd(contact?: ContactInfo, options?: SchemaOptions) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "name": "Hubungi Sanata Construction",
    "description": "Hubungi kami untuk konsultasi dan permintaan penawaran proyek konstruksi.",
    "url": `${siteUrl}/contact`,
    ...(options?.locale ? { inLanguage: options.locale } : {}),
  };

  if (contact) {
    const contactPoints = [];

    if (contact.phone) {
      contactPoints.push({
        "@type": "ContactPoint",
        "telephone": contact.phone,
        "contactType": "customer service",
        "availableLanguage": ["Indonesian", "English"],
      });
    }

    if (contact.whatsapp) {
      contactPoints.push({
        "@type": "ContactPoint",
        "telephone": `+${contact.whatsapp.replace(/\D/g, "")}`,
        "contactType": "customer service",
        "description": "WhatsApp",
        "url": `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`,
      });
    }

    if (contact.email) {
      contactPoints.push({
        "@type": "ContactPoint",
        "email": contact.email,
        "contactType": "customer service",
      });
    }

    if (contactPoints.length > 0) {
      schema["contactPoint"] = contactPoints;
    }
  }

  return schema;
}

// ─────────────────────────────────────────────────────────────────────────────
// LOCAL BUSINESS SCHEMA
// Untuk SEO lokal (perbaikan visibilitas地图)
// ─────────────────────────────────────────────────────────────────────────────

export function localBusinessJsonLd(config?: SeoConfig, contact?: ContactInfo) {
  return {
    "@context": "https://schema.org",
    "@type": "GeneralContractor",
    "name": config?.companyName ?? "Sanata Construction",
    "description": config?.description,
    "url": config?.siteUrl ?? SITE_URL,
    ...(config?.ogImage ? { image: config.ogImage } : {}),
    "priceRange": "$$",
    ...(contact?.address ? {
      "address": {
        "@type": "PostalAddress",
        "streetAddress": contact.address,
        "addressLocality": "Jakarta",
        "addressRegion": "DKI Jakarta",
        "postalCode": "12345",
        "addressCountry": "ID"
      }
    } : {}),
    ...(contact?.phone ? { "telephone": contact.phone } : {}),
    ...(contact?.email ? { "email": contact.email } : {}),
    "openingHoursSpecification": {
      "@type": "OpeningHoursSpecification",
      "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      "opens": "08:00",
      "closes": "17:00"
    },
    "areaServed": config?.areaServed ?? "Jabodetabek",
    "hasMap": `${config?.siteUrl ?? SITE_URL}/contact#map`,
    ...(config?.locale ? { inLanguage: config.locale } : {}),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ABOUT PAGE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

export function aboutJsonLd(
  leadership?: Array<{ name: string; role: string }>,
  options?: SchemaOptions
) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "name": "Tentang Sanata Construction",
    "description": "Profil, visi misi, dan tim Sanata Construction - kontraktor konstruksi terpercaya.",
    "url": `${siteUrl}/about`,
    ...(options?.locale ? { inLanguage: options.locale } : {}),
  };

  if (leadership && leadership.length > 0) {
    schema["mainEntity"] = {
      "@type": "Organization",
      "name": "Sanata Construction",
      "employee": leadership.map((person) => ({
        "@type": "Person",
        "name": person.name,
        "jobTitle": person.role,
      })),
    };
  }

  return schema;
}

// ─────────────────────────────────────────────────────────────────────────────
// COLLECTION PAGE SCHEMA (Services, Projects, Journal listing)
// ─────────────────────────────────────────────────────────────────────────────

export interface CollectionItem {
  name: string;
  slug: string;
}

export function collectionPageJsonLd(
  type: "services" | "projects" | "journal",
  items: CollectionItem[],
  options?: SchemaOptions
) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  const typeMap = {
    services: { type: "Service", name: "Layanan Konstruksi" },
    projects: { type: "Product", name: "Proyek" },
    journal: { type: "Blog", name: "Insight & Artikel" },
  };

  // Hanya `name` yang dipakai di payload JSON-LD; label `type` pada
  // `typeMap` dipertahankan sebagai metadatainternal.
  const { name } = typeMap[type];

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "name": name,
    "description": `Kumpulan ${name.toLowerCase()} dari Sanata Construction`,
    "url": `${siteUrl}/${type}`,
    ...(options?.locale ? { inLanguage: options.locale } : {}),
    "mainEntity": {
      "@type": `ItemList`,
      "itemListElement": items.map((item, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "url": `${siteUrl}/${type}/${item.slug}`,
        "name": item.name,
      })),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ENHANCED ARTICLE SCHEMA WITH BREADCRUMBS
// ─────────────────────────────────────────────────────────────────────────────

export function enhancedArticleJsonLd(
  article: {
    title: string;
    metaDescription?: string | null;
    excerpt?: string | null;
    slug: string;
    coverImage?: string | null;
    ogImage?: string | null;
    publishedAt?: string | null;
    updatedAt?: string | null;
    author?: { name: string } | null;
    category?: { name: string } | null;
    body?: string;
  },
  options?: SchemaOptions
) {
  const siteUrl = options?.siteUrl ?? SITE_URL;
  const image = article.ogImage || article.coverImage;
  const breadcrumbUrl = `${siteUrl}/journal/${article.slug}`;

  // Estimate reading time from body
  let estimatedReadingTime = 5; // default minutes
  if (article.body) {
    const wordCount = article.body.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length;
    estimatedReadingTime = Math.max(1, Math.round(wordCount / 200));
  }

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": article.title,
    "description": article.metaDescription || article.excerpt || undefined,
    ...(image ? {
      image: {
        "@type": "ImageObject",
        "url": image.startsWith("http") ? image : `${siteUrl}${image}`,
        "width": 1200,
        "height": 630,
      }
    } : {}),
    "datePublished": article.publishedAt ?? undefined,
    "dateModified": article.updatedAt ?? article.publishedAt ?? undefined,
    "author": {
      "@type": "Organization",
      "name": article.author?.name ?? "Sanata Construction",
      "url": siteUrl,
    },
    "publisher": {
      "@type": "Organization",
      "name": "Sanata Construction",
      "logo": {
        "@type": "ImageObject",
        "url": `${siteUrl}/icon`,
        "width": 200,
        "height": 60,
      },
    },
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": breadcrumbUrl,
    },
    "wordCount": article.body ? article.body.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length : undefined,
    "timeRequired": `PT${estimatedReadingTime}M`,
    ...(article.category ? {
      "articleSection": article.category.name,
      "keywords": article.category.name,
    } : {}),
    ...(options?.locale ? { inLanguage: options.locale } : {}),
  };
}
