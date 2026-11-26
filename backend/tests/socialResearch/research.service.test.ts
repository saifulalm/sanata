import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test orkestrasi memakai fetcher yang di-mock — tidak ada request jaringan.
 *
 * Yang diuji: gabungan multi-sumber, dedup, filter relevansi konstruksi,
 * dan status per sumber yang selalu terisi.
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

describe("runResearch", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(listResearchSources).mockResolvedValue([]);
  });

  it("mengembalikan status sumber walau tidak ada item", async () => {
    fetchMock.mockResolvedValue({ items: [], status: "GAGAL_SUNYI", message: "Feed kosong." });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items).toHaveLength(0);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources[0].status).toBe("GAGAL_SUNYI");
  });

  it("menggabungkan item dari beberapa sumber", async () => {
    // Mock berbasis `target`, bukan urutan pemanggilan: orkestrator memanggil
    // fetcher untuk SETIAP keyword turunan, jadi urutan call tak stabil.
    fetchMock.mockImplementation(async (input: { target: string }) => {
      if (input.target === "bing") {
        return {
          items: [
            {
              url: "https://a.test/1",
              title: "Biaya bangun rumah 3 juta",
              description: "Panduan bangun rumah",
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
      return {
        items: [
          {
            url: "https://b.test/2",
            title: "Renovasi dapur rumah",
            description: null,
            author: null,
            imageUrl: null,
            publishedAt: null,
            relevance: 30,
            source: "Sumber B",
          },
        ],
        status: "OK",
      };
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items.length).toBeGreaterThanOrEqual(2);
    expect(result.sources).toHaveLength(2);
    expect(result.sources.every((s) => s.status === "OK")).toBe(true);
  });

  it("membuang item yang tidak relevan dengan konstruksi", async () => {
    fetchMock.mockResolvedValue({
      items: [
        {
          url: "https://a.test/1",
          title: "Resep nasi goreng ayam",
          description: "Resep dapur",
          author: null,
          imageUrl: null,
          publishedAt: null,
          relevance: 40,
          source: "Sumber A",
        },
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.items).toHaveLength(0);
  });

  it("membuang duplikat URL antar sumber", async () => {
    const item = {
      url: "https://a.test/1",
      title: "Biaya bangun rumah",
      description: null,
      author: null,
      imageUrl: null,
      publishedAt: null,
      relevance: 40,
      source: "Sumber A",
    };
    fetchMock.mockResolvedValue({ items: [item], status: "OK" });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    const matching = result.items.filter((i) => i.url === "https://a.test/1");
    expect(matching).toHaveLength(1);
  });

  it("menyimpan kegagalan sumber ke daftar errors", async () => {
    fetchMock.mockResolvedValue({
      items: [],
      status: "ERROR",
      message: "Timeout.",
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].message).toContain("Timeout");
  });

  it("memakai seluruh keyword turunan bila ekspansi aktif", async () => {
    fetchMock.mockResolvedValue({ items: [], status: "GAGAL_SUNYI" });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.keywordsUsed).toContain("biaya bangun rumah");
    expect(result.keywordsUsed.length).toBeGreaterThan(1);
  });

  it("tidak menghitung sumber bawaan dua kali bila identifier sama", async () => {
    // Sumber bawaan Mastodon #bangunrumah + sumber terkonfigurasi dengan
    // identifier sama → hanya boleh jadi SATU target. Kalau tidak, sumber
    // di-fetch dua kali dan baris statusnya dobel di panel admin.
    vi.mocked(listResearchSources).mockResolvedValue([
      {
        id: "src_dobel",
        kind: "MASTODON_TAG" as never,
        name: "Mastodon #bangunrumah",
        identifier: "bangunrumah",
        isEnabled: true,
        lastRunAt: null,
        lastStatus: null,
        lastItemCount: null,
        lastMessage: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    fetchMock.mockResolvedValue({ items: [], status: "OK" });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    const mastodon = result.sources.filter((s) => s.kind === "MASTODON_TAG");
    expect(mastodon).toHaveLength(1);
  });

  it("menormalkan identifier saat mencocokkan sumber", async () => {
    // `#bangunrumah` dan `bangunrumah` adalah sumber yang sama.
    vi.mocked(listResearchSources).mockResolvedValue([
      {
        id: "src_hash",
        kind: "MASTODON_TAG" as never,
        name: "Mastodon #bangunrumah",
        identifier: "#bangunrumah",
        isEnabled: true,
        lastRunAt: null,
        lastStatus: null,
        lastItemCount: null,
        lastMessage: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    fetchMock.mockResolvedValue({ items: [], status: "OK" });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    expect(result.sources.filter((s) => s.kind === "MASTODON_TAG")).toHaveLength(1);
  });
});
