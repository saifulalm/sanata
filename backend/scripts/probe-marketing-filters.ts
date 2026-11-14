import { prisma } from "../src/lib/prisma";

async function main() {
  // Uji filter tag pada kolom JSON (MarketingContact.tags).
  // Kolom ini bertipe Json, bukan scalar list, jadi `hasSome` tidak berlaku.
  try {
    const res = await prisma.marketingContact.findMany({
      where: { tags: { hasSome: ["vip"] } },
      take: 1,
    });
    console.log("HAS_SOME_OK", res.length);
  } catch (error) {
    console.log("HAS_SOME_ERROR:", (error as Error).message.split("\n").slice(0, 4).join(" | "));
  }

  // Filter status kampanye dengan nilai di luar enum.
  try {
    await prisma.marketingCampaign.findMany({ where: { status: "TIDAK_ADA" as never }, take: 1 });
    console.log("STATUS_OK");
  } catch (error) {
    console.log("STATUS_ERROR:", (error as Error).message.split("\n").slice(0, 4).join(" | "));
  }

  // Filter tipe template di luar enum.
  try {
    await prisma.marketingTemplate.findMany({ where: { type: "SMS" as never }, take: 1 });
    console.log("TYPE_OK");
  } catch (error) {
    console.log("TYPE_ERROR:", (error as Error).message.split("\n").slice(0, 4).join(" | "));
  }

  // Filter status offer di luar enum.
  try {
    await prisma.offer.findMany({ where: { status: "SCHEDULED" as never }, take: 1 });
    console.log("OFFER_STATUS_OK");
  } catch (error) {
    console.log("OFFER_STATUS_ERROR:", (error as Error).message.split("\n").slice(0, 4).join(" | "));
  }

  // Relasi>koneksi pada MarketingCampaign — apakah kolomnya benar-benar ada?
  try {
    const c = await prisma.marketingCampaign.findFirst({
      where: { connectionId: { not: null } },
      include: { connection: true },
      take: 1,
    });
    console.log("CAMPAIGN_CONNECTION_OK", c?.id ?? "no-campaign");
  } catch (error) {
    console.log("CAMPAIGN_CONNECTION_ERROR:", (error as Error).message.split("\n").slice(0, 4).join(" | "));
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
