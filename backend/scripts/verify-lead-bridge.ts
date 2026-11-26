/**
 * Skrip verifikasi bridging riset → prospek.
 *
 * Membaca efek promotion di database: lead yang tertaut ke kontak
 * marketing, dan kontak hasil riset (consent tak ikut berubah).
 *
 * Dipakai sebagai bukti nyata bahwa endpoint promotion bekerja —
 * bukan hanya mengembalikan HTTP 200.
 */

import { prisma } from "../src/lib/prisma";

/** Menjalankan skrip. */
async function main(): Promise<void> {
  const leads = await prisma.scrapedLeadProfile.findMany({
    where: { marketingContactId: { not: null } },
    select: {
      id: true,
      platform: true,
      username: true,
      intentLabel: true,
      notes: true,
      marketingContactId: true,
    },
    orderBy: { scrapedAt: "desc" },
    take: 5,
  });

  console.log("LEADS TERT AUTIK KE KONTAK:", JSON.stringify(leads, null, 2));

  const kontak = await prisma.marketingContact.findMany({
    where: { source: "RISET_KONSTRUKSI" },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      leadScore: true,
      tags: true,
      notes: true,
      consentMarketing: true,
      status: true,
      source: true,
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  console.log("KONTAK HASIL RISET:", JSON.stringify(kontak, null, 2));

  const totalKontak = await prisma.marketingContact.count({
    where: { source: "RISET_KONSTRUKSI" },
  });
  const totalLead = await prisma.scrapedLeadProfile.count({
    where: { marketingContactId: { not: null } },
  });
  console.log(
    `RINGKASAN: ${totalLead} lead tertaut, ${totalKontak} kontak hasil riset`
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
