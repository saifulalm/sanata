/** Probe baca-saja: data broadcast & marketing yang berisiko terkena pola cleanup. */
import { prisma } from "../src/lib/prisma";

async function main() {
  const lists = await prisma.broadcastList.findMany({
    select: { id: true, name: true, contactIds: true },
  });
  console.log(`\n=== BroadcastList (${lists.length}) ===`);
  for (const l of lists) {
    const ids = Array.isArray(l.contactIds) ? (l.contactIds as unknown[]).map(String) : [];
    console.log(`- "${l.name}" kontak=${ids.length}`);
  }

  const bc = await prisma.broadcastContact.findMany({
    select: { id: true, name: true, email: true, phone: true },
  });
  console.log(`\n=== BroadcastContact (${bc.length}) ===`);
  for (const c of bc.slice(0, 40)) {
    console.log(`- "${c.name}" email=${c.email ?? "-"} phone=${c.phone ?? "-"}`);
  }

  const bcamp = await prisma.broadcastCampaign.findMany({
    select: { id: true, title: true, status: true },
  });
  console.log(`\n=== BroadcastCampaign (${bcamp.length}) ===`);
  for (const c of bcamp.slice(0, 40)) console.log(`- "${c.title}" ${c.status}`);

  const mc = await prisma.marketingContact.findMany({
    select: { id: true, name: true, phone: true, source: true, tags: true, inquiryId: true, _count: { select: { chatThreads: true } } },
  });
  console.log(`\n=== MarketingContact (${mc.length}) ===`);
  for (const c of mc) {
    console.log(
      `- "${c.name}" phone=${c.phone ?? "-"} source=${c.source ?? "-"} inquiry=${c.inquiryId ?? "-"} tags=${JSON.stringify(c.tags)} thread=${c._count.chatThreads}`
    );
  }

  const notif = await prisma.adminNotification.findMany({
    where: { entity: "WhatsAppInboundEvent" },
    select: { id: true, title: true, entityId: true },
  });
  console.log(`\n=== Notifikasi WA (${notif.length}) ===`);
  for (const n of notif.slice(0, 30)) console.log(`- "${n.title}" entityId=${n.entityId ?? "-"}`);

  await prisma.$disconnect();
}

void main();
