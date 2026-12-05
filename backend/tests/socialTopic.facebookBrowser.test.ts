/**
 * Test untuk scraper Facebook berbasis Chromium.
 *
 * Menangkap dua hal yang ditemukan lewat probe lapangan (2026-12-01):
 *
 *  1. Halaman hashtag Facebook adalah SATU-SATUNYA jalur publik yang
 *     mengembalikan post individual. `/search/posts/` membalas 404 dan
 *     endpoint GraphQL membalas 400 tanpa sesi.
 *
 *  2. Cookie hasil login WAJIB dipasang di SEMUA domain Meta. Kalau
 *     cookie hanya dipasang di `.facebook.com`, request ke Instagram
 *     tak membawa sesi — persis bug lama di `parseCookieHeader`.
 *
 * Modul ini diuji dengan browser tiruan (fake) supaya tak butuh
 * Chromium sungguhan di dalam test.
 */

import { describe, expect, it, vi } from "vitest";

import {
  pasangCookieMeta,
  scrapeFacebookHashtag,
  type FakeBrowser,
  type FacebookPageHandle,
} from "@/services/socialTopic/facebookBrowser.service";

/** Membuat browser tiruan yang mengembalikan blok post tertentu. */
function buatBrowser(blok: Array<{ href: string; text: string }>): FakeBrowser {
  const page: FacebookPageHandle = {
    setUserAgent: vi.fn(async () => undefined),
    setViewport: vi.fn(async () => undefined),
    goto: vi.fn(async () => ({ status: () => 200 }) as never),
    evaluate: vi.fn(async () => blok) as never,
    setCookie: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };

  return {
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => undefined),
  } as unknown as FakeBrowser;
}

/** Blok post yang valid. */
const BLOK_VALID = [
  {
    href: "https://www.facebook.com/groups/12345/?multi_permalinks=67890",
    text: "Biaya bangun rumah jogja 2026 sekitar 3,5 juta per meter persegi.",
  },
];

/** Opsi cepat — jeda render & scroll dibuat nol supaya test cepat. */
const OPSI_CEPAT = { renderWaitMs: 0, scrollWaitMs: 0, scrollRounds: 1 };

describe("scraper Facebook — pemasangan cookie", () => {
  it("memasang cookie di semua domain Meta", async () => {
    const browser = buatBrowser([]);

    await pasangCookieMeta(browser, "c_user=abc; fb_dtsg=DTG");

    const page = await browser.newPage();
    // `setCookie` dipanggil dengan spread — jadi `mock.calls[0]` adalah
    // daftar semua cookie yang diinstal, masing-masing sebagai argumen
    // terpisah.
    const args = (page.setCookie as ReturnType<typeof vi.fn>).mock
      .calls[0] as Array<{ name: string; domain: string }> | undefined;

    expect(args).toBeDefined();
    const domains = new Set(args!.map((c) => c.domain));
    expect(domains.has(".facebook.com")).toBe(true);
    expect(domains.has(".instagram.com")).toBe(true);
    expect(domains.has(".threads.net")).toBe(true);
  });

  it("tidak memasang cookie kalau sesi tak ada", async () => {
    const browser = buatBrowser([]);

    await pasangCookieMeta(browser, null);

    const page = await browser.newPage();
    expect(page.setCookie).not.toHaveBeenCalled();
  });
});

describe("scraper Facebook — pengambilan post", () => {
  it("mengambil post dari halaman hashtag", async () => {
    const browser = buatBrowser(BLOK_VALID);

    const hasil = await scrapeFacebookHashtag({
      browser,
      keyword: "biaya bangun rumah",
      limit: 10,
      ...OPSI_CEPAT,
    });

    expect(hasil).toHaveLength(1);
    expect(hasil[0].title).toContain("Biaya bangun rumah");
    expect(hasil[0].url).toContain("multi_permalinks=67890");
  });

  it("membuang blok chrome yang bukan konten post", async () => {
    const browser = buatBrowser([
      { href: "https://www.facebook.com/groups/1/", text: "Lihat selengkapnya" },
      ...BLOK_VALID,
    ]);

    const hasil = await scrapeFacebookHashtag({
      browser,
      keyword: "biaya",
      limit: 10,
      ...OPSI_CEPAT,
    });

    expect(hasil).toHaveLength(1);
  });

  it("menghormati batas jumlah hasil", async () => {
    const banyak = Array.from({ length: 5 }, (_, i) => ({
      href: `https://www.facebook.com/groups/1/?multi_permalinks=${i}`,
      text: `Post Constructs number ${i} tentang biaya bangun rumah yang cukup detail.`,
    }));
    const browser = buatBrowser(banyak);

    const hasil = await scrapeFacebookHashtag({
      browser,
      keyword: "biaya",
      limit: 2,
      ...OPSI_CEPAT,
    });

    expect(hasil).toHaveLength(2);
  });

  it("mengembalikan array kosong saat halaman gagal dimuat", async () => {
    const page: FacebookPageHandle = {
      setUserAgent: vi.fn(async () => undefined),
      setViewport: vi.fn(async () => undefined),
      goto: vi.fn(async () => ({ status: () => 404 }) as never),
      evaluate: vi.fn(async () => []) as never,
      setCookie: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
    };
    const browser = {
      newPage: vi.fn(async () => page),
      close: vi.fn(async () => undefined),
    } as unknown as FakeBrowser;

    const hasil = await scrapeFacebookHashtag({
      browser,
      keyword: "biaya",
      limit: 10,
      ...OPSI_CEPAT,
    });

    expect(hasil).toEqual([]);
  });

  it("tidak melempar error saat halaman butuh login", async () => {
    // Halaman login Facebook membalas 200 tapi isinya form login.
    // Modul harus mengembalikan array kosong, bukan melempar error —
    // orkestrator yang memutuskan statusnya.
    const browser = buatBrowser([]);

    await expect(
      scrapeFacebookHashtag({ browser, keyword: "biaya", limit: 10, ...OPSI_CEPAT })
    ).resolves.toEqual([]);
  });
});
