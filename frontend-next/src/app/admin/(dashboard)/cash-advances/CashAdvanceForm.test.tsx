import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashAdvanceForm } from "./CashAdvanceForm";
import type { CashAdvance, CashAdvanceItem } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
vi.mock("./actions", () => ({
  createCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceDocumentAction: vi.fn(async () => ({ ok: true })),
  createCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
  updateCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
  deleteCashAdvanceItemAction: vi.fn(async () => ({ ok: true })),
}));

const refreshMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

/** Satu baris item uji. */
function item(): CashAdvanceItem {
  return {
    id: "item-1",
    order: 1,
    itemDate: "2026-11-20",
    description: "Lem Prima D",
    post: "PROJECT",
    category: "PROJECT",
    quantity: "2",
    unit: "Gln",
    unitPrice: "184500",
    total: "369000",
    allocation: "SITE",
    accommodation: null,
    otherAmount: null,
    itemStatus: null,
    evidence: "001.1/DBM/SNT-RSP-PP",
    note: null,
  };
}

/** DBM uji dengan metadata dokumen & rincian item. */
function advance(perubahan: Partial<CashAdvance> = {}): CashAdvance {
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
    status: "DRAFT",
    notes: null,
    requestedById: "user-1",
    requestedByName: "Site Engineer",
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    submittedAt: null,
    createdAt: "2026-12-05T00:00:00.000Z",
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
    items: [item()],
    ...perubahan,
  };
}

describe("CashAdvanceForm", () => {
  it("menampilkan field metadata dokumen cetak", () => {
    render(
      <CashAdvanceForm rabId="rab-1" advance={advance()} onClose={() => undefined} />
    );

    expect(screen.getByLabelText(/nomor pdf/i)).toHaveValue("001/DBM/SNT-RSP-PP");
    expect(screen.getByLabelText(/tanggal rm/i)).toHaveValue("2026-12-03");
    expect(screen.getByLabelText(/batas invoice/i)).toHaveValue("2026-12-10");
  });

  it("menampilkan blok tanda tangan", () => {
    render(
      <CashAdvanceForm rabId="rab-1" advance={advance()} onClose={() => undefined} />
    );

    expect(screen.getByLabelText(/penerima dana/i)).toHaveValue("Maulana Hasbi Hambali");
    expect(screen.getByLabelText(/kota tanda tangan/i)).toHaveValue("Tangerang");
  });

  it("menampilkan editor rincian item beserta baris yang ada", () => {
    render(
      <CashAdvanceForm rabId="rab-1" advance={advance()} onClose={() => undefined} />
    );

    expect(screen.getByText(/rincian item ration/i)).toBeInTheDocument();
    expect(screen.getByText("Lem Prima D")).toBeInTheDocument();
  });

  it("mengunci rincian item ketika DBM sudah dikirim", () => {
    render(
      <CashAdvanceForm
        rabId="rab-1"
        advance={advance({ status: "SUBMITTED" })}
        onClose={() => undefined}
      />
    );

    expect(screen.queryByRole("button", { name: /tambah item/i })).toBeNull();
  });

  it("menyembunyikan editor rincian pada DBM yang belum punya rincian", () => {
    render(
      <CashAdvanceForm
        rabId="rab-1"
        advance={advance({ items: [] })}
        onClose={() => undefined}
      />
    );

    expect(screen.getByText(/belum ada rincian item/i)).toBeInTheDocument();
  });
});
