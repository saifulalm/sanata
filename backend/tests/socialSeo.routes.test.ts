import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Test endpoint Social SEO.
 *
 * Dua lapis pemeriksaan:
 * 1. Lapis tekstual — memastikan endpoint Social SEO terdaftar di router
 *    `seo-ai.routes.ts` (yang di-mount sebagai `/api/ai/seo`) dan tidak
 *    bocor ke router lain.
 * 2. Lapis PERILAKU — controller dipanggil langsung dengan req/res tiruan.
 *    Lapis kedua inilah yang menangkap kesalahan tak terlihat dari teks:
 *    analyzer dipanggil dengan payload tak tervalidasi, atau service tetap
 *    dipanggil untuk platform di luar enam platform checker.
 */

const mocks = vi.hoisted(() => ({
  analyzeSocialSeo: vi.fn(() => ({
    platform: "instagram",
    score: 82,
    grade: "baik",
    checks: [],
    slop: { isSlop: false, score: 0, signals: [], suggestions: [] },
    needsAiLabel: false,
  })),
  socialSeoAllPlatforms: vi.fn(() => [
    "instagram",
    "tiktok",
    "threads",
    "facebook",
    "youtube",
    "linkedin",
  ]),
  socialSeoPlatformSpecs: vi.fn((platform: string) => [
    { key: "caption", label: "Caption", required: true, onlyFor: [platform] },
  ]),
}));

vi.mock("@/services/socialSeo.service", () => ({
  analyzeSocialSeo: mocks.analyzeSocialSeo,
  socialSeoAllPlatforms: mocks.socialSeoAllPlatforms,
  socialSeoPlatformSpecs: mocks.socialSeoPlatformSpecs,
}));

import * as controller from "@/controllers/socialSeo.controller";

const ROUTES_PATH = join(__dirname, "../src/routes/seo-ai.routes.ts");

describe("rute Social SEO", () => {
  it("mendaftarkan endpoint analyze dan platforms pada router seo-ai", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.post("/social/analyze"');
    expect(isi).toContain('router.get("/social/platforms"');
  });

  it("tidak mendaftarkan router Social SEO baru di path lain", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).not.toContain("/api/seo");
  });
});

/** Request tiruan dengan payload pengguna. */
function reqTiruan(params: Record<string, string>, body: unknown = {}, query: Record<string, string> = {}) {
  return {
    params,
    query,
    body,
    user: { sub: "u-1", role: "ADMIN", name: "Admin" },
  } as any;
}

/**
 * Response tiruan yang mencatat status dan JSON yang dikirim.
 *
 * Status awal 200 mengikuti default Express — `res.json()` tanpa
 * `res.status()` memang mengirim 200, jadi tiruan harus menirukan itu.
 */
function resTiruan() {
  const terkirim: any = { statusKode: 200, body: undefined };
  const res: any = {
    status(kode: number) {
      terkirim.statusKode = kode;
      return res;
    },
    json(payload: unknown) {
      terkirim.body = payload;
      return res;
    },
  };
  return { res, terkirim };
}

describe("perilaku controller Social SEO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Kembalikan nilai mock default setelah clearAllMocks.
    mocks.analyzeSocialSeo.mockReturnValue({
      platform: "instagram",
      score: 82,
      grade: "baik",
      checks: [],
      slop: { isSlop: false, score: 0, signals: [], suggestions: [] },
      needsAiLabel: false,
    });
    mocks.socialSeoAllPlatforms.mockReturnValue([
      "instagram",
      "tiktok",
      "threads",
      "facebook",
      "youtube",
      "linkedin",
    ]);
  });

  /**
   * Tunggu promise yang sedang berjalan selesai.
   *
   * `asyncHandler` tidak mengembalikan promise ke pemanggilnya, jadi test
   * perlu memberi kesempatan satu putaran event loop.
   */
  async function tungguSelesai() {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /**
   * Jalankan handler dan tangkap galat yang diteruskan ke `next`.
   *
   * `asyncHandler` meneruskan galat ke middleware error handler, bukan
   * meleparkannya ke pemanggil — jadi galat harus diamati lewat `next`.
   */
  async function jalankan(
    handler: (req: any, res: any, next: any) => void,
    params: Record<string, string>,
    body: unknown = {},
    query: Record<string, string> = {}
  ) {
    let galat: unknown;
    const { res, terkirim } = resTiruan();
    handler(reqTiruan(params, body, query), res, (err: unknown) => {
      galat = err;
    });
    await tungguSelesai();
    return { galat, terkirim };
  }

  it("meneruskan satu payload per platform ke analyzer", async () => {
    const { galat, terkirim } = await jalankan(controller.analyze, {}, {
      platform: "instagram",
      caption: "Renovasi dapur客戶 Completed in 2 weeks. #sanata #dapur",
      primaryKeyword: "renovasi dapur",
    });

    expect(galat).toBeUndefined();
    expect(mocks.analyzeSocialSeo).toHaveBeenCalledWith(
      expect.objectContaining({ platform: "instagram" })
    );
    expect(terkirim.body).toEqual({
      success: true,
      data: {
        platform: "instagram",
        score: 82,
        grade: "baik",
        checks: [],
        slop: { isSlop: false, score: 0, signals: [], suggestions: [] },
        needsAiLabel: false,
      },
    });
  });

  it("menolak platform di luar enam platform checker sebelum service", async () => {
    const { galat } = await jalankan(controller.analyze, {}, {
      platform: "twitter",
      caption: "Caption uji",
    });

    expect(galat).toBeDefined();
    expect(mocks.analyzeSocialSeo).not.toHaveBeenCalled();
  });

  it("menolak field tak dikenal sebelum service", async () => {
    const { galat } = await jalankan(controller.analyze, {}, {
      platform: "instagram",
      caption: "Caption uji",
      fieldTypo: "ngawur",
    });

    expect(galat).toBeDefined();
    expect(mocks.analyzeSocialSeo).not.toHaveBeenCalled();
  });

  it("mengembalikan metadata field dari GET platforms", async () => {
    const { galat, terkirim } = await jalankan(controller.platforms, {});

    expect(galat).toBeUndefined();
    expect(terkirim.body.success).toBe(true);
    expect(terkirim.body.data).toHaveLength(6);
    expect(terkirim.body.data[0]).toEqual({
      platform: "instagram",
      fields: [{ key: "caption", label: "Caption", required: true, onlyFor: ["instagram"] }],
    });
  });
});
