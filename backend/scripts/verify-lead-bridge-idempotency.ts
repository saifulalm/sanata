/**
 * Skrip verifikasi idempotensi promotion riset → prospek.
 *
 * Skenario yang diuji: admin menekan "Jadikan Prospek" dua kali (atau
 * Promotion dijalankan lagi untuk kata kunci yang sama). Hasilnya tak boleh
 * menambah kontak marketing baru — orang yang sama harus tetap punya SATU
 * kontak.
 *
 * Skrip ini menjalankan promotion langsung lewat service (tanpa HTTP),
 * lalu membandingkan jumlah kontak sebelum & sesudah.
 */

import { prisma } from "../src/lib/prisma";
import { promoteResearchLeads } from "../src/services/socialResearch/leadBridge/service";
import type { ResearchItem } from "../src/services/socialResearch/types";

/** Item riset tanpa kontak — kasus paling sering (Mastodon/RSS). */
const ITEM: ResearchItem = {
  url: "https://mastodon.social/@uji_idempotensi/1",
  title: "Bangun rumah 2 lantai",
  description: "Butuh estimasi biaya bangun rumah",
  author: "uji_idempotensi",
  imageUrl: null,
  publishedAt: new Date("2026-11-01T00:00:00Z"),
  relevance: 80,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG",
  bioText: null,
};

/** Menjalankan skrip. */
async function main(): Promise<void> {
  const sebelum = await prisma.marketingContact.count({
    where: { source: "RISET_KONSTRUKSI" },
  });

  console.log(`Kontak hasil riset SEBELUM: ${sebelum}`);

  const pertama = await promoteResearchLeads({
    items: [ITEM],
    keyword: "biaya bangun rumah",
  });
  console.log("Promotion #1:", JSON.stringify(pertama));

  const kedua = await promoteResearchLeads({
    items: [ITEM],
    keyword: "biaya bangun rumah",
  });
  console.log("Promotion #2:", JSON.stringify(kedua));

  const sesudah = await prisma.marketingContact.count({
    where: { source: "RISET_KONSTRUKSI" },
  });
  console.log(`Kontak hasil riset SESUDAH: ${sesudah}`);

  const kontak = await prisma.marketingContact.findMany({
    where: { name: "Riset: uji_idempotensi" },
    select: { id: true, name: true, notes: true, tags: true, leadScore: true },
  });
  console.log("Kontak untuk user uji:", JSON.stringify(kontak, null, 2));

  const lead = await prisma.scrapedLeadProfile.findUnique({
    where: {
      platform_username: { platform: "MASTODON", username: "uji_idempotensi" },
    },
    select: { id: true, notes: true, marketingContactId: true },
  });
  console.log("Lead uji:", JSON.stringify(lead, null, 2));

  const gained = sesudah - sebelum;
  const kontakUntukUser = kontak.length;

  // Promotion kedua tak boleh menambah kontak untuk orang yang sama.
  const ok =
    kontakUntukUser <= 1 && kedua.contactsCreated === 0 && gained <= 1;

  console.log(
    `\nHASIL: ${ok ? "PASS" : "FAIL"} — kontak untuk user uji = ${kontakUntukUser}, ` +
      `kontak baru di promotion #2 = ${kedua.contactsCreated}`
  );

  if (!ok) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    prisma.$disconnect();
  });
