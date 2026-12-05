import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test integrasi DBM (Dana Builders Management / uang muka) dengan termin billing.
 *
 * Fokus yang diuji:
 * - DBM yang benar-benar dicairkan (status `CAIR`) diperlakukan sebagai "sudah
 *   ditagih", sehingga termin berikutnya otomatis berkurang sebesar DBM;
 * - DBM yang baru disetujui atasan (`APPROVED_INTERNAL`) belum pernah diterima
 *   kontraktor sehingga tidak boleh memotong termin — kalau memotong, klien
 *   ditagih kurang dari yang seharusnya;
 * - termin yang sudah ditagih sebelumnya dan DBM dicairkan dijumlahkan satu
 *   sama lain dihitung sebagai "sudah ditagih".
 *
 * Prisma di-mock penuh supaya test tidak menyentuh database. RAB dikosongkan
 * (tanpa section) supaya subtotal progres bernilai 0 dan angka `previousValue`
 * yang diperiksa benar-benar hanya berasal dari termin + DBM.
 */

const mocks = vi.hoisted(() => ({
  progressBillingFindMany: vi.fn(),
  cashAdvanceFindMany: vi.fn(),
  rabFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    progressBilling: { findMany: mocks.progressBillingFindMany },
    cashAdvance: { findMany: mocks.cashAdvanceFindMany },
    rab: { findUnique: mocks.rabFindUnique },
  },
}));

import { previewBilling } from "@/services/billing.service";

/** RAB tanpa section: subtotal progres 0, jadi `previousValue` murni termin + DBM. */
const RAB_KOSONG = {
  id: "rab-1",
  number: "RAB/001/2026",
  title: "Proyek uji",
  sections: [],
};

describe("pemotongan DBM dari termin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rabFindUnique.mockResolvedValue(RAB_KOSONG);
    mocks.progressBillingFindMany.mockResolvedValue([]);
    mocks.cashAdvanceFindMany.mockResolvedValue([]);
  });

  it("DBM berstatus CAIR mengurangi nilai termin", async () => {
    mocks.cashAdvanceFindMany.mockResolvedValue([{ amount: "10000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("10000000");
  });

  it("DBM berstatus APPROVED_INTERNAL tidak memotong termin", async () => {
    mocks.cashAdvanceFindMany.mockResolvedValue([]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("0");
  });

  it("hanya DBM CAIR yang diambil dari database", async () => {
    await previewBilling("rab-1", "2026-12-31", 5, 11);

    const where = mocks.cashAdvanceFindMany.mock.calls[0][0].where;
    expect(where.rabId).toBe("rab-1");
    expect(where.status).toBe("CAIR");
  });

  it("termin yang sudah ditagih dan DBM dicairkan dijumlahkan", async () => {
    mocks.progressBillingFindMany.mockResolvedValue([{ currentValue: "25000000" }]);
    mocks.cashAdvanceFindMany.mockResolvedValue([{ amount: "10000000" }]);

    const hasil = await previewBilling("rab-1", "2026-12-31", 5, 11);

    expect(hasil.previousValue).toBe("35000000");
  });
});
