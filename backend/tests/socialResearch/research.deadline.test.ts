import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test batas waktu pencarian & penanganan id sumber tak dikenal.
 *
 * DewaKu yang dijaga:
 * 1. Pencarian tak boleh berjalan tanpa batas — sumber lambat harus
 *    berstatus ERROR tanpa menggagalkan sumber lain.
 * 2. Id sumber yang tak dikenal tak boleh diabaikan diam-diam.
 */
const fetchMock = vi.fn();

vi.mock("@/services/socialResearch/fetchers", () => ({
  getFetcher: () => fetchMock,
}));

vi.mock("@/services/socialResearch/source.service", () => ({
  listResearchSources: vi.fn(async () => []),
}));

import { runResearch } from "@/services/socialResearch/research.service";
import { listResearchSources } from "@/services/socialResearch/source.service";

describe("batas waktu pencarian", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(listResearchSources).mockResolvedValue([]);
  });

  it("memberi status ERROR bila sumber melewati batas waktu", async () => {
    // Fetcher yang butuh waktu lama: disimulasikan dengan penundaan.
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ items: [], status: "OK" }), 50)
        )
    );

    const result = await runResearch({
      keyword: "bangun rumah",
      expand: false,
      // Batas waktu sengaja dikecilkan supaya test cepat.
      deadlineMs: 10,
    });

    const bing = result.sources.find((s) => s.label === "Bing News");
    expect(bing?.status).toBe("ERROR");
    expect(bing?.message).toContain("batas waktu");
  });

  it("tetap mengembalikan sumber lain yang selesai tepat waktu", async () => {
    // Mock berbasis `target`, bukan urutan call: dua sumber dipanggil
    // paralel, jadi urutan pemanggilan tak stabil.
    fetchMock.mockImplementation(async (input: { target: string }) => {
      if (input.target === "bing") {
        return {
          items: [
            {
              url: "https://a.test/1",
              title: "Biaya bangun rumah",
              description: "Panduan",
              author: null,
              imageUrl: null,
              publishedAt: null,
              relevance: 40,
              source: "Sumber A",
            },
          ],
          status: "OK",
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
      return { items: [], status: "OK" };
    });

    const result = await runResearch({
      keyword: "bangun rumah",
      expand: false,
      deadlineMs: 30,
    });

    const bing = result.sources.find((s) => s.label === "Bing News");
    const mastodon = result.sources.find((s) => s.label.includes("Mastodon"));
    expect(bing?.status).toBe("OK");
    expect(mastodon?.status).toBe("ERROR");
    expect(result.items.length).toBeGreaterThan(0);
  });
});

describe("id sumber tak dikenal", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(listResearchSources).mockResolvedValue([]);
  });

  it("melaporkan id sumber yang tak dikenal sebagai TIDAK_DITEMUKAN", async () => {
    fetchMock.mockResolvedValue({ items: [], status: "GAGAL_SUNYI" });

    const result = await runResearch({
      keyword: "bangun rumah",
      sourceIds: ["sumber-hilang-1"],
      expand: false,
    });

    const outcome = result.sources.find((s) =>
      s.label.includes("sumber-hilang-1")
    );
    expect(outcome).toBeDefined();
    expect(outcome?.status).toBe("TIDAK_DITEMUKAN");
  });
});
