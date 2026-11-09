import { prisma } from "./src/lib/prisma.js";
async function main() {
  try {
    const [hargaCount, regionCount, sourceCount, priceItemCount] = await Promise.all([
      prisma.hargaReferensi.count(),
      prisma.region.count(),
      prisma.hargaSource.count(),
      prisma.priceItem.count(),
    ]);
    console.log("COUNTS", JSON.stringify({ hargaReferensi: hargaCount, region: regionCount, hargaSource: sourceCount, priceItem: priceItemCount }));
    const regions = await prisma.region.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });
    console.log("REGIONS", JSON.stringify(regions));
    const sources = await prisma.hargaSource.findMany({ select: { id: true, name: true, sourceType: true, isActive: true }, orderBy: { name: "asc" } });
    console.log("SOURCES", JSON.stringify(sources));
    const recent = await prisma.hargaReferensi.findMany({ select: { itemName: true, region: { select: { code: true, name: true } }, price: true, unit: true, source: true }, orderBy: { createdAt: "desc" }, take: 6 });
    console.log("RECENT", JSON.stringify(recent));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(e => { console.error("ERR", e); process.exit(1); });
