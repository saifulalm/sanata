import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashAdvanceAdjustmentBoard } from "./CashAdvanceAdjustmentBoard";
import type { CashAdvanceAdjustment } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createAdjustmentAction: vi.fn(async () => ({ ok: true })),
  updateAdjustmentAction: vi.fn(async () => ({ ok: true })),
  submitAdjustmentAction: vi.fn(async () => ({ ok: true })),
  reviewAdjustmentAction: vi.fn(async () => ({ ok: true })),
  disburseAdjustmentAction: vi.fn(async () => ({ ok: true })),
  cancelAdjustmentAction: vi.fn(async () => ({ ok: true })),
  deleteAdjustmentAction: vi.fn(async () => ({ ok: true })),
}));

/** Id pengguna yang dipakai sebagai pengaju dokumen uji. */
const PEMILIK = "user-1";
/** Id pengguna lain — bukan pemilik dokumen uji. */
const PEMILIK_LAIN = "user-2";

function adjustment(
  perubahan: Partial<CashAdvanceAdjustment> = {}
): CashAdvanceAdjustment {
  return {
    id: "adj-1",
    number: "ADJ-DBM/001/XII/2026",
    cashAdvanceId: "ca-1",
    rabId: "rab-1",
    direction: "KURANG",
    amount: "2000000",
    signedAmount: "-2000000",
    reason: "Transfer keluar hanya Rp 8.000.000",
    status: "DRAFT",
    requestDate: "2026-12-07",
    disbursedAt: null,
    transferRef: null,
    notes: null,
    requestedById: PEMILIK,
    requestedByName: "Site Engineer",
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: "2026-12-07T00:00:00.000Z",
    cashAdvanceNumber: "DBM/001/XII/2026",
    ...perubahan,
  };
}

describe("CashAdvanceAdjustmentBoard", () => {
  it("menampilkan arah TAMBAH sebagai \"Tambah\"", () => {
    render(
      <CashAdvanceAdjustmentBoard
        adjustments={[adjustment({ direction: "TAMBAH" })]}
        canDecide={false}
        currentUserId={PEMILIK}
      />
    );
    expect(screen.getByText("Tambah")).toBeInTheDocument();
  });

  it("menampilkan arah KURANG sebagai \"Kurang\"", () => {
    render(
      <CashAdvanceAdjustmentBoard
        adjustments={[adjustment({ direction: "KURANG" })]}
        canDecide={false}
        currentUserId={PEMILIK}
      />
    );
    expect(screen.getByText("Kurang")).toBeInTheDocument();
  });

  it("menampilkan nominal koreksi dan alasannya", () => {
    render(
      <CashAdvanceAdjustmentBoard
        adjustments={[adjustment()]}
        canDecide={false}
        currentUserId={PEMILIK}
      />
    );
    expect(screen.getByText(/2\.000\.000/)).toBeInTheDocument();
    expect(
      screen.getByText(/Transfer keluar hanya Rp 8\.000\.000/)
    ).toBeInTheDocument();
  });

  it("menampilkan status penyesuaian dengan label yang benar", () => {
    render(
      <CashAdvanceAdjustmentBoard
        adjustments={[adjustment({ status: "SUBMITTED" })]}
        canDecide={false}
        currentUserId={PEMILIK}
      />
    );
    expect(screen.getByText("Menunggu atasan")).toBeInTheDocument();
  });

  it("menampilkan nomor DBM induk sebagai konteks baris", () => {
    render(
      <CashAdvanceAdjustmentBoard
        adjustments={[adjustment()]}
        canDecide={false}
        currentUserId={PEMILIK}
      />
    );
    expect(screen.getByText("DBM/001/XII/2026")).toBeInTheDocument();
  });

  describe("matriks aksi per status", () => {
    it("tombol Setujui hanya muncul bila pemakai berhak memutuskan", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "SUBMITTED" })]}
          canDecide
          currentUserId={PEMILIK_LAIN}
        />
      );
      expect(screen.getByRole("button", { name: /setujui/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /tolak/i })).toBeInTheDocument();
    });

    it("menyembunyikan tombol Setujui bila pemakai tak berhak memutuskan", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "SUBMITTED" })]}
          canDecide={false}
          currentUserId={PEMILIK_LAIN}
        />
      );
      expect(screen.queryByRole("button", { name: /setujui/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /tolak/i })).toBeNull();
    });

    it("menampilkan aksi draf hanya pada pemilik dokumen", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "DRAFT" })]}
          canDecide={false}
          currentUserId={PEMILIK}
        />
      );
      expect(screen.getByRole("button", { name: /kirim/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /sunting/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /hapus/i })).toBeInTheDocument();
    });

    it("menyembunyikan aksi draf pada dokumen milik pemakai lain", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "DRAFT" })]}
          canDecide={false}
          currentUserId={PEMILIK_LAIN}
        />
      );
      expect(screen.queryByRole("button", { name: /kirim/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /sunting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });

    it("menampilkan tombol cair untuk admin pada penyesuaian yang disetujui", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "APPROVED_INTERNAL" })]}
          canDecide
          currentUserId={PEMILIK_LAIN}
        />
      );
      expect(screen.getByRole("button", { name: /cairkan/i })).toBeInTheDocument();
    });

    it("tanpa aksi pada penyesuaian yang sudah dicairkan", () => {
      render(
        <CashAdvanceAdjustmentBoard
          adjustments={[adjustment({ status: "CAIR" })]}
          canDecide
          currentUserId={PEMILIK}
        />
      );
      expect(screen.queryByRole("button", { name: /kirim/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /sunting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /setujui/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /tolak/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /cairkan/i })).toBeNull();
    });
  });
});
