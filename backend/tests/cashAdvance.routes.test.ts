import { describe, expect, it, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";

/**
 * Test rute DBM (Deklarasi Cash Advance / uang muka).
 *
 * Dua lapis pemeriksaan:
 * 1. Pemeriksaan tekstual berkas rute — memastikan endpoint alur terdaftar.
 * 2. Pemeriksaan PERILAKU — controller dipanggil langsung dengan req/res
 *    tiruan, dan handler HTTP sungguhan dijalankan lewat server express.
 *    Lapis kedua inilah yang menangkap kesalahan yang tidak terlihat dari teks:
 *    menghapus `recordAudit`, salah menulis `entity`, membalik `requireRole`,
 *    atau memesan rute `/:id` sebelum `/:id/submit` sehingga rute statis
 *    tertangkap oleh rute ber-parameter.
 *
 * Prisma tidak disentuh: service DBM di-mock penuh. Middleware auth di-mock
 * di level modul `@/middleware/auth` — `requireAuth` diisi dari payload
 * tiruan pada header `x-test-user`, sementara `requireRole` memakai logika
 * aslinya sehingga penolakan peran benar-benar teruji.
 */

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(async () => undefined),
  // Setiap fungsi service DBM di-mock agar controller test tidak menyentuh DB.
  createCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "10000000", status: "DRAFT" })),
  updateCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "15000000", status: "DRAFT" })),
  deleteCashAdvance: vi.fn(async () => undefined),
  submitCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "10000000", status: "SUBMITTED" })),
  reviewCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "10000000", status: "APPROVED_INTERNAL" })),
  disburseCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "10000000", status: "CAIR" })),
  cancelCashAdvance: vi.fn(async () => ({ id: "ca-1", number: "DBM/001/XII/2026", amount: "10000000", status: "CANCELLED" })),
  // Service rincian item & metadata dokumen cetak.
  createCashAdvanceItem: vi.fn(async () => ({
    id: "item-1",
    order: 1,
    description: "Lem Prima D",
    quantity: "2",
    unit: "Gln",
    unitPrice: "184500",
    total: "369000",
  })),
  updateCashAdvanceItem: vi.fn(async () => ({
    id: "item-1",
    order: 1,
    description: "Lem Prima D",
    quantity: "2",
    unit: "Gln",
    unitPrice: "184500",
    total: "369000",
  })),
  deleteCashAdvanceItem: vi.fn(async () => undefined),
  updateCashAdvanceDocument: vi.fn(async () => ({
    documentNumber: "001/DBM/SNT-RSP-PP",
    signerName: "Maulana Hasbi Hambali",
  })),
  // Service penyesuaian DBM.
  listAdjustments: vi.fn(async () => ({
    items: [],
    meta: { page: 1, pageSize: 15, total: 0, totalPages: 0 },
  })),
  getAdjustment: vi.fn(async () => ({
    id: "adj-1",
    number: "ADJ-DBM/001/XII/2026",
    status: "DRAFT",
  })),
  createAdjustment: vi.fn(async () => ({
    id: "adj-1",
    number: "ADJ-DBM/001/XII/2026",
    status: "DRAFT",
  })),
  updateAdjustment: vi.fn(async () => ({
    id: "adj-1",
    number: "ADJ-DBM/001/XII/2026",
    status: "DRAFT",
  })),
  deleteAdjustment: vi.fn(async () => undefined),
  submitAdjustment: vi.fn(async () => ({ id: "adj-1", status: "SUBMITTED" })),
  reviewAdjustment: vi.fn(async () => ({ id: "adj-1", status: "APPROVED_INTERNAL" })),
  disburseAdjustment: vi.fn(async () => ({ id: "adj-1", status: "CAIR" })),
  cancelAdjustment: vi.fn(async () => ({ id: "adj-1", status: "CANCELLED" })),
  listPendingAdjustments: vi.fn(async () => [
    {
      id: "adj-1",
      number: "ADJ-DBM/001/XII/2026",
      amount: "500000",
      signedAmount: "-500000",
      direction: "KURANG",
      cashAdvanceId: "ca-1",
      disbursedAt: "2026-12-07",
    },
  ]),
}));

vi.mock("@/services/auditLog.service", () => ({
  recordAudit: mocks.recordAudit,
}));

vi.mock("@/services/cashAdvanceItem.service", () => ({
  createCashAdvanceItem: mocks.createCashAdvanceItem,
  updateCashAdvanceItem: mocks.updateCashAdvanceItem,
  deleteCashAdvanceItem: mocks.deleteCashAdvanceItem,
  updateCashAdvanceDocument: mocks.updateCashAdvanceDocument,
}));

vi.mock("@/services/cashAdvance.service", () => ({
  createCashAdvance: mocks.createCashAdvance,
  updateCashAdvance: mocks.updateCashAdvance,
  deleteCashAdvance: mocks.deleteCashAdvance,
  submitCashAdvance: mocks.submitCashAdvance,
  reviewCashAdvance: mocks.reviewCashAdvance,
  disburseCashAdvance: mocks.disburseCashAdvance,
  cancelCashAdvance: mocks.cancelCashAdvance,
}));

// Service penyesuaian DBM di-mock penuh supaya controller test tidak
// menyentuh database.
vi.mock("@/services/cashAdvanceAdjustment.service", () => ({
  listAdjustments: mocks.listAdjustments,
  getAdjustment: mocks.getAdjustment,
  createAdjustment: mocks.createAdjustment,
  updateAdjustment: mocks.updateAdjustment,
  deleteAdjustment: mocks.deleteAdjustment,
  submitAdjustment: mocks.submitAdjustment,
  reviewAdjustment: mocks.reviewAdjustment,
  disburseAdjustment: mocks.disburseAdjustment,
  cancelAdjustment: mocks.cancelAdjustment,
  listPendingAdjustments: mocks.listPendingAdjustments,
}));

// Auth dimock: `requireAuth` membaca payload dari header `x-test-user` (JSON),
// `requireRole` tetap logika aslinya sehingga penolakan peran benar-benar
// diuji. Mock di level modul `@/middleware/auth` supaya router DBM yang
// diimpor memakai versi ini.
vi.mock("@/middleware/auth", async (importOriginal) => {
  const asli = await importOriginal<typeof import("@/middleware/auth")>();
  return {
    ...asli,
    requireAuth: (req: any, res: any, next: any) => {
      const mentah = req.headers["x-test-user"];
      if (!mentah) return asli.requireAuth(req, res, next);
      req.user = JSON.parse(String(mentah));
      next();
    },
  };
});

import cashAdvanceRoutes from "@/routes/cashAdvance.routes";
import * as controller from "@/controllers/cashAdvance.controller";
import { errorHandler } from "@/middleware/errorHandler";

const ROUTES_PATH = join(__dirname, "../src/routes/cashAdvance.routes.ts");
const INDEX_PATH = join(__dirname, "../src/routes/index.ts");

describe("rute cash advance", () => {
  it("file rute ada dan mendaftarkan endpoint alur", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.post("/:id/submit"');
    expect(isi).toContain('router.post("/:id/review"');
    expect(isi).toContain('router.post("/:id/disburse"');
    expect(isi).toContain('router.post("/:id/cancel"');
  });

  it("rute statis didaftarkan sebelum rute ber-parameter", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    const posisiParameter = isi.indexOf('router.get("/:id"');
    const posisiList = isi.indexOf('router.get("/"');
    expect(posisiList).toBeGreaterThanOrEqual(0);
    expect(posisiParameter).toBeGreaterThan(posisiList);
  });

  it("didaftarkan di router utama", () => {
    const isi = readFileSync(INDEX_PATH, "utf8");
    expect(isi).toContain('router.use("/cash-advances", cashAdvanceRoutes)');
  });

  it("mendaftarkan endpoint rincian item dan dokumen cetak", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.post("/:id/items"');
    expect(isi).toContain('router.put("/:id/items/:itemId"');
    expect(isi).toContain('router.delete("/:id/items/:itemId"');
    expect(isi).toContain('router.put("/:id/document"');
  });

  it("mendaftarkan endpoint penyesuaian DBM", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.get("/adjustments"');
    expect(isi).toContain('router.get("/adjustments/:adjId"');
    expect(isi).toContain('router.put("/adjustments/:adjId"');
    expect(isi).toContain('router.delete("/adjustments/:adjId"');
    expect(isi).toContain('router.post("/adjustments/:adjId/submit"');
    expect(isi).toContain('router.post("/adjustments/:adjId/review"');
    expect(isi).toContain('router.post("/adjustments/:adjId/disburse"');
    expect(isi).toContain('router.post("/adjustments/:adjId/cancel"');
    expect(isi).toContain('router.get("/:id/adjustments"');
    expect(isi).toContain('router.post("/:id/adjustments"');
  });

  it("mendaftarkan rute statis /adjustments SEBELUM rute ber-parameter /:id", () => {
    // `/adjustments` adalah segmen statis. Kalau didaftarkan setelah `/:id`,
    // Express menganggap "adjustments" sebagai `id` dan seluruh permintaan
    // penyesuaian mendarat di handler detail DBM.
    const isi = readFileSync(ROUTES_PATH, "utf8");
    const posisiAdjustments = isi.indexOf('router.get("/adjustments"');
    const posisiId = isi.indexOf('router.get("/:id"');
    expect(posisiAdjustments).toBeGreaterThanOrEqual(0);
    expect(posisiId).toBeGreaterThanOrEqual(0);
    expect(posisiAdjustments).toBeLessThan(posisiId);
  });
});

/**
 * Pemeriksaan PERILAKU controller.
 *
 * Audit diperiksa dari argumen yang benar-benar diterima `recordAudit`,
 * bukan dari teks berkas.
 */
describe("perilaku controller DBM", () => {
  /** Request tiruan dengan payload pengguna. */
  function reqTiruan(user: { sub: string; role: string; name: string }, body: unknown = {}) {
    return {
      params: { id: "ca-1" },
      query: {},
      body,
      user,
    } as any;
  }

  /** Response tiruan yang mencatat status dan JSON yang dikirim. */
  function resTiruan() {
    const terkirim: any = { statusKode: 0, body: undefined };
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

  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Tunggu promise yang sedang berjalan selesai.
   *
   * `asyncHandler` tidak mengembalikan promise ke pemanggilnya, jadi test
   * perlu memberi kesempatan satu putaran event loop agar rantai
   * `await service → await recordAudit → res.json` selesai.
   */
  async function tungguSelesai() {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("mencatat audit CREATE saat DBM dibuat", async () => {
    const { res, terkirim } = resTiruan();
    controller.create(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }, {
        rabId: "rab-1",
        amount: 754000,
        requestDate: "2026-12-05",
      }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
    const argumen = mocks.recordAudit.mock.calls[0][0];
    expect(argumen.entity).toBe("CashAdvance");
    expect(argumen.action).toBe("CREATE");
    expect(argumen.userId).toBe("user-1");
    expect(terkirim.statusKode).toBe(201);
  });

  it("mencatat audit UPDATE saat DBM disunting", async () => {
    const { res } = resTiruan();
    controller.update(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }, {
        amount: 754000,
        requestDate: "2026-12-05",
      }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
    const argumen = mocks.recordAudit.mock.calls[0][0];
    expect(argumen.entity).toBe("CashAdvance");
    expect(argumen.action).toBe("UPDATE");
  });

  it("mencatat audit DELETE saat DBM dihapus", async () => {
    const { res } = resTiruan();
    controller.remove(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
    const argumen = mocks.recordAudit.mock.calls[0][0];
    expect(argumen.entity).toBe("CashAdvance");
    expect(argumen.action).toBe("DELETE");
    expect(argumen.entityId).toBe("ca-1");
  });

  it("mencatat audit UPDATE saat DBM dikirim, diperiksa, dicairkan, dan dibatalkan", async () => {
    const langkah = [
      () =>
        controller.submit(
          reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }),
          resTiruan().res,
          () => undefined
        ),
      () =>
        controller.review(
          reqTiruan({ sub: "admin-1", role: "ADMIN", name: "Direksi" }, { decision: "APPROVED" }),
          resTiruan().res,
          () => undefined
        ),
      () =>
        controller.disburse(
          reqTiruan({ sub: "admin-1", role: "ADMIN", name: "Direksi" }, {
            disbursedAt: "2026-12-05",
            transferRef: "TRF-1",
          }),
          resTiruan().res,
          () => undefined
        ),
      () =>
        controller.cancel(
          reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }),
          resTiruan().res,
          () => undefined
        ),
    ];

    for (const jalankan of langkah) {
      jalankan();
      await tungguSelesai();
    }

    expect(mocks.recordAudit).toHaveBeenCalledTimes(4);
    for (const panggilan of mocks.recordAudit.mock.calls) {
      expect(panggilan[0].entity).toBe("CashAdvance");
      expect(panggilan[0].action).toBe("UPDATE");
    }
  });

  it("meneruskan pelaku ke service saat membatalkan DBM", async () => {
    const { res } = resTiruan();
    controller.cancel(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.cancelCashAdvance).toHaveBeenCalledWith("ca-1", {
      id: "user-1",
      role: "EDITOR",
    });
  });

  it("mencatat audit untuk rincian item dan metadata dokumen", async () => {
    const { res } = resTiruan();
    controller.createItem(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }, {
        description: "Lem Prima D",
        quantity: 2,
        unit: "Gln",
        unitPrice: 184500,
      }),
      res,
      () => undefined
    );
    await tungguSelesai();

    const argumen = mocks.recordAudit.mock.calls[0][0];
    expect(argumen.entity).toBe("CashAdvanceItem");
    expect(argumen.action).toBe("CREATE");
    expect(argumen.userId).toBe("user-1");
  });

  it("menyerahkan total item apa adanya ke service agar dihitung server", async () => {
    const { res } = resTiruan();
    controller.createItem(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }, {
        description: "Lem Prima D",
        quantity: 2,
        unit: "Gln",
        unitPrice: 184500,
        // nilai ngawur dari klien — harus diabaikan
        total: 999999999,
      }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.createCashAdvanceItem).toHaveBeenCalledWith(
      "ca-1",
      expect.objectContaining({ description: "Lem Prima D", quantity: 2 }),
      { id: "user-1", role: "EDITOR" }
    );
    // Skema validator tidak punya field `total`, jadi nilai tak sah dari klien
    // dibuang sebelum sampai ke service.
    const argumen = mocks.createCashAdvanceItem.mock.calls[0][1];
    expect(argumen).not.toHaveProperty("total");
  });

  it("menyimpan metadata dokumen cetak dan mengembalikan hasilnya", async () => {
    const { res, terkirim } = resTiruan();
    controller.updateDocument(
      reqTiruan({ sub: "user-1", role: "EDITOR", name: "Site Engineer" }, {
        documentNumber: "001/DBM/SNT-RSP-PP",
        signerName: "Maulana Hasbi Hambali",
      }),
      res,
      () => undefined
    );
    await tungguSelesai();

    expect(mocks.updateCashAdvanceDocument).toHaveBeenCalledWith(
      "ca-1",
      expect.objectContaining({ documentNumber: "001/DBM/SNT-RSP-PP" }),
      { id: "user-1", role: "EDITOR" }
    );
    expect(terkirim.body.data.documentNumber).toBe("001/DBM/SNT-RSP-PP");
  });
});

/**
 * Pemeriksaan PERILAKU tingkat HTTP: penolakan peran dan urutan rute.
 *
 * `supertest` tidak menjadi dependency proyek, jadi aplikasi `express()`
 * dibuat di dalam test, router DBM di-mount, server dijalankan di port 0
 * (port acak), lalu request dikirim dengan `fetch`.
 */
describe("perilaku HTTP rute DBM", () => {
  let server: any;
  let port = 0;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use("/cash-advances", cashAdvanceRoutes);
    app.use(errorHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        port = (server.address() as any).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** Kirim request ke server test. */
  async function kirim(url: string, method: string, body?: unknown, user?: unknown) {
    const header: Record<string, string> = { "content-type": "application/json" };
    if (user) header["x-test-user"] = JSON.stringify(user);
    const respons = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: header,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: respons.status, body: await respons.json().catch(() => undefined) };
  }

  it("menolak EDITOR yang memeriksa DBM dengan 403", async () => {
    const hasil = await kirim("/cash-advances/ca-1/review", "POST", { decision: "APPROVED" }, {
      sub: "user-1",
      role: "EDITOR",
      name: "Site Engineer",
    });

    expect(hasil.status).toBe(403);
    expect(mocks.reviewCashAdvance).not.toHaveBeenCalled();
  });

  it("menolak EDITOR yang mencatat pencairan DBM dengan 403", async () => {
    const hasil = await kirim("/cash-advances/ca-1/disburse", "POST", {
      disbursedAt: "2026-12-05",
      transferRef: "TRF-1",
    }, {
      sub: "user-1",
      role: "EDITOR",
      name: "Site Engineer",
    });

    expect(hasil.status).toBe(403);
    expect(mocks.disburseCashAdvance).not.toHaveBeenCalled();
  });

  it("memeriksa DBM oleh ADMIN", async () => {
    const hasil = await kirim("/cash-advances/ca-1/review", "POST", { decision: "APPROVED" }, {
      sub: "admin-1",
      role: "ADMIN",
      name: "Direksi",
    });

    expect(hasil.status).toBe(200);
    expect(mocks.reviewCashAdvance).toHaveBeenCalledTimes(1);
  });

  it("rute /:id tidak menelan POST /:id/submit", async () => {
    const hasil = await kirim("/cash-advances/ca-1/submit", "POST", {}, {
      sub: "user-1",
      role: "EDITOR",
      name: "Site Engineer",
    });

    // Kalau `GET /:id` menangkap lebih dulu, request ini akan bala 404/405.
    expect(hasil.status).toBe(200);
    expect(mocks.submitCashAdvance).toHaveBeenCalledWith("ca-1", {
      id: "user-1",
      role: "EDITOR",
    });
  });

  it("GET /adjustments tidak tertangkap oleh rute /:id", async () => {
    const hasil = await kirim("/cash-advances/adjustments", "GET", undefined, {
      sub: "admin-1",
      role: "ADMIN",
      name: "Direksi",
    });

    // Kalau `/:id` menangkap lebih dulu, handler detail DBM yang terpanggil
    // dan permintaan penyesuaian tak akan pernah sampai ke service.
    expect(hasil.status).toBe(200);
    expect(mocks.listAdjustments).toHaveBeenCalledTimes(1);
  });

  it("GET /adjustments/:adjId memanggil service penyesuaian", async () => {
    const hasil = await kirim("/cash-advances/adjustments/adj-1", "GET", undefined, {
      sub: "admin-1",
      role: "ADMIN",
      name: "Direksi",
    });

    expect(hasil.status).toBe(200);
    expect(mocks.getAdjustment).toHaveBeenCalledWith("adj-1");
  });

  it("GET /pending-adjustments mengembalikan daftar peringatan", async () => {
    const hasil = await kirim(
      "/cash-advances/pending-adjustments?rabId=rab-1",
      "GET",
      undefined,
      { sub: "admin-1", role: "ADMIN", name: "Direksi" }
    );

    expect(hasil.status).toBe(200);
    expect(mocks.listPendingAdjustments).toHaveBeenCalledWith("rab-1");
  });

  it("GET /pending-adjustments menolak permintaan tanpa rabId", async () => {
    const hasil = await kirim("/cash-advances/pending-adjustments", "GET", undefined, {
      sub: "admin-1",
      role: "ADMIN",
      name: "Direksi",
    });

    expect(hasil.status).toBe(400);
    expect(mocks.listPendingAdjustments).not.toHaveBeenCalled();
  });

  it("POST /:id/adjustments membuat proposal penyesuaian", async () => {
    const hasil = await kirim(
      "/cash-advances/ca-1/adjustments",
      "POST",
      {
        direction: "KURANG",
        amount: "500000",
        reason: "Transfer keluar kurang",
        requestDate: "2026-12-05",
      },
      { sub: "user-1", role: "EDITOR", name: "Site Engineer" }
    );

    expect(hasil.status).toBe(201);
    expect(mocks.createAdjustment).toHaveBeenCalledWith(
      expect.objectContaining({ direction: "KURANG", amount: "500000" }),
      "user-1",
      "ca-1"
    );
  });

  it("menolak EDITOR yang memeriksa penyesuaian dengan 403", async () => {
    const hasil = await kirim(
      "/cash-advances/adjustments/adj-1/review",
      "POST",
      { decision: "APPROVED" },
      { sub: "user-1", role: "EDITOR", name: "Site Engineer" }
    );

    expect(hasil.status).toBe(403);
    expect(mocks.reviewAdjustment).not.toHaveBeenCalled();
  });

  it("menolak EDITOR yang mencatat pencairan penyesuaian dengan 403", async () => {
    const hasil = await kirim(
      "/cash-advances/adjustments/adj-1/disburse",
      "POST",
      { disbursedAt: "2026-12-07", transferRef: "TRF-1" },
      { sub: "user-1", role: "EDITOR", name: "Site Engineer" }
    );

    expect(hasil.status).toBe(403);
    expect(mocks.disburseAdjustment).not.toHaveBeenCalled();
  });

  it("memeriksa penyesuaian oleh ADMIN", async () => {
    const hasil = await kirim(
      "/cash-advances/adjustments/adj-1/review",
      "POST",
      { decision: "APPROVED" },
      { sub: "admin-1", role: "ADMIN", name: "Direksi" }
    );

    expect(hasil.status).toBe(200);
    expect(mocks.reviewAdjustment).toHaveBeenCalledTimes(1);
  });
});
