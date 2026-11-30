/**
 * Audit kondisi nyata Social Radar + Social Research.
 * Hanya membaca — tidak mengubah data.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const accounts = await prisma.socialAutomationAccount.findMany({
    select: {
      id: true,
      platform: true,
      username: true,
      authType: true,
      status: true,
      statusMessage: true,
      credentialsEncrypted: true,
      cooldownUntil: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });

  console.log("=== SOCIAL AUTOMATION ACCOUNTS ===");
  console.log("total:", accounts.length);
  for (const a of accounts) {
    console.log(
      `- ${a.platform}/${a.username} auth=${a.authType} status=${a.status} cred=${
        a.credentialsEncrypted ? "ADA" : "TIDAK"
      } cooldown=${a.cooldownUntil?.toISOString() ?? "-"} lastUsed=${a.lastUsedAt?.toISOString() ?? "-"}`
    );
    if (a.statusMessage) console.log(`    msg: ${a.statusMessage}`);
  }

  const trends = await prisma.scrapedSocialTrend.groupBy({
    by: ["platform"],
    _count: { _all: true },
  });
  console.log("\n=== SCRAPED SOCIAL TRENDS by platform ===");
  console.log(trends.length ? trends : "(kosong)");

  const trendTotal = await prisma.scrapedSocialTrend.count();
  const trendNewest = await prisma.scrapedSocialTrend.findFirst({
    orderBy: { scrapedAt: "desc" },
    select: {
      platform: true,
      keywordQuery: true,
      postUrl: true,
      authorUsername: true,
      contentText: true,
      likesCount: true,
      commentsCount: true,
      trendVelocityScore: true,
      scrapedAt: true,
    },
  });
  console.log("total trends:", trendTotal);
  console.log("newest trend:", JSON.stringify(trendNewest, null, 2));

  const leads = await prisma.scrapedLeadProfile.groupBy({
    by: ["platform", "intentLabel"],
    _count: { _all: true },
  });
  console.log("\n=== SCRAPED LEAD PROFILES ===");
  console.log(leads.length ? leads : "(kosong)");
  const leadTotal = await prisma.scrapedLeadProfile.count();
  console.log("total leads:", leadTotal);

  const withWa = await prisma.scrapedLeadProfile.count({
    where: { extractedWhatsapp: { not: null } },
  });
  console.log("leads dengan WhatsApp:", withWa);

  const sources = await prisma.researchSource.findMany({
    select: {
      id: true,
      kind: true,
      name: true,
      identifier: true,
      isEnabled: true,
      lastRunAt: true,
      lastItemCount: true,
      lastMessage: true,
    },
  });
  console.log("\n=== RESEARCH SOURCES ===");
  console.log(sources.length ? sources : "(kosong)");

  const topics = await prisma.socialTopic.count();
  console.log("\nsocialTopic total:", topics);

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
