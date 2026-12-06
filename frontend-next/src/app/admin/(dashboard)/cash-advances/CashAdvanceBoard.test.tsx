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
  updateCashAdvanceDocumentAction: vi.fn(async () => ({ ok: true })),
  createCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
  deleteCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
}));

/** Id pengguna yang dipakai sebagai pengaju dokumen uji. */
const PEMILIK = "user-1";
/** Id pengguna lain — bukan pemilik dokumen uji. */
const PEMILIK_LAIN = "user-2";

function advance(
  status: CashAdvance["status"],
  perubahan: Partial<CashAdvance> = {}
): CashAdvance {
  return {
    id: "ca-1",
    number: "DBM/001/XII/2026",
    rabId: "rab-1",
    rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
    percent: "10",
    budgetEntries: { SITE: null, OFFICE: null },
    amount: "10000000",
    effectiveAmount: "10000000",
    contractValue: "100000000",
    requestDate: "2026-12-05",
    disbursedAt: null,
    transferRef: null,
    status,
    notes: null,
    requestedById: PEMILIK,
    requestedByName: "Site Engineer",
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: "2026-12-05T00:00:00.000Z",
    documentNumber: null,
    rmDate: null,
    invoiceDueDate: null,
    signerName: null,
    signerTitle: null,
    approverName: null,
    approverTitle: null,
    directorName: null,
    directorTitle: null,
    signPlace: null,
    signatureDate: null,
    items: [],
    ...perubahan,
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

  // Matriks aksi per status dan kepemilikan dokumen.
  describe("matriks aksi per status", () => {
    it("menampilkan Kirim, Sunting, dan Hapus pada draf milik pemakai sendiri", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("DRAFT")]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.getByRole("button", { name: /kirim/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /sunting/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /hapus/i })).toBeInTheDocument();
    });

    it("menyembunyikan aksi draf bila dokumen milik pemakai lain", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("DRAFT")]}
          canDecide={false}
          currentUserId={PEMILIK_LAIN}
          showProjectColumn
        />
      );

      expect(screen.queryByRole("button", { name: /kirim/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /sunting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });

    it("menampilkan Setujui dan Tolak pada DBM menunggu keputusan bila pemakai berhak memutuskan", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("SUBMITTED")]}
          canDecide
          currentUserId={PEMILIK_LAIN}
          showProjectColumn
        />
      );

      expect(screen.getByRole("button", { name: /setujui/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /tolak/i })).toBeInTheDocument();
    });

    it("menyembunyikan Setujui dan Tolak pada DBM menunggu keputusan bila pemakai tak berhak memutuskan", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("SUBMITTED")]}
          canDecide={false}
          currentUserId={PEMILIK_LAIN}
          showProjectColumn
        />
      );

      expect(screen.queryByRole("button", { name: /setujui/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /tolak/i })).toBeNull();
    });

    it("menyembunyikan tombol Batalkan pada DBM yang sudah disetujui bila pemakai bukan admin", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("APPROVED_INTERNAL")]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.queryByRole("button", { name: /batalkan/i })).toBeNull();
    });

    it("menampilkan tombol Cairkan DBM pada DBM yang sudah disetujui untuk admin", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("APPROVED_INTERNAL")]}
          canDecide
          currentUserId={PEMILIK_LAIN}
          showProjectColumn
        />
      );

      expect(screen.getByRole("button", { name: /cairkan/i })).toBeInTheDocument();
    });

    it("menampilkan aksi pemilik dokumen ketika pemakai adalah admin", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("DRAFT")]}
          canDecide
          currentUserId={PEMILIK_LAIN}
          showProjectColumn
        />
      );

      expect(screen.getByRole("button", { name: /kirim/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /sunting/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /hapus/i })).toBeInTheDocument();
    });

    it("tanpa aksi pada DBM yang sudah dicairkan", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("CAIR")]}
          canDecide
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.queryByRole("button", { name: /kirim/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /sunting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /setujui/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /tolak/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /batalkan/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /cairkan/i })).toBeNull();
    });

    it("tanpa aksi pada DBM yang sudah dibatalkan", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("CANCELLED")]}
          canDecide
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.queryByRole("button", { name: /kirim/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /sunting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /setujui/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /tolak/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /batalkan/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /cairkan/i })).toBeNull();
    });
  });

  describe("unduh PDF DBM", () => {
    it("menampilkan tombol unduh PDF pada DBM yang sudah dikirim", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("SUBMITTED")]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      const tautan = screen.getByRole("link", { name: /unduh pdf/i });
      expect(tautan).toHaveAttribute("href", "/admin/cash-advances/ca-1/pdf");
    });

    it("menampilkan nomor PDF pada kolom nomor dokumen", () => {
      render(
        <CashAdvanceBoard
          advances={[advance("DRAFT", { documentNumber: "001/DBM/SNT-RSP-PP" })]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.getByText("001/DBM/SNT-RSP-PP")).toBeInTheDocument();
    });
  });

  describe("jejak persetujuan", () => {
    it("menampilkan nama pengaju beserta waktu pengajuan", () => {
      render(
        <CashAdvanceBoard
          advances={[
            advance("SUBMITTED", {
              submittedAt: "2026-12-05T03:00:00.000Z",
              requestedByName: "Budi Site",
            }),
          ]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.getByText(/Budi Site/)).toBeInTheDocument();
      expect(screen.getByText(/Diajukan/)).toBeInTheDocument();
    });

    it("menampilkan alasan penolakan dan pemeriksa saat DBM ditolak", () => {
      render(
        <CashAdvanceBoard
          advances={[
            advance("REJECTED", {
              reviewedByName: "Direksi",
              reviewedAt: "2026-12-06T03:00:00.000Z",
              reviewNote: "Keperluan uang muka belum wajar",
            }),
          ]}
          canDecide={false}
          currentUserId={PEMILIK}
          showProjectColumn
        />
      );

      expect(screen.getByText(/Keperluan uang muka belum wajar/)).toBeInTheDocument();
      expect(screen.getByText(/Direksi/)).toBeInTheDocument();
    });
  });
});
