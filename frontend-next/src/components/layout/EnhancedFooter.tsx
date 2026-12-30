import Link from "next/link";
import { Mail, MapPin, Phone, Globe, Instagram, Facebook, Linkedin, Twitter, Youtube, ArrowUpRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { TAGLINE } from "@/components/ui/Logo";
import { getSiteContent, setting } from "@/lib/siteContent";
import { normalizePhone, whatsappLink } from "@/lib/contactLinks";

const linkGroups = [
  {
    title: "Navigasi",
    links: [
      { href: "/", label: "Home" },
      { href: "/about", label: "About Us" },
      { href: "/services/sanata", label: "SANATA Services" },
      { href: "/services/rumamesra", label: "RUMAMESRA Services" },
      { href: "/projects", label: "Portofolio" },
      { href: "/journal", label: "News / Journal" },
      { href: "/contact", label: "Contact Us" },
    ],
  },
  {
    title: "Pengetahuan",
    links: [
      { href: "/journal", label: "Berita Terbaru" },
      { href: "/clients", label: "Sektor Klien" },
      { href: "/faq", label: "Pertanyaan Umum" },
      { href: "/gallery", label: "Galeri" },
    ],
  },
  {
    title: "Kebijakan",
    links: [
      { href: "/contact", label: "Hubungi Kami" },
      { href: "/privacy", label: "Privasi" },
      { href: "/terms", label: "Syarat & Ketentuan" },
      { href: "/sitemap", label: "Peta Situs" },
    ],
  },
];

const socialLinks = [
  { href: "https://www.instagram.com/sanata.group/", icon: Instagram, label: "Instagram SANATA" },
  { href: "https://www.instagram.com/rumamesra/", icon: Instagram, label: "Instagram RUMAMESRA" },
  { href: "https://facebook.com/sanata.construction", icon: Facebook, label: "Facebook" },
  { href: "https://linkedin.com/company/sanata", icon: Linkedin, label: "LinkedIn" },
  { href: "https://twitter.com/sanata_build", icon: Twitter, label: "Twitter" },
  { href: "https://youtube.com/@sanataconstruction", icon: Youtube, label: "YouTube" },
];

export async function EnhancedFooter() {
  const content = await getSiteContent();
  const companyName = setting(content, "site.company_name", "Sanata Construction");
  const email = setting(content, "contact.email", "rumamesra@santarasbc.com");
  const phone = setting(content, "contact.phone", "+62 857 8888 2662");
  const whatsapp = setting(content, "contact.whatsapp", "6285788882662");
  const website = setting(content, "contact.website", "www.sanatagroup.id");
  const address = setting(content, "contact.address", "Jl. Puring, Rengas, Ciputat Timur, Tangerang Selatan");
  // Nomor telepon dan WhatsApp dinormalkan agar tautannya benar-benar bisa
  // dipakai: `tel:` tanpa "+62" dan `wa.me` tanpa nomor international selalu mati.
  const phoneHref = normalizePhone(phone);
  const waHref = whatsappLink(whatsapp);
  const logoUrl =
    setting(content, "brand.logo_url", "/brand/sanata-logo-main.png").trim() ||
    "/brand/sanata-logo-main.png";
  const logoIconUrl =
    setting(content, "brand.logo_icon_url", "/brand/sanata-logo-icon.png").trim() ||
    "/brand/sanata-logo-icon.png";
  const rumamesraLogoUrl =
    setting(content, "rumamesra.logo_url", "/brand/rumamesra-logo-lockup.png").trim() ||
    "/brand/rumamesra-logo-lockup.png";
  const rumamesraLogoIconUrl =
    setting(content, "rumamesra.logo_icon_url", "/brand/rumamesra-logo-mark.png").trim() ||
    "/brand/rumamesra-logo-mark.png";

  return (
    /* SANATA Brand: Desert Charcoal footer */
    <footer id="contact-footer" className="relative overflow-hidden border-t border-white/10 bg-[var(--public-surface-2)] text-white">
      {/* SANATA Brand: Desert radial gradients */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,color-mix(in_srgb,var(--color-brand-accent)_10%,_transparent)_28%),radial-gradient(circle_at_78%_22%,color-mix(in_srgb,var(--color-brand-accent)_8%,_transparent)_24%),linear-gradient(180deg,var(--public-surface-2),var(--public-surface-3))]" />
      <div
        className="absolute inset-0 opacity-15"
        style={{
          backgroundImage:
            "linear-gradient(color-mix(in srgb, var(--color-brand-accent) 15%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-brand-accent) 15%, transparent) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
        }}
      />

      <Container className="relative py-16 pb-24 sm:py-20 sm:pb-28">
        {/* Main grid */}
        <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Company info */}
          <div className="rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.3)] backdrop-blur-xl sm:p-8">
            {/* Logo — berganti berkas sesuai brand halaman (SANATA / RUMAMESRA) */}
            <BrandLogo
              logoUrl={logoUrl}
              logoIconUrl={logoIconUrl}
              rumamesraLogoUrl={rumamesraLogoUrl}
              rumamesraLogoIconUrl={rumamesraLogoIconUrl}
            />

            {/* Contact info */}
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {[
                { label: "Email", value: email, icon: Mail, href: `mailto:${email}` },
                { label: "Telepon", value: phone, icon: Phone, href: phoneHref ? `tel:${phoneHref}` : undefined },
                { label: "Website", value: website, icon: Globe, href: `https://${website}` },
                { label: "Lokasi", value: address, icon: MapPin },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  target={item.href?.startsWith("http") ? "_blank" : undefined}
                  rel={item.href?.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="group rounded-[1.4rem] border border-white/10 bg-[var(--public-surface-3)]/65 p-4 transition hover:border-desert-400/30"
                >
                  {/* SANATA Brand: Desert icon */}
                  <item.icon size={16} className="text-desert-400" />
                  <p className="mt-3 text-[11px] uppercase tracking-[0.24em] text-charcoal-400">{item.label}</p>
                  <p className="mt-2 text-sm leading-6 text-charcoal-200 group-hover:text-desert-200">
                    {item.value}
                    {item.href && (
                      <ArrowUpRight size={12} className="ml-1 inline-block opacity-0 transition group-hover:opacity-100" />
                    )}
                  </p>
                </a>
              ))}
            </div>

            {/* WhatsApp CTA - SANATA Brand: Desert accent */}
            {waHref && (
            <div className="mt-6">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-3 rounded-2xl border border-desert-400/30 bg-desert-400/10 p-4 text-sm font-medium text-desert-200 transition hover:bg-desert-400/20"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
                Chat WhatsApp Sekarang
              </a>
            </div>
            )}

            {/* Social links - SANATA Brand: Desert accent */}
            <div className="mt-6">
              <p className="mb-3 text-[10px] uppercase tracking-[0.2em] text-charcoal-500">Ikuti Kami</p>
              <div className="flex flex-wrap gap-3">
                {socialLinks.map((social) => {
                  const Icon = social.icon;
                  return (
                    <a
                      key={social.label}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-charcoal-400 transition hover:border-desert-400/30 hover:bg-desert-400/10 hover:text-desert-400"
                    >
                      <Icon size={16} className="text-desert-400" />
                      <span className="text-[11px] uppercase tracking-[0.14em]">{social.label}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Navigation links */}
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
            {linkGroups.map((group) => (
              <div key={group.title} className="rounded-[1.8rem] border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
                {/* SANATA Brand: Desert title */}
                <p className="text-xs uppercase tracking-[0.24em] text-desert-400">{group.title}</p>
                <ul className="mt-4 space-y-3">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="group flex items-center gap-2 text-sm uppercase tracking-[0.14em] text-charcoal-200 transition hover:text-white"
                      >
                        {link.label}
                        <ArrowUpRight size={12} className="opacity-0 transition group-hover:opacity-100" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom bar */}
        {/* SANATA Brand: Professional footer */}
        <div className="mt-10 flex flex-col gap-4 border-t border-white/10 pt-6 text-xs uppercase tracking-[0.18em] text-charcoal-500 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p>© {new Date().getFullYear()} {companyName}. Hak cipta dilindungi.</p>
            <p className="mt-1 text-[10px]">Professional construction partner for your building needs.</p>
          </div>
          <div className="flex items-center gap-4">
            {/* SANATA Brand: Desert hover */}
            <Link href="/privacy" className="transition hover:text-desert-400">
              Privasi
            </Link>
            <Link href="/terms" className="transition hover:text-desert-400">
              Syarat
            </Link>
            <Link href="/sitemap" className="transition hover:text-desert-400">
              Peta Situs
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  );
}

// Also export EnhancedFooter as Footer for compatibility
export { EnhancedFooter as Footer };
