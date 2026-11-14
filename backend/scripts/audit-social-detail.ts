/**
 * Audit detail: akun media sosial + konfigurasi koneksi per kanal.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const accounts = await prisma.socialAccount.findMany({
    select: {
      id: true,
      platform: true,
      username: true,
      label: true,
      sessionStatus: true,
      statusMessage: true,
      isEnabled: true,
      lastSyncedAt: true,
      lastUsedAt: true,
    },
  });

  console.log("=== SOCIAL ACCOUNTS ===");
  for (const a of accounts) {
    console.log({
      id: a.id,
      platform: a.platform,
      username: a.username,
      label: a.label,
      sessionStatus: a.sessionStatus,
      statusMessage: a.statusMessage,
      isEnabled: a.isEnabled,
      lastSyncedAt: a.lastSyncedAt,
      lastUsedAt: a.lastUsedAt,
    });
  }

  const connections = await prisma.broadcastChannelConnection.findMany({
    where: { channel: { in: ["TELEGRAM", "FACEBOOK", "INSTAGRAM"] } },
    select: {
      id: true,
      channel: true,
      provider: true,
      accountKey: true,
      status: true,
      statusMessage: true,
      isEnabled: true,
      config: true,
      socialAccountId: true,
    },
  });

  console.log("=== KONEKSI META/TELEGRAM ===");
  for (const c of connections) {
    console.log({
      channel: c.channel,
      provider: c.provider,
      accountKey: c.accountKey,
      status: c.status,
      statusMessage: c.statusMessage,
      isEnabled: c.isEnabled,
      socialAccountId: c.socialAccountId,
      config: c.config,
    });
  }

  const posts = await prisma.socialPost.groupBy({
    by: ["platform"],
    _count: { _all: true },
  });
  console.log("=== SOCIAL POSTS ===", JSON.stringify(posts));
}

main()
  .catch((e) => {
    console.error("GAGAL:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
