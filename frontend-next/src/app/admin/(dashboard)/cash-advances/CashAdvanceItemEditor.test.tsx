import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CashAdvanceItemEditor } from "./CashAdvanceItemEditor";
import type { CashAdvanceItem } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
//
// Tipe hasil aksi declare di sini supaya mock boleh mengembalikan baris item
// yang tersimpan (dipakai editor untuk memperbarui tabel di layar).
const createMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ ok: boolean; item?: CashAdvanceItem }> => ({ ok: true }))
);
const updateMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ ok: boolean; item?: CashAdvanceItem }> => ({ ok: true }))
);
const deleteMock = vi.hoisted(() => vi.fn(async () => ({ ok: true })));

vi.mock("./actions", () => ({
  createCashAdvanceItemAction: createMock,
  updateCashAdvanceItemAction: updateMock,
  deleteCashAdvanceItemAction: deleteMock,
  updateCashAdvanceDocumentAction: vi.fn(async () => ({ ok: true })),
}));

/** Satu baris item uji. */
function item(perubahan: Partial<CashAdvanceItem> = {}): CashAdvanceItem {
  return {
    id: "item-1",
    order: 1,
    itemDate: "2026-11-20",
    description: "Lem Prima D",
    post: "PROJECT",
    category: "PROJECT",
    quantity: "2",
    unit: "Gln",
    unitPrice: "184500",
    total: "369000",
    allocation: "SITE",
    accommodation: null,
    otherAmount: null,
    itemStatus: null,
    evidence: "001.1/DBM/SNT-RSP-PP",
    note: null,
    ...perubahan,
  };
}

describe("CashAdvanceItemEditor", () => {
  it("menampilkan baris item yang sudah ada", () => {
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );
    expect(screen.getByText("Lem Prima D")).toBeInTheDocument();
    expect(screen.getByText(/Gln/)).toBeInTheDocument();
    expect(screen.getByText("001.1/DBM/SNT-RSP-PP")).toBeInTheDocument();
  });

  it("menampilkan pratinjau total dari jumlah dikali harga satuan", () => {
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );
    // 2 x 184.500 = 369.000 — muncul di kolom Total dan di ringkasan.
    expect(screen.getAllByText(/369\.000/).length).toBeGreaterThan(0);
  });

  it("menyembunyikan tombol tambah saat dokumen terkunci", () => {
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly
        onChanged={() => undefined}
      />
    );
    expect(screen.queryByRole("button", { name: /tambah item/i })).toBeNull();
  });

  it("menampilkan tombol tambah saat dokumen masih bisa disunting", () => {
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );
    expect(screen.getByRole("button", { name: /tambah item/i })).toBeInTheDocument();
  });

  it("menampilkan ringkasan rekonsiliasi dari item yang ada", () => {
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly
        onChanged={() => undefined}
      />
    );
    // Dipakai site = 369.000
    expect(screen.getByText(/dipakai site/i)).toBeInTheDocument();
  });

  it("meminta konfirmasi sebelum menghapus baris", async () => {
    const pemanggil = userEvent.setup();
    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );

    await pemanggil.click(screen.getByRole("button", { name: /hapus/i }));
    await waitFor(() => {
      expect(screen.getByText(/hapus baris ini/i)).toBeInTheDocument();
    });
  });

  // Ringkasan rekonsiliasi pada layar harus langsung menyetor setelah item
  // tersimpan — tanpa bergantung pada render ulang server yang tak pernah
  // membawa objek DBM terbaru ke state client.
  it("menampilkan baris baru segera setelah item tersimpan", async () => {
    const pemanggil = userEvent.setup();
    createMock.mockResolvedValue({
      ok: true,
      item: item({ id: "item-2", order: 2, description: "Paku Beti 5 cm", total: "94000" }),
    });

    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );

    await pemanggil.click(screen.getByRole("button", { name: /tambah item/i }));
    await pemanggil.type(screen.getByLabelText("Deskripsi"), "Paku Beti 5 cm");
    await pemanggil.clear(screen.getByLabelText("Jumlah"));
    await pemanggil.type(screen.getByLabelText("Jumlah"), "4");
    await pemanggil.type(screen.getByLabelText("Satuan", { exact: true }), "Kg");
    await pemanggil.type(screen.getByLabelText("Harga satuan"), "23500");
    await pemanggil.click(screen.getByRole("button", { name: /simpan baris/i }));

    await waitFor(() => {
      expect(screen.getByText("Paku Beti 5 cm")).toBeInTheDocument();
    });
  });

  it("memperbarui ringkasan pemakaian setelah item baru tersimpan", async () => {
    const pemanggil = userEvent.setup();
    createMock.mockResolvedValue({
      ok: true,
      item: item({ id: "item-2", order: 2, description: "Paku Beti 5 cm", total: "94000" }),
    });

    render(
      <CashAdvanceItemEditor
        cashAdvanceId="ca-1"
        items={[item()]}
        readOnly={false}
        onChanged={() => undefined}
      />
    );

    await pemanggil.click(screen.getByRole("button", { name: /tambah item/i }));
    await pemanggil.type(screen.getByLabelText("Deskripsi"), "Paku Beti 5 cm");
    await pemanggil.type(screen.getByLabelText("Satuan", { exact: true }), "Kg");
    await pemanggil.click(screen.getByRole("button", { name: /simpan baris/i }));

    await waitFor(() => {
      // Dipakai site = 369.000 + 94.000 = 463.000 (muncul di kolom Total
      // baris baru dan di ringkasan pemakaian).
      expect(screen.getAllByText(/463\.000/).length).toBeGreaterThan(0);
    });
  });
});
