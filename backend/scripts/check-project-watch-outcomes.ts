/**
 * Cek cepat: apakah outcome run terakhir tersimpan di ProjectWatch.
 *
 * Dipakai untuk verifikasi manual bahwa panel "Status Sumber" punya
 * data sumber AKTIF (bukan cuma sumber yang diblokir).
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const rows = await prisma.projectWatch.findMany({
    select: {
      id: true,
      name: true,
      lastRunAt: true,
      lastStatus: true,
      lastOutcomes: true,
    },
    orderBy: { createdAt: "desc" },
  });

  for (const row of rows) {
    const outcomes = row.lastOutcomes as unknown;
    console.log(
      `- ${row.name} | run=${row.lastRunAt?.toISOString() ?? "-"} | status=${row.lastStatus} | outcomes=${
        Array.isArray(outcomes) ? outcomes.length : "null"
      }`
    );
    if (Array.isArray(outcomes)) {
      for (const item of outcomes as Array<Record<string, unknown>>) {
        console.log(`    [${item.status}] ${item.label} → ${item.itemCount}`);
      }
    }
  }

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
