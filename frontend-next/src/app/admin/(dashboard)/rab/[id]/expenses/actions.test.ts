import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test server action pengeluaran proyek.
 *
 * Modul `actions.ts` memakai `next/cache` (revalidatePath) yang tidak
 * tersedia di lingkungan test tanpa konteks Next.js, jadi di-mock di sini.
 */

const adminFetchMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/adminApi", () => ({
  adminFetch: adminFetchMock,
  AdminApiError: class AdminApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

import {
  createExpenseAction,
  createExpenseItemAction,
  deleteExpenseItemAction,
  updateExpenseItemAction,
} from "./actions";

/** Isi satu baris pengeluaran yang sah. */
const PAYLOAD_ITEM = {
  itemName: "Pembelian material",
  usage: "Semen pondasi",
  quantity: 2,
  unit: "Pcs",
  unitPrice: 50000,
  category: "MATERIAL" as const,
  note: "Gudang proyek",
};

describe("server action pengeluaran", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "item-1" } });
  });

  it("menambah baris lewat POST ke segmen items dan tanpa mengirim total", async () => {
    const hasil = await createExpenseItemAction("rab-1", "exp-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items");
    expect(init.method).toBe("POST");
    // Total tidak pernah datang dari peramban — backend yang menghitungnya.
    expect(JSON.parse(init.body as string)).not.toHaveProperty("total");
  });

  it("menyunting baris lewat PUT ke segmen item", async () => {
    const hasil = await updateExpenseItemAction("rab-1", "exp-1", "item-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items/item-1");
    expect(init.method).toBe("PUT");
  });

  it("menghapus baris lewat DELETE", async () => {
    const hasil = await deleteExpenseItemAction("rab-1", "exp-1", "item-1");

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses/exp-1/items/item-1");
    expect(init.method).toBe("DELETE");
  });

  it("membuat lembar lewat POST ke segmen expenses", async () => {
    const hasil = await createExpenseAction("rab-1", {
      title: "Pengeluaran Proyek",
      notes: null,
    });

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/rab/rab-1/expenses");
    expect(init.method).toBe("POST");
  });

  it("mensegarkan halaman pengeluaran proyek setelah baris berubah", async () => {
    await createExpenseItemAction("rab-1", "exp-1", PAYLOAD_ITEM);

    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/rab/rab-1/expenses");
  });

  it("mensearkan pesan galat backend saat aksi ditolak", async () => {
    adminFetchMock.mockRejectedValue(new Error("Proyek ini sudah punya lembar pengeluaran"));

    const hasil = await createExpenseAction("rab-1", { title: "Pengeluaran", notes: null });

    expect(hasil.ok).toBe(false);
    expect(hasil.message).toContain("Gagal");
  });
});
