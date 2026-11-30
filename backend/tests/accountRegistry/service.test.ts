import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test service registry akun terpadu dengan Prisma yang di-mock — tanpa DB.
 *
 * Fokus yang diuji:
 * - status gabungan yang dikirim ke klien **dihitung** dari child, bukan
 *   dibaca dari kolom `status` (kolom itu hanya cache dan boleh basi);
 * - kapabilitas dihitung dengan aturan yang sama;
 * - CRUD registry + attach/detach uphold aturan "satu baris legacy = satu
 *   baris registry";
 * - ringkasan selalu konsisten dengan isi daftar.
 */

/** Mock Prisma di-hoist — `vi.mock` dipindahkan ke atas file. */
const mocks = vi.hoisted(() => ({
  channelAccountFindMany: vi.fn(),
  channelAccountFindUnique: vi.fn(),
  channelAccountCreate: vi.fn(),
  channelAccountUpdate: vi.fn(),
  channelAccountDelete: vi.fn(),
  socialAccountFindUnique: vi.fn(),
  socialAutomationAccountFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channelAccount: {
      findMany: mocks.channelAccountFindMany,
      findUnique: mocks.channelAccountFindUnique,
      create: mocks.channelAccountCreate,
      update: mocks.channelAccountUpdate,
      delete: mocks.channelAccountDelete,
    },
    socialAccount: {
      findUnique: mocks.socialAccountFindUnique,
    },
    socialAutomationAccount: {
      findUnique: mocks.socialAutomationAccountFindUnique,
    },
  },
}));

import {
  createChannelAccount,
  deleteChannelAccount,
  getChannelAccountSummary,
  listChannelAccounts,
  updateChannelAccount,
  validateAttach,
} from "@/services/accountRegistry/service";
import { ApiError } from "@/utils/ApiError";

/** Baris registry minimal dengan child publish yang sehat. */
function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "reg-1",
    platform: "INSTAGRAM",
    username: "sanata",
    displayName: "Sanata",
    label: "Akun utama",
    status: "DISCONNECTED",
    origin: "manual",
    notes: null,
    socialAccountId: "soc-1",
    automationAccountId: null,
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-02T00:00:00Z"),
    socialAccount: {
      id: "soc-1",
      sessionStatus: "CONNECTED",
      isEnabled: true,
      credentials: "terenkripsi",
    },
    automationAccount: null,
    broadcastConnections: [],
    ...overrides,
  };
}

describe("listChannelAccounts", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountCreate.mockReset();
    mocks.channelAccountUpdate.mockReset();
    mocks.channelAccountDelete.mockReset();
    mocks.socialAccountFindUnique.mockReset();
    mocks.socialAutomationAccountFindUnique.mockReset();
  });

  it("menghitung status saat baca, bukan memakai nilai kolom", async () => {
    // Kolom masih DISCONNECTED (cache basi) tapi sesi publish-nya sehat —
    // yang harus dikirim ke klien adalah hasil hitung.
    mocks.channelAccountFindMany.mockResolvedValue([makeRow()]);

    const [view] = await listChannelAccounts();

    expect(view.status).toBe("ACTIVE");
    expect(view.storedStatus).toBe("DISCONNECTED");
    expect(view.capabilities.canPublish).toBe(true);
    expect(view.capabilities.canScrape).toBe(false);
  });

  it("menyaring status di memori karena statusnya dihitung", async () => {
    mocks.channelAccountFindMany.mockResolvedValue([
      makeRow({ id: "reg-1", username: "a" }),
      makeRow({
        id: "reg-2",
        username: "b",
        socialAccount: null,
        socialAccountId: null,
      }),
    ]);

    const hasil = await listChannelAccounts({ status: "ACTIVE" });

    // reg-2 tak punya tautan sama sekali → DISCONNECTED.
    expect(hasil.map((v) => v.id)).toEqual(["reg-1"]);
  });

  it("memakai filter platform di query SQL", async () => {
    mocks.channelAccountFindMany.mockResolvedValue([]);

    await listChannelAccounts({ platform: "INSTAGRAM" });

    expect(mocks.channelAccountFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { platform: "INSTAGRAM" } })
    );
  });
});

describe("createChannelAccount", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountCreate.mockReset();
    mocks.channelAccountUpdate.mockReset();
    mocks.channelAccountDelete.mockReset();
    mocks.socialAccountFindUnique.mockReset();
    mocks.socialAutomationAccountFindUnique.mockReset();
  });

  it("menolak username yang sudah dipakai di platform yang sama", async () => {
    mocks.channelAccountFindUnique.mockResolvedValue({ id: "reg-9" });

    await expect(
      createChannelAccount({ platform: "INSTAGRAM", username: " sanata " })
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("membuat baris dengan origin manual", async () => {
    mocks.channelAccountFindUnique.mockResolvedValue(null);
    mocks.channelAccountCreate.mockResolvedValue(
      makeRow({ socialAccount: null, socialAccountId: null })
    );

    const view = await createChannelAccount({
      platform: "INSTAGRAM",
      username: " sanata ",
    });

    expect(mocks.channelAccountCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: "INSTAGRAM",
          username: "sanata",
          origin: "manual",
        }),
      })
    );
    expect(view.status).toBe("DISCONNECTED");
  });
});

describe("updateChannelAccount", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountCreate.mockReset();
    mocks.channelAccountUpdate.mockReset();
    mocks.channelAccountDelete.mockReset();
    mocks.socialAccountFindUnique.mockReset();
    mocks.socialAutomationAccountFindUnique.mockReset();
  });

  it("menolak attach dengan platform tidak cocok dan tak menulis apa pun", async () => {
    mocks.channelAccountFindUnique.mockResolvedValueOnce({
      id: "reg-1",
      platform: "INSTAGRAM",
      socialAccountId: null,
      automationAccountId: null,
    });
    mocks.socialAccountFindUnique.mockResolvedValueOnce({
      id: "soc-2",
      platform: "THREADS",
      channelAccount: null,
    });

    await expect(
      updateChannelAccount("reg-1", { socialAccountId: "soc-2" })
    ).rejects.toBeInstanceOf(ApiError);

    expect(mocks.channelAccountUpdate).not.toHaveBeenCalled();
  });

  it("menolak target yang sudah tertaut ke registry lain", async () => {
    mocks.channelAccountFindUnique.mockResolvedValueOnce({
      id: "reg-1",
      platform: "INSTAGRAM",
      socialAccountId: null,
      automationAccountId: null,
    });
    mocks.socialAccountFindUnique.mockResolvedValueOnce({
      id: "soc-2",
      platform: "INSTAGRAM",
      channelAccount: { id: "reg-2" },
    });

    await expect(
      updateChannelAccount("reg-1", { socialAccountId: "soc-2" })
    ).rejects.toBeInstanceOf(ApiError);

    expect(mocks.channelAccountUpdate).not.toHaveBeenCalled();
  });

  it("melepas tautan dengan mengirim null", async () => {
    mocks.channelAccountFindUnique.mockResolvedValueOnce({
      id: "reg-1",
      platform: "INSTAGRAM",
      socialAccountId: "soc-1",
      automationAccountId: null,
    });
    mocks.channelAccountUpdate.mockResolvedValue(
      makeRow({ socialAccount: null, socialAccountId: null })
    );

    await updateChannelAccount("reg-1", { socialAccountId: null });

    expect(mocks.channelAccountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "reg-1" },
        data: expect.objectContaining({ socialAccountId: null }),
      })
    );
  });
});

describe("deleteChannelAccount", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountCreate.mockReset();
    mocks.channelAccountUpdate.mockReset();
    mocks.channelAccountDelete.mockReset();
    mocks.socialAccountFindUnique.mockReset();
    mocks.socialAutomationAccountFindUnique.mockReset();
  });

  it("menghapus baris registry dan mengembalikan id-nya", async () => {
    mocks.channelAccountFindUnique.mockResolvedValue({ id: "reg-1" });
    mocks.channelAccountDelete.mockResolvedValue({ id: "reg-1" });

    await expect(deleteChannelAccount("reg-1")).resolves.toEqual({ id: "reg-1" });
  });

  it("menolak menghapus baris yang tak ada", async () => {
    mocks.channelAccountFindUnique.mockResolvedValue(null);

    await expect(deleteChannelAccount("reg-x")).rejects.toBeInstanceOf(ApiError);
    expect(mocks.channelAccountDelete).not.toHaveBeenCalled();
  });
});

describe("getChannelAccountSummary", () => {
  beforeEach(() => {
    mocks.channelAccountFindMany.mockReset();
    mocks.channelAccountFindUnique.mockReset();
    mocks.channelAccountCreate.mockReset();
    mocks.channelAccountUpdate.mockReset();
    mocks.channelAccountDelete.mockReset();
    mocks.socialAccountFindUnique.mockReset();
    mocks.socialAutomationAccountFindUnique.mockReset();
  });

  it("menghitung ringkasan yang sama dengan isi daftar", async () => {
    mocks.channelAccountFindMany.mockResolvedValue([
      makeRow({ id: "reg-1", username: "a" }),
      makeRow({
        id: "reg-2",
        username: "b",
        platform: "WHATSAPP",
        socialAccount: null,
        socialAccountId: null,
      }),
    ]);

    const ringkasan = await getChannelAccountSummary();

    expect(ringkasan.total).toBe(2);
    expect(ringkasan.byStatus.ACTIVE).toBe(1);
    expect(ringkasan.byStatus.DISCONNECTED).toBe(1);
    expect(ringkasan.byPlatform.INSTAGRAM).toBe(1);
    expect(ringkasan.byPlatform.WHATSAPP).toBe(1);
    expect(ringkasan.capabilityCounts.canPublish).toBe(1);
  });
});

describe("validateAttach — kasus tambahan", () => {
  it("menolak target yangplatform-nya kosong", () => {
    const hasil = validateAttach({
      platform: "INSTAGRAM",
      registryId: "reg-1",
      socialTarget: { id: "soc-1", platform: null, ownerId: null },
      automationTarget: null,
    });
    expect(hasil).toEqual({ ok: false, reason: "PLATFORM_TIDAK_COCOK" });
  });
});
