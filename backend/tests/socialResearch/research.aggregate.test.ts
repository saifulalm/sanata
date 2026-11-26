import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test agregasi status sumber & filter relevansi di orkestrasi.
 *
 * Dua kelas bug yang dituju:
 *
 * 1. Status sumber diambil dari SATU variasi keyword — sehingga sumber yang
 *    sukses di keyword lain ikut berlabel "Kosong" atau "Gagal".
 * 2. Filter relevansi menerima frasa keyword mentah tanpa istilah
 *    konstruksi — sehingga "Resep dapur" lolos untuk keyword "dapur".
 */
const fetchMock = vi.fn();

vi.mock("@/services/socialResearch/fetchers", () => ({
  getFetcher: () => fetchMock,
}));

vi.mock("@/services/socialResearch/source.service", () => ({
  listResearchSources: vi.fn(async () => []),
}));

import { runResearch } from "@/services/socialResearch/research.service";

/** Satu item basil yang relevan dengan konstruksi. */
function item(overrides: Partial<{ url: string; title: string; description: string | null }> = {}) {
  return {
    url: overrides.url ?? "https://a.test/1",
    title: overrides.title ?? "Biaya bangun rumah 3 juta",
    description: overrides.description ?? "Panduan bangun rumah",
    author: null,
    imageUrl: null,
    publishedAt: null,
    relevance: 40,
    source: "Sumber A",
  };
}

describe("status sumber agregat", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("tetap OK bila satu variasi keyword kosong dan variasi lain berisi item", async () => {
    let call = 0;
    fetchMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return { items: [item()], status: "OK" };
      }
      return { items: [], status: "GAGAL_SUNYI", message: "Feed kosong." };
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    const bing = result.sources.find((s) => s.label === "Bing News");
    expect(bing?.status).toBe("OK");
    expect(bing?.itemCount).toBe(1);
  });

  it("tetap OK bila satu variasi keyword error dan variasi lain berisi item", async () => {
    let call = 0;
    fetchMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return { items: [item()], status: "OK" };
      }
      throw new Error("Timeout jaringan");
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    const bing = result.sources.find((s) => s.label === "Bing News");
    expect(bing?.status).toBe("OK");
    expect(bing?.itemCount).toBe(1);
  });

  it("berstatus GAGAL_SUNYI bila semua variasi kosong", async () => {
    fetchMock.mockResolvedValue({
      items: [],
      status: "GAGAL_SUNYI",
      message: "Feed kosong.",
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.sources.every((s) => s.status === "GAGAL_SUNYI")).toBe(true);
  });

  it("berstatus ERROR bila semua variasi gagal", async () => {
    fetchMock.mockRejectedValue(new Error("Timeout jaringan"));

    const result = await runResearch({ keyword: "bangun rumah" });

    expect(result.sources.every((s) => s.status === "ERROR")).toBe(true);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("tidak menurunkan status ke DIBLOKIR_ROBOTS bila variasi lain sukses", async () => {
    let call = 0;
    fetchMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return {
          items: [],
          status: "DIBLOKIR_ROBOTS",
          message: "Dilarang robots.txt.",
        };
      }
      return { items: [item()], status: "OK" };
    });

    const result = await runResearch({ keyword: "bangun rumah" });

    const bing = result.sources.find((s) => s.label === "Bing News");
    expect(bing?.status).toBe("OK");
  });
});

describe("filter relevansi", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("membuang item yang cuma memuat kata kunci tanpa istilah konstruksi", async () => {
    fetchMock.mockResolvedValue({
      items: [
        item({
          url: "https://a.test/resep",
          title: "Resep Spam buat Keto",
          description: "Resep dapur untuk keto",
        }),
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "dapur", expand: false });

    expect(result.items).toHaveLength(0);
  });

  it("membuang berita desain yang bukan konstruksi", async () => {
    fetchMock.mockResolvedValue({
      items: [
        item({
          url: "https://a.test/logo",
          title: "Desain ulang logo perusahaan",
          description: "Contoh identitas visual brand",
        }),
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "desain", expand: false });

    expect(result.items).toHaveLength(0);
  });

  it("mempertahankan item yang jelas konstruksi", async () => {
    fetchMock.mockResolvedValue({
      items: [item({ url: "https://a.test/1", title: "Renovasi dapur rumah 2 lantai" })],
      status: "OK",
    });

    const result = await runResearch({ keyword: "renovasi dapur", expand: false });

    expect(result.items).toHaveLength(1);
  });

  it("berstatus TIDAK_RELEVAN bila sumber hidup tapi semua item dibuang filter", async () => {
    // Sumber merespons normal dengan isi feed yang ada, tapi tak satu pun
    // item-nya relevan dengan konstruksi. Statusnya TIDAK boleh
    // `GAGAL_SUNYI` — itu membuat admin mengira sumbernya mati.
    fetchMock.mockResolvedValue({
      items: [
        item({
          url: "https://a.test/artikel",
          title: "Ulasan kopi arabika manual brew",
          description: "Ulasan kopi bubuk",
        }),
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    expect(result.items).toHaveLength(0);
    expect(result.sources.every((s) => s.status === "TIDAK_RELEVAN")).toBe(true);
  });

  it("tidak menandai TIDAK_RELEVAN bila sumber memang kosong", async () => {
    fetchMock.mockResolvedValue({
      items: [],
      status: "GAGAL_SUNYI",
      message: "Feed kosong.",
    });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    expect(result.sources.every((s) => s.status === "GAGAL_SUNYI")).toBe(true);
  });

  it("tidak memasukkan TIDAK_RELEVAN ke daftar errors", async () => {
    // Sumber hidup → tak ada alarm di panel, walau hasilnya nol.
    fetchMock.mockResolvedValue({
      items: [
        item({
          url: "https://a.test/artikel",
          title: "Ulasan kopi arabika manual brew",
          description: "Ulasan kopi bubuk",
        }),
      ],
      status: "OK",
    });

    const result = await runResearch({ keyword: "bangun rumah", expand: false });

    expect(result.errors).toHaveLength(0);
  });
});
