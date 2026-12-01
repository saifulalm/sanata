/**
 * Bersihkan artefak uji modul pantauan proyek.
 *
 * Menghapus pantauan uji (nama berawalan "Uji Pantauan") beserta signal
 * yang terkait — supaya data produksi bersih setelah verifikasi.
 *
 * Jalankan: npx tsx scripts/cleanup-project-watch-test-data.ts
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const watches = await prisma.projectWatch.findMany({
    where: { name: { startsWith: "Uji Pantauan" } },
    select: { id: true, name: true },
  });

  for (const watch of watches) {
    await prisma.projectSignal.deleteMany({ where: { watchId: watch.id } });
    await prisma.projectWatch.delete({ where: { id: watch.id } });
    console.log(`Panton uji dihapus: ${watch.name}`);
  }

  console.log(`Total pantauan uji dihapus: ${watches.length}`);
  console.log(`Sisa pantauan: ${await prisma.projectWatch.count()}`);

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
