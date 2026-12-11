/**
 * Test client pantauan proyek sisi browser.
 *
 * Fokus: parameter yang dikirim ke endpoint run harus SELALU sesuai dengan
 * default backend. Kalau frontend mengirim angka sendiri yang berbeda,
 * default backend (yang sengaja diperkecil supaya satu run tak memakan
 * belasan menit) tak pernah berlaku — dan deadline hanya memotong di tengah.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFetch: vi.fn(async () => ({ data: {} })),
}));

vi.mock("@/lib/adminApi.client", () => ({
  adminFetch: mocks.adminFetch,
}));

import { runWatch } from "@/lib/projectMonitorClient";

/** Body JSON yang dikirim pada panggilan terakhir. */
function bodyTerkirim(): Record<string, unknown> {
  const panggilan = mocks.adminFetch.mock.calls.at(-1) as
    | [string, { body: string }]
    | undefined;
  return JSON.parse(panggilan?.[1]?.body ?? "{}");
}

describe("runWatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengirim limit yang sama dengan default backend", async () => {
    await runWatch("watch-1");

    // Default backend (projectMonitor.validator.ts) adalah 4 — angka ini
    // diperkecil dari 10 supaya satu siklus tak memakan belasan menit.
    expect(bodyTerkirim().limit).toBe(4);
  });

  it("menghormati limit eksplisit dari pemanggil", async () => {
    await runWatch("watch-1", { limit: 7 });

    expect(bodyTerkirim().limit).toBe(7);
  });

  it("tidak mengirim deadlineMs sehingga server memakai default resminya", async () => {
    await runWatch("watch-1");

    // Opsi deadline belum dieksposur di UI; server yang memegang default
    // 180 detik. Mengirim nilai dari klien membuat default Meaningless.
    expect(bodyTerkirim().deadlineMs).toBeUndefined();
  });
});
