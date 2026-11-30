import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("skema project monitor", () => {
  it("model ProjectWatch tersedia", async () => {
    const count = await prisma.projectWatch.count();
    expect(typeof count).toBe("number");
  });

  it("model ProjectSignal tersedia", async () => {
    const count = await prisma.projectSignal.count();
    expect(typeof count).toBe("number");
  });

  it("kolom baru ScrapedLeadProfile tersedia", async () => {
    const row = await prisma.scrapedLeadProfile.findFirst({
      select: {
        roleLabel: true,
        projectSignalId: true,
        watchId: true,
        locationText: true,
        lastSignalSeenAt: true,
      },
    });
    expect(
      row === null || row.roleLabel === null || typeof row.roleLabel === "string",
    ).toBe(true);
  });

  it("unique (platform, username, evidenceUrl) ditegakkan", async () => {
    // `evidenceUrl` sengaja diisi: di Postgres NULL != NULL sehingga baris dengan
    // evidenceUrl NULL tidak dianggap duplikat oleh unique index.
    const payload = {
      platform: "TEST_PLATFORM",
      username: "user_test",
      evidenceText: "uji",
      evidenceChannel: "POST",
      evidenceUrl: "https://contoh.test/bukti-1",
      role: "PEMILIK_PROYEK",
    };
    const first = await prisma.projectSignal.create({ data: payload });
    await expect(prisma.projectSignal.create({ data: payload })).rejects.toThrow();
    await prisma.projectSignal.delete({ where: { id: first.id } });
  });

  it("tabel, kolom, index, dan FK project monitor sesuai brief", async () => {
    // Cek langsung ke DB agar migrasi yang salah nama kolom/tabel/index ketahuan.
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('project_watches', 'project_signals')
      ORDER BY table_name`;
    expect(tables.map((t) => t.table_name)).toEqual([
      "project_signals",
      "project_watches",
    ]);

    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'scraped_lead_profiles'
        AND column_name IN ('roleLabel','projectSignalId','watchId','locationText','lastSignalSeenAt')
      ORDER BY column_name`;
    expect(columns.map((c) => c.column_name)).toEqual([
      "lastSignalSeenAt",
      "locationText",
      "projectSignalId",
      "roleLabel",
      "watchId",
    ]);

    // Index wajib: unique (platform, username, evidenceUrl) + 3 index query.
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'project_signals'
      ORDER BY indexname`;
    expect(indexes.map((i) => i.indexname)).toEqual([
      "project_signals_leadProfileId_idx",
      "project_signals_pkey",
      "project_signals_platform_intentScore_idx",
      "project_signals_platform_username_evidenceUrl_key",
      "project_signals_watchId_idx",
    ]);

    // FK ke project_watches harus SET NULL (bukan CASCADE) saat watch dihapus.
    const fk = await prisma.$queryRaw<Array<{ confdeltype: string }>>`
      SELECT confdeltype FROM pg_constraint
      WHERE conname = 'project_signals_watchId_fkey'`;
    expect(fk.map((f) => f.confdeltype)).toEqual(["n"]);

    // Relasi Prisma: watch dihapus -> signal tetap ada dengan watchId null.
    const watch = await prisma.projectWatch.create({
      data: { name: "uji watch", keyword: "bangun rumah" },
    });
    const signal = await prisma.projectSignal.create({
      data: {
        watchId: watch.id,
        platform: "TEST_PLATFORM",
        username: "user_relasi",
        evidenceText: "uji",
        evidenceChannel: "POST",
        evidenceUrl: "https://contoh.test/bukti-relasi",
        role: "KONTRAKTOR",
      },
    });
    await prisma.projectWatch.delete({ where: { id: watch.id } });
    const orphan = await prisma.projectSignal.findUnique({ where: { id: signal.id } });
    expect(orphan?.watchId).toBeNull();
    await prisma.projectSignal.delete({ where: { id: signal.id } });
  });
});
