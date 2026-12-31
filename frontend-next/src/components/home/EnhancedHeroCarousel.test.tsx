import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EnhancedHeroCarousel } from "@/components/home/EnhancedHeroCarousel";
import type { HeroCarouselScene } from "@/components/home/HeroSceneCarousel";

/**
 * Carousel hero di beranda.
 *
 * Dua hal yang diuji di sini:
 *
 * 1. Integrasi foto dari admin CMS.
 *    Koleksi `home_hero_scenes` menyimpan `imageUrl` (hasil unggahan admin).
 *    Sebelum foto itu dirender, carousel sama sekali tidak menampilkan foto —
 *    panelnya cuma berisi ilustrasi. Sekarang foto CMS dipakai sebagai latar,
 *    dengan ilustrasi SVG lokal sebagai cadangan saat `imageUrl` kosong.
 *
 * 2. Ketahanan terhadap slide yang dihapus admin.
 *    Kalau admin menghapus slide, indeks aktif bisa menunjuk ke scene yang
 *    sudah tidak ada — komponen harus jatuh ke scene pertama, bukan crash.
 */

/** `next/image` di jsdom tak memuat berkas asli; stub cukup untuk asserting. */
vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    fill,
    priority,
    className,
  }: {
    src: string;
    alt: string;
    fill?: boolean;
    priority?: boolean;
    className?: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      data-fill={fill ? "true" : "false"}
      data-priority={priority ? "true" : "false"}
      className={className}
    />
  ),
}));

/** `next/link` di jsdom tak punya router; stub cukup untuk asserting. */
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const SCENES: HeroCarouselScene[] = [
  {
    title: "Modular Skyscraper",
    subtitle: "Gedung modul untuk kawasan perkotaan padat.",
    imageUrl: "/uploads/4d1b51b4-8bd5-4e46-b906-135d2125b0a3.jpg",
    variant: "tower",
    href: "/projects",
    accentClass: "from-desert-400/45 via-desert-500/20 to-transparent",
  },
  {
    title: "Integrated Transit Hub",
    subtitle: "Stasiun集成 terpadu.",
    imageUrl: null,
    variant: "transit",
    href: "/services",
    accentClass: "from-desert-300/35 via-desert-400/20 to-transparent",
  },
];

describe("EnhancedHeroCarousel", () => {
  test("merender foto dari admin CMS sebagai latar scene", () => {
    render(<EnhancedHeroCarousel scenes={SCENES} />);

    const foto = screen.getByAltText("Modular Skyscraper");
    expect(foto).toBeInTheDocument();
    expect(foto).toHaveAttribute(
      "src",
      "/uploads/4d1b51b4-8bd5-4e46-b906-135d2125b0a3.jpg",
    );
  });

  test("tidak merender foto untuk scene yang belum punya gambar di CMS", () => {
    render(<EnhancedHeroCarousel scenes={SCENES} />);

    // Scene kedua belum diunggah fotonya, jadi tak boleh ada <img> —
    // ilustrasi SVG lokal yang dipakai sebagai gantinya.
    expect(screen.queryByAltText("Integrated Transit Hub")).toBeNull();
  });

  test("menampilkan judul dan tautan scene yang sedang aktif", () => {
    render(<EnhancedHeroCarousel scenes={SCENES} />);

    expect(
      screen.getByRole("heading", { name: "Modular Skyscraper" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /explore/i })).toHaveAttribute(
      "href",
      "/projects",
    );
  });

  test("jatuh ke scene pertama saat scene aktif tidak ada lagi", () => {
    // Admin menghapus scene setelah pengunjung membukanya.
    render(<EnhancedHeroCarousel scenes={[SCENES[1]]} intervalMs={0} />);

    expect(
      screen.getByRole("heading", { name: "Integrated Transit Hub" }),
    ).toBeInTheDocument();
  });

  test("tidak merender tautan explore saat scene tak punya tujuan", () => {
    render(
      <EnhancedHeroCarousel
        scenes={[{ ...SCENES[0], href: null }]}
        intervalMs={0}
      />,
    );

    expect(screen.queryByRole("link", { name: /explore/i })).toBeNull();
  });

  test("foto dan isi panel langsung terlihat tanpa bergantung pada rAF", () => {
    // Pada tab yang tidak aktif, requestAnimationFrame tidak pernah berjalan.
    // Kalau layer foto atau isi panel mulai dari opacity 0, keduanya tetap
    // tak terlihat sampai frame pertama datang — panel hero jadi kosong.
    // Karena itu keduanya harus dirender pada opasitas penuh sejak awal.
    const { container } = render(<EnhancedHeroCarousel scenes={SCENES} />);

    const foto = screen.getByAltText("Modular Skyscraper");
    const layerFoto = foto.parentElement as HTMLElement;

    expect(layerFoto.style.opacity).not.toBe("0");

    const heading = screen.getByRole("heading", { name: "Modular Skyscraper" });
    const layerIsi = heading.closest(".absolute.inset-0") as HTMLElement | null;

    expect(layerIsi).not.toBeNull();
    expect(layerIsi?.style.opacity).not.toBe("0");
    expect(container.querySelector("h3")).toBeInTheDocument();
  });
});
