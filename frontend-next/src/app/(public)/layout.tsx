import { SiteHeader } from "@/components/layout/SiteHeader";
import { EnhancedFooter } from "@/components/layout/EnhancedFooter";
import { BrandScope } from "@/components/layout/BrandScope";
import { PublicChatWidget } from "@/components/layout/PublicChatWidget";
import { getWhatsAppContacts, getWhatsAppWidgetData } from "@/components/layout/WhatsAppFloat";
import { MediaProtection } from "@/components/ui/MediaProtection";
import { isMaintenanceMode } from "@/lib/maintenance";
import { getSiteContent, setting } from "@/lib/siteContent";
import { headers } from "next/headers";

/**
 * Layout untuk route public.
 *
 * CATATAN: Maintenance page (/under-construction) adalah full-page standalone design
 * yang TIDAK menggunakan header/footer ini. Kami deteksi via URL untuk skip
 * wrapper EnhancedHeader+EnhancedFooter+WhatsAppFloat agar tidak double render.
 *
 * Maintenance mode juga bisa diaktifkan via flag di lib/maintenance.ts.
 */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const headersList = await headers();
  const pathname = headersList.get("x-invoke-pathname") || headersList.get("x-matched-path") || "";
  const isMaintenance = isMaintenanceMode || pathname.includes("/under-construction");

  if (isMaintenance) {
    // Maintenance page: standalone full-page design, no header/footer
    return <>{children}</>;
  }

  // Satu pembacaan CMS dipakai bersama: logo brand untuk header/footer dan
  // saklar chat AI. Semua nilai punya cadangan sehingga situs tetap tampil
  // walau API konten tidak dapat dihubungi.
  const content = await getSiteContent();
  const logoUrl =
    setting(content, "brand.logo_url", "/brand/sanata-logo-main.png").trim() ||
    "/brand/sanata-logo-main.png";
  const logoIconUrl =
    setting(content, "brand.logo_icon_url", "/brand/sanata-logo-icon.png").trim() ||
    "/brand/sanata-logo-icon.png";
  // Logo RUMAMESRA — dipakai header/footer saat pengunjung berada di wilayah
  // RUMAMESRA (ditentukan client-side lewat `BrandLogo`). Semua tetap dari
  // CMS supaya admin bisa mengganti berkas tanpa deploy.
  const rumamesraLogoUrl =
    setting(content, "rumamesra.logo_url", "/brand/rumamesra-logo-lockup.png").trim() ||
    "/brand/rumamesra-logo-lockup.png";
  const rumamesraLogoIconUrl =
    setting(content, "rumamesra.logo_icon_url", "/brand/rumamesra-logo-mark.png").trim() ||
    "/brand/rumamesra-logo-mark.png";
  const chatEnabled = ["true", "1", "yes", "on"].includes(
    setting(content, "blueprint_chat_enabled", "false").trim().toLowerCase()
  );
  const chatAccent = setting(content, "blueprint_chat_accent_color", "#C9AD82").trim() || "#C9AD82";

  // Tema bawaan untuk pengunjung yang belum pernah memilih mode terang/gelap.
  // Nilai ini sudah disanitasi di backend (hanya "dark" atau "light").
  const defaultTheme =
    setting(content, "appearance.default_theme", "dark").trim() === "light"
      ? "light"
      : "dark";

  // Hanya SATU widget mengambang di pojok kanan bawah.
  //
  // `PublicChatWidget` yang memutuskan mana yang tampil: asisten AI bila
  // kredensialnya siap, selain itu widget WhatsApp. Dua tombol yang tumpang
  // tindih membuat pengunjung ragu dan menutup keduanya.
  const [contacts, whatsapp] = await Promise.all([
    chatEnabled ? getWhatsAppContacts() : Promise.resolve([]),
    getWhatsAppWidgetData(),
  ]);

  return (
    <div className="public-layout min-h-screen flex flex-col">
      {/*
       * Terapkan tema publik sebelum render pertama.
       *
       * Tanpa skrip ini halaman publik berkedip gelap lalu terang setelah
       * hidrasi. Kunci localStorage sama dengan yang dipakai EnhancedHeader.
       */}
      <script
        dangerouslySetInnerHTML={{
          __html: `try{var t=localStorage.getItem("public_theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}else{document.documentElement.setAttribute("data-theme","${defaultTheme}");}}catch(e){}`,
        }}
      />
      {/*
       * Scope brand melingkupi header, konten, dan footer sekaligus.
       *
       * Header dan footer dirender sekali di layout dan dipakai bersama semua
       * halaman — tanpa scope di level ini, aksennya tetap Desert walau
       * halaman sedang menampilkan RUMAMESRA.
       */}
      <BrandScope>
        <SiteHeader
          logoUrl={logoUrl}
          logoIconUrl={logoIconUrl}
          rumamesraLogoUrl={rumamesraLogoUrl}
          rumamesraLogoIconUrl={rumamesraLogoIconUrl}
        />
        {/* `public-pattern` memberi pola latar (grid/dots) di belakang konten. */}
        <main className="public-theme public-pattern flex-1">{children}</main>
        <EnhancedFooter />
      </BrandScope>
            {/* Proteksi media: blokir simpan/copy foto + tampilkan peringatan. */}
            <MediaProtection />
      <PublicChatWidget
        aiEnabled={chatEnabled}
        accentColor={chatAccent}
        contacts={contacts}
        whatsapp={whatsapp}
      />
    </div>
  );
}
