import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashAdvanceBoard } from "./CashAdvanceBoard";
import type { CashAdvance } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  submitCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  reviewCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  disburseCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  cancelCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  deleteCashAdvanceAction: vi.fn(async () => ({ ok: true })),
}));

function advance(status: CashAdvance["status"]): CashAdvance {
  return {
    id: "ca-1",
    number: "DBM/001/XII/2026",
    rabId: "rab-1",
    rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
    percent: "10",
    amount: "10000000",
    contractValue: "100000000",
    requestDate: "2026-12-05",
    disbursedAt: null,
    transferRef: null,
    status,
    notes: null,
    requestedByName: "Site Engineer",
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: "2026-12-05T00:00:00.000Z",
  };
}

describe("CashAdvanceBoard", () => {
  it("menampilkan tombol cair untuk admin saat DBM disetujui", () => {
    render(<CashAdvanceBoard advances={[advance("APPROVED_INTERNAL")]} canDecide showProjectColumn />);
    expect(screen.getByRole("button", { name: /cairkan/i })).toBeInTheDocument();
  });

  it("menyembunyikan aksi pencairan bila pengguna bukan admin", () => {
    render(<CashAdvanceBoard advances={[advance("APPROVED_INTERNAL")]} canDecide={false} showProjectColumn />);
    expect(screen.queryByRole("button", { name: /cairkan/i })).toBeNull();
  });

  it("menampilkan kolom proyek pada papan global", () => {
    render(<CashAdvanceBoard advances={[advance("DRAFT")]} canDecide showProjectColumn />);
    expect(screen.getByText("RAB/001/2026")).toBeInTheDocument();
  });

  it("menyembunyikan kolom proyek pada papan per-proyek", () => {
    render(<CashAdvanceBoard advances={[advance("DRAFT")]} rabId="rab-1" canDecide />);
    expect(screen.queryByText("RAB/001/2026")).toBeNull();
  });
});
