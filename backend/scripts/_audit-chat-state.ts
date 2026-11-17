/**
 * Audit state percakapan WhatsApp.
 *
 * Skrip sekali pakai untuk melihat kondisi thread/kontak/pesan saat ini.
 *
 * Jalankan: `npx tsx scripts/_audit-chat-state.ts`
 */

import { prisma } from "../src/lib/prisma";

async function main() {
  const threads = await prisma.marketingChatThread.findMany({
    include: {
      contact: { select: { name: true, tags: true, phone: true } },
      messages: { select: { body: true, externalId: true, direction: true } },
    },
  });

  console.log(`Total thread: ${threads.length}\n`);
  for (const thread of threads) {
    const tags = Array.isArray(thread.contact.tags)
      ? (thread.contact.tags as string[]).join(",")
      : "-";
    console.log(
      `${thread.id} | ${thread.waChatId ?? "-"} | ${thread.contact.name} | tags=${tags} | phone=${thread.contact.phone ?? "-"}`
    );
    for (const message of thread.messages) {
      console.log(
        `    ${message.direction} ${message.body.slice(0, 60)} (ext=${message.externalId ?? "-"})`
      );
    }
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
