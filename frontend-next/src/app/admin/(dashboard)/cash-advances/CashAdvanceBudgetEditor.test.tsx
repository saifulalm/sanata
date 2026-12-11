import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashAdvanceBudgetEditor } from "./CashAdvanceBudgetEditor";
import type { CashAdvance } from "@/lib/cashAdvance";

// Server action di-mock: modul `actions.ts` memakai `next/cache`, yang tidak
// tersedia di lingkungan test tanpa konteks Next.js.
const updateBudgetMock = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("./actions", () => ({
  updateCashAdvanceBudgetAction: updateBudgetMock,
}));

/** DBM uji dengan tabel anggaran kosong. */
function advance(perubahan: Partial<CashAdvance> = {}): CashAdvance {
  return {
    id: "ca-1",
    number: "DBM/001/XII/2026",
    rabId: "rab-1",
    rab: { id: "rab-1", number: "RAB/001/2026", title: "Proyek uji", clientName: "Klien" },
    percent: "10",
    amount: "754000",
    effectiveAmount: "754000",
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
    budgetEntries: { SITE: null, OFFICE: null },
    items: [],
    ...perubahan,
  };
}

describe("CashAdvanceBudgetEditor", () => {
  it("menampilkan dua baris anggaran sesuai dokumen acuan", () => {
    render(<CashAdvanceBudgetEditor advance={advance()} readOnly={false} />);

    // Dua baris tetap: SITE dan OFFICE.
    expect(screen.getByText("SITE")).toBeInTheDocument();
    expect(screen.getByText("OFFICE")).toBeInTheDocument();
  });

  it("menampilkan seluruh kolom tabel budget", () => {
    render(<CashAdvanceBudgetEditor advance={advance()} readOnly={false} />);

    for (const label of [
      /nomor sbm/i,
      /category/i,
      /^qty$/i,
      /satuan/i,
      /^nilai$/i,
      /tambahan ca/i,
      /total material$/i,
      /total material \+ delivery/i,
      /approved/i,
    ]) {
      expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
    }
  });

  it("memuat nilai anggaran yang sudah tersimpan", () => {
    render(
      <CashAdvanceBudgetEditor
        advance={advance({
          budgetEntries: {
            SITE: {
              deliveryDate: "2026-11-21",
              sbmNumber: "001/SBM/SNT-SNT-RSP-PP",
              category: "PROJECT",
              project: "PROJECT",
              qty: null,
              satuan: null,
              nilai: "754000",
              tambahanCa: "754000",
              totalMaterial: "754000",
              totalMaterialDelivery: "754000",
              approved: "754000",
              keterangan: null,
            },
            OFFICE: null,
          },
        })}
        readOnly={false}
      />
    );

    const sbm = screen.getAllByLabelText(/nomor sbm/i)[0];
    expect(sbm).toHaveValue("001/SBM/SNT-SNT-RSP-PP");
    const delivery = screen.getAllByLabelText(/tanggal delivery/i)[0];
    expect(delivery).toHaveValue("2026-11-21");
  });

  it("mengunci isian ketika DBM sudah dikirim", () => {
    render(<CashAdvanceBudgetEditor advance={advance()} readOnly />);

    expect(screen.queryByRole("button", { name: /simpan tabel anggaran/i })).toBeNull();
    for (const sbm of screen.getAllByLabelText(/nomor sbm/i)) {
      expect(sbm).toBeDisabled();
    }
  });

  it("menyimpan kedua baris yang terisi", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const pengguna = userEvent.setup();

    render(
      <CashAdvanceBudgetEditor
        advance={advance({
          budgetEntries: {
            SITE: {
              deliveryDate: null,
              sbmNumber: "001/SBM/A",
              category: null,
              project: null,
              qty: null,
              satuan: null,
              nilai: "754000",
              tambahanCa: null,
              totalMaterial: null,
              totalMaterialDelivery: null,
              approved: null,
              keterangan: null,
            },
            OFFICE: null,
          },
        })}
        readOnly={false}
      />
    );

    await pengguna.click(screen.getByRole("button", { name: /simpan tabel anggaran/i }));

    expect(updateBudgetMock).toHaveBeenCalledTimes(1);
    // Signature server action: (cashAdvanceId, budgetEntries).
    const panggilan = updateBudgetMock.mock.calls[0] as unknown as [
      string,
      { SITE: { sbmNumber?: string | null; nilai?: number | null } | null; OFFICE: unknown },
    ];
    const entries = panggilan[1];
    expect(entries.SITE?.sbmNumber).toBe("001/SBM/A");
    expect(entries.SITE?.nilai).toBe(754000);
    // Baris OFFICE kosong seluruhnya → dikirim sebagai null, bukan objek
    // dengan semua field null.
    expect(entries.OFFICE).toBeNull();
  });
});
