import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  Badge,
  EmptyState,
  PageHeader,
  Panel,
  TableWrap,
  Th,
  Td,
  Toolbar,
  Tr,
  btn,
  inputClass,
  selectClass,
  PANEL_SURFACE,
} from "./ui";

/**
 * Primitive UI adalah sumber tunggal gaya panel admin.
 *
 * Test ini menjaga dua hal:
 * 1. Struktur semantik (heading/columnheader/cell) tetap terpakai —
 *    panel admin bisa dibaca screen reader.
 * 2. Warna komponen berasal dari TOKEN semantik (`line`, `surface-*`,
 *    `ink-*`), bukan hex literal warna charcoal — supaya redesign terpusat
 *    di `globals.css`.
 */
describe("primitive ui admin", () => {
  test("Panel menampilkan judul dan deskripsi", () => {
    render(<Panel title="Koneksi WhatsApp" description="Nomor bisnis tertaut">isi</Panel>);
    expect(screen.getByText("Koneksi WhatsApp")).toBeInTheDocument();
    expect(screen.getByText("Nomor bisnis tertaut")).toBeInTheDocument();
    expect(screen.getByText("isi")).toBeInTheDocument();
  });

  test("Badge menampilkan children", () => {
    render(<Badge tone="success">Terhubung</Badge>);
    expect(screen.getByText("Terhubung")).toBeInTheDocument();
  });

  test("EmptyState menampilkan judul, deskripsi, dan aksi", () => {
    render(
      <EmptyState
        title="Belum ada akun"
        description="Tambahkan akun media sosial untuk mulai mempublikasikan."
        action={<button>Tambah</button>}
      />
    );
    expect(screen.getByText("Belum ada akun")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tambah" })).toBeInTheDocument();
  });

  test("PageHeader merender judul dan aksi", () => {
    render(<PageHeader title="Media Sosial" description="Kelola akun" actions={<button>Buat</button>} />);
    expect(screen.getByRole("heading", { name: "Media Sosial" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buat" })).toBeInTheDocument();
  });

  test("TableWrap merender tabel beserta sel", () => {
    render(
      <TableWrap>
        <table>
          <thead>
            <tr>
              <Th>Nama</Th>
            </tr>
          </thead>
          <tbody>
            <Tr>
              <Td>Sanata</Td>
            </Tr>
          </tbody>
        </table>
      </TableWrap>
    );
    expect(screen.getByRole("columnheader", { name: "Nama" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Sanata" })).toBeInTheDocument();
  });

  test("Toolbar merender children", () => {
    render(
      <Toolbar>
        <button>Filter</button>
      </Toolbar>
    );
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  });

  test("btn menghasilkan kelas varian yang berbeda", () => {
    expect(btn("primary")).toContain("desert");
    expect(btn("danger")).toContain("red");
    expect(btn("primary", "sm")).not.toBe(btn("primary", "md"));
  });

  test("primitive memakai token semantik, bukan warna literal", () => {
    // `--color-line`, `--color-surface-*`, `--color-ink-*` didefinisikan di
    // blok `@theme` globals.css. Primitive WAJIB memakainya supaya tidak
    // ada dua sistem warna bertumpuk.
    for (const primitive of [PANEL_SURFACE, inputClass, selectClass]) {
      expect(primitive).toContain("border-line");
      expect(primitive).not.toMatch(/border-white\/10/);
    }
    expect(inputClass).toContain("text-ink-strong");
    expect(selectClass).toContain("bg-surface-sunken");
  });

  /**
   * `min-w-0` pada elemen terluar Panel mencegah scroll horizontal di
   * layar sempit.
   *
   * Panel yang dipakai sebagai item grid punya `min-width: auto` secara
   * bawaan, jadi tak boleh menyusut lebih kecil dari lebar minimum
   * isinya. Satu baris lebar di dalamnya (mis. daftar dengan nilai
   * rupiah panjang) lalu memaksa seluruh panel melebar, dan halaman
   * ikut melebar sampai muncul scroll horizontal.
   */
  test("Panel punya min-w-0 agar tak memaksa halaman melebar di mobile", () => {
    const { container } = render(
      <Panel title="Judul">
        <p>Isi</p>
      </Panel>
    );

    const section = container.querySelector("section");
    expect(section).not.toBeNull();
    expect(section!.className).toMatch(/(^|\s)min-w-0(\s|$)/);
  });
});
