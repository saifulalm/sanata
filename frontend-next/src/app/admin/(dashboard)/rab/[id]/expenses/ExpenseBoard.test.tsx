import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExpenseBoard } from "./ExpenseBoard";
import type { ExpenseBoardData } from "@/lib/expense";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createExpenseAction: vi.fn(async () => ({ ok: true })),
  updateExpenseAction: vi.fn(async () => ({ ok: true })),
  deleteExpenseAction: vi.fn(async () => ({ ok: true })),
  createExpenseItemAction: vi.fn(async () => ({ ok: true })),
  updateExpenseItemAction: vi.fn(async () => ({ ok: true })),
  deleteExpenseItemAction: vi.fn(async () => ({ ok: true })),
}));

// `useRouter` butuh konteks app router Next.js, yang tak ada di test.
// Papan memakai router hanya untuk menyegarkan halaman dan mengganti filter.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

/** Data papan uji. */
function data(perubahan: Partial<ExpenseBoardData> = {}): ExpenseBoardData {
  return {
    rab: { id: "rab-1", number: "001/2026", title: "Proyek A", clientName: "Klien X" },
    expense: {
      id: "exp-1",
      rabId: "rab-1",
      title: "Pengeluaran Proyek",
      notes: null,
      createdByName: "Pengawas",
      items: [
        {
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
        },
      ],
    },
    summary: {
      totalAmount: "100000",
      totalItems: 1,
      byCategory: { MATERIAL: { itemCount: 1, amount: "100000" } },
    },
    ...perubahan,
  };
}

describe("ExpenseBoard", () => {
  it("menampilkan total pengeluaran dan jumlah baris", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} />);
    expect(screen.getByText("Total Pengeluaran")).toBeInTheDocument();
    expect(screen.getByText("Jumlah Baris")).toBeInTheDocument();
    // "100.000" muncul dua kali: kartu total pengeluaran dan kolom total
    // pada tabel rincian baris. Dua-duanya memang bernilai sama.
    expect(screen.getAllByText("100.000").length).toBeGreaterThan(0);
  });

  it("menampilkan rekap per kategori", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} />);
    expect(screen.getByText("Rekap per kategori")).toBeInTheDocument();
    expect(screen.getAllByText("Material").length).toBeGreaterThan(0);
  });

  it("menandai kategori aktif pada kontrol filter", () => {
    render(<ExpenseBoard rabId="rab-1" data={data()} activeCategory="MATERIAL" />);
    const filter = screen.getByLabelText("Filter kategori") as HTMLSelectElement;
    expect(filter.value).toBe("MATERIAL");
  });

  it("menampilkan ajakan membuat lembar saat proyek belum punya lembar", () => {
    render(
      <ExpenseBoard
        rabId="rab-1"
        data={data({
          expense: null,
          summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
        })}
      />
    );
    expect(screen.getByText(/Belum ada lembar pengeluaran/i)).toBeInTheDocument();
  });
});
