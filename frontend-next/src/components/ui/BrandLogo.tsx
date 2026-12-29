"use client";

import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/Logo";

/**
 * Logo yang menyesuaikan brand aktif.
 *
 * Dua brand hidup di satu situs: SANATA (konstruksi struktural & sipil) dan
 * RUMAMESRA (interior fit out & finishing). Header dan footer bersifat global
 * — keduanya dirender sekali di layout publik, bukan per halaman — jadi logo
 * tidak bisa dikirim per halaman lewat props server.
 *
 * Solusinya: komponen ini client-side dan membaca `usePathname()` untuk
 * menentukan brand aktif, lalu merender `Logo` dengan berkas, `alt`, dan
 * tujuan tautan yang sesuai brand tersebut.
 *
 * SEMUA logo tetap berasal dari CMS (`brand.logo_url` / `rumamesra.logo_url`)
 * — admin bisa mengganti berkas tanpa deploy. Nilai bawaan di `Logo` hanya
 * dipakai kalau CMS kosong.
 */

/** Prefix route yang memakai identitas RUMAMESRA. */
const RUMAMESRA_ROUTES = ["/services/rumamesra"];

/**
 * Apakah path ini berada di bawah wilayah RUMAMESRA?
 *
 * Prefix dicocokkan per segmen path (`/services/rumamesra/xyz` ikut TRUE),
 * bukan `startsWith` mentah, supaya `/services/rumamesrafoo` tidak ikut
 * tertangkap.
 */
export function isRumamesraPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return RUMAMESRA_ROUTES.some((route) => {
    if (pathname === route) return true;
    return pathname.startsWith(`${route}/`);
  });
}

export function BrandLogo({
  variant = "full",
  className,
  logoUrl,
  logoIconUrl,
  rumamesraLogoUrl,
  rumamesraLogoIconUrl,
}: {
  variant?: "full" | "icon";
  className?: string;
  /** Logo SANATA (horizontal) dari CMS. */
  logoUrl?: string;
  /** Logo ikon SANATA dari CMS. */
  logoIconUrl?: string;
  /** Logo lockup RUMAMESRA dari CMS. */
  rumamesraLogoUrl?: string;
  /** Logo mark RUMAMESRA dari CMS. */
  rumamesraLogoIconUrl?: string;
}) {
  const pathname = usePathname();
  const isRumamesra = isRumamesraPath(pathname);

  return (
    <Logo
      variant={variant}
      className={className}
      brand={isRumamesra ? "rumamesra" : "sanata"}
      // Varian ikon memakai berkas mark/ikon masing-masing brand; varian
      // full memakai lockup horizontal.
      src={
        variant === "icon"
          ? isRumamesra
            ? rumamesraLogoIconUrl
            : logoIconUrl
          : isRumamesra
            ? rumamesraLogoUrl
            : logoUrl
      }
    />
  );
}
