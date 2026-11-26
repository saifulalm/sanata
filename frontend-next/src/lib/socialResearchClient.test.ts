import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test client promotion hasil riset.
 *
 * Endpoint promotion menjalankan risetnya sendiri di server, jadi client
 * hanya mengirim parameter pencarian — tak ada daftar item yang bisa
 * dimanipulasi dari browser.
 *
 * `adminFetch` dimock karena modul itu membaca cookie browser & memakai
 * `fetch` global; yang diuji di sini adalah bentuk request yang dikirim.
 */

const adminFetchMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/adminApi.client", () => ({
  adminFetch: adminFetchMock,
}));

import { promoteResearchLeads } from "@/lib/socialResearchClient";

/** Hasil promotion dari backend. */
const HASIL = {
  promoted: 2,
  contactsLinked: 2,
  contactsCreated: 1,
  skipped: { NOT_PROMOTABLE: 4, NO_AUTHOR: 1 },
  skippedDetail: [
    {
      url: "https://contoh.id/a",
      reason: "NOT_PROMOTABLE" as const,
      sourceKind: "BING_NEWS",
    },
  ],
};

describe("promoteResearchLeads", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    adminFetchMock.mockResolvedValue({ data: HASIL });
  });

  it("mengirim POST ke endpoint promotion", async () => {
    await promoteResearchLeads({ keyword: "bangun rumah" });

    expect(adminFetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = adminFetchMock.mock.calls[0];
    expect(path).toBe("/social-topics/research/promote-leads");
    expect(init.method).toBe("POST");
  });

  it("mengirim kata kunci yang sudah dipangkas spasi", async () => {
    await promoteResearchLeads({ keyword: "  bangun rumah  " });

    const [, init] = adminFetchMock.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.keyword).toBe("bangun rumah");
  });

  it("tak mengirim daftar id sumber kosong", async () => {
    await promoteResearchLeads({ keyword: "bangun", sourceIds: [] });

    const [, init] = adminFetchMock.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.sourceIds).toBeUndefined();
  });

  it("mengembalikan hasil promotion dari backend", async () => {
    const hasil = await promoteResearchLeads({ keyword: "bangun" });

    expect(hasil.promoted).toBe(2);
    expect(hasil.contactsCreated).toBe(1);
    expect(hasil.skipped.NOT_PROMOTABLE).toBe(4);
  });

  it("memakai batas waktu yang lebih lama daripada timeout bawaan", async () => {
    // Riset multi-sumber butuh waktu jauh lebih lama dari 15 detik.
    await promoteResearchLeads({ keyword: "bangun" });

    const [, init] = adminFetchMock.mock.calls[0];
    expect(init.timeoutMs).toBeGreaterThan(15_000);
  });
});
