import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Header publik.
 *
 * Dua hal yang diuji di sini:
 * - Tombol cari (dulu mati, tanpa onClick) membuka panel pencarian berisi
 *   tautan halaman publik yang bisa diklik, bisa disaring, dan bisa ditutup
 *   dengan tombol Escape.
 * - Item menu yang sedang dibuka ditandai `aria-current="page"` supaya
 *   pengunjung tahu dia sedang di halaman mana.
 *
 * CATATAN: toggle tema TIDAK diuji di file ini — itu pekerjaan terpisah (Task 5b)
 * yang menyentuh `globals.css` dan token warna mode terang.
 */

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("@/components/ui/Logo", () => ({
  Logo: ({ className }: { className?: string }) => <div className={className}>logo</div>,
  TAGLINE: "Your Building Partner",
  BRAND_NAME: "SANATA",
}));

import { EnhancedHeader } from "./EnhancedHeader";

describe("EnhancedHeader", () => {
  beforeEach(() => {
    pathname = "/";
  });

  test("tombol cari membuka panel berisi tautan halaman publik", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    await user.click(screen.getByRole("button", { name: /cari/i }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /about/i })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: /journal/i })).toBeTruthy();
  });

  test("mengetik menyaring hasil pencarian", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    await user.click(screen.getByRole("button", { name: /cari/i }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByLabelText("Kata kunci pencarian");

    await user.type(input, "jour");

    await waitFor(() => {
      const links = within(dialog).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute("href")).toBe("/journal");
    });
  });

  test("Escape menutup panel pencarian dan fokus kembali ke tombol pemicu", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    const trigger = screen.getByRole("button", { name: /cari/i });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
    void dialog;
  });

  test("item menu halaman aktif ditandai aria-current", () => {
    pathname = "/about";
    render(<EnhancedHeader />);

    const active = document.querySelector('a[aria-current="page"]');
    expect(active?.getAttribute("href")).toBe("/about");
  });

  test("item submenu layanan aktif ditandai aria-current", async () => {
    const user = userEvent.setup();
    pathname = "/services/rumamesra";
    render(<EnhancedHeader />);

    // Tautan submenu hanya dirender saat dropdown "Our Services" terbuka.
    await user.click(screen.getByRole("button", { name: /our services/i }));

    const active = document.querySelector('a[aria-current="page"]');
    expect(active?.getAttribute("href")).toBe("/services/rumamesra");
  });
});
