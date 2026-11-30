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

  it("dedup ditegakkan lewat evidenceKey meski evidenceUrl NULL", async () => {
    // `evidenceUrl` sengaja NULL: di Postgres NULL != NULL sehingga unique
    // compound lama (platform, username, evidenceUrl) tidak pernah menolak
    // duplikat. Sekarang dedup memakai `evidenceKey` (non-null, satu unique).
    const payload = {
      platform: "TEST_PLATFORM",
      username: "user_test",
      evidenceText: "uji dedup",
      evidenceChannel: "POST",
      evidenceUrl: null as string | null,
      evidenceKey: "testkey|user_test|POST|uji dedup",
      role: "PEMILIK_PROYEK",
    };
    let firstId: string | null = null;
    try {
      const first = await prisma.projectSignal.create({ data: payload });
      firstId = first.id;
      // Insert kedua dengan key yang sama WAJIB gagal (unique violation).
      await expect(prisma.projectSignal.create({ data: payload })).rejects.toThrow();
    } finally {
      // Bersihkan sisa uji walau assertion gagal di tengah.
      await prisma.projectSignal.deleteMany({
        where: { evidenceKey: payload.evidenceKey },
      });
      if (firstId) {
        await prisma.projectSignal.deleteMany({ where: { id: firstId } });
      }
    }
  });

  it("evidenceUrl boleh NULL tanpa melanggar unique", async () => {
    // Dua signal berbeda (key berbeda) dengan evidenceUrl sama-sama NULL
    // harus tetap bisa tersimpan.
    const base = {
      platform: "TEST_PLATFORM",
      username: "user_null_url",
      evidenceText: "uji url null",
      evidenceChannel: "COMMENT",
      evidenceUrl: null as string | null,
      role: "KONTRAKTOR",
    };
    const keyA = "testkey|user_null_url|COMMENT|uji url null|a";
    const keyB = "testkey|user_null_url|COMMENT|uji url null|b";
    try {
      const a = await prisma.projectSignal.create({ data: { ...base, evidenceKey: keyA } });
      const b = await prisma.projectSignal.create({ data: { ...base, evidenceKey: keyB } });
      expect(a.evidenceUrl).toBeNull();
      expect(b.evidenceUrl).toBeNull();
    } finally {
      await prisma.projectSignal.deleteMany({
        where: { evidenceKey: { in: [keyA, keyB] } },
      });
    }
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

    // Tipe & nullable kolom baru ScrapedLeadProfile.
    const newCols = await prisma.$queryRaw<
      Array<{ column_name: string; data_type: string; is_nullable: string }>
    >`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'scraped_lead_profiles'
        AND column_name IN ('roleLabel','projectSignalId','watchId','locationText','lastSignalSeenAt')
      ORDER BY column_name`;
    expect(newCols.length).toBe(5);
    for (const col of newCols) {
      expect(col.is_nullable).toBe("YES");
      expect(["text", "timestamp with time zone", "timestamp without time zone"]).toContain(
        col.data_type,
      );
    }

    // Index wajib: 1 unique (evidenceKey) + 3 index query + pkey.
    // Assertion sengaja TIDAK memakai daftar tertutup, agar test tidak rapuh
    // saat index lain ditambahkan.
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'project_signals'
      ORDER BY indexname`;
    const names = indexes.map((i) => i.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "project_signals_pkey",
        "project_signals_evidenceKey_key",
        "project_signals_platform_intentScore_idx",
        "project_signals_watchId_idx",
        "project_signals_leadProfileId_idx",
      ]),
    );
    expect(names.length).toBeGreaterThanOrEqual(5);
    // Unique lama (platform, username, evidenceUrl) harus sudah dibuang.
    expect(names).not.toContain("project_signals_platform_username_evidenceUrl_key");

    // Kolom evidenceKey harus non-null bertipe text di DB.
    const evidenceKeyCols = await prisma.$queryRaw<
      Array<{ column_name: string; data_type: string; is_nullable: string }>
    >`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'project_signals'
        AND column_name = 'evidenceKey'`;
    expect(evidenceKeyCols.length).toBe(1);
    expect(evidenceKeyCols[0].is_nullable).toBe("NO");
    expect(evidenceKeyCols[0].data_type).toBe("text");

    // FK ke project_watches harus SET NULL (bukan CASCADE) saat watch dihapus.
    const fk = await prisma.$queryRaw<Array<{ confdeltype: string }>>`
      SELECT confdeltype FROM pg_constraint
      WHERE conname = 'project_signals_watchId_fkey'`;
    expect(fk.map((f) => f.confdeltype)).toEqual(["n"]);

    // Relasi Prisma: watch dihapus -> signal tetap ada dengan watchId null.
    const watch = await prisma.projectWatch.create({
      data: { name: "uji watch", keyword: "bangun rumah" },
    });
    let signalId: string | null = null;
    try {
      const signal = await prisma.projectSignal.create({
        data: {
          watchId: watch.id,
          platform: "TEST_PLATFORM",
          username: "user_relasi",
          evidenceText: "uji",
          evidenceChannel: "POST",
          evidenceUrl: "https://contoh.test/bukti-relasi",
          evidenceKey: "testkey|user_relasi|POST|uji|relasi",
          role: "KONTRAKTOR",
        },
      });
      signalId = signal.id;
      await prisma.projectWatch.delete({ where: { id: watch.id } });
      const orphan = await prisma.projectSignal.findUnique({ where: { id: signal.id } });
      expect(orphan?.watchId).toBeNull();
    } finally {
      if (signalId) {
        await prisma.projectSignal.deleteMany({ where: { id: signalId } });
      }
      await prisma.projectWatch.deleteMany({ where: { id: watch.id } });
    }
  });
});
