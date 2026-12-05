/**
 * Test untuk pemetaan sumber → fungsi pengambil data.
 *
 * Modul ini adalah jembatan antara orkestrator (yang tak tahu detail
 * scraping) dan scraper asli (yang tahu Chromium, RSS, dan cookie sesi).
 *
 * Yang diuji di sini murni pemetaan — tanpa jaringan, tanpa Chromium.
 */

import { describe, expect, it, vi } from "vitest";

import { buildTopicFetchers } from "@/services/socialTopic/sources.service";

/** Topic dummy. */
function topic(judul: string) {
  return {
    platform: "INSTAGRAM" as never,
    title: judul,
    url: `https://example.com/${judul}`,
    description: null,
    imageUrl: null,
    author: null,
    publishedAt: null,
    relevance: 50,
  };
}

describe("pemetaan sumber — penyusun fetcher", () => {
  it("menyusun fetcher untuk tiap sumber yang didukung", () => {
    const deps = {
      fetchInstagram: vi.fn(async () => []),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya bangun", 10);

    expect(Object.keys(fetchers).sort()).toEqual([
      "GOOGLE_NEWS",
      "INSTAGRAM",
      "THREADS",
    ]);
  });

  it("meneruskan kata kunci dan batas jumlah ke scraper", async () => {
    const deps = {
      fetchInstagram: vi.fn(async () => [topic("a")]),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya bangun rumah", 7);
    await fetchers.INSTAGRAM!();

    expect(deps.fetchInstagram).toHaveBeenCalledWith("biaya bangun rumah", 7);
  });

  it("membungkus kegagalan scraper sebagai error biasa, bukan exception/null", async () => {
    // Fetcher yang melempar error apa pun harus tetap bisa dipanggil
    // oleh orkestrator — orkestrator yang memutuskan statusnya.
    const deps = {
      fetchInstagram: vi.fn(async () => {
        throw new Error("boom");
      }),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya", 5);

    await expect(fetchers.INSTAGRAM!()).rejects.toThrow("boom");
  });

  it("tidak menyertakan sumber yang tak punya implementasi", () => {
    const deps = {
      fetchInstagram: vi.fn(async () => []),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya", 5);

    // Facebook tak termasuk di sini — sumbernya butuh halaman/URL, bukan
    // kata kunci. Orkestrator akan melaporkannya sebagai tak tersedia.
    expect(fetchers.FACEBOOK).toBeUndefined();
  });
});

describe("pemetaan sumber — Facebook berbasis Chromium", () => {
  it("menyertakan sumber FACEBOOK bila scraper-nya disediakan", () => {
    // Facebook sekarang bisa dicari lewat kata kunci lewat halaman hashtag
    // publik (satu-satunya jalur yang mengembalikan post individual).
    const deps = {
      fetchInstagram: vi.fn(async () => []),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
      fetchFacebook: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya", 5);

    expect(fetchers.FACEBOOK).toBeDefined();
  });

  it("tetap menyertakan sumber lain saat Facebook dipakai", () => {
    const deps = {
      fetchInstagram: vi.fn(async () => []),
      fetchThreads: vi.fn(async () => []),
      fetchGoogleNews: vi.fn(async () => []),
      fetchFacebook: vi.fn(async () => []),
    };

    const fetchers = buildTopicFetchers(deps, "biaya", 5);

    expect(Object.keys(fetchers).sort()).toEqual([
      "FACEBOOK",
      "GOOGLE_NEWS",
      "INSTAGRAM",
      "THREADS",
    ]);
  });
});
