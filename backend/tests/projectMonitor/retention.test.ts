import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { purgeStaleSignals } from "@/services/projectMonitor/retention.service";

const PLATFORM_UJI = "TEST_PM_RETENTION";

afterAll(async () => {
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("purgeStaleSignals", () => {
  it(" menghapus signal lama yang belum jadi prospek", async () => {
    const lama = new Date("2026-01-01T00:00:00.000Z");
    await prisma.projectSignal.create({
      data: {
        platform: PLATFORM_UJI,
        username: "lama_bukan_prospek",
        evidenceText: "uji",
        evidenceChannel: "POST",
        evidenceKey: `${PLATFORM_UJI}:lama_bukan_prospek:POST:uji`,
        role: "KOMENTATOR",
        lastSeenAt: lama,
        createdAt: lama,
      },
    });

    await purgeStaleSignals();

    const sisa = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "lama_bukan_prospek" },
    });
    expect(sisa).toBeNull();
  });

  it(" menjaga signal lama yang sudah jadi prospek", async () => {
    const lama = new Date("2026-01-01T00:00:00.000Z");
    const lead = await prisma.scrapedLeadProfile.create({
      data: { platform: PLATFORM_UJI, username: "lama_prospek" },
    });
    await prisma.projectSignal.create({
      data: {
        platform: PLATFORM_UJI,
        username: "lama_prospek",
        evidenceText: "uji",
        evidenceChannel: "POST",
        evidenceKey: `${PLATFORM_UJI}:lama_bukan_prospek:POST:uji`,
        role: "KOMENTATOR",
        lastSeenAt: lama,
        createdAt: lama,
        leadProfileId: lead.id,
      },
    });

    await purgeStaleSignals();

    const sisa = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "lama_prospek" },
    });
    expect(sisa).not.toBeNull();
  });
});
