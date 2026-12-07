import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Test rute pengeluaran proyek.
 *
 * Dua lapis pemeriksaan:
 * 1. Pemeriksaan tekstual berkas rute — memastikan endpoint terdaftar.
 * 2. Pemeriksaan PERILAKU — controller dipanggil langsung dengan req/res
 *    tiruan. Lapis kedua inilah yang menangkap kesalahan yang tidak terlihat
 *    dari teks: menghapus `recordAudit`, salah menulis `entity`, atau
 *    membiarkan payload tak tervalidasi sampai ke service.
 */

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(async () => undefined),
  listExpense: vi.fn(async () => ({
    rab: { id: "rab-1", number: "001/2026", title: "Proyek A", clientName: null },
    expense: null,
    summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
  })),
  createExpense: vi.fn(async () => ({ id: "exp-1", title: "Pengeluaran Proyek" })),
  updateExpense: vi.fn(async () => ({ id: "exp-1", title: "Pengeluaran Proyek" })),
  deleteExpense: vi.fn(async () => undefined),
  createExpenseItem: vi.fn(async () => ({ id: "item-1", total: "100000", category: "MATERIAL" })),
  updateExpenseItem: vi.fn(async () => ({ id: "item-1", total: "100000", category: "MATERIAL" })),
  deleteExpenseItem: vi.fn(async () => undefined),
}));

vi.mock("@/services/auditLog.service", () => ({
  recordAudit: mocks.recordAudit,
}));

vi.mock("@/services/expense.service", () => ({
  listExpense: mocks.listExpense,
  createExpense: mocks.createExpense,
  updateExpense: mocks.updateExpense,
  deleteExpense: mocks.deleteExpense,
  createExpenseItem: mocks.createExpenseItem,
  updateExpenseItem: mocks.updateExpenseItem,
  deleteExpenseItem: mocks.deleteExpenseItem,
}));

import * as controller from "@/controllers/expense.controller";

const ROUTES_PATH = join(__dirname, "../src/routes/rab.routes.ts");

describe("rute pengeluaran", () => {
  it("mendaftarkan endpoint lembar dan baris pengeluaran", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.get("/:id/expenses"');
    expect(isi).toContain('router.post("/:id/expenses"');
    expect(isi).toContain('router.put("/:id/expenses/:expenseId"');
    expect(isi).toContain('router.delete("/:id/expenses/:expenseId"');
    expect(isi).toContain('router.post("/:id/expenses/:expenseId/items"');
    expect(isi).toContain('router.put("/:id/expenses/:expenseId/items/:itemId"');
    expect(isi).toContain('router.delete("/:id/expenses/:expenseId/items/:itemId"');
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
 * `res.status()` memang mengirim 200, jadi tiruan harus menirukan itu
 * supaya pemeriksaan status bermakna.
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

describe("perilaku controller pengeluaran", () => {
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

  it("mengembalikan lembar dan rekap saat daftar pengeluaran diminta", async () => {
    const { galat, terkirim } = await jalankan(controller.listExpense, { id: "rab-1" });

    expect(galat).toBeUndefined();
    expect(mocks.listExpense).toHaveBeenCalledWith("rab-1", {});
    expect(terkirim.statusKode).toBe(200);
    expect(terkirim.body.success).toBe(true);
    expect(terkirim.body.data.summary).toBeDefined();
  });

  it("meneruskan filter kategori ke service", async () => {
    await jalankan(controller.listExpense, { id: "rab-1" }, {}, { category: "MATERIAL" });

    expect(mocks.listExpense).toHaveBeenCalledWith("rab-1", { category: "MATERIAL" });
  });

  it("menolak baris dengan kategori tak dikenal sebelum menyentuh service", async () => {
    const { galat } = await jalankan(controller.createExpenseItem, {
      id: "rab-1",
      expenseId: "exp-1",
    }, {
      itemName: "x", quantity: 1, unit: "Pcs", unitPrice: 1, category: "NGARANG",
    });

    expect(galat).toBeDefined();
    expect(mocks.createExpenseItem).not.toHaveBeenCalled();
  });

  it("menolak baris yang menyisipkan field total dari klien", async () => {
    const { galat } = await jalankan(controller.createExpenseItem, {
      id: "rab-1",
      expenseId: "exp-1",
    }, {
      itemName: "x", quantity: 1, unit: "Pcs", unitPrice: 1,
      category: "LAINNYA", total: 999999,
    });

    expect(galat).toBeDefined();
    expect(mocks.createExpenseItem).not.toHaveBeenCalled();
  });

  it("mencatat audit saat baris pengeluaran dibuat", async () => {
    await jalankan(controller.createExpenseItem, {
      id: "rab-1",
      expenseId: "exp-1",
    }, {
      itemName: "Pembelian material", quantity: 2, unit: "Pcs",
      unitPrice: 50000, category: "MATERIAL",
    });

    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "CREATE", entity: "ExpenseItem" })
    );
  });

  it("mencatat audit saat lembar pengeluaran dihapus", async () => {
    await jalankan(controller.removeExpense, { id: "rab-1", expenseId: "exp-1" });

    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DELETE", entity: "Expense" })
    );
  });
});
