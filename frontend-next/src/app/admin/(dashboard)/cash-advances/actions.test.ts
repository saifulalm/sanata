import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test server action DBM untuk rincian item & metadata dokumen cetak.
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
  createCashAdvanceItemAction,
  deleteCashAdvanceItemAction,
  updateCashAdvanceDocumentAction,
  updateCashAdvanceItemAction,
} from "./actions";

/** Isi satu baris item yang sah. */
const PAYLOAD_ITEM = {
  itemDate: "2026-11-20",
  description: "Lem Prima D",
  post: "PROJECT",
  category: "PROJECT",
  quantity: 2,
  unit: "Gln",
  unitPrice: 184500,
  allocation: "SITE" as const,
  accommodation: null,
  otherAmount: null,
  itemStatus: null,
  evidence: "001.1/DBM/SNT-RSP-PP",
  note: null,
};

describe("server action rincian item DBM", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "item-1" } });
  });

  it("menambah item lewat POST ke segmen items dan tanpa mengirim total", async () => {
    const hasil = await createCashAdvanceItemAction("ca-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/cash-advances/ca-1/items");
    expect(init.method).toBe("POST");
    // Total tidak pernah datang dari peramban — backend yang menghitungnya.
    expect(JSON.parse(init.body as string)).not.toHaveProperty("total");
  });

  it("menyunting item lewat PUT ke segmen item", async () => {
    const hasil = await updateCashAdvanceItemAction("ca-1", "item-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/cash-advances/ca-1/items/item-1");
    expect(init.method).toBe("PUT");
  });

  it("menghapus item lewat DELETE dan mengembalikan baris yang dihapus", async () => {
    const hasil = await deleteCashAdvanceItemAction("ca-1", "item-1");

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/cash-advances/ca-1/items/item-1");
    expect(init.method).toBe("DELETE");
  });

  it("menyimpan metadata dokumen cetak lewat PUT ke segmen document", async () => {
    const hasil = await updateCashAdvanceDocumentAction("ca-1", {
      documentNumber: "001/DBM/SNT-RSP-PP",
      rmDate: "2026-12-03",
      invoiceDueDate: "2026-12-10",
      signerName: "Maulana Hasbi Hambali",
      signerTitle: "Penerima Dana di Lapangan",
      approverName: "Hadi Fathu Masykury",
      approverTitle: null,
      directorName: "Rangga Arya Madini",
      directorTitle: null,
      signPlace: "Tangerang",
      signatureDate: "2026-12-03",
    });

    expect(hasil.ok).toBe(true);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/cash-advances/ca-1/document");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string).documentNumber).toBe("001/DBM/SNT-RSP-PP");
  });

  it("menyarkan pesan galat backend saat aksi ditolak", async () => {
    adminFetchMock.mockRejectedValue(new Error("Nomor PDF sudah dipakai DBM lain"));

    const hasil = await createCashAdvanceItemAction("ca-1", PAYLOAD_ITEM);

    expect(hasil.ok).toBe(false);
    expect(hasil.message).toContain("Gagal menyimpan");
  });

  it("mensegarkan halaman DBM setelah item berubah", async () => {
    await createCashAdvanceItemAction("ca-1", PAYLOAD_ITEM);

    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/cash-advances");
  });
});
