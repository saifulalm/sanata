const { prisma } = require("./node_modules/@prisma/client");
(async () => {
  try {
    const [regions, sources, hargaRef, ahsp, ahspComp] = await Promise.all([
      prisma.region.count(), prisma.hargaSource.count(), prisma.hargaReferensi.count(),
      prisma.ahsp.count(), prisma.ahspComponent.count()
    ]);
    console.log("REGIONS:", regions, "| SOURCES:", sources);
    console.log("HARGA_REFERENCES:", hargaRef, "| AHSP:", ahsp, "| AHSP_COMPONENTS:", ahspComp);
    const samples = await prisma.hargaReferensi.findMany({
      take: 3, include: { region: true, hargaSource: true },
      orderBy: { createdAt: "desc" }
    });
    console.log("SAMPLES:", JSON.stringify(samples.map(s=>({
      itemName: s.itemName, region: s.region?.code, price: s.price, source: s.source
    })), null, 2));
    // region relational
    const r = await prisma.hargaReferensi.findUnique({ where: { itemName: 'Semen Portland', regionId: 'r_1' }, include: { region: true } });
    console.log("REL sample:", JSON.stringify(r && { region: r.region?.code, price: r.price }));
  } catch(e) { console.error("ERR", e.message, "\nSTACK:", e.stack); process.exit(1); }
  finally { await prisma.$disconnect(); }
})();
