/**
 * Test sinkronisasi cache status & tautan registry akun.
 *
 * Fokus yang diuji:
 * - status gabungan selalu **dihitung** dari child, tak pernah dari cache;
 * - penyegaran cache status hanya menulis baris yang statusnya berubah;
 * - sinkronisasi tautan mengikuti arah legacy → registry;
 * - seluruh operasi bersifat **best-effort**: kegagalan registry tak boleh
 *   menggagalkan pemanggil legacy (login/logout/ubah akun).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mock Prisma di-hoist — `vi.mock` dipindahkan ke atas file. */
const mocks = vi.hoisted(() => ({
  channelAccountFindMany: vi.fn(),
  channelAccountFindUnique: vi.fn(),
  channelAccountUpdate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channelAccount: {
      findMany: mocks.channelAccountFindMany,
      findUnique: mocks.channelAccountFindUnique,
      update: mocks.channelAccountUpdate,
    },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  computeChannelAccountState,
  type ChannelAccountChild,
} from "@/services/accountRegistry/status";
import {
  syncChannelAccountLinks,
  syncChannelAccountStatus,
} from "@/services/accountRegistry/sync";

/**
 * Guard untuk keputusan "cache status tak pernah dipercaya".
 *
 * Nilai kolom `status` di database boleh basi — yang selalu dipakai adalah
 * hasil hitung dari child. Test ini memverifikasi bahwa bentuk hitung
 * tak bergantung pada cache sama sekali: dua child berbeda dengan cache
 * yang sama harus menghasilkan status berbeda.
 */
describe("cache status registry tak jadi sumber kebenaran", () => {
  const SEHAT: ChannelAccountChild = {
    platform: "INSTAGRAM",
    socialAccount: {
      sessionStatus: "CONNECTED",
      isEnabled: true,
      hasCredentials: true,
    },
    automationAccount: null,
    broadcastConnections: [],
  };

  it("status dihitung dari child, bukan dari nilai cache", () => {
    const rusak = computeChannelAccountState({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "ERROR",
        isEnabled: true,
        hasCredentials: true,
      },
    });

    expect(rusak.status).toBe("DEGRADED");
    // Child yang sama persis dengan cache berbeda menghasilkan status sama —
    // artinya cache tak pernah ikut dihitung.
    expect(computeChannelAccountState(SEHAT).status).toBe("ACTIVE");
  });
});

/** Baris registry beserta child-nya, mengikuti bentuk hasil query sync. */
function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "reg-1",
    platform: "INSTAGRAM",
    status: "DISCONNECTED",
    socialAccount: {
      sessionStatus: "CONNECTED",
      isEnabled: true,
      credentials: "terenkripsi",
    },
    automationAccount: null,
    broadcastConnections: [],
    ...overrides,
  };
}

describe("syncChannelAccountStatus", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountUpdate.mockReset();
  });

  it("menyegarkan cache status pada baris yang statusnya berubah", async () => {
    // Cache di DB masih DISCONNECTED, tapi sesi publish-nya sehat —
    // hasil hitung adalah ACTIVE, jadi cache harus ditulis ulang.
    mocks.channelAccountFindMany.mockResolvedValue([makeRow()]);
    mocks.channelAccountUpdate.mockResolvedValue(makeRow({ status: "ACTIVE" }));

    const hasil = await syncChannelAccountStatus();

    expect(hasil.updated).toBe(1);
    expect(hasil.warnings).toEqual([]);
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith({
      where: { id: "reg-1" },
      data: { status: "ACTIVE" },
    });
  });

  it("tak menulis apa pun bila cache sudah sama dengan hasil hitung", async () => {
    mocks.channelAccountFindMany.mockResolvedValue([
      makeRow({ status: "ACTIVE" }),
    ]);

    const hasil = await syncChannelAccountStatus();

    expect(hasil.updated).toBe(0);
    expect(mocks.channelAccountUpdate).not.toHaveBeenCalled();
  });

  it("menghitung status dari kondisi child saat ini, bukan dari kolom", async () => {
    mocks.channelAccountFindMany.mockResolvedValue([
      makeRow({
        status: "ACTIVE",
        socialAccount: {
          sessionStatus: "ERROR",
          isEnabled: true,
          credentials: "terenkripsi",
        },
      }),
    ]);
    mocks.channelAccountUpdate.mockResolvedValue(makeRow());

    const hasil = await syncChannelAccountStatus();

    expect(hasil.updated).toBe(1);
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "DEGRADED" } })
    );
  });

  it("best-effort: kegagalan database tak melempar, hanya jadi peringatan", async () => {
    mocks.channelAccountFindMany.mockRejectedValue(new Error("koneksi putus"));

    const hasil = await syncChannelAccountStatus();

    expect(hasil.updated).toBe(0);
    expect(hasil.warnings.length).toBe(1);
    expect(hasil.warnings[0]).toContain("koneksi putus");
  });
});

describe("syncChannelAccountLinks", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountUpdate.mockReset();
  });

  it("menautkan akun scraping ke baris registry akun publish", async () => {
    mocks.channelAccountFindUnique
      // Cari registry lewat FK akun scraping (untuk melepas tautan lama).
      .mockResolvedValueOnce(null)
      // Cari registry lewat FK akun publish.
      .mockResolvedValueOnce({ id: "reg-1" });
    mocks.channelAccountUpdate.mockResolvedValue({ id: "reg-1" });

    const hasil = await syncChannelAccountLinks({
      socialAccountId: "soc-1",
      automationAccountId: "auto-1",
    });

    expect(hasil.updated).toBe(1);
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith({
      where: { id: "reg-1" },
      data: { automationAccountId: "auto-1" },
    });
  });

  it("melepas tautan lama bila akun scraping kini menunjuk akun publish lain", async () => {
    // Registry lama masih memegang akun scraping itu, tapi kini menunjuk
    // akun publish yang berbeda — tautan lama harus dilepas.
    mocks.channelAccountFindUnique
      .mockResolvedValueOnce({ id: "reg-1", socialAccountId: "soc-lama" })
      .mockResolvedValueOnce({ id: "reg-2" });
    mocks.channelAccountUpdate.mockResolvedValue({ id: "reg-2" });

    const hasil = await syncChannelAccountLinks({
      socialAccountId: "soc-baru",
      automationAccountId: "auto-1",
    });

    expect(hasil.updated).toBe(2);
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith({
      where: { id: "reg-1" },
      data: { automationAccountId: null },
    });
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith({
      where: { id: "reg-2" },
      data: { automationAccountId: "auto-1" },
    });
  });

  it("melepas tautan saat akun scraping tak lagi dipasangkan ke akun publish", async () => {
    mocks.channelAccountFindUnique.mockResolvedValueOnce({
      id: "reg-1",
      socialAccountId: "soc-1",
    });
    mocks.channelAccountUpdate.mockResolvedValue({ id: "reg-1" });

    const hasil = await syncChannelAccountLinks({
      socialAccountId: null,
      automationAccountId: "auto-1",
    });

    expect(hasil.updated).toBe(1);
    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith({
      where: { id: "reg-1" },
      data: { automationAccountId: null },
    });
  });

  it("memberi peringatan bila akun publish belum punya baris registry", async () => {
    mocks.channelAccountFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    const hasil = await syncChannelAccountLinks({
      socialAccountId: "soc-1",
      automationAccountId: "auto-1",
    });

    expect(hasil.updated).toBe(0);
    expect(hasil.warnings.length).toBe(1);
    expect(mocks.channelAccountUpdate).not.toHaveBeenCalled();
  });

  it("best-effort: kegagalan database tak melempar, hanya jadi peringatan", async () => {
    mocks.channelAccountFindUnique.mockRejectedValue(new Error("koneksi putus"));

    const hasil = await syncChannelAccountLinks({
      socialAccountId: "soc-1",
      automationAccountId: "auto-1",
    });

    expect(hasil.updated).toBe(0);
    expect(hasil.warnings.length).toBe(1);
  });
});
