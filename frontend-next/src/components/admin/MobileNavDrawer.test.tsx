import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileNavDrawer } from "./MobileNavDrawer";
import { navGroups, searchNav } from "./navRegistry";

/**
 * Drawer mobile adalah satu-satunya cara navigasi admin di layar sempit.
 *
 * Yang diuji:
 * - semua menu grup tampil saat drawer dibuka,
 * - pencarian menyaring menu dan menampilkan pesan saat tak ada yang cocok,
 * - klik item menutup drawer (navigasi tak pernah menggantung).
 *
 * CATATAN: nama link dicocokkan PERSIS (bukan regex) — "Dashboard" dan
 * "Workforce Dashboard" sama-sama memuat kata "Dashboard".
 */
describe("MobileNavDrawer", () => {
  const groups = navGroups;

  test("menampilkan item menu dari registry", () => {
    render(
      <MobileNavDrawer groups={groups} pathname="/admin" onClose={() => {}} />
    );
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Publikasi Sosial" })).toBeInTheDocument();
  });

  test("pencarian menyaring menu", async () => {
    const user = userEvent.setup();
    render(
      <MobileNavDrawer groups={groups} pathname="/admin" onClose={() => {}} />
    );

    const nav = screen.getByRole("navigation");
    const sebelum = within(nav).getAllByRole("link").length;

    await user.type(screen.getByLabelText("Cari menu"), "media sosial");

    const links = within(nav).getAllByRole("link");
    // Hasil pencarianharus lebih sedikit dari seluruh menu.
    expect(links.length).toBeGreaterThan(0);
    expect(links.length).toBeLessThan(sebelum);
    // Setiap hasil harus cocok dengan query — baik lewat label maupun keywords.
    const needle = "media sosial";
    const expected = new Set(
      searchNav(needle).map((item) => item.label)
    );
    for (const link of links) {
      const label = (link.textContent ?? "").trim();
      expect(expected.has(label)).toBe(true);
    }
  });

  test("pencarian tanpa hasil menampilkan pesan kosong", async () => {
    const user = userEvent.setup();
    render(
      <MobileNavDrawer groups={groups} pathname="/admin" onClose={() => {}} />
    );

    await user.type(screen.getByLabelText("Cari menu"), "zzzqqqxxx");
    expect(screen.getByText(/Tidak ada menu yang cocok/)).toBeInTheDocument();
  });

  test("klik item menu memanggil onClose", async () => {
    const user = userEvent.setup();
    let closed = 0;
    render(
      <MobileNavDrawer
        groups={groups}
        pathname="/admin"
        onClose={() => {
          closed += 1;
        }}
      />
    );

    await user.click(screen.getByRole("link", { name: "Dashboard" }));
    expect(closed).toBe(1);
  });

  test("tombol tutup memanggil onClose", async () => {
    const user = userEvent.setup();
    let closed = 0;
    render(
      <MobileNavDrawer
        groups={groups}
        pathname="/admin"
        onClose={() => {
          closed += 1;
        }}
      />
    );

    await user.click(screen.getByRole("button", { name: "Tutup menu" }));
    expect(closed).toBe(1);
  });
});
