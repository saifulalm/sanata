import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminShell } from "./AdminShell";

/**
 * Command palette admin memakai daftar menu yang sama dengan sidebar
 * (navRegistry), jadi entri menu yang punya `keywords` harus bisa ditemukan
 * lewat kata kunci alternatif — bukan hanya lewat label.
 *
 * Contoh nyata: "Peminjaman Alat" punya keywords
 * "peminjaman loans alat pinjam barang kembali", sehingga admin yang mengetik
 * "pinjam" harus menemukan menu itu.
 */
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
}));

/**
 * Polyfill localStorage untuk jsdom.
 *
 * jsdom di repo ini dijalankan tanpa `url` non-opaque, jadi `window.localStorage`
 * bernilai `undefined`. Command palette menyimpan daftar "terakhir diakses"
 * di localStorage, jadi test ini butuh tiruan sederhana.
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

const session = { sub: "u1", role: "ADMIN" as const, name: "Admin Uji" };

describe("AdminShell command palette", () => {
  test("entri Peminjaman Alat ditemukan lewat kata kunci 'pinjam'", async () => {
    const user = userEvent.setup();
    render(
      <AdminShell session={session}>
        <p>Isi halaman</p>
      </AdminShell>
    );

    await user.click(screen.getByRole("button", { name: /cari menu/i }));
    await user.type(screen.getByPlaceholderText(/ketik nama menu/i), "pinjam");

    expect(screen.getByRole("button", { name: /Peminjaman Alat/i })).toBeInTheDocument();
  });
});

/**
 * Cegah scroll horizontal di layar sempit.
 *
 * `min-width: auto` (nilai bawaan flex item dan item grid) membuat elemen
 * tak boleh menyusut lebih kecil dari lebar minimum isinya. Untuk
 * `<textarea>`/`input` berlebar, lebar minimum itu datang dari atribut
 * `cols` bawaan (~400px) — bukan dari teks yang ditampilkan. Akibatnya
 * satu field memaksa seluruh kolom admin melebar dan memunculkan scroll
 * horizontal di layar 390px.
 *
 * `min-w-0` di sepanjang rantai leluhur (kolom flex -> main -> item grid)
 * adalah perbaikan yang benar.
 */
describe("AdminShell lebar minimum", () => {
  test("kolom konten dan main punya min-w-0", () => {
    const { container } = render(
      <AdminShell session={session}>
        <p>Isi halaman</p>
      </AdminShell>
    );

    const column = container.querySelector("div.min-w-0.flex-1.flex-col");
    expect(column).not.toBeNull();

    const main = container.querySelector("main");
    expect(main?.className).toMatch(/(^|\s)min-w-0(\s|$)/);
  });
});
