import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test service DBM (Deklarasi Cash Advance / uang muka).
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - nominal DBM selalu dihitung server dari nilai kontrak, bukan dari klien;
 * - batas total DBM per proyek dijaga saat pembuatan dan saat persetujuan;
 * - isi DBM yang sudah disetujui tidak bisa diubah, dan nilai kontrak acuan
 *   dibekukan agar riwayat nominal tidak ikut berubah.
 */

const mocks = vi.hoisted(() => ({
  rabFindUnique: vi.fn(),
  cashAdvanceFindMany: vi.fn(),
  cashAdvanceCount: vi.fn(),
  cashAdvanceFindUnique: vi.fn(),
  cashAdvanceCreate: vi.fn(),
  cashAdvanceUpdate: vi.fn(),
  cashAdvanceDelete: vi.fn(),
  cashAdvanceAggregate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rab: { findUnique: mocks.rabFindUnique },
    cashAdvance: {
      findMany: mocks.cashAdvanceFindMany,
      count: mocks.cashAdvanceCount,
      findUnique: mocks.cashAdvanceFindUnique,
      create: mocks.cashAdvanceCreate,
      update: mocks.cashAdvanceUpdate,
      delete: mocks.cashAdvanceDelete,
      aggregate: mocks.cashAdvanceAggregate,
    },
  },
}));

// Penomoran dokumen memakai pencatat `DocumentCounter` lewat $queryRaw —
// di-mock supaya test tidak menyentuh database.
vi.mock("@/services/documentNumber.service", () => ({
  allocateDocumentNumber: vi.fn(async () => "DBM/001/XII/2026"),
}));

import {
  createCashAdvance,
  reviewCashAdvance,
  submitCashAdvance,
  updateCashAdvance,
} from "@/services/cashAdvance.service";
import { ApiError } from "@/utils/ApiError";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" });
  mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });
});

describe("createCashAdvance", () => {
  it("menghitung amount dari nilai kontrak, bukan dari klien", async () => {
    mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await createCashAdvance({ rabId: "rab-1", percent: 10, requestDate: "2026-12-05" }, "user-1");

    const data = mocks.cashAdvanceCreate.mock.calls[0][0].data;
    expect(String(data.amount)).toBe("10000000");
    expect(String(data.contractValue)).toBe("100000000");
  });

  it("menolak DBM yang melebihi sisa batas DBM pada proyek", async () => {
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "90000000" } });

    await expect(
      createCashAdvance({ rabId: "rab-1", percent: 20, requestDate: "2026-12-05" }, "user-1"),
    ).rejects.toThrow(ApiError);
  });
});

describe("updateCashAdvance", () => {
  it("menolak perubahan setelah DBM disetujui atasan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });

    await expect(
      updateCashAdvance("ca-1", { percent: 15, requestDate: "2026-12-05" }),
    ).rejects.toThrow(/tidak dapat diubah/i);
  });

  it("membekukan contractValue sehingga nominal tidak ikut berubah", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "DRAFT", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await updateCashAdvance("ca-1", { percent: 15, requestDate: "2026-12-05" });

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    // Nominal dihitung ulang dari nilai kontrak yang DIBEKU, bukan dari RAB sekarang.
    expect(String(data.amount)).toBe("15000000");
    // Nilai kontrak beku tidak ditulis ulang saat menyunting — ia tetap seperti saat DBM dibuat.
    expect(data.contractValue).toBeUndefined();
  });
});

describe("reviewCashAdvance", () => {
  it("menolak DBM yang membuat total melebihi nilai kontrak", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", percent: "10" });
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "95000000" } });

    await expect(
      reviewCashAdvance("ca-1", { decision: "APPROVED" }, "admin-1"),
    ).rejects.toThrow(/DBM/);
  });

  it("menyetujui dan mencatat pemeriksa", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", percent: "10" });
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: { id: "admin-1", name: "Direksi" },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await reviewCashAdvance("ca-1", { decision: "APPROVED", note: "setuju" }, "admin-1");

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("APPROVED_INTERNAL");
    expect(data.reviewedById).toBe("admin-1");
  });
});

describe("submitCashAdvance", () => {
  it("menolak submit dari status yang tidak mengizinkan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000" });

    await expect(submitCashAdvance("ca-1")).rejects.toThrow(ApiError);
  });
});
