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
