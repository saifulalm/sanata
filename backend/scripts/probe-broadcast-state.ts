import { PrismaClient } from "@prisma/client";

const p = new PrismaClient();

async function main() {
  const conns = await p.broadcastChannelConnection.findMany({
    select: {
      id: true,
      channel: true,
      provider: true,
      accountKey: true,
      isEnabled: true,
      socialAccountId: true,
      status: true,
    },
  });
  console.log("=== KONEKSI BROADCAST ===");
  console.table(conns);

  const accounts = await p.socialAccount.findMany({
    select: { id: true, platform: true, username: true, sessionStatus: true },
  });
  console.log("=== AKUN MEDIA SOSIAL ===");
  console.table(accounts);

  const campaigns = await p.broadcastCampaign.findMany({
    select: { id: true, title: true, channel: true, status: true },
  });
  console.log("=== CAMPAIGN BROADCAST ===");
  console.table(campaigns);

  await p.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await p.$disconnect();
  process.exit(1);
});
