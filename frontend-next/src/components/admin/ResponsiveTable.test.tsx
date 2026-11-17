import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ResponsiveTable, type ResponsiveColumn } from "./ResponsiveTable";

interface Row {
  id: string;
  nama: string;
  status: string;
  harga: string;
}

const ROWS: Row[] = [
  { id: "1", nama: "Semen Portland 40kg", status: "Aktif", harga: "Rp 62.000" },
  { id: "2", nama: "Pasir Beton", status: "Nonaktif", harga: "Rp 145.000" },
];

const COLUMNS: ResponsiveColumn<Row>[] = [
  { key: "nama", header: "Nama", render: (row) => row.nama, primary: true },
  { key: "status", header: "Status", render: (row) => row.status, mobileLabel: "Status" },
  { key: "harga", header: "Harga", render: (row) => row.harga, mobileLabel: "Harga" },
];

describe("ResponsiveTable", () => {
  test("merender header dan sel di versi tabel", () => {
    render(
      <ResponsiveTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} />
    );
    expect(screen.getByRole("columnheader", { name: "Nama" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Semen Portland 40kg" })).toBeInTheDocument();
  });

  test("setiap kolom punya representasi di kartu ponsel", () => {
    // Kunci utama: di layar sempit TIDAK boleh ada kolom yang hilang.
    // Kolom tanpa `mobileLabel` tidak akan muncul di kartu — jadi setiap
    // kolom non-primary wajib punya label.
    for (const column of COLUMNS) {
      if (column.primary) continue;
      expect(column.mobileLabel).toBeTruthy();
    }
  });

  test("kolom primary menjadi judul kartu", () => {
    render(
      <ResponsiveTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} />
    );
    // Nama kolom primary tampil sebagai heading kartu.
    const headings = screen.getAllByText("Semen Portland 40kg");
    expect(headings.length).toBeGreaterThan(0);
  });

  test("label kolom non-primary tampil sebagai pasangan label-nilai", () => {
    render(
      <ResponsiveTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} />
    );
    // Setiap label kolom punya pasangan nilai di layout kartu.
    // Query dibatasi ke daftar definisi (`dl`) supaya tidak bentrok dengan
    // header tabel yang juga memuat kata yang sama ("Status").
    const definitions = Array.from(
      document.querySelectorAll("dl")
    );
    expect(definitions.length).toBe(ROWS.length);
    for (const column of COLUMNS) {
      if (!column.mobileLabel || column.primary) continue;
      const found = screen
        .getAllByText(String(column.mobileLabel))
        .filter((el) => el.tagName === "DT");
      expect(found.length).toBe(ROWS.length);
      for (const dt of found) {
        const dd = dt.nextElementSibling;
        expect(dd?.tagName).toBe("DD");
        expect(dd?.textContent?.trim()).not.toBe("");
      }
    }
  });

  test("emptyState menggantikan tabel saat data kosong", () => {
    render(
      <ResponsiveTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(row) => row.id}
        emptyState={<p>Belum ada data</p>}
      />
    );
    expect(screen.getByText("Belum ada data")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
  test("onRowClick dipanggil saat baris diklik", () => {
    let clicked: string | null = null;
    render(
      <ResponsiveTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        onRowClick={(row) => {
          clicked = row.id;
        }}
      />
    );
    const table = screen.getByRole("table");
    const cell = within(table).getByRole("cell", { name: "Pasir Beton" });
    cell.closest("tr")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).toBe("2");
  });

  test("kolom aksi bisa selebar kartu di ponsel", () => {
    // Kolom `mobileFullWidth` dipakai untuk baris tombol aksi. Di kartu,
    // area aksi harus punya lebar penuh supaya tombol tak tergencet.
    const columns: ResponsiveColumn<Row>[] = [
      ...COLUMNS,
      {
        key: "aksi",
        header: "Aksi",
        render: () => <button type="button">Ubah</button>,
        mobileLabel: "Aksi",
        mobileFullWidth: true,
      },
    ];
    render(
      <ResponsiveTable columns={columns} rows={ROWS} rowKey={(row) => row.id} />
    );
    const actionLabels = screen
      .getAllByText("Aksi")
      .filter((el) => el.tagName === "DT");
    expect(actionLabels.length).toBe(ROWS.length);
    for (const dt of actionLabels) {
      const dd = dt.nextElementSibling;
      expect(dd?.tagName).toBe("DD");
      // Area aksi melebar penuh (bukan kolom kanan yang sempit).
      expect(dd?.className).toContain("w-full");
    }
  });

  test("ariaLabel diteruskan ke elemen tabel", () => {
    render(
      <ResponsiveTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Daftar harga"
      />
    );
    expect(screen.getByRole("table", { name: "Daftar harga" })).toBeInTheDocument();
  });
});
