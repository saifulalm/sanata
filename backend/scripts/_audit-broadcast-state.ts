/**
 * Audit data broadcast.
 *
 * Skrip sekali pakai untuk melihat kondisi kontak/kampanye broadcast.
 *
 * Jalankan: `npx tsx scripts/_audit-broadcast-state.ts`
 */

import { prisma } from "../src/lib/prisma";

async function main() {
  const contacts = await prisma.broadcastContact.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      preferredChannel: true,
      isActive: true,
    },
  });
  console.log(`BroadcastContact: ${contacts.length}`);
  for (const contact of contacts) {
    console.log(
      `  ${contact.name} | ${contact.email ?? "-"} | ${contact.phone ?? "-"} | ${contact.preferredChannel ?? "-"} | aktif=${contact.isActive}`
    );
  }

  const campaigns = await prisma.broadcastCampaign.findMany({
    select: { id: true, title: true, status: true, channel: true },
  });
  console.log(`\nBroadcastCampaign: ${campaigns.length}`);
  for (const campaign of campaigns) {
    console.log(`  ${campaign.title} | ${campaign.status} | ${campaign.channel}`);
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
