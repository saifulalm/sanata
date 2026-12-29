"use client";

import { usePathname } from "next/navigation";
import { isRumamesraPath } from "@/components/ui/BrandLogo";

/**
 * Pembungkus layout publik yang memberi scope brand.
 *
 * Tanpa ini, scope `.brand-rumamesra` hanya mencakup `<main>`, sehingga
 * header dan footer — yang dirender sekali di layout dan dipakai bersama
 * semua halaman — tetap memakai aksen Desert di halaman RUMAMESRA. Half of
 * the page would then show one brand's palette and the other half another's.
 *
 * Dengan scope di level layout, header dan footer ikut mewarisi token
 * `--color-desert-*` yang diarahkan ke skala Sage (lihat `buildBrandStyle`),
 * plus `--color-brand-accent` dan bobot font RUMAMESRA.
 */
export function BrandScope({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isRumamesra = isRumamesraPath(pathname);

  return (
    <div className={isRumamesra ? "brand-rumamesra" : undefined}>
      {children}
    </div>
  );
}
