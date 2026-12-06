import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("skema cash advance", () => {
  it("model CashAdvance tersedia", async () => {
    const count = await prisma.cashAdvance.count();
    expect(typeof count).toBe("number");
  });

  it("tabel cash_advances dan enum status sesuai brief", async () => {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'cash_advances'`;
    expect(tables.map((t) => t.table_name)).toEqual(["cash_advances"]);

    const enumValues = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'CashAdvanceStatus'
      ORDER BY enumsortorder`;
    expect(enumValues.map((e) => e.enumlabel)).toEqual([
      "DRAFT", "SUBMITTED", "APPROVED_INTERNAL", "REJECTED", "CANCELLED", "CAIR",
    ]);
  });
});

describe("tabel item DBM", () => {
  /** User uji: dibuat sekali dan dipakai ulang antar pengujian. */
  async function buatUserTest(): Promise<string> {
    const user = await prisma.user.create({
      data: {
        name: `Uji Item DBM ${Date.now()}`,
        email: `uji-item-dbm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sanata.local`,
        passwordHash: "uji",
        role: "ADMIN",
      },
      select: { id: true },
    });
    return user.id;
  }

  it("menyimpan item rincian lengkap dengan arah alokasi dan bukti nota", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const dbm = await prisma.cashAdvance.create({
      data: {
        number: `TEST-ITEM-DBM/${Date.now()}`,
        rabId: rab.id,
        percent: 10,
        amount: 1000000,
        contractValue: 10000000,
        requestDate: new Date(),
        status: "DRAFT",
        requestedById: await buatUserTest(),
      },
    });

    const item = await prisma.cashAdvanceItem.create({
      data: {
        cashAdvanceId: dbm.id,
        order: 1,
        itemDate: new Date("2026-11-20T00:00:00Z"),
        description: "Lem Prima D",
        post: "PROJECT",
        category: "PROJECT",
        quantity: 2,
        unit: "Gln",
        unitPrice: 184500,
        total: 369000,
        allocation: "SITE",
        evidence: "001.1/DBM/SNT-RSP-PP",
      },
    });

    expect(item.id).toBeTruthy();
    expect(item.allocation).toBe("SITE");
    expect(String(item.total)).toBe("369000");

    await prisma.cashAdvance.delete({ where: { id: dbm.id } });
  });

  it("menyimpan field tanda tangan dan nomor PDF pada DBM", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const dbm = await prisma.cashAdvance.create({
      data: {
        number: `TEST-ITEM-DBM/META/${Date.now()}`,
        rabId: rab.id,
        percent: 10,
        amount: 1000000,
        contractValue: 10000000,
        requestDate: new Date(),
        status: "DRAFT",
        requestedById: await buatUserTest(),
        documentNumber: `001/DBM/TEST-${Date.now()}`,
        rmDate: new Date("2026-12-03T00:00:00Z"),
        invoiceDueDate: new Date("2026-12-10T00:00:00Z"),
        signerName: "Maulana Hasbi Hambali",
        signerTitle: "Penerima Dana di Lapangan",
        approverName: "Hadi Fathu Masykury",
        directorName: "Rangga Arya Madini",
        signPlace: "Tangerang",
        signatureDate: new Date("2026-12-03T00:00:00Z"),
      },
    });

    expect(dbm.documentNumber).toBeTruthy();
    expect(dbm.signerName).toBe("Maulana Hasbi Hambali");

    await prisma.cashAdvance.delete({ where: { id: dbm.id } });
  });

  it("nomor PDF DBM harus unik", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const nomor = `001/DBM/DUP-${Date.now()}`;
    const base = {
      rabId: rab.id,
      percent: 10,
      amount: 1000000,
      contractValue: 10000000,
      requestDate: new Date(),
      status: "DRAFT" as const,
      requestedById: await buatUserTest(),
    };
    const a = await prisma.cashAdvance.create({
      data: { ...base, number: `TEST-DUP-A/${Date.now()}`, documentNumber: nomor },
    });

    await expect(
      prisma.cashAdvance.create({ data: { ...base, number: `TEST-DUP-B/${Date.now()}`, documentNumber: nomor } }),
    ).rejects.toThrow();

    await prisma.cashAdvance.delete({ where: { id: a.id } });
  });
});

describe("tabel penyesuaian DBM", () => {
  /** User uji: dibuat sekali dan dipakai ulang antar pengujian. */
  async function buatUserTest(): Promise<string> {
    const user = await prisma.user.create({
      data: {
        name: `Uji Penyesuaian DBM ${Date.now()}`,
        email: `uji-adj-dbm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sanata.local`,
        passwordHash: "uji",
        role: "ADMIN",
      },
      select: { id: true },
    });
    return user.id;
  }

  it("menyimpan penyesuaian lengkap dengan arah dan status", async () => {
    const rab = await prisma.rab.findFirst({ select: { id: true } });
    expect(rab).not.toBeNull();
    if (!rab) return;

    const dbm = await prisma.cashAdvance.create({
      data: {
        number: `TEST-ADJ-DBM/${Date.now()}`,
        rabId: rab.id,
        percent: 10,
        amount: 1000000,
        contractValue: 10000000,
        requestDate: new Date(),
        status: "CAIR",
        requestedById: await buatUserTest(),
      },
    });

    const adjustment = await prisma.cashAdvanceAdjustment.create({
      data: {
        number: `TEST-ADJ-DBM/2/${Date.now()}`,
        cashAdvanceId: dbm.id,
        rabId: rab.id,
        direction: "KURANG",
        amount: 250000,
        reason: "Transfer keluar hanya 7,5 juta",
        status: "CAIR",
        requestDate: new Date(),
        requestedById: await buatUserTest(),
      },
    });

    expect(adjustment.id).toBeTruthy();
    expect(adjustment.direction).toBe("KURANG");
    expect(adjustment.status).toBe("CAIR");
    expect(String(adjustment.amount)).toBe("250000");
    expect(adjustment.reason).toBe("Transfer keluar hanya 7,5 juta");

    // Penyesuaian ikut terhapus bersama DBM induknya (cascade).
    await prisma.cashAdvance.delete({ where: { id: dbm.id } });
    const sisa = await prisma.cashAdvanceAdjustment.findUnique({ where: { id: adjustment.id } });
    expect(sisa).toBeNull();
  });

  it("tabel dan enum penyesuaian sesuai brief", async () => {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'cash_advance_adjustments'`;
    expect(tables.map((t) => t.table_name)).toEqual(["cash_advance_adjustments"]);

    const statusValues = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'CashAdvanceAdjustmentStatus'
      ORDER BY enumsortorder`;
    expect(statusValues.map((e) => e.enumlabel)).toEqual([
      "DRAFT", "SUBMITTED", "APPROVED_INTERNAL", "REJECTED", "CANCELLED", "CAIR",
    ]);

    const directionValues = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE pg_type.typname = 'AdjustmentDirection'
      ORDER BY enumsortorder`;
    expect(directionValues.map((e) => e.enumlabel)).toEqual(["TAMBAH", "KURANG"]);
  });
});
