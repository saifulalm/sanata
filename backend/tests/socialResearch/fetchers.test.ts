import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBingNewsXml } from "@/services/socialResearch/fetchers/bingNews";
import { parseTelegramHtml } from "@/services/socialResearch/fetchers/telegram";
import { parseYouTubeInitialData } from "@/services/socialResearch/fetchers/youtube";
import { parseMastodonJson } from "@/services/socialResearch/fetchers/mastodon";
import { fetchBingNews } from "@/services/socialResearch/fetchers/bingNews";
import { resetRobotsCache } from "@/services/socialResearch/robots";

/**
 * Test parser memakai fixture inline — tidak ada request jaringan saat test.
 * Fetcher yang melakukan request diuji lewat test integrasi terpisah.
 */

describe("parseBingNewsXml", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Biaya Bangun Rumah Murah 2026</title>
      <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fcontoh.id%2fberita&amp;mkt=en-id</link>
      <description>Ringkasan berita tentang biaya bangun rumah.</description>
      <pubDate>Mon, 23 Nov 2026 09:33:00 GMT</pubDate>
      <News:Source>kompas</News:Source>
    </item>
  </channel></rss>`;

  it("mengambil judul dari item RSS", () => {
    const items = parseBingNewsXml(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Biaya Bangun Rumah Murah 2026");
  });

  it("membuka redirect apiclick menjadi URL asli", () => {
    const items = parseBingNewsXml(xml);
    expect(items[0].url).toBe("https://contoh.id/berita");
  });

  it("memetakan tanggal publikasi", () => {
    const items = parseBingNewsXml(xml);
    expect(items[0].publishedAt).toBeInstanceOf(Date);
  });
});

describe("parseTelegramHtml", () => {
  const html = `<div class="tgme_widget_message_wrap js-widget_message_wrap">
      <div class="tgme_widget_message js-widget_message" data-post="sudutsipil/136">
        <div class="tgme_widget_message_text js-widget_message_text">Tips bangun rumah budget 3 juta</div>
        <time datetime="2026-11-20T08:00:00+00:00">20 Nov 2026</time>
      </div>
    </div>`;

  it("mengambil teks pesan", () => {
    const items = parseTelegramHtml(html, "sudutsipil");
    expect(items).toHaveLength(1);
    expect(items[0].text).toContain("bangun rumah");
  });

  it("membuat URL pesan dari id channel dan id pesan", () => {
    const items = parseTelegramHtml(html, "sudutsipil");
    expect(items[0].url).toBe("https://t.me/sudutsipil/136");
  });
});

describe("parseYouTubeInitialData", () => {
  const data = {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [
          {},
          {
            tabRenderer: {
              content: {
                richGridRenderer: {
                  contents: [
                    {
                      richItemRenderer: {
                        content: {
                          lockupViewModel: {
                            contentId: "abc12345678",
                            metadata: {
                              lockupMetadataViewModel: {
                                title: { content: "RUMAH MINIMAL 30 JUTA" },
                              },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  };

  it("mengambil judul dan id video", () => {
    const items = parseYouTubeInitialData(JSON.stringify(data));
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("RUMAH MINIMAL 30 JUTA");
    expect(items[0].videoId).toBe("abc12345678");
  });

  it("mengembalikan array kosong untuk data tak valid", () => {
    expect(parseYouTubeInitialData("bukan json")).toEqual([]);
  });
});

describe("fetcher dan robots.txt", () => {
  afterEach(() => {
    resetRobotsCache();
    vi.unstubAllGlobals();
  });

  it("menandai sumber DIBLOKIR_ROBOTS tanpa melakukan request", async () => {
    // robots.txt melarang path sumber → fetcher harus berhenti sebelum request.
    const fetchSpy = vi.fn(
      async () =>
        new Response("User-agent: *\nDisallow: /news/search\n", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchBingNews({
      target: "bing",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("DIBLOKIR_ROBOTS");
    expect(result.items).toHaveLength(0);
  });

  it("mengambil berita saat robots.txt mengizinkan", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nDisallow: /private\n", { status: 200 });
      }
      return new Response(
        "<rss><channel><item><title>Biaya Bangun Rumah</title>" +
          "<link>https://contoh.id/berita</link><description>Ringkasan</description>" +
          "</item></channel></rss>",
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const result = await fetchBingNews({
      target: "bing",
      keyword: "bangun rumah",
      limit: 5,
    });

    expect(result.status).toBe("OK");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Biaya Bangun Rumah");
  });
});

describe("parseMastodonJson", () => {
  const payload = [
    {
      url: "https://mastodon.social/@orang/1",
      content: "<p>Butuh jasa konstruksi trustworthy</p>",
      created_at: "2026-11-20T10:00:00.000Z",
      account: { acct: "orang", display_name: "Orang", avatar: "https://cdn.id/a.png" },
    },
  ];

  it("mengambil URL status", () => {
    const items = parseMastodonJson(payload);
    expect(items[0].url).toBe("https://mastodon.social/@orang/1");
  });

  it("membuang HTML dari konten", () => {
    const items = parseMastodonJson(payload);
    expect(items[0].text).not.toContain("<p>");
    expect(items[0].text).toContain("konstruksi");
  });
});
