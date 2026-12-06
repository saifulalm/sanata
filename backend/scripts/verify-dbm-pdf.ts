/**
 * Skrip verifikasi visual PDF deklarasi cash advance.
 *
 * Membuat PDF dari data contoh dokumen acuan (spec §3), lalu menyimpannya
 * supaya bisa dirender ke gambar dan diperiksa secara visual.
 */

import { writeFileSync } from "node:fs";
import { prisma } from "../src/lib/prisma";
import {
  buildCashAdvancePdfModel,
  renderCashAdvancePdf,
} from "../src/services/cashAdvancePdf.service";

/** Data contoh dari PDF acuan 001/DBM/SNT-RSP-PP. */
const dbm = {
  id: "dbm-contoh",
  number: "DBM/001/XII/2026",
  documentNumber: "001/DBM/SNT-RSP-PP",
  amount: 754000,
  notes: "Project Bodyfit Cikajang Tahap III (Kerja Tambah/Retensi)",
  rmDate: new Date("2026-12-03T00:00:00Z"),
  invoiceDueDate: new Date("2026-12-10T00:00:00Z"),
  signerName: "Maulana Hasbi Hambali",
  signerTitle: "Penerima Dana di Lapangan",
  approverName: "Hadi Fathu Masykury",
  approverTitle: "Project Manager",
  directorName: "Rangga Arya Madini",
  directorTitle: "Direktur",
  signPlace: "Tangerang",
  signatureDate: new Date("2026-12-03T00:00:00Z"),
  rab: { title: "Project Risera Padel Club" },
};

/**
 * Tujuh baris item, total 713.500 (verifikasi aritmetika spec §3.3).
 *
 * Nilainya sengaja disamakan dengan dokumen acuan supaya hasil rekonsiliasi
 * bisa dibandingkan langsung: `754.000 − 713.500 = 40.500` = `Remaining` =
 * `UANG di SITE` = `SALDO LAPANGAN` pada dokumen acuan.
 */
const itemSpecs: Array<[string, number, string, number, string | null, string | null]> = [
  ["Lem Prima D", 2, "Gln", 184500, "SITE", "001.1/DBM/SNT-RSP-PP"],
  ["Semen Portland 40kg", 1, "Sak", 42000, "SITE", "001.2/DBM/SNT-RSP-PP"],
  ["Pasir Beton", 1, "m3", 11000, "SITE", "001.3/DBM/SNT-RSP-PP"],
  ["Besi Beton 10mm", 1, "Lon", 19000, "SITE", "001.4/DBM/SNT-RSP-PP"],
  ["Cat Tembok", 1, "Pail", 28500, "SITE", "001.5/DBM/SNT-RSP-PP"],
  ["Sengkang 2 inch", 1, "Lembar", 200000, "SITE", "001.6/DBM/SNT-RSP-PP"],
  ["Paku 10cm", 2, "Kg", 22000, "SITE", "001.7/DBM/SNT-RSP-PP"],
];

const items = itemSpecs.map(([description, quantity, unit, unitPrice, allocation, evidence], index) => ({
  id: `item-${index + 1}`,
  order: index + 1,
  itemDate: new Date("2026-11-20T00:00:00Z"),
  description,
  post: "PROJECT",
  category: "PROJECT",
  quantity,
  unit,
  unitPrice,
  total: quantity * unitPrice,
  allocation,
  accommodation: null,
  otherAmount: null,
  itemStatus: null,
  evidence,
  note: null,
}));

async function main() {
  const model = buildCashAdvancePdfModel(dbm as never, items as never);
  console.log("Rekonsiliasi:", model.reconciliation);
  console.log("Lampiran:", model.lampiran);

  // Prisma diganti agar skrip ini tidak menyentuh database.
  (prisma as any).cashAdvance = {
    findUnique: async () => ({ ...dbm, items }),
  };

  const buffer = await renderCashAdvancePdf("dbm-contoh");
  const keluar =
    process.env.PDF_OUT ?? "D:/laragon/www/sanata/output_imports/dbm-contoh.pdf";
  writeFileSync(keluar, buffer);
  console.log("PDF ditulis:", keluar, buffer.length, "byte");
}

void main();
