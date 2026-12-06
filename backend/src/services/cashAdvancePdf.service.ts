import { ApiError } from "@/utils/ApiError";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/utils/money";
import { reconciliation } from "@/services/cashAdvance/calc";

/**
 * Generator PDF "DEKLARASI CASH ADVANCE".
 *
 * Dokumen ini meniru surat deklarasi uang muka yang dipakai lapangan: satu
 * judul, blok nomor RM, tabel rincian item ration, ringkasan rekonsiliasi
 * ("Budget SBM / Digunakan sesuai DBM / Remaining"), blok tiga tanda tangan,
 * dan lampiran nomor nota.
 *
 * Dua hal yang sengaja dipisah:
 *
 *  1. **`buildCashAdvancePdfModel` adalah helper murni** — ia menyusun baris
 *     tabel, ringkasan rekonsiliasi, dan lampiran tanpa menyentuh database
 *     maupun pdfkit. Keputusan bisnisnya (kolom mana yang memuat alokasi,
 *     bagaimana `Remaining` dihitung) karena itu bisa diuji tanpa PDF.
 *  2. **`renderCashAdvancePdf` hanya gambar** — ia membaca dokumen dari
 *     database, membangun model, lalu menggambarnya. Data dibaca ulang dari
 *     database supaya dokumen yang dicetak selalu berisi data terbaru.
 */

/** Margin halaman dalam poin. */
export const CASH_ADVANCE_PDF_MARGIN = 28;

/**
 * Ukuran halaman.
 *
 * Dokumen acuan berukuran 1190,5 × 841,9 pt — itu A3 landscape, bukan A4.
 * (A4 landscape hanya 841,9 × 595,3 pt, dan tabel 14 kolom tak muat di
 * sana: lebarnya hanya 785,9 pt kalau margin 28 pt, sedangkan tabel butuh
 * 1139,5 pt.) Karena dokumen ini harusEquivalent dengan yang dipakai
 * lapangan, ukuran halaman mengikuti acuan, dan lebar kolom diskalakan
 * sedikit agar pas di area cetak.
 */
export const CASH_ADVANCE_PDF_SIZE = { width: 1190.5, height: 841.9 } as const;

/** Lebar kolom tabel item — diambil dari garis grid vektor PDF acuan. */
const COLUMN_WIDTHS = [
  { key: "no", title: "NO", width: 23.6 },
  { key: "date", title: "u", width: 120 },
  { key: "description", title: "DESKRIPSI", width: 135.9 },
  { key: "post", title: "POST", width: 95.9 },
  { key: "category", title: "CATEGORY", width: 54.1 },
  { key: "quantity", title: "QTY", width: 36.8 },
  { key: "unit", title: "SATUAN", width: 70.5 },
  { key: "unitPrice", title: "NILAI", width: 94.1 },
  { key: "accommodation", title: "AKOMODASI", width: 105.9 },
  { key: "otherAmount", title: "OTHER", width: 85 },
  { key: "total", title: "TOTAL", width: 78.6 },
  { key: "allocation", title: "Status", width: 56.8 },
  { key: "evidence", title: "Evidence", width: 115.5 },
  { key: "note", title: "KETERANGAN", width: 66.8 },
] as const;

/** Nama hari dalam Bahasa Indonesia, untuk kolom `u`. */
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Nama bulan dalam Bahasa Indonesia. */
const BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** Format rupiah gaya id-ID: `Rp 369.000`. */
function formatRupiah(nilai: unknown): string {
  const angka = toDecimal((nilai as never) ?? 0);
  return `Rp ${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(angka.toNumber())}`;
}

/** Format tanggal panjang gaya Indonesia: `Jumat, 20 November 2026`. */
function formatTanggalPanjang(nilai: Date | null | undefined): string {
  if (!nilai) return "";
  return `${HARI[nilai.getUTCDay()]}, ${nilai.getUTCDate()} ${BULAN[nilai.getUTCMonth()]} ${nilai.getUTCFullYear()}`;
}

/** Format tanggal pendek: `03 Desember 2026`. */
function formatTanggalPendek(nilai: Date | null | undefined): string {
  if (!nilai) return "";
  return `${nilai.getUTCDate()} ${BULAN[nilai.getUTCMonth()]} ${nilai.getUTCFullYear()}`;
}

/** Bentuk baris item yang dipakai model dokumen. */
export type PdfItem = {
  id: string;
  order: number;
  itemDate: Date | null;
  description: string;
  post: string | null;
  category: string | null;
  quantity: unknown;
  unit: string;
  unitPrice: unknown;
  total: unknown;
  allocation: string | null;
  accommodation: string | null;
  otherAmount: unknown;
  itemStatus: string | null;
  evidence: string | null;
  note: string | null;
};

/** Bentuk DBM yang dipakai model dokumen. */
export type PdfCashAdvance = {
  id: string;
  number: string;
  documentNumber: string | null;
  amount: unknown;
  notes: string | null;
  rmDate: Date | null;
  invoiceDueDate: Date | null;
  signerName: string | null;
  signerTitle: string | null;
  approverName: string | null;
  approverTitle: string | null;
  directorName: string | null;
  directorTitle: string | null;
  signPlace: string | null;
  signatureDate: Date | null;
  rab: { title: string };
};

/** Kolom tabel item pada model dokumen. */
export type PdfColumn = {
  key: string;
  title: string;
  /** Lebar dalam poin, sudah diskalakan ke area cetak. */
  width: number;
  /** Posisi kolom pada baris sel. */
  index: number;
};

/** Model dokumen — hasil纯 helper murni, tanpa I/O. */
export type CashAdvancePdfModel = {
  columns: PdfColumn[];
  rows: { cells: string[] }[];
  reconciliation: {
    usedSite: string;
    usedOffice: string;
    remainingSite: string;
    remainingOffice: string;
    saldoLapangan: string;
    budgetSite: string;
    budgetOffice: string;
    totalItems: string;
  };
  lampiran: string[];
  penandaTangan: {
    judul: string;
    nama: string;
    jabatan: string;
  }[];
};

/**
 * Susun model dokumen cetak.
 *
 * Pemetaan kolom yanggni follows dokumen acuan: nilai alokasi ("By Site" /
 * "By Office") dicetak pada kolom `Status`, sedangkan kolom `AKOMODASI`
 * menampilkan kolom `accommodation` yang terpisah. Data di basis data tetap
 * dua kolom terpisah, jadi pemetaan bisa ditukar tanpa migrasi.
 */
export function buildCashAdvancePdfModel(
  dbm: PdfCashAdvance,
  items: PdfItem[]
): CashAdvancePdfModel {
  // Lebar kolom diskalakan ke area cetak supaya tabel pas pada halaman.
  const areaCetak = CASH_ADVANCE_PDF_SIZE.width - CASH_ADVANCE_PDF_MARGIN * 2;
  const lebarAsli = COLUMN_WIDTHS.reduce((acc, c) => acc + c.width, 0);
  const skala = areaCetak / lebarAsli;

  const columns: PdfColumn[] = COLUMN_WIDTHS.map((c, index) => ({
    key: c.key,
    title: c.title,
    width: c.width * skala,
    index,
  }));

  const rows = items.map((item, baris) => ({
    cells: [
      String(baris + 1),
      formatTanggalPanjang(item.itemDate),
      item.description,
      item.post ?? "",
      item.category ?? "",
      toDecimal((item.quantity as never) ?? 0).toString(),
      item.unit,
      formatRupiah(item.unitPrice),
      item.accommodation ?? "",
      item.otherAmount === null || item.otherAmount === undefined
        ? ""
        : formatRupiah(item.otherAmount),
      formatRupiah(item.total),
      item.allocation === "SITE"
        ? "By Site"
        : item.allocation === "OFFICE"
          ? "By Office"
          : "",
      item.evidence ?? "",
      item.note ?? "",
    ],
  }));

  // Fase 1: anggaran site memakai nominal DBM, anggaran office nol.
  // Tabel budget per kategori (SBM / TAMBAHAN CA / TOTAL MATERIAL) adalah
  // entri tersendiri dan belum ada di Fase 1.
  const budgetSite = toDecimal((dbm.amount as never) ?? 0);
  const budgetOffice = toDecimal(0);

  const rekon = reconciliation(
    items.map((item) => ({
      total: toDecimal((item.total as never) ?? 0),
      allocation: item.allocation,
    })),
    budgetSite,
    budgetOffice
  );

  const totalItems = items.reduce(
    (acc, item) => acc.plus(toDecimal((item.total as never) ?? 0)),
    toDecimal(0)
  );

  // Lampiran berisi nomor nota unik, sesuai dokumen acuan (hanya nomor,
  // tanpa berkas nota).
  const lampiran: string[] = [];
  for (const item of items) {
    const nomor = item.evidence?.trim();
    if (nomor && !lampiran.includes(nomor)) lampiran.push(nomor);
  }

  const penandaTangan = [
    {
      judul: "PEMOHON & PENERIMA DANA DI LAPANGAN",
      nama: dbm.signerName ?? "",
      jabatan: dbm.signerTitle ?? "",
    },
    {
      judul: "DISETUJUI",
      nama: dbm.approverName ?? "",
      jabatan: dbm.approverTitle ?? "",
    },
    {
      judul: "DISETUJUI",
      nama: dbm.directorName ?? "",
      jabatan: dbm.directorTitle ?? "",
    },
  ];

  return {
    columns,
    rows,
    reconciliation: {
      usedSite: rekon.usedSite.toString(),
      usedOffice: rekon.usedOffice.toString(),
      remainingSite: rekon.remainingSite.toString(),
      remainingOffice: rekon.remainingOffice.toString(),
      saldoLapangan: rekon.saldoLapangan.toString(),
      budgetSite: budgetSite.toString(),
      budgetOffice: budgetOffice.toString(),
      totalItems: totalItems.toString(),
    },
    lampiran,
    penandaTangan,
  };
}

/**
 * Baca DBM beserta rincian itemnya dari database.
 *
 * Pembacaan ulang dari database disengaja: dokumen yang dicetak harus berisi
 * data terbaru, bukan salinan yang dibuat saat PDF diminta untuk pertama kali.
 */
async function readCashAdvance(cashAdvanceId: string) {
  const row = await prisma.cashAdvance.findUnique({
    where: { id: cashAdvanceId },
    include: {
      rab: { select: { title: true } },
      items: { orderBy: { order: "asc" } },
    },
  });
  if (!row) throw ApiError.notFound("DBM tidak ditemukan");
  return row;
}

/**
 * Render PDF deklarasi cash advance.
 *
 * `pdfkit` diimpor dinamis: modul ini berat dan tak perlu dimuat saat boot
 * server. Pola yang sama dipakai `clientPortal.controller.ts`.
 */
export async function renderCashAdvancePdf(cashAdvanceId: string): Promise<Buffer> {
  const row = await readCashAdvance(cashAdvanceId);
  const model = buildCashAdvancePdfModel(
    row as unknown as PdfCashAdvance,
    row.items as unknown as PdfItem[]
  );

  const PDFDocument = (await import("pdfkit")).default;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: [CASH_ADVANCE_PDF_SIZE.width, CASH_ADVANCE_PDF_SIZE.height],
      margin: CASH_ADVANCE_PDF_MARGIN,
      bufferPages: true,
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    try {
      gambarDokumen(doc, model, row as unknown as PdfCashAdvance);
      tulisNomorHalaman(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Tulis nomor halaman "x of y" di setiap halaman.
 *
 * Jumlah halaman baru diketahui setelah seluruh dokumen selesai digambar,
 * jadi halaman-halaman di-buffer (`bufferPages: true`) lalu ditulis ulang
 * satu per satu pada akhir.
 */
function tulisNomorHalaman(doc: any): void {
  const rentang = doc.bufferedPageRange();
  const total = rentang.count;
  const margin = CASH_ADVANCE_PDF_MARGIN;

  for (let i = 0; i < total; i += 1) {
    doc.switchToPage(rentang.start + i);
    doc
      .font("Helvetica")
      .fontSize(7)
      .text(`Page ${i + 1} of ${total}`, margin, CASH_ADVANCE_PDF_SIZE.height - margin - 10, {
        width: areaCetak(),
        align: "right",
      });
  }
}

/** Lebar area cetak. */
function areaCetak(): number {
  return CASH_ADVANCE_PDF_SIZE.width - CASH_ADVANCE_PDF_MARGIN * 2;
}

/** Batas bawah halaman (dalam koordinat pdfkit). */
function batasBawah(): number {
  return CASH_ADVANCE_PDF_SIZE.height - CASH_ADVANCE_PDF_MARGIN;
}

/**
 * Gambar seluruh isi dokumen.
 *
 * Tabel digambar manual dengan primitive pdfkit (bukan pustaka tabel) supaya
 * lebar kolom dan pengulangan header di setiap halaman dikontrol penuh.
 */
function gambarDokumen(
  doc: any,
  model: CashAdvancePdfModel,
  dbm: PdfCashAdvance
): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();

  // ------------------------------------------------------------------
  // Header
  // ------------------------------------------------------------------
  // Lebar blok kanan atas (RM Number dan friends) ditentukan lebih dulu:
  // judul diletakkan di kiri atas, bukan di tengah seluruh lebar, karena
  // judul yang terpusat akan bertabrakan dengan blok kanan atas.
  const lebarBlokKanan = 260;
  const xBlokKanan = margin + lebar - lebarBlokKanan;

  doc.font("Helvetica-Bold").fontSize(14).text("DEKLARASI CASH ADVANCE", margin, margin, {
    width: lebar - lebarBlokKanan - 20,
  });

  // Blok kanan atas: RM Number, RM Date, Invoice Due Date.
  doc
    .font("Helvetica")
    .fontSize(8)
    .text(
      [
        `RM Number: ${dbm.documentNumber ?? "-"}`,
        `RM Date: ${formatTanggalPendek(dbm.rmDate)}`,
        `Invoice Due Date: ${formatTanggalPendek(dbm.invoiceDueDate)}`,
        `Nomor Internal: ${dbm.number}`,
      ].join("\n"),
      xBlokKanan,
      margin,
      { width: lebarBlokKanan, align: "right" }
    );

  // Baris identitas proyek — di bawah blok kanan atas, bukan di sampingnya,
  // supaya tidak ada yang saling menimpa.
  doc.y = margin + 52;
  doc.font("Helvetica-Bold").fontSize(9).text(`Proyek: ${dbm.rab.title}`, margin, doc.y, {
    width: lebar,
  });
  if (dbm.notes) {
    doc.font("Helvetica").fontSize(8).text(`Note: ${dbm.notes}`, margin, doc.y, { width: lebar });
  }

  doc.moveDown(0.4);
  doc.moveTo(margin, doc.y).lineTo(margin + lebar, doc.y).lineWidth(0.8).stroke();

  // ------------------------------------------------------------------
  // Tabel budget (2 baris: SITE, OFFICE)
  // ------------------------------------------------------------------
  doc.moveDown(0.6);
  gambarTabelBudget(doc, model);

  // ------------------------------------------------------------------
  // Tabel item ration
  // ------------------------------------------------------------------
  doc.moveDown(0.8);
  gambarTabelItem(doc, model);

  // ------------------------------------------------------------------
  // Blok rekonsiliasi
  // ------------------------------------------------------------------
  doc.moveDown(0.8);
  gambarRekap(doc, model);

  // ------------------------------------------------------------------
  // Blok tanda tangan
  // ------------------------------------------------------------------
  gambarTandaTangan(doc, model, dbm);

  // ------------------------------------------------------------------
  // Lampiran nota
  // ------------------------------------------------------------------
  doc.addPage();
  doc.font("Helvetica-Bold").fontSize(11).text("LAMPIRAN NOTA", margin, margin);
  doc.moveDown(0.6);
  if (model.lampiran.length === 0) {
    doc.font("Helvetica").fontSize(9).text("Tidak ada nota terlampir.");
  } else {
    model.lampiran.forEach((nomor, index) => {
      doc.font("Helvetica").fontSize(9).text(`${index + 1}. ${nomor}`);
    });
  }
}

/**
 * Gambar tabel budget (SITE / OFFICE).
 *
 * Fase 1 belum punya entri budget per kategori, jadi SITE memakai nominal DBM
 * dan OFFICE kosong — kolom dicetak supaya bentuk dokumen sama dengan acuan.
 */
function gambarTabelBudget(doc: any, model: CashAdvancePdfModel): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();
  const lebarKolom = [90, 200, 130, 130, 160, 160, lebar - 90 - 200 - 130 - 130 - 160 - 160];
  const judul = ["DELIVERY", "SBM", "NILAI", "TAMBAHAN CA", "TOTAL MATERIAL", "APPROVED", "KETERANGAN"];

  const yAwal = doc.y;
  const tinggiBaris = 16;

  // Baris judul.
  let x = margin;
  doc.font("Helvetica-Bold").fontSize(8);
  judul.forEach((teks, index) => {
    doc.text(teks, x + 3, yAwal + 4, { width: lebarKolom[index] - 6 });
    x += lebarKolom[index];
  });
  doc.moveTo(margin, yAwal + tinggiBaris - 3).lineTo(margin + lebar, yAwal + tinggiBaris - 3).stroke();

  // Baris SITE & OFFICE.
  const baris = [
    ["SITE", "", formatRupiah(model.reconciliation.budgetSite), "", formatRupiah(model.reconciliation.budgetSite), formatRupiah(model.reconciliation.budgetSite), ""],
    ["OFFICE", "", formatRupiah(model.reconciliation.budgetOffice), "", formatRupiah(model.reconciliation.budgetOffice), formatRupiah(model.reconciliation.budgetOffice), ""],
  ];

  doc.font("Helvetica").fontSize(8);
  baris.forEach((nilaiBaris, nomorBaris) => {
    const y = yAwal + tinggiBaris * (nomorBaris + 1) - 3;
    let posX = margin;
    nilaiBaris.forEach((teks, index) => {
      doc.text(teks, posX + 3, y, { width: lebarKolom[index] - 6 });
      posX += lebarKolom[index];
    });
  });

  const yAkhir = yAwal + tinggiBaris * 3 - 3;
  doc.moveTo(margin, yAkhir).lineTo(margin + lebar, yAkhir).stroke();
  doc.y = yAkhir + 4;
}

/**
 * Gambar tabel item ration.
 *
 * Header tabel digulang di setiap halaman: saat baris berikutnya tak muat di
 * halaman ini, halaman baru dibuat dan header digambar ulang — supaya pembaca
 * tak pernah melihat baris tanpa judul kolomnya.
 */
function gambarTabelItem(doc: any, model: CashAdvancePdfModel): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();
  const tinggiHeader = 18;

  const gambarHeader = () => {
    const y = doc.y;
    let x = margin;
    doc.font("Helvetica-Bold").fontSize(6.5);
    model.columns.forEach((kolom) => {
      doc.text(kolom.title, x + 2, y + 5, { width: kolom.width - 4 });
      x += kolom.width;
    });
    doc.moveTo(margin, y + tinggiHeader - 4).lineTo(margin + lebar, y + tinggiHeader - 4).stroke();
    doc.y = y + tinggiHeader;
  };

  gambarHeader();

  doc.font("Helvetica").fontSize(6.5);

  for (const baris of model.rows) {
    // Tinggi baris mengikuti teks paling tinggi di dalamnya.
    let tinggiBaris = 12;
    let x = margin;
    for (const kolom of model.columns) {
      const teks = baris.cells[kolom.index] ?? "";
      const tinggi = doc.heightOfString(teks, { width: kolom.width - 4 });
      if (tinggi + 4 > tinggiBaris) tinggiBaris = tinggi + 4;
      x += kolom.width;
    }

    // Baris yang tak muat dipindah ke halaman berikutnya — baris tak boleh
    // terpotong setengah.
    if (doc.y + tinggiBaris > batasBawah() - 60) {
      doc.addPage();
      gambarHeader();
      doc.font("Helvetica").fontSize(6.5);
    }

    const y = doc.y;
    let posX = margin;
    model.columns.forEach((kolom) => {
      const teks = baris.cells[kolom.index] ?? "";
      doc.text(teks, posX + 2, y + 3, { width: kolom.width - 4 });
      posX += kolom.width;
    });
    doc.y = y + tinggiBaris;
    doc.moveTo(margin, doc.y).lineTo(margin + lebar, doc.y).lineWidth(0.2).stroke();
  }

  if (model.rows.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(8).text("Belum ada rincian item.");
  }
}

/**
 * Gambar blok rekonsiliasi.
 *
 * Semua angka dihitung saat render (bukan disimpan): begitu item berubah,
 * ringkasannya ikut berubah tanpa ada yang harus disegarkan manual.
 */
function gambarRekap(doc: any, model: CashAdvancePdfModel): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();
  const lebarLabel = 220;
  const lebarKolom = (lebar - lebarLabel) / 2;

  const baris = [
    ["Budget SBM", formatRupiah(model.reconciliation.budgetOffice), formatRupiah(model.reconciliation.budgetSite)],
    ["Digunakan sesuai DBM", formatRupiah(model.reconciliation.usedOffice), formatRupiah(model.reconciliation.usedSite)],
    ["Remaining", formatRupiah(model.reconciliation.remainingOffice), formatRupiah(model.reconciliation.remainingSite)],
  ];

  const yAwal = doc.y;
  doc.font("Helvetica-Bold").fontSize(8);
  doc.text("By Office", margin + lebarLabel, yAwal + 2, { width: lebarKolom });
  doc.text("By Site", margin + lebarLabel + lebarKolom, yAwal + 2, { width: lebarKolom });

  doc.font("Helvetica").fontSize(8);
  baris.forEach((nilaiBaris, nomorBaris) => {
    const y = yAwal + 14 + nomorBaris * 13;
    doc.font("Helvetica-Bold").text(nilaiBaris[0], margin, y, { width: lebarLabel });
    doc.font("Helvetica").text(nilaiBaris[1], margin + lebarLabel, y, { width: lebarKolom });
    doc.text(nilaiBaris[2], margin + lebarLabel + lebarKolom, y, { width: lebarKolom });
  });

  const yAkhir = yAwal + 14 + baris.length * 13;
  doc.moveTo(margin, yAkhir).lineTo(margin + lebar, yAkhir).lineWidth(0.5).stroke();

  // Ringkasan akhir: uang di site & sisa uang di office.
  doc.font("Helvetica-Bold").fontSize(8);
  doc.text("UANG di SITE", margin, yAkhir + 6, { width: lebarLabel });
  doc.font("Helvetica").text(
    formatRupiah(model.reconciliation.saldoLapangan),
    margin + lebarLabel,
    yAkhir + 6,
    { width: lebarKolom }
  );
  doc.font("Helvetica-Bold").text("SISA UANG di OFFICE", margin + lebarLabel + lebarKolom, yAkhir + 6, {
    width: lebarKolom,
  });
  doc.font("Helvetica").text(
    formatRupiah(model.reconciliation.remainingOffice),
    margin + lebarLabel + lebarKolom,
    yAkhir + 6,
    { width: lebarKolom }
  );
  doc.font("Helvetica-Bold").text("SALDO LAPANGAN", margin, yAkhir + 19, { width: lebarLabel });
  doc.font("Helvetica").text(
    formatRupiah(model.reconciliation.saldoLapangan),
    margin + lebarLabel,
    yAkhir + 19,
    { width: lebarKolom }
  );

  doc.y = yAkhir + 34;
}

/**
 * Gambar blok tiga tanda tangan.
 *
 * Kota dan tanggal diletakkan di atas nama, dengan garis bawah sebagai tempat
 * tanda tangan — sama seperti dokumen acuan.
 */
function gambarTandaTangan(doc: any, model: CashAdvancePdfModel, dbm: PdfCashAdvance): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();
  const lebarKolom = lebar / 3;

  const yAwal = doc.y + 6;
  const tinggi = 70;

  model.penandaTangan.forEach((pihak, index) => {
    const x = margin + index * lebarKolom;

    doc.font("Helvetica-Bold").fontSize(7).text(pihak.judul, x, yAwal, {
      width: lebarKolom - 20,
      align: "center",
    });

    const kotaTanggal = [
      dbm.signPlace ?? "",
      formatTanggalPanjang(dbm.signatureDate),
    ]
      .filter(Boolean)
      .join(", ");

    doc.font("Helvetica").fontSize(7).text(kotaTanggal, x, yAwal + 26, {
      width: lebarKolom - 20,
      align: "center",
    });

    doc.font("Helvetica-Bold").fontSize(8).text(pihak.nama || "..............................", x, yAwal + 40, {
      width: lebarKolom - 20,
      align: "center",
    });

    if (pihak.jabatan) {
      doc.font("Helvetica").fontSize(7).text(pihak.jabatan, x, yAwal + 50, {
        width: lebarKolom - 20,
        align: "center",
      });
    }

    // Garis bawah sebagai tempat tanda tangan.
    doc
      .moveTo(x + 20, yAwal + tinggi - 12)
      .lineTo(x + lebarKolom - 40, yAwal + tinggi - 12)
      .lineWidth(0.5)
      .stroke();
  });

  doc.y = yAwal + tinggi;
}
