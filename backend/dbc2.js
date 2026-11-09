const { PrismaClient } = require("./node_modules/@prisma/client");
const prisma = new PrismaClient();
(async () => {
  try {
    const [regions, sources, hargaRefCount] = await Promise.all([
      prisma.region.count().catch(e=>{console.error("region err", e.message); return 0}),
      prisma.hargaSource.count().catch(e=>0),
      prisma.hargaReferensi.count().catch(e=>0),
    ]);
    console.log("REGIONS:", await prisma.region.count().catch(()=>0));
    console.log("SOURCES:", await prisma.hargaSource.count().catch(()=>0));
    console.log("HARGA_REFERENCES:", await prisma.hargaReferensi.count().catch(()=>0));
    console.log("AHSP:", await prisma.ahsp.count().catch(()=>0));
    // sample
    const samples = await prisma.hargaReferensi.findMany({ take: 3, include: { region: true, hargaSource: true } });
    console.log("SAMPLES:", JSON.stringify(samples.map(s=>({itemName:s.itemName, region:s.region?.code, price:s.price, source:s.source})), null, 2));
  } catch(e) { console.error("ERR", e.message); }
  finally { await prisma.$disconnect(); process.exit(0); }
})();
