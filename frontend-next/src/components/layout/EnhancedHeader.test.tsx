import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Header publik.
 *
 * Tiga hal yang diuji di sini:
 * - Tombol cari (dulu mati, tanpa onClick) membuka panel pencarian berisi
 *   tautan halaman publik yang bisa diklik, bisa disaring, dan bisa ditutup
 *   dengan tombol Escape.
 * - Item menu yang sedang dibuka ditandai `aria-current="page"` supaya
 *   pengunjung tahu dia sedang di halaman mana.
 * - Tombol tema mengubah atribut `data-theme` di elemen `<html>` dan pilihan
 *   MODE TERANG/GELAP disimpan di localStorage (`public_theme`) supaya
 *   bertahan setelah reload.
 */

let pathname = "/";

/**
 * Polyfill localStorage untuk jsdom.
 *
 * jsdom di repo ini dijalankan tanpa `url` non-opaque, jadi `window.localStorage`
 * bernilai `undefined` (bukan melempar). Browser sungguhan selalu punya
 * localStorage, jadi di sini kita sediakan tiruan sederhana yang cukup
 * untuk kebutuhan test tema.
 */
function installLocalStoragePolyfill() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => void store.delete(key),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
  };
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
}

if (typeof window !== "undefined" && !window.localStorage) {
  installLocalStoragePolyfill();
}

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
    // Setiap test mulai dari kondisi bersih: tanpa tema tersimpan dan
    // tanpa atribut `data-theme` di elemen html.
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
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

  /**
   * Dropdown "Lainnya" di navigasi desktop harus ditandai aktif ketika
   * salah satu halamannya sedang dibuka — misalnya "/journal".
   *
   * 7 halaman publik hanya bisa dijangkau lewat dropdown ini, jadi tanpa
   * penanda ini tak ada `aria-current="page"` sama sekali di navigasi.
   */
  test("dropdown lainnya ditandai aktif saat salah satu halamannya dibuka", () => {
    pathname = "/journal";
    render(<EnhancedHeader />);

    const lain = screen.getByRole("button", { name: /lainnya/i });
    expect(lain.getAttribute("aria-current")).toBe("page");
  });

  /**
   * Tombol tema di header publik.
   *
   * Nama yang dicari: "Mode Terang" / "Mode Gelap". Di desktop berupa tombol
   * berikon dengan `aria-label`, di mobile berupa tombol berlabel teks —
   * jadi pakai `getAllByRole` dan ambil yang pertama agar aman bila keduanya
   * ada di DOM.
   */
  const getThemeButtons = () =>
    screen.getAllByRole("button", { name: /mode terang|mode gelap/i });

  test("tombol tema mengubah atribut data-theme di elemen html", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    // Tombol tema desktop (berikon) selalu ada di DOM; tombol versi mobile
    // hanya dirender saat drawer dibuka. Ambil yang pertama.
    const toggle = getThemeButtons()[0];
    await user.click(toggle);

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  test("pilihan tema disimpan dan dipulihkan dari localStorage", async () => {
    window.localStorage.setItem("public_theme", "light");
    render(<EnhancedHeader />);

    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    });
  });

  /**
   * Regresi I5: state tombol tema harus mengikuti atribut `data-theme` yang
   * sudah ada di `<html>`.
   *
   * Skenario nyata: pengunjung pernah membuka portal klien (portal menulis
   * `data-theme="light"` di `<html>`), lalu soft-navigate ke situs publik
   * tanpa `public_theme` tersimpan. Atribut itu terbawa, sementara state
   * React tetap "dark" — tombol berlabel "Mode Terang" padahal halaman sudah
   * terang, jadi klik pertama tak mengubah apa pun.
   */
  test("state tema mengikuti atribut data-theme yang sudah ada di html", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    render(<EnhancedHeader />);

    await waitFor(() => {
      // Mode sekarang terang, jadi tombol harus menawarkan "Mode Gelap".
      expect(screen.getAllByRole("button", { name: /mode gelap/i }).length).toBeGreaterThan(0);
    });
  });

  test("public_theme di localStorage menang atas atribut data-theme", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    window.localStorage.setItem("public_theme", "dark");
    render(<EnhancedHeader />);

    await waitFor(() => {
      // Tersimpan "dark" → tombol menawarkan "Mode Terang".
      expect(screen.getAllByRole("button", { name: /mode terang/i }).length).toBeGreaterThan(0);
    });
  });
});
