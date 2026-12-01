import { describe, expect, test, beforeEach, vi } from "vitest";

/**
 * Endpoint detail inquiry.
 *
 * Tombol "Lihat" di Kotak Masuk menuju /admin/inquiries/:id — route itu
 * tak pernah ada, jadi klik selalu 404. Test ini mengunci bahwa endpoint
 * baca detail benar-benar ada dan membedakan "belum ada" dari "gagal".
 */
const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    inquiry: { findUnique: mocks.findUnique },
  },
}));

vi.mock("@/services/auditLog.service", () => ({ recordAudit: vi.fn() }));

import { detail } from "@/controllers/inquiry.controller";
import { ApiError } from "@/utils/ApiError";

const sample = {
  id: "inq-1",
  name: "Budi Santoso",
  email: "budi@example.com",
  phone: "081234567890",
  service: "Konstruksi",
  message: "Mohon informasi biaya renovasi rumah.",
  status: "NEW",
  marketingConsent: true,
  preferredChannel: "WHATSAPP",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
};

function responseStub() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

/**
 * `asyncHandler` meneruskan error ke `next` dari dalam promise chain
 * (`.catch(next)`), jadi pemanggilannya baru terjadi pada microtask
 * berikutnya. Fungsi ini menunggu satu putaran event loop supaya
 * `next` sempat dipanggil sebelum assertion dijalankan.
 */
function flushAsync() {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("GET /api/inquiries/:id", () => {
  beforeEach(() => {
    mocks.findUnique.mockReset();
  });

  test("mengembalikan data inquiry yang diminta", async () => {
    mocks.findUnique.mockResolvedValue(sample);
    const res = responseStub();
    const next = vi.fn();

    await detail({ params: { id: "inq-1" } } as any, res as any, next);
    await flushAsync();

    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: "inq-1" } });
    expect(res.json).toHaveBeenCalledWith({ success: true, data: sample });
    expect(next).not.toHaveBeenCalled();
  });

  test("menolak inquiry yang tidak ada dengan 404", async () => {
    mocks.findUnique.mockResolvedValue(null);
    const res = responseStub();
    const next = vi.fn();

    await detail({ params: { id: "hilang" } } as any, res as any, next);
    await flushAsync();

    // `asyncHandler` meneruskan error ke `next`, jadi di sinilah error 404
    // harus terlihat — bukan sebagai penolakan promise.
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(ApiError);
    expect(err.statusCode).toBe(404);
    expect(err.message).toBe("Inquiry not found");
    expect(res.json).not.toHaveBeenCalled();
  });
});
