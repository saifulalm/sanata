import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { persistDiscoveredItems, listSignals } from "@/services/projectMonitor/service";

const PLATFORM_UJI = "TEST_PM_E2E";

afterAll(async () => {
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("alur pantauan proyek end-to-end", () => {
  it(" menyimpan, memfilter, dan mengexpos signal dengan benar", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "pemilik",
          displayName: "Bu Sari",
          profileUrl: null,
          evidenceText: "Renovasi rumah saya, budget renovasi 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@pemilik/post/1",
          publishedAt: null,
        },
        {
          platform: PLATFORM_UJI,
          username: "komentator",
          displayName: null,
          profileUrl: null,
          evidenceText: "Bikin rumah 100 jt bisa ga?",
          evidenceChannel: "COMMENT",
          evidenceUrl: "https://www.threads.net/@orang/post/2",
          publishedAt: null,
        },
        {
          platform: PLATFORM_UJI,
          username: "berita",
          displayName: null,
          profileUrl: null,
          evidenceText: "10 tips bangun rumah murah untuk pemula",
          evidenceChannel: "ARTICLE",
          evidenceUrl: "https://contoh.id/berita",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.signalCreated).toBe(2);
    expect(hasil.skipped).toBe(1);

    const list = await listSignals({
      platform: PLATFORM_UJI,
      limit: 50,
      offset: 0,
    });
    expect(list.total).toBe(2);
    // Diurutkan skor descending.
    expect(list.data[0].intentScore).toBeGreaterThanOrEqual(
      list.data[1].intentScore
    );
  });

  it(" menyimpan peran yang benar untuk pemilik proyek", async () => {
    const list = await listSignals({
      platform: PLATFORM_UJI,
      role: "PEMILIK_PROYEK",
      limit: 50,
      offset: 0,
    });
    expect(list.total).toBeGreaterThan(0);
  });
});
