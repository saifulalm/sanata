import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResearchResults } from "@/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchResults";

/**
 * Test tampilan hasil riset konstruksi.
 *
 * Fokus: status per sumber harus terlihat, dan item tak relevan/0 hasil
 * harus memberi pesan yang jelas — bukan layar kosong.
 */
const hasil = {
  items: [
    {
      url: "https://contoh.id/berita",
      title: "Biaya Bangun Rumah Murah 2026",
      description: "Panduan menghitung RAB bangunan",
      author: "kompas",
      imageUrl: null,
      publishedAt: "2026-11-23T09:33:00.000Z",
      relevance: 92,
      source: "Bing News",
      sourceKind: "BING_NEWS" as const,
    },
  ],
  sources: [
    {
      label: "Bing News",
      kind: "BING_NEWS" as const,
      status: "OK" as const,
      itemCount: 12,
    },
    {
      label: "Mastodon #bangunrumah",
      kind: "MASTODON_TAG" as const,
      status: "GAGAL_SUNYI" as const,
      itemCount: 0,
      message: "Feed tidak berisi item.",
    },
  ],
  keywordsUsed: ["bangun rumah", "biaya bangun rumah"],
  errors: [{ source: "Mastodon #bangunrumah", message: "Feed tidak berisi item." }],
};

describe("ResearchResults", () => {
  it("menampilkan status setiap sumber", () => {
    render(<ResearchResults result={hasil} />);

    expect(screen.getByText(/Bing News: Aman \(12\)/)).toBeTruthy();
    expect(screen.getByText(/Mastodon #bangunrumah: Kosong \(0\)/)).toBeTruthy();
  });

  it("menampilkan judul item hasil riset", () => {
    render(<ResearchResults result={hasil} />);

    expect(screen.getByText("Biaya Bangun Rumah Murah 2026")).toBeTruthy();
  });

  it("menampilkan pesan error sumber sebagai peringatan", () => {
    render(<ResearchResults result={hasil} />);

    expect(screen.getByText(/Feed tidak berisi item/)).toBeTruthy();
  });

  it("menampilkan daftar keyword turunan", () => {
    render(<ResearchResults result={hasil} />);

    expect(screen.getByText(/biaya bangun rumah/)).toBeTruthy();
  });

  it("menampilkan empty state saat belum ada hasil", () => {
    render(<ResearchResults result={null} />);

    expect(screen.getByText("Belum ada hasil riset")).toBeTruthy();
  });

  it("menampilkan empty state saat hasil kosong", () => {
    render(
      <ResearchResults
        result={{ ...hasil, items: [], keywordsUsed: ["bangun rumah"], errors: [] }}
      />
    );

    expect(screen.getByText("Tidak ada topik relevan")).toBeTruthy();
  });
});
