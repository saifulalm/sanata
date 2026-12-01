/**
 * Test untuk Task 5 — sumber open & sumber yang diblokir.
 *
 * Berkas ini dipisah dari `discovery.test.ts` karena mocking modul
 * `@/services/socialResearch/fetchers` tak boleh memengaruhi test
 * Threads/Instagram yang berada di berkas lain.
 *
 * Kakupannya:
 * 1. `mapResearchStatus` — pemetaan status riset ke status projectMonitor.
 * 2. `blockedOutcomes` — sumber yang ditolak tampil eksplisit.
 * 3. `discoverOpenSources` — jembatan ke fetcher yang sudah terverifikasi.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/socialResearch/fetchers", () => ({
  getFetcher: vi.fn(),
}));

import { getFetcher } from "@/services/socialResearch/fetchers";
import {
  discoverOpenSources,
  mapResearchStatus,
  OPEN_SOURCE_KINDS,
} from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes, BLOCKED_SOURCES } from "@/services/projectMonitor/discovery/blocked";

describe("mapResearchStatus", () => {
  it(" memetakan OK ke OK", () => {
    expect(mapResearchStatus("OK")).toBe("OK");
  });

  it(" memetakan DIBLOKIR_ROBOTS ke TIDAK_DIIZINKAN", () => {
    expect(mapResearchStatus("DIBLOKIR_ROBOTS")).toBe("TIDAK_DIIZINKAN");
  });

  it(" memetakan TIDAK_DITEMUKAN ke TIDAK_TERSEDIA", () => {
    expect(mapResearchStatus("TIDAK_DITEMUKAN")).toBe("TIDAK_TERSEDIA");
  });

  it(" memetakan TIDAK_RELEVAN ke GAGAL_SUNYI", () => {
    expect(mapResearchStatus("TIDAK_RELEVAN")).toBe("GAGAL_SUNYI");
  });

  it(" memetakan GAGAL_SUNYI ke GAGAL_SUNYI", () => {
    expect(mapResearchStatus("GAGAL_SUNYI")).toBe("GAGAL_SUNYI");
  });

  it(" memetakan ERROR ke ERROR", () => {
    expect(mapResearchStatus("ERROR")).toBe("ERROR");
  });
});

describe("blockedOutcomes", () => {
  it(" memuat Facebook dengan alasan robots.txt", () => {
    const outcomes = blockedOutcomes();
    const fb = outcomes.find((row) => row.platform === "FACEBOOK");
    expect(fb).toBeDefined();
    expect(fb?.status).toBe("TIDAK_DIIZINKAN");
    expect(fb?.message).toContain("robots.txt");
  });

  it(" setiap outcome punya message", () => {
    for (const outcome of blockedOutcomes()) {
      expect(outcome.message).toBeTruthy();
      expect(outcome.itemCount).toBe(0);
    }
  });

  it(" sumber yang diblokir tidak berstatus OK", () => {
    for (const source of BLOCKED_SOURCES) {
      expect(source.status).not.toBe("OK");
    }
  });
});

describe("discoverOpenSources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it(" memakai seluruh jenis sumber open yang terdaftar", async () => {
    vi.mocked(getFetcher).mockReturnValue(() =>
      Promise.resolve({ items: [], status: "GAGAL_SUNYI", message: "kosong" })
    );

    await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    expect(vi.mocked(getFetcher).mock.calls.map((call) => call[0])).toEqual(
      OPEN_SOURCE_KINDS
    );
  });

  it(" memetakan status sumber ke outcome dengan pesan", async () => {
    vi.mocked(getFetcher).mockReturnValue(() =>
      Promise.resolve({
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Feed ini tidak mengizinkan pengambilan otomatis lewat robots.txt.",
      })
    );

    const { outcomes } = await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    expect(outcomes).toHaveLength(OPEN_SOURCE_KINDS.length);
    for (const outcome of outcomes) {
      expect(outcome.status).toBe("TIDAK_DIIZINKAN");
      expect(outcome.message).toContain("robots.txt");
    }
  });

  it(" memberi pesan default saat sumber non-OK tanpa message", async () => {
    vi.mocked(getFetcher).mockReturnValue(() =>
      Promise.resolve({ items: [], status: "TIDAK_DITEMUKAN" })
    );

    const { outcomes } = await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    for (const outcome of outcomes) {
      expect(outcome.status).toBe("TIDAK_TERSEDIA");
      expect(outcome.message).toBeTruthy();
    }
  });

  it(" mengubah item sumber menjadi RawDiscoveryItem kanal ARTICLE", async () => {
    vi.mocked(getFetcher).mockReturnValue(() =>
      Promise.resolve({
      items: [
        {
          url: "https://contoh.id/berita/1",
          title: "Bangun rumah 2 lantai budget 300 juta",
          description: "Detail renovasi dapur rumah",
          author: "bangunrumahcom",
          imageUrl: null,
          publishedAt: new Date("2026-12-01T00:00:00.000Z"),
          relevance: 70,
          source: "Bing News",
          sourceKind: "BING_NEWS",
        },
      ],
      status: "OK",
      })
    );

    const { items, outcomes } = await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    // Setiap sumber open menghasilkan 1 item (5 jenis sumber).
    expect(items).toHaveLength(OPEN_SOURCE_KINDS.length);
    expect(items[0].evidenceChannel).toBe("ARTICLE");
    expect(items[0].platform).toBe("BING_NEWS");
    expect(items[0].username).toBe("bangunrumahcom");
    expect(items[0].evidenceText).toContain("budget 300 juta");
    expect(items[0].evidenceUrl).toBe("https://contoh.id/berita/1");
    for (const outcome of outcomes) {
      expect(outcome.status).toBe("OK");
    }
  });

  it(" memakai host URL sebagai identitas bila penulis tak dikenal", async () => {
    vi.mocked(getFetcher).mockReturnValue(() =>
      Promise.resolve({
      items: [
        {
          url: "https://www.bangunrumah.com/feed/artikel/",
          title: "Panduan renovasi",
          description: null,
          author: null,
          imageUrl: null,
          publishedAt: null,
          relevance: 50,
          source: "RSS",
          sourceKind: "RSS_FEED",
        },
      ],
      status: "OK",
      })
    );

    const { items } = await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    expect(items).toHaveLength(OPEN_SOURCE_KINDS.length);
    expect(items[0].username).toBe("bangunrumah.com");
  });

  it(" mencatat error tanpa melempar saat satu sumber melempar", async () => {
    let panggilan = 0;
    vi.mocked(getFetcher).mockImplementation(() => {
      panggilan += 1;
      if (panggilan === 1) {
        return () => Promise.reject(new Error("timeout sumber"));
      }
      return () => Promise.resolve({ items: [], status: "OK" });
    });

    const { outcomes } = await discoverOpenSources({ keyword: "bangun rumah", limit: 3 });

    expect(outcomes[0].status).toBe("ERROR");
    expect(outcomes[0].message).toContain("timeout sumber");
    expect(outcomes.filter((row) => row.status === "OK")).toHaveLength(
      OPEN_SOURCE_KINDS.length - 1
    );
  });
});
