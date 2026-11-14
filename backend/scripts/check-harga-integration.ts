import { PrismaClient } from "@prisma/client";

const p = new PrismaClient();

async function main() {
  console.log("hargaReferensi total:", await p.hargaReferensi.count());
  console.log("regions:", await p.region.count(), "active:", await p.region.count({ where: { isActive: true } }));
  console.log("hargaSource:", await p.hargaSource.count());
  console.log("with hargaSourceId:", await p.hargaReferensi.count({ where: { hargaSourceId: { not: null } } }));

  const srcs = await p.hargaReferensi.groupBy({ by: ["source"], _count: true });
  console.log("by source:", srcs.map((s) => `${s.source} = ${s._count}`).join(" | "));

  const dupes = await p.$queryRawUnsafe<unknown[]>(
    `SELECT lower("itemName") it, "regionId", lower(coalesce("source",'')) s, count(*) c
     FROM "HargaReferensi" GROUP BY 1,2,3 HAVING count(*)>1 LIMIT 10`
  );
  console.log("case-insensitive dupes:", JSON.stringify(dupes));

  const prices = await p.priceItem.count();
  console.log("priceItem:", prices);
  const regionsInPriceItem = await p.$queryRawUnsafe<unknown[]>(
    `SELECT coalesce("region",'(null)') r, count(*) c FROM "PriceItem" GROUP BY 1 ORDER BY c DESC LIMIT 10`
  );
  console.log(
    "priceItem by region:",
    regionsInPriceItem.map((r) => JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? Number(v) : v))).join(" | ")
  );

  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
