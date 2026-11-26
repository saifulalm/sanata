import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PromoteLeadsPanel } from "@/app/admin/(dashboard)/social-topics/konstruksi/components/PromoteLeadsPanel";
import type { PromoteLeadsResult } from "@/lib/socialResearchResources";

/**
 * Test tampilan hasil promotion riset → prospek.
 *
 * Fokus: angka hasil promotion harus terlihat, dan item yang dilewati
 * harus dilaporkan per alasan — item yang tak dipromosikan tak boleh
 * hilang diam-diam, karena admin perlu tahu kenapa.
 */
const HASIL: PromoteLeadsResult = {
  promoted: 3,
  contactsLinked: 3,
  contactsCreated: 2,
  skipped: { NOT_PROMOTABLE: 5, NO_AUTHOR: 1 },
  skippedDetail: [
    {
      url: "https://contoh.id/a",
      reason: "NOT_PROMOTABLE",
      sourceKind: "BING_NEWS",
    },
  ],
};

describe("PromoteLeadsPanel", () => {
  it("menampilkan jumlah prospek yang dipromosikan", () => {
    render(<PromoteLeadsPanel result={HASIL} />);

    expect(screen.getByText("Prospek Dipromosikan")).toBeTruthy();
    // Angka "3" muncul di dua kartu (dipromosikan & kontak tersentuh),
    // jadi kuerinya harus spesifik per kartu.
    expect(
      screen.getByText("Prospek Dipromosikan").parentElement?.textContent
    ).toContain("3");
  });

  it("menampilkan jumlah kontak marketing yang dibuat baru", () => {
    render(<PromoteLeadsPanel result={HASIL} />);

    expect(screen.getByText("Kontak Baru")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("menampilkan laporan item yang dilewati per alasan", () => {
    render(<PromoteLeadsPanel result={HASIL} />);

    expect(screen.getByText(/Sumber bukan identitas orang/)).toBeTruthy();
    expect(screen.getByText(/Penulis tidak disebutkan/)).toBeTruthy();
  });

  it("menyembunyikan alasan yang tak terjadi", () => {
    render(
      <PromoteLeadsPanel
        result={{
          ...HASIL,
          skipped: { NOT_PROMOTABLE: 0, NO_AUTHOR: 0 },
        }}
      />
    );

    expect(screen.queryByText(/Sumber bukan identitas orang/)).toBeNull();
    expect(screen.queryByText(/Penulis tidak disebutkan/)).toBeNull();
  });

  it("menyatakan bahwa kontak hasil riset belum bisa masuk kampanye", () => {
    // Ini batasan penting — tanpa keterangan ini admin bisa langsung
    // mengira kontak hasil riset sudah boleh dikampanyekan.
    render(<PromoteLeadsPanel result={HASIL} />);

    expect(screen.getByText(/belum bisa masuk kampanye/i)).toBeTruthy();
  });

  it("tahan terhadap hasil kosong", () => {
    render(
      <PromoteLeadsPanel
        result={{
          promoted: 0,
          contactsLinked: 0,
          contactsCreated: 0,
          skipped: { NOT_PROMOTABLE: 0, NO_AUTHOR: 0 },
          skippedDetail: [],
        }}
      />
    );

    // Semua kartu bernilai nol — tiga kemunculan angka "0".
    expect(screen.getAllByText("0")).toHaveLength(3);
  });
});
