import { PrismaClient } from "./node_modules/@prisma/client";
const prisma = new PrismaClient();
async function main() {
  try {
    const [regions, sources, hargaRef, priceItems, ahsp] = await Promise.all([
      prisma.region.count(),
      prisma.hargaSource.count(),
      prisma.hargaReferensi.count(),
      prisma.priceItem.count(),
      prisma.ahsp.count(),
    ]);
    console.log("REGIONS:", regions, "| SOURCES:", sources, "| HARGA_REF:", hargaRef, "| PRICE_ITEMS:", priceItems, "| AHSP:", ahsp);
    const r = await prisma.region.findMany({ select: { code: true }, take: 5 });
    console.log("REGION CODES:", JSON.stringify(r.map(x => x.code)));
    const sr = await prisma.hargaSource.findMany({ select: { name: true }, take: 3 });
    console.log("SOURCES:", JSON.stringify(sr.map(x => x.name)));
    const hrz = await prisma.hargaReferensi.findMany({ take: 3, select: { itemName: true, region: { select: { code: true } }, source: true, price: true } });
    console.log("HARGA_REF SAMPLES:", JSON.stringify(hrz.map(x => ({ itemName: x.itemName, region: x.region?.code, source: x.source, price: Number(x.price) }))));
  } catch (e) { console.error("ERR", (e as any).message); process.exit(1); }
  finally { await prisma.$disconnect(); }
}
main();
