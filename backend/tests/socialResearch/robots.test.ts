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

    await expect(isRobotsAllowed("https://contoh.id/berita")).resolves.toBe(true);
  });

  it("menolak path yang dilarang", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("User-agent: *\nDisallow: /private\n", { status: 200 }))
    );

    await expect(isRobotsAllowed("https://contoh.id/private/data")).resolves.toBe(false);
  });

  it("mengizinkan semua bila robots.txt tidak tersedia", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 404 }))
    );

    await expect(isRobotsAllowed("https://contoh.id/apa-saja")).resolves.toBe(true);
  });

  it("mengembalikan false untuk URL tidak valid", async () => {
    await expect(isRobotsAllowed("bukan-url")).resolves.toBe(false);
  });
});
