/**
 * Probe cepat state broadcast/media sosial di database.
 *
 * Dipakai saat audit: memastikan kontak, koneksi, dan akun media sosial
 * benar-benar ada supaya temuan bug bisa dibedakan dari sekadar data kosong.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const contacts = await prisma.broadcastContact.findMany({
    select: {
      name: true,
      phone: true,
      email: true,
      instagramHandle: true,
      threadsHandle: true,
      consent: true,
    },
    take: 8,
  });
  console.log("BroadcastContact:", JSON.stringify(contacts, null, 1));

  const connections = await prisma.broadcastChannelConnection.findMany({
    select: {
      id: true,
      channel: true,
      provider: true,
      accountKey: true,
      isEnabled: true,
      socialAccountId: true,
    },
  });
  console.log("Connections:", JSON.stringify(connections, null, 1));

  const accounts = await prisma.socialAccount.findMany({
    select: {
      id: true,
      platform: true,
      username: true,
      sessionStatus: true,
      label: true,
    },
  });
  console.log("SocialAccounts:", JSON.stringify(accounts, null, 1));

  const campaigns = await prisma.broadcastCampaign.findMany({
    select: { title: true, channel: true, status: true, connectionId: true },
    take: 10,
  });
  console.log("BroadcastCampaign:", JSON.stringify(campaigns, null, 1));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
