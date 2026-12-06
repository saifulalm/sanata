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
  // Entri anggaran tabel budget, sesuai dokumen acuan: SITE berisi tanggal
  // delivery + nomor SBM dan nominal 754.000 di tiap kolom nilai, OFFICE
  // kosong (dicetak "Rp -").
  budgetEntries: {
    SITE: {
      deliveryDate: "2026-11-21",
      sbmNumber: "001/SBM/SNT-SNT-RSP-PP",
      category: "PROJECT",
      project: "PROJECT",
      qty: "",
      satuan: "",
      nilai: 754000,
      tambahanCa: 754000,
      totalMaterial: 754000,
      totalMaterialDelivery: 754000,
      approved: 754000,
      keterangan: "",
    },
    OFFICE: null,
  },
  rab: { title: "Project Risera Padel Club" },
};

/**
 * Tujuh baris item, total 713.500 (verifikasi aritmetika spec §3.3).
 *
 * Nilainya sengaja disamakan dengan dokumen acuan supaya hasil rekonsiliasi
 * bisa dibandingkan langsung: `754.000 − 713.500 = 40.500` = `Remaining` =
 * `UANG di SITE` = `SALDO LAPANGAN` pada dokumen acuan.
 */
/**
 * Tujuh baris item, taken persis dari dokumen acuan
 * `001/DBM/SNT-RSP-PP_signed-2.pdf` (bukan data karangan).
 *
 * Nilainya disamakan dengan dokumen acuan supaya hasil rekonsiliasi bisa
 * dibandingkan langsung: `754.000 − 713.500 = 40.500` = `Remaining` =
 * `UANG di SITE` = `SALDO LAPANGAN` pada dokumen acuan.
 */
const itemSpecs: Array<
  [string, string, number, string, number, string, string | null, string | null]
> = [
  ["Lem Prima D", "2026-11-20", 2, "Gln", 184500, "PROJECT", "001.1/DBM/SNT-RSP-PP", "SITE"],
  ["Makan Ops", "2026-11-20", 2, "Ls", 21000, "PROJECT", "001.2/DBM/SNT-RSP-PP", "SITE"],
  ["Kopi Ops", "2026-11-20", 1, "Ls", 11000, "PROJECT", "001.3/DBM/SNT-RSP-PP", "SITE"],
  ["Air Mineral+Camilan", "2026-11-20", 1, "Ls", 19000, "PROJECT", "001.4/DBM/SNT-RSP-PP", "SITE"],
  ["Rokok Ops", "2026-11-20", 1, "Bks", 28500, "PROJECT", "001.5/DBM/SNT-RSP-PP", "SITE"],
  ["Upah Pekerja", "2026-11-25", 1, "Org", 200000, "PROJECT", "001.6/DBM/SNT-RSP-PP", "SITE"],
  ["Makan Ops", "2026-11-25", 2, "Ls", 22000, "PROJECT", "001.7/DBM/SNT-RSP-PP", "SITE"],
];

const items = itemSpecs.map(
  ([description, itemDate, quantity, unit, unitPrice, category, evidence, allocation], index) => ({
    id: `item-${index + 1}`,
    order: index + 1,
    itemDate: new Date(`${itemDate}T00:00:00Z`),
    description,
    post: "PROJECT",
    category,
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
  })
);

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
