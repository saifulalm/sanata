/**
 * Test persistensi signal → prospek CRM (Task 6).
 *
 * Test ini memakai database sungguhan (Prisma), sama seperti
 * `schema.test.ts`. Semua data uji memakai platform `TEST_PM` agar tak
 * bertabrakan dengan data asli, dan dibersihkan di `afterAll`.
 */

import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createWatch,
  listSignals,
  listWatches,
  persistDiscoveredItems,
  promoteSignal,
} from "@/services/projectMonitor/service";

/** Platform uji — dipakai agar data uji tak bertabrakan dengan data asli. */
const PLATFORM_UJI = "TEST_PM";

afterAll(async () => {
  await prisma.scrapedLeadProfile.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.projectSignal.deleteMany({ where: { platform: PLATFORM_UJI } });
  await prisma.$disconnect();
});

describe("persistDiscoveredItems", () => {
  it(" menyimpan signal HOT_LEAD sekaligus membuat prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "pemilik_rumah",
          displayName: "Pak Budi",
          profileUrl: "https://www.threads.net/@pemilik_rumah",
          evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@pemilik_rumah/post/abc",
          publishedAt: new Date("2026-12-01T00:00:00.000Z"),
        },
      ],
    });

    expect(hasil.signalCreated).toBe(1);
    expect(hasil.leadCreated).toBe(1);

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "pemilik_rumah" },
    });
    expect(signal?.intentLabel).toBe("HOT_LEAD");
    expect(signal?.leadProfileId).toBeTruthy();
    expect(signal?.role).toBe("PEMILIK_PROYEK");

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "pemilik_rumah" },
    });
    expect(lead?.roleLabel).toBe("PEMILIK_PROYEK");
    expect(lead?.intentLabel).toBe("HOT_LEAD");
  });

  it(" menyimpan signal GENERAL_DISCUSSION tanpa membuat prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "orang_biasa",
          displayName: null,
          profileUrl: null,
          evidenceText: "Butuh tukang cat rumah, berapa biayanya?",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@orang_biasa/post/xyz",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.signalCreated).toBe(1);
    expect(hasil.leadCreated).toBe(0);

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "orang_biasa" },
    });
    expect(lead).toBeNull();
  });

  it(" melewati item yang bukan signal", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "penulis_berita",
          displayName: null,
          profileUrl: null,
          evidenceText: "10 tips bangun rumah murah untuk pemula",
          evidenceChannel: "ARTICLE",
          evidenceUrl: "https://contoh.id/berita",
          publishedAt: null,
        },
      ],
    });

    expect(hasil.skipped).toBe(1);
    expect(hasil.signalCreated).toBe(0);
  });

  it(" menyimpan artikel berita tanpa pernah mempromosikan jadi prospek", async () => {
    // Regresi (2026-12-01): artikel berita yang LOLOS gerbang signal
    // ("Perkiraan Biaya Bangun Rumah Impian Tipe 70 ... Rp1 Miliar",
    // skor 65 = HOT_LEAD) sebelumnya jadi prospek CRM palsu — identitasnya
    // cuma host URL, bukan orang.
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "artikel_berita",
          displayName: null,
          profileUrl: null,
          evidenceText:
            "Perkiraan Biaya Bangun Rumah Impian Tipe 70 di Desa Capai Rp1 Miliar",
          evidenceChannel: "ARTICLE",
          evidenceUrl: "https://contoh.id/artikel/biaya-bangun",
          publishedAt: null,
        },
      ],
    });

    // Sinyal tetap tersimpan (admin bisa lihat aktivitas konstruksi) ...
    expect(hasil.signalCreated).toBe(1);
    // ... tapi TIDAK pernah jadi prospek.
    expect(hasil.leadCreated).toBe(0);

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "artikel_berita" },
    });
    expect(lead).toBeNull();
  });

  it(" tidak menggandakan saat dijalankan berulang", async () => {
    const item = {
      platform: PLATFORM_UJI,
      username: "berulang",
      displayName: null,
      profileUrl: null,
      evidenceText: "Sudah pondasi rumah saya minggu ini",
      evidenceChannel: "POST" as const,
      evidenceUrl: "https://www.threads.net/@berulang/post/ulang",
      publishedAt: null,
    };

    await persistDiscoveredItems({ watchId: null, items: [item] });
    const kedua = await persistDiscoveredItems({ watchId: null, items: [item] });

    expect(kedua.signalCreated).toBe(0);
    expect(kedua.signalUpdated).toBe(1);

    const total = await prisma.projectSignal.count({
      where: { platform: PLATFORM_UJI, username: "berulang" },
    });
    expect(total).toBe(1);
  });

  it(" tidak mengambil kontak dari teks bukti", async () => {
    await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "kaptains",
          displayName: null,
          profileUrl: null,
          evidenceText: "Hubungi 0812-9999-8888 untuk jasa bangun rumah",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@kaptains/post/kontak",
          publishedAt: null,
        },
      ],
    });

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "kaptains" },
    });
    expect(lead?.extractedWhatsapp).toBeNull();

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "kaptains" },
    });
    expect(signal?.whatsapp).toBeNull();
  });

  it(" mengambil kontak dari bio (sumber kontak yang sah)", async () => {
    await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "pemilik_bio",
          displayName: null,
          profileUrl: "https://www.instagram.com/pemilik_bio/",
          evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
          evidenceChannel: "BIO",
          evidenceUrl: "https://www.instagram.com/pemilik_bio/",
          publishedAt: null,
          bioText: "Konsultasi proyek 0812-3456-7890",
        },
      ],
    });

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "pemilik_bio" },
    });
    expect(lead?.extractedWhatsapp).toBe("6281234567890");
  });

  it(" menormalkan teks bukti saat menghitung kunci dedup", async () => {
    const dasar = {
      platform: PLATFORM_UJI,
      username: "normalisasi",
      displayName: null,
      profileUrl: null,
      evidenceChannel: "POST" as const,
      evidenceUrl: null,
      publishedAt: null,
    };

    await persistDiscoveredItems({
      watchId: null,
      items: [
        { ...dasar, evidenceText: "Sudah pondasi rumah saya   minggu ini" },
      ],
    });
    const kedua = await persistDiscoveredItems({
      watchId: null,
      items: [
        { ...dasar, evidenceText: "  sudah pondasi RUMAH saya minggu ini  " },
      ],
    });

    expect(kedua.signalCreated).toBe(0);
    expect(kedua.signalUpdated).toBe(1);
  });

  it(" menyimpan signal dari watch yang diberikan", async () => {
    const watch = await prisma.projectWatch.create({
      data: { name: "watch uji persistensi", keyword: "bangun rumah" },
    });

    try {
      await persistDiscoveredItems({
        watchId: watch.id,
        items: [
          {
            platform: PLATFORM_UJI,
            username: "terikat_watch",
            displayName: null,
            profileUrl: null,
            evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
            evidenceChannel: "POST",
            evidenceUrl: "https://www.threads.net/@terikat_watch/post/1",
            publishedAt: null,
          },
        ],
      });

      const signal = await prisma.projectSignal.findFirst({
        where: { platform: PLATFORM_UJI, username: "terikat_watch" },
      });
      expect(signal?.watchId).toBe(watch.id);
    } finally {
      await prisma.projectWatch.delete({ where: { id: watch.id } });
    }
  });
});

describe("promoteSignal", () => {
  it(" promoting signal GENERAL_DISCUSSION menjadi prospek", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "naik_kelas",
          displayName: null,
          profileUrl: null,
          evidenceText: "Butuh tukang cat rumah, berapa biayanya?",
          evidenceChannel: "COMMENT",
          evidenceUrl: "https://www.threads.net/@orang/post/komentar",
          publishedAt: null,
        },
      ],
    });
    expect(hasil.leadCreated).toBe(0);

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "naik_kelas" },
    });
    expect(signal).not.toBeNull();

    const promoted = await promoteSignal(signal!.id);
    expect(promoted.leadId).toBeTruthy();

    const lead = await prisma.scrapedLeadProfile.findFirst({
      where: { platform: PLATFORM_UJI, username: "naik_kelas" },
    });
    expect(lead).not.toBeNull();
    expect(lead?.projectSignalId).toBe(signal!.id);

    // Signal kini tertaut ke prospek.
    const setelah = await prisma.projectSignal.findUnique({ where: { id: signal!.id } });
    expect(setelah?.leadProfileId).toBe(promoted.leadId);
  });

  it(" promoting signal yang sudah jadi prospek bersifat idempoten", async () => {
    const hasil = await persistDiscoveredItems({
      watchId: null,
      items: [
        {
          platform: PLATFORM_UJI,
          username: "idempoten_promosi",
          displayName: null,
          profileUrl: null,
          evidenceText: "Renovasi rumah saya, budget 350 juta, sudah pondasi",
          evidenceChannel: "POST",
          evidenceUrl: "https://www.threads.net/@idempoten_promosi/post/1",
          publishedAt: null,
        },
      ],
    });
    expect(hasil.leadCreated).toBe(1);

    const signal = await prisma.projectSignal.findFirst({
      where: { platform: PLATFORM_UJI, username: "idempoten_promosi" },
    });

    const pertama = await promoteSignal(signal!.id);
    const kedua = await promoteSignal(signal!.id);
    expect(kedua.leadId).toBe(pertama.leadId);

    const total = await prisma.scrapedLeadProfile.count({
      where: { platform: PLATFORM_UJI, username: "idempoten_promosi" },
    });
    expect(total).toBe(1);
  });

  it(" promoting signal tak dikenal melempar error", async () => {
    await expect(promoteSignal("tidak-ada-id-ini")).rejects.toThrow();
  });
});

describe("createWatch & listWatches", () => {
  it(" membuat watch dengan tag turunan & handle ternormalisasi", async () => {
    const watch = (await createWatch({
      name: "watch uji",
      keyword: "bangun rumah",
      instagramHandles: ["@SudutSipil", "sudutsipil", "@abc"],
    })) as { id: string; tags: string[]; instagramHandles: string[] };

    try {
      expect(watch.tags).toContain("bangunrumah");
      // Handle dinormalisasi (tanpa "@", lowercase) & di-dedup.
      expect(watch.instagramHandles).toEqual(["sudutsipil", "abc"]);

      const semua = (await listWatches()) as Array<{ id: string }>;
      expect(semua.some((row) => row.id === watch.id)).toBe(true);
    } finally {
      await prisma.projectWatch.delete({ where: { id: watch.id } });
    }
  });
});

describe("listSignals", () => {  it(" menyaring berdasarkan platform & label intensi", async () => {
    const { data, total } = await listSignals({
      platform: PLATFORM_UJI,
      intentLabel: "HOT_LEAD",
      limit: 100,
      offset: 0,
    });

    expect(total).toBeGreaterThan(0);
    expect(data.length).toBeGreaterThan(0);
    for (const row of data as Array<{ platform: string; intentLabel: string }>) {
      expect(row.platform).toBe(PLATFORM_UJI);
      expect(row.intentLabel).toBe("HOT_LEAD");
    }
  });

  it(" memberi total konsisten dengan jumlah data saat tanpa pagination", async () => {
    const semua = await listSignals({ limit: 500, offset: 0 });
    expect(semua.total).toBeGreaterThanOrEqual(semua.data.length);
  });
});
