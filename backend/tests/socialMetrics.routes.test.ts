/**
 * Test metrik search share untuk `SocialPost`.
 *
 * Dua lapis pemeriksaan:
 * 1. Pemeriksaan tekstual berkas rute — memastikan endpoint metrik terdaftar
 *    dan tidak menerima `searchShare` dari klien.
 * 2. Pemeriksaan PERILAKU — service & controller dipanggil langsung dengan
 *    prisma di-mock sehingga test tidak menyentuh database.
 *
 * Fokus bisnis:
 * - `searchShare` selalu dihitung server dari `searchViews` vs `viewCount`;
 *   nilai kiriman klien harus ditolak.
 * - Hanya post milik Sanata (`raw.publishedBy === "sanata-panel"`) yang boleh
 *   diberi metrik internal — post hasil scraping pihak lain ditolak.
 * - `totalViews` di API hanyalah ALIAS dari kolom `viewCount`; tidak ada
 *   kolom duplikat di database.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Mock prisma — SocialPost saja yang dipakai modul ini. */
const mocks = vi.hoisted(() => {
  const postFindUnique = vi.fn();
  const postUpdate = vi.fn();
  const recordAudit = vi.fn(async () => undefined);
  const prismaMock = {
    socialPost: {
      findUnique: postFindUnique,
      update: postUpdate,
    },
  };
  return { postFindUnique, postUpdate, recordAudit, prismaMock };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prismaMock }));

vi.mock("@/services/auditLog.service", () => ({
  recordAudit: mocks.recordAudit,
}));

import * as metricsService from "@/services/socialMetrics.service";
import * as metricsController from "@/controllers/socialMetrics.controller";

const ROUTES_PATH = join(__dirname, "../src/routes/social.routes.ts");
const SCHEMA_PATH = join(__dirname, "../prisma/schema.prisma");

/** Baris post di database (kolom baru sudah ikut). */
function barisDb(perubahan: Record<string, unknown> = {}) {
  return {
    id: "post-1",
    platform: "INSTAGRAM",
    externalId: "ext-1",
    url: "https://www.instagram.com/p/abc/",
    viewCount: 200,
    searchViews: null,
    searchQueries: null,
    searchShare: null,
    raw: { publishedBy: "sanata-panel" },
    ...perubahan,
  };
}

/* -------------------------------------------------------------------------- */
/* Lapis 1 — pemeriksaan tekstual                                              */
/* -------------------------------------------------------------------------- */

describe("rute metrik search share", () => {
  it("mendaftarkan endpoint PATCH metrik pada post", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.patch("/posts/:id/metrics"');
  });

  it("tetap dijaga middleware autentikasi & role di level router", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('requireRole("ADMIN", "EDITOR")');
  });

  it("tidak menambah kolom totalViews duplikat di schema", () => {
    const isi = readFileSync(SCHEMA_PATH, "utf8");
    const blok = isi.slice(isi.indexOf("model SocialPost {"), isi.indexOf("model SocialTopic {"));
    expect(blok).toContain("searchViews");
    expect(blok).toContain("searchShare");
    expect(blok).toContain("searchQueries");
    expect(blok).not.toMatch(/^\s*totalViews\s/m);
    // `viewCount` tetap ada sebagai sumber total views.
    expect(blok).toContain("viewCount");
  });
});

/* -------------------------------------------------------------------------- */
/* Lapis 2 — kalkulasi murni                                                   */
/* -------------------------------------------------------------------------- */

describe("kalkulasi search share", () => {
  it("menghitung persentase search views dengan dua desimal", () => {
    expect(metricsService.calculateSearchShare(25, 200)).toBe(12.5);
  });

  it("mengembalikan null bila total views belum ada", () => {
    expect(metricsService.calculateSearchShare(10, null)).toBeNull();
  });

  it("menolak search views yang lebih besar dari total views", () => {
    expect(() => metricsService.calculateSearchShare(201, 200)).toThrow();
  });

  it("mengembalikan nol bila total views positif dan search views nol", () => {
    expect(metricsService.calculateSearchShare(0, 200)).toBe(0);
  });

  it("membulatkan hasil ke dua angka desimal", () => {
    expect(metricsService.calculateSearchShare(1, 3)).toBe(33.33);
  });

  it("menolak nilai negatif atau bukan bilangan bulat", () => {
    expect(() => metricsService.calculateSearchShare(-1, 200)).toThrow();
    expect(() => metricsService.calculateSearchShare(1.5, 200)).toThrow();
  });

  it("menolak total views nol whilst search views positif", () => {
    expect(() => metricsService.calculateSearchShare(5, 0)).toThrow();
  });
});

/* -------------------------------------------------------------------------- */
/* Lapis 2 — perilaku service                                                  */
/* -------------------------------------------------------------------------- */

describe("layanan metrik search share", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.postUpdate.mockImplementation(async ({ where, data }: any) => ({
      ...barisDb(),
      ...data,
      id: where.id,
    }));
  });

  it("menolak post milik pihak lain sebagai ApiError", async () => {
    mocks.postFindUnique.mockResolvedValue(
      barisDb({ raw: { source: "public-page", url: "https://x" } })
    );

    await expect(
      metricsService.updateOwnPostMetrics("post-1", { searchViews: 10 })
    ).rejects.toThrow(/Sanata|milik sendiri/i);
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("menolak post yang tidak ada", async () => {
    mocks.postFindUnique.mockResolvedValue(null);

    await expect(
      metricsService.updateOwnPostMetrics("post-hantu", { searchViews: 10 })
    ).rejects.toThrow(/tidak ditemukan/i);
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("memetakan totalViews ke kolom viewCount dan menghitung searchShare di server", async () => {
    mocks.postFindUnique.mockResolvedValue(barisDb());

    const hasil = await metricsService.updateOwnPostMetrics("post-1", {
      searchViews: 25,
      totalViews: 200,
    });

    const data = mocks.postUpdate.mock.calls[0][0].data;
    expect(data.viewCount).toBe(200);
    expect(data.searchViews).toBe(25);
    expect(data.searchShare).toBe(12.5);
    // `searchShare` tak pernah dikirim klien — hanya dihitung server.
    expect(data.searchShare).toBe(12.5);
    expect(hasil.totalViews).toBe(200);
    expect(hasil.searchShare).toBe(12.5);
  });

  it("mempertahankan nilai lama untuk field yang tidak dikirim", async () => {
    mocks.postFindUnique.mockResolvedValue(
      barisDb({ viewCount: 500, searchViews: 100, searchQueries: ["biaya borongan"] })
    );

    await metricsService.updateOwnPostMetrics("post-1", { searchViews: 50 });

    const data = mocks.postUpdate.mock.calls[0][0].data;
    expect(data.viewCount).toBe(500);
    expect(data.searchViews).toBe(50);
    expect(data.searchShare).toBe(10);
  });

  it("menormalisasi daftar kueri: trim, buang kosong, dedupe case-insensitive", async () => {
    mocks.postFindUnique.mockResolvedValue(barisDb());

    const hasil = await metricsService.updateOwnPostMetrics("post-1", {
      searchQueries: ["  biaya borongan  ", "", "BIAYA Borongan", "biaya borongan"],
    });

    expect(hasil.searchQueries).toEqual(["biaya borongan"]);
  });

  it("membatasi jumlah kueri maksimal 50", async () => {
    mocks.postFindUnique.mockResolvedValue(barisDb());

    const banyak = Array.from({ length: 60 }, (_, i) => `kueri-${i}`);
    const hasil = await metricsService.updateOwnPostMetrics("post-1", { searchQueries: banyak });

    expect(hasil.searchQueries).toHaveLength(50);
  });

  it("menyertakan keterangan keterbatasan untuk THREADS dan FACEBOOK", async () => {
    mocks.postFindUnique.mockResolvedValue(barisDb({ platform: "THREADS" }));
    const threads = await metricsService.updateOwnPostMetrics("post-1", { searchViews: 10 });
    expect(threads.limitation).toBeTruthy();

    mocks.postFindUnique.mockResolvedValue(barisDb({ platform: "FACEBOOK" }));
    const facebook = await metricsService.updateOwnPostMetrics("post-1", { searchViews: 10 });
    expect(facebook.limitation).toBeTruthy();

    mocks.postFindUnique.mockResolvedValue(barisDb({ platform: "INSTAGRAM" }));
    const instagram = await metricsService.updateOwnPostMetrics("post-1", { searchViews: 10 });
    expect(instagram.limitation).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Lapis 2 — perilaku controller                                               */
/* -------------------------------------------------------------------------- */

/** Request tiruan dengan payload pengguna. */
function reqTiruan(params: Record<string, string>, body: unknown = {}) {
  return {
    params,
    query: {},
    body,
    user: { sub: "u-1", role: "ADMIN", name: "Admin" },
  } as any;
}

/** Response tiruan yang mencatat status dan JSON yang dikirim. */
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

describe("perilaku controller metrik", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.postUpdate.mockImplementation(async ({ where, data }: any) => ({
      ...barisDb(),
      ...data,
      id: where.id,
    }));
  });

  async function jalankan(
    handler: (req: any, res: any, next: any) => void,
    params: Record<string, string>,
    body: unknown = {}
  ) {
    let galat: unknown;
    const { res, terkirim } = resTiruan();
    handler(reqTiruan(params, body), res, (err: unknown) => {
      galat = err;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { galat, terkirim };
  }

  it("menyimpan metrik dan mengembalikan alias totalViews", async () => {
    mocks.postFindUnique.mockResolvedValue(barisDb());

    const { galat, terkirim } = await jalankan(metricsController.updatePostMetrics, { id: "post-1" }, {
      searchViews: 25,
      totalViews: 200,
    });

    expect(galat).toBeUndefined();
    expect(terkirim.statusKode).toBe(200);
    expect(terkirim.body.success).toBe(true);
    expect(terkirim.body.data.totalViews).toBe(200);
    expect(terkirim.body.data.searchShare).toBe(12.5);
  });

  it("menolak searchShare yang dikirim klien sebelum menyentuh database", async () => {
    const { galat } = await jalankan(metricsController.updatePostMetrics, { id: "post-1" }, {
      searchViews: 25,
      searchShare: 99,
    });

    expect(galat).toBeDefined();
    expect(mocks.postFindUnique).not.toHaveBeenCalled();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("menolak payload kosong", async () => {
    const { galat } = await jalankan(metricsController.updatePostMetrics, { id: "post-1" }, {});

    expect(galat).toBeDefined();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("menolak nilai metrik negatif", async () => {
    const { galat } = await jalankan(metricsController.updatePostMetrics, { id: "post-1" }, {
      searchViews: -5,
    });

    expect(galat).toBeDefined();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });
});
