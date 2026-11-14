/**
 * Skrip audit cepat: koneksi broadcast, akun media sosial, dan event inbound.
 * Dipakai untuk memverifikasi kondisi runtime tiap kanal.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const connections = await prisma.broadcastChannelConnection.findMany({
    select: {
      id: true,
      channel: true,
      provider: true,
      accountKey: true,
      status: true,
      statusMessage: true,
      isEnabled: true,
      socialAccountId: true,
    },
  });
  console.log("=== BROADCAST CONNECTIONS ===");
  console.log(JSON.stringify(connections, null, 1));

  const accounts = await prisma.socialAccount.findMany({
    select: {
      id: true,
      platform: true,
      username: true,
      sessionStatus: true,
      isEnabled: true,
      lastSyncedAt: true,
    },
  });
  console.log("=== SOCIAL ACCOUNTS ===");
  console.log(JSON.stringify(accounts, null, 1));

  const inbound = await prisma.whatsAppInboundEvent.count();
  console.log("=== WHATSAPP INBOUND EVENTS:", inbound, "===");

  const deliveries = await prisma.broadcastDelivery.groupBy({
    by: ["channel", "status"],
    _count: { _all: true },
  });
  console.log("=== DELIVERIES BY CHANNEL/STATUS ===");
  console.log(JSON.stringify(deliveries, null, 1));
}

main()
  .catch((error) => {
    console.error("GAGAL:", error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
