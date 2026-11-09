import Image from "next/image";
import Link from "next/link";

interface LogoProps {
  variant?: "full" | "icon";
  className?: string;
  /**
   * URL logo dari CMS (`brand.logo_url` / `brand.logo_icon_url`). Kosongkan
   * untuk memakai berkas statis bawaan — komponen ini dipakai di client, jadi
   * pemanggil server yang membaca pengaturan dan meneruskannya lewat props.
   */
  src?: string;
}

export function Logo({ variant = "full", className = "", src }: LogoProps) {
  if (variant === "icon") {
    return (
      <Link href="/" className={className}>
        <Image
          src={src || "/brand/sanata-logo-icon.png"}
          alt="Sanata Construction"
          width={40}
          height={40}
          className="h-10 w-10"
          priority
        />
      </Link>
    );
  }

  return (
    <Link href="/" className={`flex items-center gap-3 ${className}`}>
      <Image
          src={src || "/brand/sanata-logo-main.png"}
        alt="Sanata Construction"
        width={120}
        height={36}
        className="h-auto w-auto"
        priority
      />
    </Link>
  );
}

// Tagline constant for easy access
export const TAGLINE = "Your Building Partner";
export const BRAND_NAME = "SANATA";
