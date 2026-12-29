import { EnhancedHeader } from "@/components/layout/EnhancedHeader";
import { getSiteContent, setting } from "@/lib/siteContent";
import {
  normalizePhone,
  whatsappLink,
  type ContactLink,
} from "@/lib/contactLinks";

/**
 * Header publik dengan data kontak dari CMS.
 *
 * Tautan lama di header memakai `tel:+628****2662` — nomor berasterisk tidak
 * bisa dialing, sehingga tombol telepon selalu mati. Sekarang semua tautan
 * dibangun dari nilai CMS dan dinormalkan supaya selalu sah.
 */
export async function SiteHeader({
  logoUrl,
  logoIconUrl,
  rumamesraLogoUrl,
  rumamesraLogoIconUrl,
}: {
  logoUrl?: string;
  logoIconUrl?: string;
  /** Logo lockup RUMAMESRA dari CMS — dipakai saat halaman berada di wilayah RUMAMESRA. */
  rumamesraLogoUrl?: string;
  /** Logo mark RUMAMESRA dari CMS. */
  rumamesraLogoIconUrl?: string;
}) {
  const content = await getSiteContent();

  const phone = setting(content, "contact.phone", "+62 857 8888 2662");
  const email = setting(content, "contact.email", "info@sanatagroup.id");
  const whatsapp = setting(content, "contact.whatsapp", "6285788882662");
  const whatsappMessage = setting(
    content,
    "contact.whatsapp_message",
    "Halo SANATA GROUP, saya ingin konsultasi proyek."
  );

  const phoneHref = normalizePhone(phone);
  const waHref = whatsappLink(whatsapp, whatsappMessage);

  const contactLinks: ContactLink[] = [];
  if (phoneHref) {
    contactLinks.push({
      label: "Telepon",
      value: phone,
      href: `tel:${phoneHref}`,
      icon: "phone",
    });
  }
  if (waHref) {
    contactLinks.push({
      label: "WhatsApp",
      value: phone || whatsapp,
      href: waHref,
      external: true,
      icon: "whatsapp",
    });
  }
  if (email) {
    contactLinks.push({
      label: "Email",
      value: email,
      href: `mailto:${email}`,
      icon: "email",
    });
  }

  return (
    <EnhancedHeader
      logoUrl={logoUrl}
      logoIconUrl={logoIconUrl}
      rumamesraLogoUrl={rumamesraLogoUrl}
      rumamesraLogoIconUrl={rumamesraLogoIconUrl}
      contactLinks={contactLinks}
    />
  );
}
