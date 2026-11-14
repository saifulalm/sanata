import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function probe(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    console.log(`RESULT ${label} = OK`);
  } catch (e: any) {
    console.log(
      `RESULT ${label} = FAIL :: ${String(e.message)
        .split("\n")
        .slice(0, 3)
        .join(" // ")
        .slice(0, 260)}`
    );
  }
}

async function main() {
  await probe("campaign.status=FAILED", () =>
    prisma.marketingCampaign.findMany({ where: { status: "FAILED" as any }, take: 1 })
  );
  await probe("campaign.status=PARTIAL", () =>
    prisma.marketingCampaign.findMany({ where: { status: "PARTIAL" as any }, take: 1 })
  );
  await probe("campaign.type=FACEBOOK", () =>
    prisma.marketingCampaign.findMany({ where: { type: "FACEBOOK" as any }, take: 1 })
  );
  await probe("campaign.type=SMS", () =>
    prisma.marketingCampaign.findMany({ where: { type: "SMS" as any }, take: 1 })
  );
  await probe("template.type=SMS", () =>
    prisma.marketingTemplate.findMany({ where: { type: "SMS" as any }, take: 1 })
  );
  await probe("template.type=FACEBOOK", () =>
    prisma.marketingTemplate.findMany({ where: { type: "FACEBOOK" as any }, take: 1 })
  );
  await probe("contact.tags.hasSome", () =>
    prisma.marketingContact.findMany({ where: { tags: { hasSome: ["x"] } } as any, take: 1 })
  );
  await probe("campaign.type=OFFER", () =>
    prisma.marketingCampaign.findMany({ where: { type: "OFFER" }, take: 1 })
  );
  await prisma.$disconnect();
}

main();
