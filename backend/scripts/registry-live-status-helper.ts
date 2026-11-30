/**
 * Pembantu untuk `verify-registry-live-status.sh`.
 *
 * Fungsi murni: membaca/mengubah status satu koneksi broadcast WHATSAPP yang
 * aktif, lalu mencetak status baris registry yang terkait. Dipakai untuk
 * membuktikan bahwa status registry dihitung dari child saat baca — mengubah
 * child tak boleh menulis ulang baris registry.
 *
 * Pemakaian:
 *   npx tsx scripts/registry-live-status-helper.ts show
 *   npx tsx scripts/registry-live-status-helper.ts set <STATUS>
 *   npx tsx scripts/registry-live-status-helper.ts id
 */
import { prisma } from "../src/lib/prisma";

type Mode = "show" | "id" | "set";

async function main(): Promise<void> {
  const [mode, arg] = process.argv.slice(2) as [Mode, string | undefined];

  const connection = await prisma.broadcastChannelConnection.findFirst({
    where: { channel: "WHATSAPP", isEnabled: true },
    select: {
      id: true,
      channel: true,
      status: true,
      isEnabled: true,
      channelAccountId: true,
    },
  });

  if (!connection) {
    console.error("GAGAL: tak ada koneksi broadcast WHATSAPP yang aktif");
    process.exit(1);
  }

  if (mode === "id") {
    console.log(connection.id);
    return;
  }

  if (mode === "set") {
    if (!arg) {
      console.error("GAGAL: mode 'set' butuh argumen status");
      process.exit(1);
    }
    await prisma.broadcastChannelConnection.update({
      where: { id: connection.id },
      data: { status: arg as never },
    });
    console.log(`  child updated -> ${arg}`);
  }

  // Baca ULANG setelah perubahan supaya nilai yang dicetak mencerminkan DB terkini.
  const current = await prisma.broadcastChannelConnection.findUnique({
    where: { id: connection.id },
    select: {
      id: true,
      channel: true,
      status: true,
      isEnabled: true,
      channelAccountId: true,
    },
  });

  // Tampilkan status baris registry yang terkait (kolom cache, tak ditulis ulang).
  const account = await prisma.channelAccount.findUnique({
    where: { id: (current?.channelAccountId ?? connection.channelAccountId) as string },
    select: { id: true, username: true, status: true },
  });
  console.log("  child:", JSON.stringify(current));
  console.log("  registry row (stored cache):", JSON.stringify(account));
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
