import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test quota per sumber pada orkestrasi riset.
 *
 * Bug yang dipin test ini: `limit` global dipakai bersama skor relevansi
 * yang SAMA untuk semua sumber. Bing News selalu mendapat skor 100 (judul
 * berita memuat frasa keyword persis), sedangkan Mastodon biasa 45-65.
 * Akibatnya seluruh kuota habis oleh Bing News — item Mastodon yang
 * justru bisa dipromosikan jadi prospek tak pernah sampai ke UI.
 */

const fetchMock = vi.fn();

vi.mock("@/services/socialResearch/fetchers", () => ({
  getFetcher: () => fetchMock,
}));

vi.mock("@/services/socialResearch/source.service", () => ({
  listResearchSources: vi.fn(async () => []),
}));

import { runResearch } from "@/services/socialResearch/research.service";

/**
 * Item berita Bing — judulnya memuat frasa keyword utuh, persis seperti
 * judul berita yang sebenarnya (skor mentok 100).
 */
const itemBerita = (i: number) => ({
  url: `https://berita.example/${i}`,
  title: "Biaya bangun rumah 2 lantai 2026, anggaran bangun rumah dan biaya renovasi rumah",
  description: "Panduan lengkap biaya bangun rumah 2 lantai 2026",
  author: "Antara",
  imageUrl: null,
  publishedAt: new Date("2026-11-20T00:00:00.000Z"),
  relevance: 100,
  source: "Bing News",
  sourceKind: "BING_NEWS" as const,
});

/** Item Mastodon — gaya caption, frasa keyword tak utuh. */
const itemMastodon = (i: number) => ({
  url: `https://mastodon.social/@orang/${i}`,
  title: "Butuh jasa bangun rumah di Bali, mampir ke kami",
  description: "Butuh jasa bangun rumah mampir ke Bali",
  author: `orang${i}`,
  imageUrl: null,
  publishedAt: new Date("2026-11-21T00:00:00.000Z"),
  relevance: 50,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG" as const,
});

describe("runResearch — kuota per sumber", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  /** Bing 40 item (skor 100), Mastodon 5 item (skor rendah). */
  function mockDuaSumber(): void {
    fetchMock.mockImplementation(async (input: { target: string }) => {
      if (input.target === "bing") {
        return {
          items: Array.from({ length: 40 }, (_, i) => itemBerita(i)),
          status: "OK",
        };
      }
      return {
        items: Array.from({ length: 5 }, (_, i) => itemMastodon(i)),
        status: "OK",
      };
    });
  }

  it("menjaga kuota per sumber agar sumber berrelevansi rendah tak terasing", async () => {
    mockDuaSumber();

    const result = await runResearch({
      keyword: "bangun rumah",
      expand: true,
      limit: 10,
    });

    const mastodon = result.items.filter((i) => i.sourceKind === "MASTODON_TAG");
    // Tanpa kuota per sumber, 10 item pertama semuanya=Bing News dan
    // Mastodon nol — item yang bisa dipromosikan hilang total.
    expect(mastodon.length).toBeGreaterThan(0);
  });

  it("total item tetap dibatasi oleh limit global", async () => {
    mockDuaSumber();

    const result = await runResearch({
      keyword: "bangun rumah",
      expand: true,
      limit: 10,
    });

    expect(result.items.length).toBeLessThanOrEqual(10);
  });

  it("sumber tunggal tetap boleh memakai seluruh kuota", async () => {
    // Bila hanya ada satu sumber yang punya item, tak ada alasan membatasi
    // hasilnya — kuota per sumber cuma berlaku saat ada sumber lain.
    fetchMock.mockImplementation(async (input: { target: string }) => {
      if (input.target === "bing") {
        return {
          items: Array.from({ length: 40 }, (_, i) => itemBerita(i)),
          status: "OK",
        };
      }
      return { items: [], status: "GAGAL_SUNYI", message: "Feed kosong." };
    });

    const result = await runResearch({
      keyword: "bangun rumah",
      expand: true,
      limit: 10,
    });

    expect(result.items.length).toBe(10);
  });
});
