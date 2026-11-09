import { PrismaClient } from "./node_modules/@prisma/client";
const prisma = new PrismaClient();
async function main() {
  try {
    const [regions, sources, hargaRef, ahsp, ahspComp] = await Promise.all([
      prisma.region.count(), prisma.hargaSource.count(), prisma.hargaReferensi.count(),
      prisma.ahsp.count(), prisma.ahspComponent.count()
    ]);
    console.log("REGIONS:", regions, "| SOURCES:", sources);
    console.log("HARGA_REFERENCES:", hargaRef, "| AHSP:", ahsp, "| AHSP_COMPONENTS:", ahspComp);
    const regionsList = await prisma.region.findMany({ select: { code: true, name: true }, orderBy: { code: true } });
    console.log("REGION CODES:", JSON.stringify(regionsList.map(r => r.code)));
    const samples = await prisma.hargaReferensi.findMany({ take: 4, include: { region: true }, orderBy: { createdAt: "desc" } });
    console.log("HARGA_REF SAMPLES:", JSON.stringify(samples.map(s => ({ itemName: s.itemName, region: s.region?.code, price: Number(s.price), source: s.source })), null, 2));
  } catch (e) { console.error("ERR", (e as any).message); process.exit(1); } finally { await prisma.$disconnect(); }
}
main();
