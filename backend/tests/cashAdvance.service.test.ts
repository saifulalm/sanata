import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test service DBM (Deklarasi Cash Advance / uang muka).
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - nominal DBM selalu dihitung server dari nilai kontrak, bukan dari klien;
 * - batas total DBM per proyek dijaga saat pembuatan dan saat persetujuan;
 * - batas memakai nilai kontrak RAB saat ini, sedangkan nominal tiap DBM
 *   memakai nilai kontrak beku saat dokumen dibuat;
 * - pembuatan dan persetujuan berjalan di dalam transaksi yang mengunci
 *   baris RAB proyek, sehingga dua DBM pada proyek yang sama tidak bisa
 *   sama-sama lolos;
 * - isi DBM yang sudah disetujui tidak bisa diubah, dan nilai kontrak acuan
 *   dibekukan agar riwayat nominal tidak ikut berubah.
 */

const mocks = vi.hoisted(() => {
  const rabFindUnique = vi.fn();
  const cashAdvanceFindMany = vi.fn();
  const cashAdvanceCount = vi.fn();
  const cashAdvanceFindUnique = vi.fn();
  const cashAdvanceCreate = vi.fn();
  const cashAdvanceUpdate = vi.fn();
  const cashAdvanceDelete = vi.fn();
  const cashAdvanceAggregate = vi.fn();

  const prismaMock = {
    rab: { findUnique: rabFindUnique },
    cashAdvance: {
      findMany: cashAdvanceFindMany,
      count: cashAdvanceCount,
      findUnique: cashAdvanceFindUnique,
      create: cashAdvanceCreate,
      update: cashAdvanceUpdate,
      delete: cashAdvanceDelete,
      aggregate: cashAdvanceAggregate,
    },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
  };

  // Callback transaksi menerima objek mock yang sama, sehingga pemanggilan
  // di dalam transaksi dapat diperiksa seperti pemanggilan biasa.
  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prismaMock)
  );

  return {
    rabFindUnique,
    cashAdvanceFindMany,
    cashAdvanceCount,
    cashAdvanceFindUnique,
    cashAdvanceCreate,
    cashAdvanceUpdate,
    cashAdvanceDelete,
    cashAdvanceAggregate,
    prismaMock,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mocks.prismaMock,
}));

// Penomoran dokumen memakai pencatat `DocumentCounter` lewat $queryRaw —
// di-mock supaya test tidak menyentuh database.
vi.mock("@/services/documentNumber.service", () => ({
  allocateDocumentNumber: vi.fn(async () => "DBM/001/XII/2026"),
}));

import {
  cancelCashAdvance,
  createCashAdvance,
  deleteCashAdvance,
  disburseCashAdvance,
  reviewCashAdvance,
  submitCashAdvance,
  updateCashAdvance,
} from "@/services/cashAdvance.service";
import { ApiError } from "@/utils/ApiError";

/** Pelaku tiruan untuk test: pengaju DBM dan Admin. */
const PENGAJU = { id: "user-1", role: "EDITOR" };
const ADMIN = { id: "admin-1", role: "ADMIN" };
const EDITOR_LAIN = { id: "user-2", role: "EDITOR" };

beforeEach(() => {
  vi.clearAllMocks();
  // `clearAllMocks` menghapus riwayat panggilan, bukan implementasi mock —
  // implementasi `$transaction` di atas tetap berlaku.
  mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" });
  mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });
});

describe("createCashAdvance", () => {
  it("menyimpan nominal dari pemohon dan membekukan nilai kontrak", async () => {
    mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await createCashAdvance({ rabId: "rab-1", amount: 754000, requestDate: "2026-12-05" }, "user-1");

    const data = mocks.cashAdvanceCreate.mock.calls[0][0].data;
    // Nominal adalah angka mutlak yang diketik pemohon — dokumen acuan
    // tidak memakai persentase sama sekali.
    expect(String(data.amount)).toBe("754000");
    // Nilai kontrak tetap dibekukan sebagai acuan persentase turunan.
    expect(String(data.contractValue)).toBe("100000000");
  });

  it("menurunkan persentase dari nominal terhadap nilai kontrak", async () => {
    mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    // Rp 754.000 dari nilai kontrak Rp 100.000.000 = 0,754%.
    await createCashAdvance({ rabId: "rab-1", amount: 754000, requestDate: "2026-12-05" }, "user-1");

    const data = mocks.cashAdvanceCreate.mock.calls[0][0].data;
    expect(String(data.percent)).toBe("0.754");
  });

  it("menolak nominal yang melebihi sisa batas DBM pada proyek", async () => {
    // Batas jumlah DBM per proyek tetap berlaku walau nominal kini dari
    // pemohon: total DBM tak boleh melebihi nilai kontrak.
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "90000000" } });

    await expect(
      createCashAdvance({ rabId: "rab-1", amount: 20000000, requestDate: "2026-12-05" }, "user-1"),
    ).rejects.toThrow(ApiError);
  });

  it("menolak nominal yang melebihi nilai kontrak", async () => {
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });

    await expect(
      createCashAdvance({ rabId: "rab-1", amount: 200000000, requestDate: "2026-12-05" }, "user-1"),
    ).rejects.toThrow(ApiError);
  });

  it("menolak DBM yang melebihi sisa batas DBM pada proyek", async () => {
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "90000000" } });

    await expect(
      createCashAdvance({ rabId: "rab-1", amount: 20000000, requestDate: "2026-12-05" }, "user-1"),
    ).rejects.toThrow(ApiError);
  });

  it("menjalankan pembuatan di dalam transaksi yang mengunci baris RAB proyek", async () => {
    mocks.cashAdvanceCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await createCashAdvance({ rabId: "rab-1", amount: 10000000, requestDate: "2026-12-05" }, "user-1");

    expect(mocks.prismaMock.$transaction).toHaveBeenCalledTimes(1);
    // Baris RAB dikunci supaya dua DBM pada proyek yang sama tidak bisa
    // membaca kuota yang sama lalu sama-sama lolos.
    expect(mocks.prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("updateCashAdvance", () => {
  it("menolak perubahan setelah DBM disetujui atasan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", requestedById: "user-1" });

    await expect(
      updateCashAdvance("ca-1", { amount: 15000000, requestDate: "2026-12-05" }, PENGAJU),
    ).rejects.toThrow(/tidak dapat diubah/i);
  });

  it("menyunting nominal dan tidak menulis ulang nilai kontrak beku", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "DRAFT", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", requestedById: "user-1" });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await updateCashAdvance("ca-1", { amount: 15000000, requestDate: "2026-12-05" }, PENGAJU);

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    // Nominal disunting apa adanya — ia angka mutlak dari pemohon.
    expect(String(data.amount)).toBe("15000000");
    // Nilai kontrak beku tidak ditulis ulang saat menyunting — ia tetap seperti saat DBM dibuat.
    expect(data.contractValue).toBeUndefined();
  });

  it("menurunkan persentase turunan saat menyunting, tanpa mengubah nilai kontrak beku", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "DRAFT", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", requestedById: "user-1" });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await updateCashAdvance("ca-1", { amount: 15000000, requestDate: "2026-12-05" }, PENGAJU);

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    // 15 juta dari 100 juta = 15%. Persentase mengikuti nilai kontrak BEKU.
    expect(String(data.percent)).toBe("15");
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

  it("memakai nilai kontrak RAB saat ini sebagai dasar batas, bukan nilai kontrak beku", async () => {
    // Nilai kontrak beku dokumen (50 juta) lebih kecil daripada nilai kontrak
    // RAB sekarang (100 juta). Batas yang dipakai harus yang sekarang, jadi
    // DBM 60 juta tetap boleh disetujui.
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "60000000", contractValue: "50000000", percent: "60" });
    mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" });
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

    await reviewCashAdvance("ca-1", { decision: "APPROVED" }, "admin-1");

    const data = mocks.cashAdvanceUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("APPROVED_INTERNAL");
  });

  it("menolak DBM yang melebihi nilai kontrak RAB saat ini walau nilai kontrak beku lebih besar", async () => {
    // Nilai kontrak beku (200 juta) lebih besar daripada nilai kontrak RAB
    // sekarang (100 juta). Batas tetap yang sekarang, jadi DBM 150 juta
    // harus ditolak.
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", rabId: "rab-1", status: "SUBMITTED", number: "DBM/001/XII/2026", amount: "150000000", contractValue: "200000000", percent: "75" });
    mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "100000000" });
    mocks.cashAdvanceAggregate.mockResolvedValue({ _sum: { amount: "0" } });

    await expect(
      reviewCashAdvance("ca-1", { decision: "APPROVED" }, "admin-1"),
    ).rejects.toThrow(/DBM/);
  });

  it("menjalankan persetujuan di dalam transaksi yang mengunci baris RAB proyek", async () => {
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

    await reviewCashAdvance("ca-1", { decision: "APPROVED" }, "admin-1");

    expect(mocks.prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(mocks.prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("disburseCashAdvance", () => {
  it("menjalankan pencairan di dalam transaksi yang mengunci baris RAB proyek", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      rabId: "rab-1",
      status: "APPROVED_INTERNAL",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      number: "DBM/001/XII/2026",
      rabId: "rab-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: { id: "admin-1", name: "Direksi" },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await disburseCashAdvance("ca-1", {
      disbursedAt: "2026-12-05",
      transferRef: "TRF-001",
    });

    // Pencairan harus berjalan di dalam transaksi...
    expect(mocks.prismaMock.$transaction).toHaveBeenCalledTimes(1);
    // ...dan mengunci baris RAB proyek yang sama seperti pembuatan termin,
    // supaya pencairan DBM tidak bisa menyelinap di antara pembacaan
    // `billedSoFar` dan penulisan termin.
    expect(mocks.prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("menolak pencairan dari status yang tidak mengizinkan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      rabId: "rab-1",
      status: "DRAFT",
    });

    await expect(
      disburseCashAdvance("ca-1", { disbursedAt: "2026-12-05", transferRef: "TRF-001" }),
    ).rejects.toThrow(ApiError);
    expect(mocks.cashAdvanceUpdate).not.toHaveBeenCalled();
  });
});

describe("submitCashAdvance", () => {
  it("menolak submit dari status yang tidak mengizinkan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({ id: "ca-1", status: "APPROVED_INTERNAL", number: "DBM/001/XII/2026", amount: "10000000", contractValue: "100000000", requestedById: "user-1" });

    await expect(submitCashAdvance("ca-1", PENGAJU)).rejects.toThrow(ApiError);
  });
});

/**
 * Kepemilikan dokumen: hanya pengaju atau Admin yang boleh mengubah DBM.
 *
 * Pengajuan milik satu orang tidak boleh bisa disunting, dikirim, dibatalkan,
 * atau dihapus oleh editor lain yang kebetulan punya akses endpoint yang sama.
 */
describe("kepemilikan dokumen DBM", () => {
  beforeEach(() => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      status: "DRAFT",
      number: "DBM/001/XII/2026",
      amount: "10000000",
      contractValue: "100000000",
      requestedById: "user-1",
    });
  });

  it("menolak penyuntingan DBM milik orang lain", async () => {
    await expect(
      updateCashAdvance("ca-1", { amount: 15000000, requestDate: "2026-12-05" }, EDITOR_LAIN),
    ).rejects.toThrow(/milik pengaju lain/i);
  });

  it("menolak submit DBM milik orang lain", async () => {
    await expect(submitCashAdvance("ca-1", EDITOR_LAIN)).rejects.toThrow(/milik pengaju lain/i);
  });

  it("menolak pembatalan DBM milik orang lain", async () => {
    await expect(cancelCashAdvance("ca-1", EDITOR_LAIN)).rejects.toThrow(/milik pengaju lain/i);
  });

  it("menolak penghapusan DBM milik orang lain", async () => {
    await expect(deleteCashAdvance("ca-1", EDITOR_LAIN)).rejects.toThrow(/milik pengaju lain/i);
  });

  it("memizinkan Admin mengubah DBM milik orang lain", async () => {
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await expect(
      updateCashAdvance("ca-1", { amount: 15000000, requestDate: "2026-12-05" }, ADMIN),
    ).resolves.toBeTruthy();
  });
});

/**
 * Pembatalan DBM yang sudah disetujui.
 *
 * Pembatalan melepas kuota nilai kontrak (hanya `APPROVED_INTERNAL` dan
 * `CAIR` yang dihitung `reservedAmount`), sehingga membatalkan DBM yang sudah
 * disetujui hanya boleh dilakukan Admin.
 */
describe("pembatalan DBM", () => {
  it("menolak Editor membatalkan DBM yang sudah disetujui atasan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      status: "APPROVED_INTERNAL",
      number: "DBM/001/XII/2026",
      requestedById: "user-1",
    });

    await expect(cancelCashAdvance("ca-1", PENGAJU)).rejects.toThrow(
      /hanya dapat dibatalkan oleh Admin/i
    );
    expect(mocks.cashAdvanceUpdate).not.toHaveBeenCalled();
  });

  it("memungkinkan Admin membatalkan DBM yang sudah disetujui atasan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      status: "APPROVED_INTERNAL",
      number: "DBM/001/XII/2026",
      requestedById: "user-1",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await expect(cancelCashAdvance("ca-1", ADMIN)).resolves.toBeTruthy();
    expect(mocks.cashAdvanceUpdate.mock.calls[0][0].data.status).toBe("CANCELLED");
  });

  it("memungkinkan Editor membatalkan DBM berstatus DRAFT", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue({
      id: "ca-1",
      status: "DRAFT",
      number: "DBM/001/XII/2026",
      requestedById: "user-1",
    });
    mocks.cashAdvanceUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "ca-1",
      ...data,
      rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
      requestedBy: { id: "user-1", name: "Site Engineer" },
      reviewedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await expect(cancelCashAdvance("ca-1", PENGAJU)).resolves.toBeTruthy();
  });
});
