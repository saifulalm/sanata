/**
 * REGRESI DEADLINE RUN.
 *
 * Run yang melewati deadline harus BERHENTI, menyimpan hasil parsial dari
 * sumber yang sudah selesai, dan menandai sumber yang belum selesai sebagai
 * ERROR — bukan menggagalkan seluruh run.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    projectWatch: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

// Mock sebagian: `collectSourceOutcomes` dikendalikan test, tapi
// `DEFAULT_RUN_DEADLINE_MS` diambil dari modul asli — supaya angka
// deadline hanya punya satu sumber kebenaran (tidak ditulis ulang di test).
vi.mock("@/services/projectMonitor/discovery", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/services/projectMonitor/discovery")
  >();
  return {
    ...actual,
    collectSourceOutcomes: vi.fn(),
  };
});

vi.mock("@/services/projectMonitor/service", () => ({
  persistDiscoveredItems: vi.fn(),
}));

vi.mock("@/services/projectMonitor/retention.service", () => ({
  purgeStaleSignals: vi.fn(),
}));

vi.mock("@/lib/socket", () => ({
  emitProjectMonitorProgress: vi.fn(),
}));

vi.mock("@/services/projectMonitor/signals", () => ({
  deriveTags: vi.fn(() => ["bangunrumah"]),
}));

import { prisma } from "@/lib/prisma";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import { persistDiscoveredItems } from "@/services/projectMonitor/service";
import { purgeStaleSignals } from "@/services/projectMonitor/retention.service";
import { runProjectWatch } from "@/services/projectMonitor/scheduler";

describe("runProjectWatch — deadline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.projectWatch.findUnique).mockResolvedValue({
      id: "w1",
      name: "Bangun Rumah",
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
    } as never);
    vi.mocked(persistDiscoveredItems).mockResolvedValue({
      signalCreated: 1,
      leadCreated: 0,
      signalUpdated: 0,
      leadUpdated: 0,
      skipped: 0,
    } as never);
    vi.mocked(purgeStaleSignals).mockResolvedValue(0 as never);
  });

  it("menjalankan discovery dengan deadline yang diminta", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [],
    });

    await runProjectWatch("w1", { deadlineMs: 60_000 });

    expect(collectSourceOutcomes).toHaveBeenCalledWith(
      expect.objectContaining({ deadlineMs: 60_000 }),
    );
  });

  it("memakai deadline default 180 detik bila tak ditentukan", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [],
    });

    await runProjectWatch("w1");

    expect(collectSourceOutcomes).toHaveBeenCalledWith(
      expect.objectContaining({ deadlineMs: 180_000 }),
    );
  });

  it("menyimpan item dari sumber yang sudah selesai meski ada sumber deadline", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [
        {
          platform: "THREADS",
          username: "sarhid17",
          displayName: null,
          profileUrl: null,
          evidenceText: "Rumah saya di Bekasi, minat renovasi dapur",
          evidenceChannel: "POST",
          evidenceUrl: null,
          publishedAt: null,
        },
      ],
      outcomes: [
        {
          label: "Threads #bangunrumah",
          platform: "THREADS",
          status: "OK",
          itemCount: 1,
        },
        {
          label: "Instagram (profil & komentar)",
          platform: "INSTAGRAM",
          status: "ERROR",
          itemCount: 0,
          message: "Sumber melewati batas waktu pencarian.",
        },
      ],
    });

    const hasil = await runProjectWatch("w1", { deadlineMs: 30_000 });

    expect(persistDiscoveredItems).toHaveBeenCalledWith({
      watchId: "w1",
      items: expect.arrayContaining([
        expect.objectContaining({ username: "sarhid17" }),
      ]),
    });
    expect(hasil.outcomes).toHaveLength(2);
    expect(hasil.outcomes.some((o) => o.status === "ERROR")).toBe(true);
  });

  it("berstatus PARTIAL bila ada sumber OK dan ada sumber ERROR", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [
        { label: "Threads", platform: "THREADS", status: "OK", itemCount: 1 },
        {
          label: "Instagram",
          platform: "INSTAGRAM",
          status: "ERROR",
          itemCount: 0,
          message: "deadline",
        },
      ],
    });

    await runProjectWatch("w1");

    expect(prisma.projectWatch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "w1" },
        data: expect.objectContaining({ lastStatus: "PARTIAL" }),
      }),
    );
  });
});
