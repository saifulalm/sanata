import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchText } from "@/services/socialResearch/http";
import { fetchRssFeed } from "@/services/socialResearch/fetchers/rssFeed";
import { resetRobotsCache } from "@/services/socialResearch/robots";

/**
 * Test keamanan request keluar modul riset konstruksi.
 *
 * Fokus: URL dari admin (feed RSS) tidak boleh menjemput alamat jaringan
 * internal — baik langsung maupun lewat redirect.
 */
afterEach(() => {
  resetRobotsCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchText", () => {
  it("menolak URL ke alamat loopback sebelum melakukan request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(fetchText("http://127.0.0.1:5000/api/auth")).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("menolak URL ke alamat metadata cloud", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      fetchText("http://169.254.169.254/latest/meta-data/")
    ).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("menolak redirect ke alamat internal", async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    await expect(fetchText("https://93.184.216.34/feed")).rejects.toThrow();
    // Hanya request pertama (ke host publik) yang boleh terjadi.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("mengikuti redirect ke host publik", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://93.184.216.34/feed") {
        return new Response(null, {
          status: 302,
          headers: { Location: "https://93.184.216.35/feed" },
        });
      }
      return new Response("isi feed");
    });
    vi.stubGlobal("fetch", fetchSpy);

    await expect(fetchText("https://93.184.216.34/feed")).resolves.toBe("isi feed");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe("fetchRssFeed", () => {
  it("menolak feed yang mengarah ke alamat internal", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchRssFeed({
      target: "http://169.254.169.254/latest/meta-data/",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("ERROR");
    expect(result.items).toHaveLength(0);
    // Tidak ada request sama sekali ke alamat internal.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("menolak feed yang menunjuk ke loopback", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchRssFeed({
      target: "http://localhost:5000/api/social-topics",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("ERROR");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mengambil feed dari host publik", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nDisallow: /private\n", { status: 200 });
      }
      return new Response(
        '<?xml version="1.0"?><rss version="2.0"><channel><item>' +
          "<title>Biaya Bangun Rumah</title>" +
          "<link>https://contoh.id/berita</link><description>Ringkasan</description>" +
          "</item></channel></rss>",
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchRssFeed({
      target: "https://93.184.216.34/feed",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("OK");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Biaya Bangun Rumah");
  });
});
