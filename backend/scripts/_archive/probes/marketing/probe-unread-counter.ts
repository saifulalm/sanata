/**
 * Probe state counter unread pada sebuah percakapan.
 * Dipakai untuk investigasi selisih counter.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const convs = await prisma.conversation.findMany({
    include: { rab: { select: { number: true, title: true } } },
    orderBy: { updatedAt: "desc" },
    take: 3,
  });

  for (const c of convs) {
    console.log(
      `${c.id} | ${c.rab.number} | unreadClient=${c.unreadClientCount} | unreadPM=${c.unreadPMCount}`
    );

    const msgs = await prisma.message.findMany({
      where: { convId: c.id },
      select: {
        id: true,
        senderType: true,
        content: true,
        isReadClient: true,
        isReadPM: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    const unreadForClient = msgs.filter(
      (m) => m.senderType !== "CLIENT" && !m.isReadClient
    ).length;
    console.log(`  -> pesan PM belum dibaca klien: ${unreadForClient}`);
    msgs.slice(0, 6).forEach((m) => {
      console.log(
        `     [${m.senderType}] readClient=${m.isReadClient} readPM=${m.isReadPM} :: ${m.content.slice(0, 55)}`
      );
    });
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
