/**
 * REGRESI SESI BROWSER BERSAMA.
 *
 * Sesi ini-launch browser SEKALI dan memakai tab untuk tiap post —
 * bukan satu browser per post. Test ini memverifikasi bentuk modul lewat
 * test seam, tanpa jaringan.
 */

import { describe, expect, it, vi } from "vitest";

// Jeda render halaman dimatikan supaya test tak menunggu detik-detik
// sia-sia per pemuatan (nilai dibaca modul dari environment setiap pemanggilan).
process.env.PROJECT_MONITOR_META_SETTLE_MS = "0";

const launchMock = vi.fn();
const closeMock = vi.fn();
const newPageMock = vi.fn();
const gateMock = vi.fn();

vi.mock("@/services/projectMonitor/discovery/hostThrottle", () => ({
  awaitHostGate: (url: string) => gateMock(url),
  resetHostGate: vi.fn(),
}));

vi.mock("puppeteer", () => ({
  launch: (opts: unknown) => launchMock(opts),
}));

import { createMetaSession } from "@/services/projectMonitor/discovery/metaSession";

/** Fake page yang mengembalikan evaluate sesuai perintah. */
function buatPageMock(hasilEvaluate: unknown) {
  return {
    setUserAgent: vi.fn().mockResolvedValue(undefined),
    setViewport: vi.fn().mockResolvedValue(undefined),
    goto: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(hasilEvaluate),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

describe("createMetaSession", () => {
  it("launch browser hanya sekali untuk banyak post", async () => {
    const page = buatPageMock({
      title: "Uji",
      ogTitle: "Budi (@budi) on Threads",
      ogDescription: "Butuh renovasi dapur",
      description: null,
      ogImage: null,
      publishedAt: "2026-12-01T00:00:00.000Z",
      text: "Butuh renovasi dapur\nKomentar orang",
    });
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.readPost("https://www.threads.net/@budi/post/2");
    await sesi.close();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(newPageMock).toHaveBeenCalledTimes(2);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it("menutup tab tiap post, bukan hanya browser", async () => {
    const page = buatPageMock({});
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(page.close).toHaveBeenCalled();
  });

  it("menjalankan gerbang jeda host sebelum memuat halaman", async () => {
    const page = buatPageMock({});
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(gateMock).toHaveBeenCalledWith("https://www.threads.net/@budi/post/1");
  });

  it("mengembalikan null bila halaman gagal dimuat", async () => {
    const page = buatPageMock({});
    page.goto = vi.fn().mockRejectedValue(new Error("net::ERR_TIMED_OUT"));
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    const hasil = await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(hasil).toBeNull();
  });

  it("menutup browser walau pemuatan gagal", async () => {
    const page = buatPageMock({});
    page.goto = vi.fn().mockRejectedValue(new Error("gagal"));
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(closeMock).toHaveBeenCalled();
  });
});
