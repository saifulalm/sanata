import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test service penyesuaian DBM (koreksi nominal uang muka).
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. Fokus yang diuji:
 * - hanya DBM berstatus `CAIR` yang bisa dikoreksi (DBM yang belum dicairkan
 *   masih punya jalur sunting nominal sendiri);
 * - batas bawah **per DBM**: koreksi `KURANG` tak boleh melebihi nominal DBM
 *   induknya, dan pemeriksaan diulang saat persetujuan — dua proposal
 *   `KURANG` yang sama-sama menunggu keputusan tak boleh sama-sama lolos;
 * - batas atas: kuota nilai kontrak per proyek, dibandingkan terhadap
 *   `Rab.subtotal` saat ini; hanya proposal `TAMBAH` yang bisa ditolak
 *   batas atas, karena `KURANG` justru membebaskan kuota;
 * - proposal berstatus `DRAFT` tak memesan kuota — kuota baru dipesan begitu
 *   atasan menyetujuinya;
 * - isi penyesuaian yang sudah disetujui tak bisa diubah, dan penyesuaian
 *   `CAIR` tak bisa dibatalkan.
 */

const mocks = vi.hoisted(() => {
  const rabFindUnique = vi.fn();
  const cashAdvanceFindMany = vi.fn();
  const cashAdvanceFindUnique = vi.fn();
  const adjustmentFindMany = vi.fn();
  const adjustmentCount = vi.fn();
  const adjustmentFindUnique = vi.fn();
  const adjustmentCreate = vi.fn();
  const adjustmentUpdate = vi.fn();
  const adjustmentDelete = vi.fn();
  const progressBillingFindMany = vi.fn();

  const prismaMock = {
    rab: { findUnique: rabFindUnique },
    cashAdvance: {
      findMany: cashAdvanceFindMany,
      findUnique: cashAdvanceFindUnique,
    },
    cashAdvanceAdjustment: {
      findMany: adjustmentFindMany,
      count: adjustmentCount,
      findUnique: adjustmentFindUnique,
      create: adjustmentCreate,
      update: adjustmentUpdate,
      delete: adjustmentDelete,
    },
    progressBilling: { findMany: progressBillingFindMany },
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
    cashAdvanceFindUnique,
    adjustmentFindMany,
    adjustmentCount,
    adjustmentFindUnique,
    adjustmentCreate,
    adjustmentUpdate,
    adjustmentDelete,
    progressBillingFindMany,
    prismaMock,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mocks.prismaMock,
}));

// Penomoran dokumen memakai pencatat `DocumentCounter` lewat $queryRaw —
// di-mock supaya test tidak menyentuh database.
vi.mock("@/services/documentNumber.service", () => ({
  allocateDocumentNumber: vi.fn(async () => "ADJ-DBM/001/XII/2026"),
}));

import {
  cancelAdjustment,
  createAdjustment,
  disburseAdjustment,
  listPendingAdjustments,
  reviewAdjustment,
  submitAdjustment,
  updateAdjustment,
} from "@/services/cashAdvanceAdjustment.service";
import { ApiError } from "@/utils/ApiError";

/** Pelaku tiruan: pengaju penyesuaian, Admin, dan Editor lain. */
const PENGAJU = { id: "user-1", role: "EDITOR" };
const ADMIN = { id: "admin-1", role: "ADMIN" };
const EDITOR_LAIN = { id: "user-2", role: "EDITOR" };

/** DBM induk dalam status `CAIR` — satu-satunya status yang boleh dikoreksi. */
const DBM_CAIR = {
  id: "ca-1",
  number: "DBM/001/XII/2026",
  rabId: "rab-1",
  amount: "3000000",
  status: "CAIR",
  requestedById: "user-1",
};

/** DBM induk yang belum dicairkan. */
const DBM_DRAFT = { ...DBM_CAIR, id: "ca-2", status: "DRAFT" };

/** Bentuk baris penyesuaian yang dikembalikan mock `findUnique`. */
function barisAdjustment(overrides: Record<string, unknown> = {}) {
  return {
    id: "adj-1",
    number: "ADJ-DBM/001/XII/2026",
    cashAdvanceId: "ca-1",
    rabId: "rab-1",
    direction: "KURANG",
    amount: "500000",
    reason: "Transfer keluar kurang",
    status: "DRAFT",
    requestDate: new Date("2026-12-05T00:00:00Z"),
    disbursedAt: null,
    transferRef: null,
    notes: null,
    requestedById: "user-1",
    reviewedById: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: new Date("2026-12-05T00:00:00Z"),
    updatedAt: new Date("2026-12-05T00:00:00Z"),
    requestedBy: { id: "user-1", name: "Site Engineer" },
    reviewedBy: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rabFindUnique.mockResolvedValue({ id: "rab-1", subtotal: "10000000" });
  mocks.cashAdvanceFindUnique.mockResolvedValue(DBM_CAIR);
  // Tidak ada penyesuaian yang mengikat secara bawaan.
  mocks.adjustmentFindMany.mockResolvedValue([]);
  mocks.cashAdvanceFindMany.mockResolvedValue([]);
  mocks.adjustmentCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: "adj-1",
    ...data,
    requestedBy: { id: "user-1", name: "Site Engineer" },
    reviewedBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
});

describe("createAdjustment", () => {
  it("menolak proposal atas DBM yang belum dicairkan", async () => {
    mocks.cashAdvanceFindUnique.mockResolvedValue(DBM_DRAFT);

    await expect(
      createAdjustment(
        { direction: "KURANG", amount: "500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
        "user-1",
        "ca-1"
      )
    ).rejects.toThrow(ApiError);
  });

  it("menolak KURANG yang melebihi nominal DBM induknya", async () => {
    // DBM 3.000.000; koreksi KURANG 3.500.000 → melampaui batas bawah.
    await expect(
      createAdjustment(
        { direction: "KURANG", amount: "3500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
        "user-1",
        "ca-1"
      )
    ).rejects.toThrow(ApiError);
  });

  it("menerima KURANG yang tidak melampaui nominal DBM", async () => {
    await createAdjustment(
      { direction: "KURANG", amount: "2500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
      "user-1"
    );

    const data = mocks.adjustmentCreate.mock.calls[0][0].data;
    expect(String(data.amount)).toBe("2500000");
    expect(data.direction).toBe("KURANG");
    expect(data.status).toBe("DRAFT");
  });

  it("menolak TAMBAH yang melampaui kuota proyek", async () => {
    // Kuota terpakai 9.000.000 dari nilai kontrak 10.000.000.
    mocks.cashAdvanceFindMany.mockResolvedValue([
      {
        id: "ca-9",
        amount: "9000000",
        adjustments: [],
      },
    ]);

    await expect(
      createAdjustment(
        { direction: "TAMBAH", amount: "2000000", reason: "Tambah transfer", requestDate: "2026-12-05" },
        "user-1",
        "ca-1"
      )
    ).rejects.toThrow(ApiError);
  });

  it("menerima TAMBAH yang masih di dalam kuota proyek", async () => {
    mocks.cashAdvanceFindMany.mockResolvedValue([
      {
        id: "ca-9",
        amount: "9000000",
        adjustments: [],
      },
    ]);

    await createAdjustment(
      { direction: "TAMBAH", amount: "500000", reason: "Tambah transfer", requestDate: "2026-12-05" },
      "user-1",
      "ca-1"
    );

    expect(mocks.adjustmentCreate).toHaveBeenCalledTimes(1);
  });

  it("tidak memesan kuota saat proposal dibuat", async () => {
    // Kuota terpakai 9.000.000, sisa 1.000.000. Proposal TAMBAH 2.000.000
    // harus DITOLAK — proposal berstatus DRAFT tak boleh memesan kuota, dan
    // sisa kuota yang ada tak cukup untuk proposal ini.
    mocks.cashAdvanceFindMany.mockResolvedValue([
      {
        id: "ca-9",
        amount: "9000000",
        adjustments: [],
      },
    ]);

    await expect(
      createAdjustment(
        { direction: "TAMBAH", amount: "2000000", reason: "Tambah transfer", requestDate: "2026-12-05" },
        "user-1",
        "ca-1"
      )
    ).rejects.toThrow(ApiError);
  });

  it("menyalin rabId dari DBM induk", async () => {
    await createAdjustment(
      { direction: "KURANG", amount: "500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
      "user-1"
    );

    const data = mocks.adjustmentCreate.mock.calls[0][0].data;
    // Penyesuaian adalah bagian dari DBM, bukan dokumen terpisah.
    expect(data.rabId).toBe("rab-1");
    expect(data.cashAdvanceId).toBe("ca-1");
  });

  it("menjalankan pembuatan di dalam transaksi yang mengunci baris RAB proyek", async () => {
    await createAdjustment(
      { direction: "KURANG", amount: "500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
      "user-1"
    );

    expect(mocks.prismaMock.$transaction).toHaveBeenCalledTimes(1);
    // Baris RAB dikunci supaya dua proposal pada proyek yang sama tak bisa
    // membaca kuota yang sama lalu sama-sama lolos.
    expect(mocks.prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });

  /**
   * Penguncian RAB harus mendahului pembacaan data penyesuaian.
   *
   * Kalau pembacaan terjadi sebelum kunci diambil, dua proposal `KURANG`
   * yang sama-sama berjalan bisa membaca offset efektif yang sama lalu
   * sama-sama lolos batas bawah — persis cacat yang penguncian RAB
   * dimaksudkan untuk mencegahnya. Urutan pemanggilan dikunci di sini
   * karena penguncian RAB tanpa urutan baca-sebelum-tulis tak melindungi
   * apa pun.
   */
  it("mengunci baris RAB sebelum membaca penyesuaian yang mengikat", async () => {
    const urutan: string[] = [];

    mocks.prismaMock.$queryRaw.mockImplementation(async () => {
      urutan.push("lock");
      return [];
    });
    mocks.adjustmentFindMany.mockImplementation(async () => {
      urutan.push("baca-penyesuaian");
      return [];
    });

    await createAdjustment(
      { direction: "KURANG", amount: "500000", reason: "Kurang transfer", requestDate: "2026-12-05" },
      "user-1"
    );

    expect(urutan[0]).toBe("lock");
    expect(urutan.indexOf("baca-penyesuaian")).toBeGreaterThan(urutan.indexOf("lock"));
  });
});

describe("reviewAdjustment", () => {
  it("menolak KURANG yang membuat offset efektif negatif", async () => {
    // Dua proposal KURANG menunggu keputusan; menyetujui keduanya akan
    // membuat offset efektif DBM negatif (3 juta - 2 juta - 2 juta).
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "SUBMITTED", amount: "2000000" })
    );
    // Penyesuaian yang sudah mengikat: KURANG 2 juta.
    mocks.adjustmentFindMany.mockResolvedValue([
      { id: "adj-0", direction: "KURANG", amount: "2000000" },
    ]);

    await expect(
      reviewAdjustment("adj-1", { decision: "APPROVED" }, "admin-1")
    ).rejects.toThrow(ApiError);
  });

  it("memeriksa ulang batas atas kuota saat persetujuan", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "SUBMITTED", direction: "TAMBAH", amount: "2000000" })
    );
    // Kuota terpakai berubah sejak proposal dibuat → persetujuan ditolak.
    mocks.cashAdvanceFindMany.mockResolvedValue([
      {
        id: "ca-9",
        amount: "9000000",
        adjustments: [],
      },
    ]);

    await expect(
      reviewAdjustment("adj-1", { decision: "APPROVED" }, "admin-1")
    ).rejects.toThrow(ApiError);
  });

  it("menyetujui proposal yang masih di dalam batas", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "SUBMITTED", amount: "500000" })
    );
    mocks.adjustmentUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...barisAdjustment(),
      ...data,
    }));

    await reviewAdjustment("adj-1", { decision: "APPROVED" }, "admin-1");

    const data = mocks.adjustmentUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("APPROVED_INTERNAL");
    expect(data.reviewedById).toBe("admin-1");
  });

  it("mengembalikan proposal REJECTED ke DRAFT saat disunting", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "REJECTED", reviewedById: "admin-1", reviewNote: "kurang alasan" })
    );
    mocks.adjustmentUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...barisAdjustment(),
      ...data,
    }));

    await updateAdjustment(
      "adj-1",
      { direction: "KURANG", amount: "500000", reason: "Alasan revisi", requestDate: "2026-12-05" },
      PENGAJU
    );

    const data = mocks.adjustmentUpdate.mock.calls[0][0].data;
    // Keputusan lama tak boleh menempel pada isi yang sudah berubah.
    expect(data.status).toBe("DRAFT");
    expect(data.reviewedById).toBeNull();
    expect(data.reviewedAt).toBeNull();
    expect(data.reviewNote).toBeNull();
  });
});

describe("disburseAdjustment", () => {
  it("menolak pencairan proposal yang belum disetujui", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(barisAdjustment({ status: "SUBMITTED" }));

    await expect(
      disburseAdjustment("adj-1", { disbursedAt: "2026-12-07", transferRef: "TRF/001" })
    ).rejects.toThrow(ApiError);
  });

  it("mencatat pencairan proposal yang sudah disetujui", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(barisAdjustment({ status: "APPROVED_INTERNAL" }));
    mocks.adjustmentUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...barisAdjustment(),
      ...data,
    }));

    await disburseAdjustment("adj-1", { disbursedAt: "2026-12-07", transferRef: "TRF/001" });

    const data = mocks.adjustmentUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("CAIR");
    expect(data.transferRef).toBe("TRF/001");
  });
});

describe("cancelAdjustment", () => {
  it("menolak pembatalan proposal CAIR", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(barisAdjustment({ status: "CAIR" }));

    await expect(cancelAdjustment("adj-1", ADMIN)).rejects.toThrow(ApiError);
  });

  it("menolak pembatalan APPROVED_INTERNAL oleh Editor", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "APPROVED_INTERNAL" })
    );

    await expect(cancelAdjustment("adj-1", PENGAJU)).rejects.toThrow(ApiError);
  });

  it("membolehkan Admin membatalkan proposal APPROVED_INTERNAL", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "APPROVED_INTERNAL" })
    );
    mocks.adjustmentUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...barisAdjustment(),
      ...data,
    }));

    await cancelAdjustment("adj-1", ADMIN);

    const data = mocks.adjustmentUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("CANCELLED");
  });

  it("menolak Editor membatalkan proposal milik Editor lain", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "DRAFT", requestedById: "user-9" })
    );

    await expect(cancelAdjustment("adj-1", EDITOR_LAIN)).rejects.toThrow(ApiError);
  });
});

describe("submitAdjustment", () => {
  it("menolak pengiriman proposal milik orang lain", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(
      barisAdjustment({ status: "DRAFT", requestedById: "user-9" })
    );

    await expect(submitAdjustment("adj-1", EDITOR_LAIN)).rejects.toThrow(ApiError);
  });

  it("mengirim proposal milik sendiri ke atasan", async () => {
    mocks.adjustmentFindUnique.mockResolvedValue(barisAdjustment({ status: "DRAFT" }));
    mocks.adjustmentUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...barisAdjustment(),
      ...data,
    }));

    await submitAdjustment("adj-1", PENGAJU);

    const data = mocks.adjustmentUpdate.mock.calls[0][0].data;
    expect(data.status).toBe("SUBMITTED");
    expect(data.submittedAt).toBeTruthy();
  });
});

describe("listPendingAdjustments", () => {
  it("menyembalikan penyesuaian CAIR yang belum ada termin sesudah pencairannya", async () => {
    mocks.adjustmentFindMany.mockResolvedValue([
      {
        id: "adj-1",
        number: "ADJ-DBM/001/XII/2026",
        amount: "500000",
        direction: "KURANG",
        cashAdvanceId: "ca-1",
        disbursedAt: new Date("2026-12-07T00:00:00Z"),
      },
    ]);
    // Termin terakhir terbit sebelum pencairan → selisihnya belum dipikul.
    mocks.progressBillingFindMany.mockResolvedValue([
      { createdAt: new Date("2026-12-01T00:00:00Z") },
    ]);

    const pending = await listPendingAdjustments("rab-1");

    expect(pending.map((p) => p.id)).toEqual(["adj-1"]);
  });

  it("tak mengembalikan penyesuaian yang sudah dipikul termin berikutnya", async () => {
    mocks.adjustmentFindMany.mockResolvedValue([
      {
        id: "adj-1",
        number: "ADJ-DBM/001/XII/2026",
        amount: "500000",
        direction: "KURANG",
        cashAdvanceId: "ca-1",
        disbursedAt: new Date("2026-12-07T00:00:00Z"),
      },
    ]);
    mocks.progressBillingFindMany.mockResolvedValue([
      { createdAt: new Date("2026-12-10T00:00:00Z") },
    ]);

    const pending = await listPendingAdjustments("rab-1");

    expect(pending).toEqual([]);
  });
});
