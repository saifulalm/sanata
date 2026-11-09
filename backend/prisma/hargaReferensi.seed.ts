/**
 * Seed Script for Harga Referensi
 *
 * Menambahkan data awal untuk regions dan sources
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Harga Referensi data...");

  // Seed Regions
  const regions = [
    { code: "JKT", name: "Jakarta", province: "DKI Jakarta", island: "Jawa" },
    { code: "BDG", name: "Bandung", province: "Jawa Barat", island: "Jawa" },
    { code: "SBY", name: "Surabaya", province: "Jawa Timur", island: "Jawa" },
    { code: "YOG", name: "Yogyakarta", province: "DI Yogyakarta", island: "Jawa" },
    { code: "SMG", name: "Semarang", province: "Jawa Tengah", island: "Jawa" },
    { code: "MDN", name: "Medan", province: "Sumatera Utara", island: "Sumatra" },
    { code: "PLB", name: "Palembang", province: "Sumatera Selatan", island: "Sumatra" },
    { code: "MKS", name: "Makassar", province: "Sulawesi Selatan", island: "Sulawesi" },
    { code: "MND", name: "Manado", province: "Sulawesi Utara", island: "Sulawesi" },
    { code: "DPS", name: "Denpasar", province: "Bali", island: "Bali" },
    { code: "PTK", name: "Pontianak", province: "Kalimantan Barat", island: "Kalimantan" },
    { code: "BJM", name: "Banjarmasin", province: "Kalimantan Selatan", island: "Kalimantan" },
    { code: "SMD", name: "Samarinda", province: "Kalimantan Timur", island: "Kalimantan" },
    { code: "JKT_BRT", name: "Jakarta Barat", province: "DKI Jakarta", island: "Jawa" },
    { code: "JKT_TGH", name: "Jakarta Timur", province: "DKI Jakarta", island: "Jawa" },
    { code: "JKT_UTARA", name: "Jakarta Utara", province: "DKI Jakarta", island: "Jawa" },
    { code: "JKT_SELATAN", name: "Jakarta Selatan", province: "DKI Jakarta", island: "Jawa" },
    { code: "JKT_PUSAT", name: "Jakarta Pusat", province: "DKI Jakarta", island: "Jawa" },
  ];

  for (const region of regions) {
    await prisma.region.upsert({
      where: { code: region.code },
      update: { name: region.name, province: region.province, island: region.island },
      create: region,
    });
    console.log(`  ✓ Region: ${region.name} (${region.code})`);
  }

  // Seed Harga Sources
  const sources = [
    {
      name: "Manual Entry",
      sourceType: "MANUAL" as const,
      baseUrl: null,
    },
    {
      name: "Excel Import",
      sourceType: "EXCEL_IMPORT" as const,
      baseUrl: null,
    },
    {
      name: "Wikipedia Material Prices",
      sourceType: "SCRAPED" as const,
      baseUrl: "https://en.wikipedia.org",
    },
    {
      name: "SNI Reference",
      sourceType: "SCRAPED" as const,
      baseUrl: "https://sni.litbang.pu.go.id",
    },
    {
      name: "Tokopedia Material",
      sourceType: "SCRAPED" as const,
      baseUrl: "https://tokopedia.com",
    },
  ];

  for (const source of sources) {
    await prisma.hargaSource.upsert({
      where: { id: source.name.toLowerCase().replace(/\s+/g, "-") },
      update: { name: source.name, sourceType: source.sourceType, baseUrl: source.baseUrl },
      create: {
        id: source.name.toLowerCase().replace(/\s+/g, "-"),
        ...source,
      },
    });
    console.log(`  ✓ Source: ${source.name}`);
  }

  // Seed sample harga referensi
  const sampleItems = [
    { itemName: "Semen Portland", itemCode: "SEM001", unit: "kg", price: 15000, regionCode: "JKT" },
    { itemName: "Semen Portland", itemCode: "SEM001", unit: "kg", price: 14500, regionCode: "BDG" },
    { itemName: "Semen Portland", itemCode: "SEM001", unit: "kg", price: 15500, regionCode: "SBY" },
    { itemName: "Pasir Beton", itemCode: "PAS001", unit: "m3", price: 250000, regionCode: "JKT" },
    { itemName: "Pasir Beton", itemCode: "PAS001", unit: "m3", price: 220000, regionCode: "BDG" },
    { itemName: "Pasir Beton", itemCode: "PAS001", unit: "m3", price: 280000, regionCode: "SBY" },
    { itemName: "Besi Beton 10mm", itemCode: "BESI010", unit: "kg", price: 18000, regionCode: "JKT" },
    { itemName: "Besi Beton 10mm", itemCode: "BESI010", unit: "kg", price: 17500, regionCode: "BDG" },
    { itemName: "Besi Beton 10mm", itemCode: "BESI010", unit: "kg", price: 18500, regionCode: "SBY" },
    { itemName: "Kayu Klas II", itemCode: "KAY001", unit: "m3", price: 3500000, regionCode: "JKT" },
    { itemName: "Kayu Klas II", itemCode: "KAY001", unit: "m3", price: 3200000, regionCode: "BDG" },
    { itemName: "Batu Belah 10-20cm", itemCode: "BATU001", unit: "m3", price: 200000, regionCode: "JKT" },
  ];

  const sourceId = await prisma.hargaSource.findUnique({
    where: { id: "manual-entry" },
  });

  for (const item of sampleItems) {
    const region = await prisma.region.findUnique({ where: { code: item.regionCode } });
    if (!region) continue;

    await prisma.hargaReferensi.upsert({
      where: {
        itemName_regionId_source: {
          itemName: item.itemName,
          regionId: region.id,
          source: "SAMPLE",
        },
      },
      update: { price: item.price },
      create: {
        itemName: item.itemName,
        itemCode: item.itemCode,
        unit: item.unit,
        price: item.price,
        regionId: region.id,
        source: "SAMPLE",
        currency: "IDR",
        hargaSourceId: sourceId?.id,
      },
    });
  }
  console.log(`  ✓ Sample harga referensi: ${sampleItems.length} items`);

  console.log("\n✅ Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
