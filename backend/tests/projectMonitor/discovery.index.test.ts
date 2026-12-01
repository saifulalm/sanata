/**
 * Test orkestrator discovery (Task 7).
 *
 * Berkas terpisah dari `discovery.test.ts` karena meng-mock modul
 * `@/services/projectMonitor/discovery/threads` & `instagram` — mocking
 * di berkas yang sama dengan test parser akan mencemari parser test.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/projectMonitor/discovery/threads", () => ({
  discoverThreads: vi.fn(),
}));

vi.mock("@/services/projectMonitor/discovery/instagram", () => ({
  discoverInstagram: vi.fn(),
}));

vi.mock("@/services/projectMonitor/discovery/openSources", () => ({
  discoverOpenSources: vi.fn(),
}));

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { discoverInstagram } from "@/services/projectMonitor/discovery/instagram";
import { discoverOpenSources } from "@/services/projectMonitor/discovery/openSources";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";

describe("collectSourceOutcomes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(discoverThreads).mockResolvedValue({ items: [] });
    vi.mocked(discoverInstagram).mockResolvedValue({ items: [], bios: [] });
    vi.mocked(discoverOpenSources).mockResolvedValue({ items: [], outcomes: [] });
  });

  it(" setiap outcome punya message saat status bukan OK", async () => {
    const { outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    for (const outcome of outcomes) {
      if (outcome.status !== "OK") {
        expect(outcome.message).toBeTruthy();
      }
    }
  });

  it(" memuat sumber yang diblokir dengan status eksplisit", async () => {
    const { outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: [],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    const fb = outcomes.find((row) => row.platform === "FACEBOOK");
    expect(fb?.status).toBe("TIDAK_DIIZINKAN");
  });

  it(" menandai Threads OK bila ada item, GAGAL_SUNYI bila kosong", async () => {
    const { outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    const threads = outcomes.find((row) => row.platform === "THREADS");
    expect(threads?.status).toBe("GAGAL_SUNYI");
    expect(threads?.message).toBeTruthy();
  });

  it(" menghitung hanya signal yang relevan pada itemCount", async () => {
    vi.mocked(discoverThreads).mockResolvedValue({
      items: [
        {
          platform: "THREADS",
          username: "orang1",
          displayName: null,
          profileUrl: null,
          evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: null,
          publishedAt: null,
        },
        {
          platform: "THREADS",
          username: "orang2",
          displayName: null,
          profileUrl: null,
          evidenceText: "10 tips bangun rumah murah untuk pemula",
          evidenceChannel: "POST",
          evidenceUrl: null,
          publishedAt: null,
        },
      ],
    });

    const { items, outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    // Semua item mentah diteruskan ke consumer persistensi — gate
    // `isProjectSignal` ada di Task 6, bukan di sumber.
    expect(items).toHaveLength(2);

    const threads = outcomes.find((row) => row.platform === "THREADS");
    expect(threads?.status).toBe("OK");
    expect(threads?.itemCount).toBe(1);
  });

  it(" menandai Instagram TIDAK_TERSEDIA bila tak ada handle", async () => {
    const { outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: [],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    const ig = outcomes.find((row) => row.platform === "INSTAGRAM");
    expect(ig?.status).toBe("TIDAK_TERSEDIA");
    expect(ig?.message).toContain("Instagram");
  });

  it(" melemparkan error sumber menjadi outcome ERROR tanpa melempar", async () => {
    vi.mocked(discoverThreads).mockRejectedValue(new Error("jaringan mati"));

    const { outcomes } = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });

    const threads = outcomes.find((row) => row.platform === "THREADS");
    expect(threads?.status).toBe("ERROR");
    expect(threads?.message).toContain("jaringan mati");
  });

  it(" menyertakan outcome sumber open hanya bila diminta", async () => {
    const tanpaOpen = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: [],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: false,
    });
    expect(tanpaOpen.outcomes.some((row) => row.platform === "BING_NEWS")).toBe(false);
    expect(vi.mocked(discoverOpenSources)).not.toHaveBeenCalled();

    const denganOpen = await collectSourceOutcomes({
      keyword: "bangun rumah",
      tags: [],
      instagramHandles: [],
      limit: 3,
      maxComments: 0,
      includeOpenSources: true,
    });
    expect(vi.mocked(discoverOpenSources)).toHaveBeenCalledTimes(1);
    expect(denganOpen.outcomes.some((row) => row.platform === "BING_NEWS")).toBe(false);
  });
});
