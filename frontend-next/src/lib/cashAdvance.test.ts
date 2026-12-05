import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CASH_ADVANCE_STATUS_LABEL,
  CASH_ADVANCE_STATUS_TONE,
  type CashAdvanceStatus,
} from "./cashAdvance";

// Modul `server-only` melempar error saat diimpor di lingkungan non-server,
// jadi diganti dengan modul kosong agar client API bisa diuji di vitest.
vi.mock("server-only", () => ({}));

const adminFetchMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/adminApi", () => ({
  adminFetch: adminFetchMock,
}));

import { getCashAdvanceById, getCashAdvances } from "./cashAdvanceApi";

const SEMUA_STATUS: CashAdvanceStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
];

describe("label status DBM", () => {
  it("setiap status punya label dan tone", () => {
    for (const status of SEMUA_STATUS) {
      expect(CASH_ADVANCE_STATUS_LABEL[status]).toBeTruthy();
      expect(CASH_ADVANCE_STATUS_TONE[status]).toBeTruthy();
    }
  });

  it("DBM yang dicairkan ditandai sukses", () => {
    expect(CASH_ADVANCE_STATUS_TONE.CAIR).toBe("success");
    expect(CASH_ADVANCE_STATUS_LABEL.CAIR).toBe("Dicairkan");
  });
});

describe("client API DBM", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
  });

  it("mengirim filter halaman, RAB, status, dan pencarian ke backend", async () => {
    adminFetchMock.mockResolvedValue({ data: [], meta: {} });

    await getCashAdvances({ page: 3, rabId: "rab-1", status: "SUBMITTED", search: "beton" });

    const path = adminFetchMock.mock.calls[0][0] as string;
    expect(path).toContain("/cash-advances?");
    expect(path).toContain("page=3");
    expect(path).toContain("pageSize=15");
    expect(path).toContain("rabId=rab-1");
    expect(path).toContain("status=SUBMITTED");
    expect(path).toContain("search=beton");
  });

  it("halaman default memakai angka satu dan filter kosong tidak dikirim", async () => {
    adminFetchMock.mockResolvedValue({ data: [], meta: {} });

    await getCashAdvances({});

    const path = adminFetchMock.mock.calls[0][0] as string;
    expect(path).toContain("page=1");
    expect(path).not.toContain("rabId=");
    expect(path).not.toContain("status=");
    expect(path).not.toContain("search=");
  });

  it("mengambil detail satu DBM dan mengembalikan objek datanya", async () => {
    const dbm = { id: "ca-1", number: "DBM/001" };
    adminFetchMock.mockResolvedValue({ data: dbm });

    const hasil = await getCashAdvanceById("ca-1");

    expect(adminFetchMock.mock.calls[0][0]).toBe("/cash-advances/ca-1");
    expect(hasil).toEqual(dbm);
  });
});
