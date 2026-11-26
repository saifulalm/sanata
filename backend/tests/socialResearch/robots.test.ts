import { afterEach, describe, expect, it, vi } from "vitest";
import { isRobotsAllowed, resetRobotsCache } from "@/services/socialResearch/robots";

/**
 * Test robots checker memakai `fetch` global yang dimock — tidak ada
 * request jaringan sungguhan saat test.
 */
describe("isRobotsAllowed", () => {
  afterEach(() => {
    resetRobotsCache();
    vi.restoreAllMocks();
  });

  it("mengizinkan path yang tidak dilarang", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("User-agent: *\nDisallow: /private\n", { status: 200 }))
    );

    await expect(isRobotsAllowed("https://93.184.216.34/berita")).resolves.toBe(true);
  });

  it("menolak path yang dilarang", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("User-agent: *\nDisallow: /private\n", { status: 200 }))
    );

    await expect(isRobotsAllowed("https://93.184.216.34/private/data")).resolves.toBe(false);
  });

  it("mengizinkan semua bila robots.txt tidak tersedia", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 404 }))
    );

    await expect(isRobotsAllowed("https://93.184.216.34/apa-saja")).resolves.toBe(true);
  });

  it("mengembalikan false untuk URL tidak valid", async () => {
    await expect(isRobotsAllowed("bukan-url")).resolves.toBe(false);
  });

  it("menolak path yang melarang bot SanataResearchBot secara khusus", async () => {
    // Grouping robots.txt per-nama hanya berlaku kalau UA yang dicocokkan
    // adalah identitas bot, bukan UA browser (robots-parser memotong UA
    // pada karakter "/" pertama → UA browser jadi token "mozilla").
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("User-agent: SanataResearchBot\nDisallow: /\n", { status: 200 })
      )
    );

    await expect(isRobotsAllowed("https://93.184.216.34/berita")).resolves.toBe(false);
  });

  it("tetap mengizinkan path yang hanya melarang bot lain", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("User-agent: GPTBot\nDisallow: /\n", { status: 200 })
      )
    );

    await expect(isRobotsAllowed("https://93.184.216.34/berita")).resolves.toBe(true);
  });
});
