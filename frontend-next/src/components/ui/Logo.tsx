import Image from "next/image";
import Link from "next/link";

/**
 * Logo situs.
 *
 * Ada DUA brand dalam satu grup, jadi komponen ini menerima `brand` untuk
 * memilih sumber gambar bawaan, nama alt yang benar (screen reader membaca
 * `alt`, jadi `alt` yang salah bikin nama brand terucap keliru), dan link
 * tujuan.
 *
 * `src` diisi dari CMS (`brand.logo_url` / `brand.logo_icon_url` untuk SANATA,
 * `rumamesra.logo_url` / `rumamesra.logo_icon_url` untuk RUMAMESRA) — jadi
 * admin bisa mengganti berkas logo tanpa deploy.
 */
interface LogoProps {
  variant?: "full" | "icon";
  className?: string;
  /**
   * URL logo dari CMS. Kosongkan untuk memakai berkas statis bawaan — komponen
   * ini dipakai di client, jadi pemanggil server yang membaca pengaturan dan
   * meneruskannya lewat props.
   */
  src?: string;
  /** Brand yang ditampilkan — menentukan berkas bawaan, `alt`, dan tujuan link. */
  brand?: "sanata" | "rumamesra";
  /** Link tujuan logo. Default: beranda tiap brand. */
  href?: string;
}

const BRAND_CONFIG = {
  sanata: {
    defaultFull: "/brand/sanata-logo-main.png",
    defaultIcon: "/brand/sanata-logo-icon.png",
    alt: "Sanata Construction",
    href: "/",
    // Rasio banner logo SANATA (1885×402) — dipakai Next/Image supaya
    // berkas tak teregang saat Next Image menyetel dimensi intrinsik.
    fullWidth: 120,
    fullHeight: 26,
  },
  rumamesra: {
    defaultFull: "/brand/rumamesra-logo-lockup.png",
    defaultIcon: "/brand/rumamesra-logo-mark.png",
    alt: "RUMAMESRA",
    href: "/services/rumamesra",
    // Rasio lockup RUMAMESRA (5760×1360) dan mark (1384×1904, tegak).
    // Keduanya berbeda dari SANATA, jadi dimensi harus per-brand — kalau
    // memakai rasio yang sama, logo RUMAMESRA teregang.
    fullWidth: 132,
    fullHeight: 31,
    iconWidth: 28,
    iconHeight: 39,
  },
} as const;

export function Logo({
  variant = "full",
  className = "",
  src,
  brand = "sanata",
  href,
}: LogoProps) {
  const config = BRAND_CONFIG[brand];
  const target = href ?? config.href;

  if (variant === "icon") {
    return (
      <Link href={target} className={className}>
        <Image
          src={src || config.defaultIcon}
          alt={config.alt}
          width={"iconWidth" in config ? config.iconWidth : 40}
          height={"iconHeight" in config ? config.iconHeight : 40}
          className="h-auto w-auto"
          priority
        />
      </Link>
    );
  }

  return (
    <Link href={target} className={`flex items-center gap-3 ${className}`}>
      <Image
        src={src || config.defaultFull}
        alt={config.alt}
        width={config.fullWidth}
        height={config.fullHeight}
        className="h-auto w-auto"
        priority
      />
    </Link>
  );
}

// Tagline constant for easy access
export const TAGLINE = "Your Building Partner";
export const BRAND_NAME = "SANATA";
