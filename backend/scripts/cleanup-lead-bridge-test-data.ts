/**
 * Membersihkan data uji idempotensi promotion.
 *
 * Menghapus lead & kontak hasil uji `uji_idempotensi` supaya skrip
 * verifikasi bisa dijalankan ulang dari keadaan bersih.
 */

import { prisma } from "../src/lib/prisma";

/** Menjalankan skrip. */
async function main(): Promise<void> {
  const lead = await prisma.scrapedLeadProfile.findMany({
    where: { username: "uji_idempotensi" },
    select: { id: true },
  });

  await prisma.scrapedLeadProfile.deleteMany({
    where: { username: "uji_idempotensi" },
  });

  const kontak = await prisma.marketingContact.deleteMany({
    where: { name: "Riset: uji_idempotensi" },
  });

  console.log(
    `Dibersihkan: ${lead.length} lead, ${kontak.count} kontak hasil uji idempotensi`
  );
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    prisma.$disconnect();
  });
