import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExpenseItemEditor } from "./ExpenseItemEditor";
import type { ExpenseItem } from "@/lib/expense";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
//
// Tipe ditulis lewat generik `vi.fn<...>` — bukan lewat nama parameter di
// body. Cara kedua memunculkan warning "parameter tak terpakai" untuk setiap
// argumen yang memang tak dipakai, sementara tupletnya tetap diketahui
// TypeScript (dibutuhkan agar `mock.calls[0][2]` tak dianggap `undefined`).
type Payload = {
  itemName: string;
  usage: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  category: string;
  note: string | null;
};
type Hasil = { ok: boolean; item?: ExpenseItem };

const createMock = vi.hoisted(() =>
  vi.fn<(rabId: string, expenseId: string, payload: Payload) => Promise<Hasil>>(
    async () => ({ ok: true })
  )
);
const updateMock = vi.hoisted(() =>
  vi.fn<(rabId: string, expenseId: string, itemId: string, payload: Payload) => Promise<Hasil>>(
    async () => ({ ok: true })
  )
);
const deleteMock = vi.hoisted(() =>
  vi.fn<(rabId: string, expenseId: string, itemId: string) => Promise<{ ok: boolean }>>(
    async () => ({ ok: true })
  )
);

vi.mock("./actions", () => ({
  createExpenseItemAction: createMock,
  updateExpenseItemAction: updateMock,
  deleteExpenseItemAction: deleteMock,
}));

/** Satu baris pengeluaran uji. */
function item(perubahan: Partial<ExpenseItem> = {}): ExpenseItem {
  return {
    id: "item-1",
    order: 1,
    itemName: "Pembelian material",
    usage: "Semen pondasi",
    quantity: "2",
    unit: "Pcs",
    unitPrice: "50000",
    total: "100000",
    category: "MATERIAL",
    note: null,
    ...perubahan,
  };
}

describe("ExpenseItemEditor", () => {
  it("menampilkan baris pengeluaran yang sudah ada", () => {
    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[item()]} onChanged={() => undefined} />
    );
    expect(screen.getByText("Pembelian material")).toBeInTheDocument();
    expect(screen.getByText("Semen pondasi")).toBeInTheDocument();
    expect(screen.getByText("Material")).toBeInTheDocument();
  });

  it("menampilkan baris Total di kaki tabel dengan jumlah seluruh baris", () => {
    render(
      <ExpenseItemEditor
        rabId="rab-1"
        expenseId="exp-1"
        items={[item(), item({ id: "item-2", order: 2, itemName: "Transportasi", total: "25000" })]}
        onChanged={() => undefined}
      />
    );
    // "Total" muncul dua kali: kepala kolom dan baris kaki tabel.
    expect(screen.getAllByText("Total").length).toBeGreaterThan(0);
    expect(screen.getByText("125.000")).toBeInTheDocument();
  });

  it("menampilkan EMPTY state saat belum ada baris", () => {
    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[]} onChanged={() => undefined} />
    );
    expect(screen.getByText(/Belum ada baris pengeluaran/i)).toBeInTheDocument();
  });

  it("membuka formulir baris baru dan mengirim payload tanpa total", async () => {
    const user = userEvent.setup();
    createMock.mockResolvedValue({
      ok: true,
      item: item({ id: "item-baru", itemName: "Konsumsi pekerja" }),
    });

    render(
      <ExpenseItemEditor rabId="rab-1" expenseId="exp-1" items={[]} onChanged={() => undefined} />
    );

    await user.click(screen.getByRole("button", { name: /Tambah baris/i }));

    await user.type(screen.getByLabelText("Nama kebutuhan"), "Konsumsi pekerja");
    await user.type(screen.getByLabelText("Volume"), "5");
    // Pencocokan label dibuat persis (case-sensitive) agar "Satuan" tidak
    // ikut mencocokkan label "Harga satuan".
    await user.type(screen.getByLabelText("Satuan"), "Orang");
    await user.type(screen.getByLabelText("Harga satuan"), "25000");

    await user.click(screen.getByRole("button", { name: /^Simpan$/i }));

    expect(createMock).toHaveBeenCalledTimes(1);
    // createExpenseItemAction(rabId, expenseId, payload) — payload di indeks 2.
    const payload = createMock.mock.calls[0][2]!;
    expect(payload.itemName).toBe("Konsumsi pekerja");
    expect(payload.quantity).toBe(5);
    expect(payload.unit).toBe("Orang");
    expect(payload.unitPrice).toBe(25000);
    // Total tak pernah dikirim peramban — server yang menghitungnya.
    expect(payload).not.toHaveProperty("total");
  });
});
