/**
 * Probe enum + status kampanye marketing di database.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-marketing-enums.ts
 */
import { prisma } from "@/lib/prisma";

async function main() {
  const enums = await prisma.$queryRawUnsafe<{ enumlabel: string }[]>(
    `SELECT enumlabel FROM pg_enum JOIN pg_type t ON t.oid = enumtypid WHERE typname = 'MarketingCampaignStatus' ORDER BY enumsortorder`
  );
  console.log("MarketingCampaignStatus:", enums.map((e) => e.enumlabel).join(", "));

  const campaigns = await prisma.marketingCampaign.findMany({
    select: { id: true, name: true, status: true, type: true, scheduledAt: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  console.log("kampanye terbaru:", JSON.stringify(campaigns, null, 1));

  const counts = await prisma.marketingCampaign.groupBy({
    by: ["status"],
    _count: { _all: true },
  });
  console.log("jumlah per status:", JSON.stringify(counts));

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
