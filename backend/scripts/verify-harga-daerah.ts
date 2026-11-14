/**
 * Verifikasi integrasi harga daerah.
 *
 * Menguji rantai lengkap: `HargaReferensi` -> `PriceItem` -> AHSP -> RAB ->
 * takeoff. Semua dicek lewat service asli (bukan query manual) supaya yang
 * teruji benar-benar perilaku yang dipakai aplikasi.
 *
 * Jalankan: npx tsx scripts/verify-harga-daerah.ts
 */

import { PrismaClient } from "@prisma/client";
import { resolveEffectivePrices } from "@/services/hargaAggregator.service";
import { getAhspUnitPricesByRegion, computeAhsp } from "@/services/ahsp.service";
import { createRab, getRabById, deleteRab } from "@/services/rab.service";
import { getRabTakeoff } from "@/services/takeoff.service";

const prisma = new PrismaClient();

/** Kwitansi hasil pemeriksaan. */
const results: { name: string; ok: boolean; detail: string }[] = [];

function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name} | ${detail}`);
}

async function main() {
  // --- 1) Tautan harga referensi -> master harga satuan --------------------
  const refs = await prisma.hargaReferensi.findMany({
    include: { region: true, priceItem: true },
  });
  const linked = refs.filter((r) => r.priceItemId !== null);
  check(
    "Tautan HargaReferensi -> PriceItem",
    linked.length === refs.length && refs.length > 0,
    `${linked.length}/${refs.length} baris tertaut`
  );

  // --- 2) Harga daerah dipakai resolver -----------------------------------
  const priceItems = await prisma.priceItem.findMany();
  const jkt = await prisma.region.findUnique({ where: { code: "JKT" } });
  const sby = await prisma.region.findUnique({ where: { code: "SBY" } });
  if (!jkt || !sby) throw new Error("Region JKT/SBY tidak ditemukan");

  const resolvedJkt = await resolveEffectivePrices(
    priceItems.map((p) => p.id),
    jkt.id
  );
  const resolvedSby = await resolveEffectivePrices(
    priceItems.map((p) => p.id),
    sby.id
  );

  const semenMaster = priceItems.find((p) => p.code === "M.01")!;
  const semenJkt = resolvedJkt.get(semenMaster.id);
  const semenSby = resolvedSby.get(semenMaster.id);

  check(
    "Harga daerah JKT menggantikan master",
    semenJkt?.fromRegion === true && semenJkt.price !== Number(semenMaster.unitPrice),
    `master=${semenMaster.unitPrice} JKT=${semenJkt?.price} (fromRegion=${semenJkt?.fromRegion})`
  );
  check(
    "Harga daerah SBY berbeda dari JKT",
    semenSby?.fromRegion === true && semenSby.price !== semenJkt?.price,
    `JKT=${semenJkt?.price} SBY=${semenSby?.price}`
  );

  // --- 3) AHSP memakai harga daerah ----------------------------------------
  const ahsp = await prisma.ahsp.findFirst({
    where: { components: { some: { priceItemId: semenMaster.id } } },
    include: { components: { include: { priceItem: true } } },
  });
  if (!ahsp) throw new Error("Tidak ada AHSP yang memakai M.01");

  const masterPrice = computeAhsp(ahsp).unitPrice;
  const hargaJkt = (await getAhspUnitPricesByRegion([ahsp.id], jkt.id)).get(ahsp.id)!;
  const hargaSby = (await getAhspUnitPricesByRegion([ahsp.id], sby.id)).get(ahsp.id)!;

  check(
    "AHSP memakai harga daerah",
    hargaJkt.toString() !== masterPrice.toString(),
    `${ahsp.code} master=${masterPrice} JKT=${hargaJkt} SBY=${hargaSby}`
  );

  // --- 4) RAB memakai harga daerah -----------------------------------------
  const created = await createRab(
    {
      title: "Verifikasi Harga Daerah",
      taxPct: "11",
      discountPct: "0",
      regionId: jkt.id,
      sections: [
        {
          name: "Verifikasi",
          items: [
            {
              ahspId: ahsp.id,
              description: ahsp.name,
              unit: ahsp.unit,
              volume: "10",
              unitPrice: "0",
            },
          ],
        },
      ],
    },
    (await prisma.user.findFirst({ where: { role: "ADMIN" } }))!.id
  );

  const saved = await getRabById(created.id);
  const item = saved.sections[0].items[0];

  check(
    "RAB menyimpan daerah acuan",
    saved.regionId === jkt.id && saved.region?.code === "JKT",
    `regionId=${saved.regionId} code=${saved.region?.code}`
  );
  check(
    "Harga item RAB mengikuti harga daerah",
    item.unitPrice.toString() === hargaJkt.toString(),
    `item=${item.unitPrice} 기대=${hargaJkt} master=${masterPrice}`
  );

  // --- 5) Takeoff memakai harga daerah -------------------------------------
  const takeoff = await getRabTakeoff(created.id);
  const semenLine = takeoff.lines.find((l) => l.code === "M.01");
  const semenRef = await prisma.hargaReferensi.findFirst({
    where: { regionId: jkt.id, priceItemId: semenMaster.id },
  });

  check(
    "Takeoff memakai harga daerah",
    semenLine !== undefined &&
      semenRef !== null &&
      Number(semenLine.unitPrice) === Number(semenRef.price),
    `takeoff=${semenLine?.unitPrice} referensi=${semenRef?.price}`
  );

  // --- 6) RAB tanpa daerah memakai harga master ---------------------------
  const createdMaster = await createRab(
    {
      title: "Verifikasi Harga Master",
      taxPct: "11",
      discountPct: "0",
      sections: [
        {
          name: "Verifikasi",
          items: [
            {
              ahspId: ahsp.id,
              description: ahsp.name,
              unit: ahsp.unit,
              volume: "10",
              unitPrice: "0",
            },
          ],
        },
      ],
    },
    (await prisma.user.findFirst({ where: { role: "ADMIN" } }))!.id
  );
  const masterRab = await getRabById(createdMaster.id);
  check(
    "RAB tanpa daerah memakai harga master",
    masterRab.sections[0].items[0].unitPrice.toString() === masterPrice.toString(),
    `item=${masterRab.sections[0].items[0].unitPrice} master=${masterPrice}`
  );

  // Bersihkan data uji.
  await deleteRab(created.id);
  await deleteRab(createdMaster.id);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} pemeriksaan lulus.`);
  if (failed.length > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
