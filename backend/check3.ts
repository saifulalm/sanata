import { PrismaClient } from "./node_modules/@prisma/client";
const p = new PrismaClient();
async function main() {
  const tables = await p.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name ILIKE '%harga%' OR table_name ILIKE '%ahsp%' OR table_name ILIKE '%region%' OR table_name ILIKE '%source%')`;
  console.log("TABLES:", JSON.stringify(tables.map(t=>t.table_name), null, 2));
  const counts = await Promise.all([p.hargaReferensi.count().catch(()=>0), p.region.count().catch(()=>0), p.hargaSource.count().catch(()=>0), p.ahsp.count().catch(()=>0), p.ahspComponent.count().catch(()=>0)]);
  console.log("COUNTS:", JSON.stringify({hargaReferensi: counts[0], region: counts[1], hargaSource: counts[2], ahsp: counts[3], ahspComponent: counts[4]}, null, 2));
}
main().catch(e => { console.error("ERR", e.message); process.exit(1); }).finally(async () => { await p.$disconnect(); });
