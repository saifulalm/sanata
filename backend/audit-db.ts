// Script audit: cek koneksi DB, migrasi yang diterapkan, dan data referensi harga
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  console.log("=== SANATA DB AUDIT ===");
  try {
    // 1. Cek koneksi
    await prisma.$connect();
    console.log("✅ KONEKSI DATABASE: berhasil");

    // 2. Daftar migrasi yang diterapkan
    const migrations = await prisma.$queryRawUnsafe<
      { version: string; applied_at: string }[]
    >`SELECT version, applied_at FROM _prisma_migrations ORDER BY applied_at`;
    console.log(`\n📦 MIGRASI diterapkan: ${migrations.length}`);
    migrations.forEach((m) => console.log(`   - ${m.version}  (${new Date(m.applied_at).toISOString()})`));

    if (migrations.length === 0) {
      console.log("   (tidak ada migrasi yang diterapkan)");
    }

    // 3. Count tabel kunci
    const counts = await Promise.all([
      prisma.hargaReferensi.count(),
      prisma.region.count({ where: { isActive: true } }),
      prisma.hargaSource.count({ where: { isActive: true } }),
      prisma.priceItem.count(),
      prisma.priceItem.count(),
    ]);
    console.log(`\n📊 COUNT DATA:
      hargaReferensi: ${counts[0]}
      region (aktif): ${counts[1]}
      hargaSource (aktif): ${counts[2]}
      priceItem: ${counts[3]}
    `);

    // 4. Contoh hargaReferensi
    const sample = await prisma.hargaReferensi.findMany({
      include: { region: true, hargaSource: true },
      orderBy: { createdAt: "desc" },
      take: 3,
    });
    console.log(`\n📄 SAMPLE hargaReferensi (3 terbaru):`);
    sample.forEach((h) => {
      console.log(
        `   - ${h.itemName} | ${h.region?.name} (${h.region?.code}) | ${h.price} ${h.unit} | sumber: ${h.source || "-"}`
      );
    });

    // 5. Daftar region
    const regions = await prisma.region.findMany({ orderBy: { name: "asc" } });
    console.log(`\n🗺️ DAFTAR REGION (${regions.length}):`);
    regions.forEach((r) => console.log(`   - ${r.code} | ${r.name} | ${r.province || ""} | ${r.island || ""}`));

    // 6. Daftar hargaSource
    const sources = await prisma.hargaSource.findMany({ orderBy: { name: "asc" } });
    console.log(`\n🔍 DAFTAR SUMBER HARGA (${sources.length}):`);
    sources.forEach((s) => console.log(`   - ${s.name} | type: ${s.sourceType} | baseUrl: ${s.baseUrl || "-"}`));

  } catch (err: any) {
    console.error("❌ ERROR:", err.message);
    if (err.cause) console.error("   cause:", err.cause);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
