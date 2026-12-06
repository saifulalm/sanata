import { Prisma } from "@prisma/client";
import { ApiError } from "@/utils/ApiError";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/utils/money";
import {
  budgetEntryForPdf,
  normalisasiBudgetEntries,
  type BudgetEntry,
} from "@/services/cashAdvance/budget";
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

/**
 * Kolom tabel budget — mengikuti dokumen acuan.
 *
 * Urutan kolom diambil dari teks layer PDF acuan
 * (`001/DBM/SNT-RSP-PP_signed-2.pdf`), yang memuat header sebelas kolom:
 * DESKRIPSI · CATEGORY · PROJECT · QTY · SATUAN · NILAI · TAMBAHAN CA ·
 * TOTAL MATERIAL · TOTAL MATERIAL + DELIVERY · APPROVED · KETERANGAN.
 *
 * Pada dokumen acuan, penanda lokasi ("SITE" / "OFFICE") duduk di kolom
 * paling kanan — kolom KETERANGAN — jadi kolom itu juga jadi penanda baris.
 *
 * Kolom pertama memuat tanggal delivery dan nomor SBM dalam satu sel —
 *persis seperti acuan, di sana kedua datum itu ditulis berdampingan
 * pada satu baris (tanggal di kiri, nomor SBM di bawahnya).
 */
const BUDGET_COLUMNS = [
  { key: "deskripsi", title: "DESKRIPSI" },
  { key: "category", title: "CATEGORY" },
  { key: "project", title: "PROJECT" },
  { key: "qty", title: "QTY" },
  { key: "satuan", title: "SATUAN" },
  { key: "nilai", title: "NILAI" },
  { key: "tambahanCa", title: "TAMBAHAN CA" },
  { key: "totalMaterial", title: "TOTAL MATERIAL" },
  { key: "totalMaterialDelivery", title: "TOTAL MATERIAL + DELIVERY" },
  { key: "approved", title: "APPROVED" },
  { key: "keterangan", title: "KETERANGAN" },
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

/**
 * Format rupiah untuk sel dokumen yang boleh kosong.
 *
 * Dokumen acuan menulis "Rp -" pada sel yang tak terisi (baris OFFICE pada
 * tabel budget, "SISA UANG di OFFICE" pada blok RECAP), bukan "Rp 0".
 * Bedanya penting: "Rp -" berarti "tidak ada angka di sini", sedangkan
 * "Rp 0" berarti "angkanya nol" — dua hal yang berbeda bagi pembaca
 * dokumen, dan membukanya jadi "Rp 0" sempat membuat pembaca mengira ada
 * uang yang ditransfer ke kantor padahal tidak.
 */
function formatRupiahKosong(nilai: unknown): string {
  if (nilai === null || nilai === undefined || nilai === "") return "Rp -";
  const angka = toDecimal(nilai as never);
  if (angka.isZero()) return "Rp -";
  return formatRupiah(angka);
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

  /**
   * Entri anggaran per lokasi (SITE / OFFICE) pada tabel budget.
   *
   * Bentuknya mengikuti kolom tabel budget pada dokumen acuan: tanggal
   * delivery, nomor SBM, kategori proyek, jumlah, satuan, dan empat kolom
   * nominal (NILAI, TAMBAHAN CA, TOTAL MATERIAL, APPROVED) plus keterangan.
   *
   * Semua field nominal boleh null — sel yang kosong dicetak "Rp -".
   */
export type BudgetEntryPdf = {
  deliveryDate: Date | null;
  sbmNumber: string | null;
  category: string | null;
  project: string | null;
  qty: string | null;
  satuan: string | null;
  nilai: string | null;
  tambahanCa: string | null;
  totalMaterial: string | null;
  totalMaterialDelivery: string | null;
  approved: string | null;
  keterangan: string | null;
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
  /**
   * Entri anggaran per lokasi (SITE / OFFICE) pada tabel budget.
   *
   * Disimpan sebagai JSON pada `CashAdvance.budgetEntries`, lalu dinormalisasi
   * menjadi bentuk di atas sebelum dipakai. Normalisasi ada di satu tempat
   * (`@/services/cashAdvance/budget`) supaya service, serializer, dan
   * generator PDF tak masing-masing mengarang bentuknya sendiri.
   */
  budgetEntries?: {
    SITE?: BudgetEntryPdf | null;
    OFFICE?: BudgetEntryPdf | null;
  } | null;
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

/**
 * Baris tabel budget (satu per lokasi: SITE / OFFICE).
 *
 * `lokasi` dipakai untuk mencari barisnya saat menyusun dokumen — urutan baris
 * pada tabel acuan adalah SITE lalu OFFICE.
 */
export type PdfBudgetRow = {
  lokasi: "SITE" | "OFFICE";
  cells: string[];
};

/** Kolom tabel budget pada model dokumen. */
export type PdfBudgetColumn = {
  key: string;
  title: string;
  /** Posisi kolom pada baris sel. */
  index: number;
};

/**
 * Baris TOTAL penutup tabel item.
 *
 * `totalIndex` menandai posisi kolom TOTAL di dalam baris itu, supaya
 * penggambar tak perlu menebak kolom mana yang memuat total.
 */
export type PdfTotalRow = {
  cells: string[];
  totalIndex: number;
};

/** Model dokumen — hasil helper murni, tanpa I/O. */
export type CashAdvancePdfModel = {
  columns: PdfColumn[];
  rows: { cells: string[] }[];
  /** Baris TOTAL dari jumlah seluruh item (dokumen acuan: Rp 713.500). */
  totalRow: PdfTotalRow | null;
  /** Kolom tabel budget. */
  budgetColumns: PdfBudgetColumn[];
  /** Baris tabel budget per lokasi. */
  budgetRows: PdfBudgetRow[];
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

  // Anggaran per lokasi: pada Fase 1 SITE memakai nominal DBM dan OFFICE
  // kosong. Entri budget per kategori (NILAI / TAMBAHAN CA / TOTAL MATERIAL)
  // sudah bisa diisi lewat `budgetEntries` — lihat `CashAdvance.budgetEntries`.
  const budgetSite = toDecimal((dbm.amount as never) ?? 0);
  const budgetOffice = toDecimal(0);

  const budgetColumns: PdfBudgetColumn[] = BUDGET_COLUMNS.map((c, index) => ({
    key: c.key,
    title: c.title,
    index,
  }));

  /**
   * Susun baris budget satu lokasi.
   *
   * Sel kosong dicetak sebagai "Rp -" (lihat `formatRupiahKosong`), bukan
   * "Rp 0" — dokumen acuan memakai "Rp -" pada baris OFFICE.
   */
  const susunBarisBudget = (
    lokasi: "SITE" | "OFFICE",
    entri: BudgetEntryPdf | null,
    nilai: Prisma.Decimal
  ): PdfBudgetRow => {
    const adaNilai = entri !== null && entri.nilai !== null && entri.nilai !== undefined;
    return {
      lokasi,
      cells: [
        // Tanggal delivery dan nomor SBM ditulis berdampingan dalam satu sel,
        // persis seperti dokumen acuan.
        [
          entri?.deliveryDate ? formatTanggalPendek(entri.deliveryDate) : "",
          entri?.sbmNumber ?? "",
        ]
          .filter(Boolean)
          .join("\n"),
        entri?.category ?? "",
        entri?.project ?? "",
        entri?.qty ?? "",
        entri?.satuan ?? "",
        adaNilai ? formatRupiah(entri.nilai) : formatRupiahKosong(nilai),
        entri?.tambahanCa !== null && entri?.tambahanCa !== undefined
          ? formatRupiah(entri.tambahanCa)
          : "Rp -",
        entri?.totalMaterial !== null && entri?.totalMaterial !== undefined
          ? formatRupiah(entri.totalMaterial)
          : "Rp -",
        entri?.totalMaterialDelivery !== null && entri?.totalMaterialDelivery !== undefined
          ? formatRupiah(entri.totalMaterialDelivery)
          : "Rp -",
        entri?.approved !== null && entri?.approved !== undefined
          ? formatRupiah(entri.approved)
          : "Rp -",
        // Kolom paling kanan pada dokumen acuan memuat penanda lokasi.
        entri?.keterangan?.trim() || lokasi,
      ],
    };
  };

  // Entri anggaran dinormalisasi lebih dulu: kolomnya JSONB, jadi bentuknya
  // bisa apa saja tergantung apa yang pernah tersimpan. Normalisasi ada di
  // satu tempat supaya tak ada parsing JSON yang ditulis ulang di banyak modul.
  const entriBudget = normalisasiBudgetEntries(dbm.budgetEntries);
  const budgetRows: PdfBudgetRow[] = [
    susunBarisBudget("SITE", budgetEntryForPdf(entriBudget.SITE), budgetSite),
    susunBarisBudget("OFFICE", budgetEntryForPdf(entriBudget.OFFICE), budgetOffice),
  ];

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

  // Baris TOTAL menutup tabel item — dokumen acuan mencantumkan
  // "Rp 713.500" pada baris ini. Tanpa baris TOTAL, pembaca harus
  // menjumlahkan kolom sendiri dan bisa salah.
  const totalRow: PdfTotalRow | null = rows.length
    ? {
        cells: (() => {
          const kosong = Array<string>(columns.length).fill("");
          // Nomor baris dan tanggal tidak diulang pada baris TOTAL.
          kosong[0] = "";
          kosong[1] = "";
          return kosong;
        })(),
        totalIndex: columns.findIndex((c) => c.key === "total"),
      }
    : null;
  if (totalRow) {
    totalRow.cells[totalRow.totalIndex] = formatRupiah(totalItems);
  }

  return {
    columns,
    rows,
    totalRow,
    budgetColumns,
    budgetRows,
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
 * Kolom dan urutannya mengikuti dokumen acuan: DESKRIPSI · CATEGORY PROJECT ·
 * QTY · SATUAN · NILAI · TAMBAHAN CA · TOTAL MATERIAL · TOTAL MATERIAL +
 * DELIVERY · APPROVED · KETERANGAN.
 *
 * Baris pertama (SITE) memuat tanggal delivery dan nomor SBM pada kolom
 * DESKRIPSI, sesuai acuan.
 */
function gambarTabelBudget(doc: any, model: CashAdvancePdfModel): void {
  const margin = CASH_ADVANCE_PDF_MARGIN;
  const lebar = areaCetak();

  // Lebar kolom: kolom pertama (tanggal delivery + nomor SBM) butuh ruang
  // paling besar karena isinya dua baris teks, kolom KETERANGAN paling
  // kecil karena isinya bebas.
  //
  // Jumlah bobot WAJIB sama dengan jumlah kolom (11). Kalau bobotnya kurang,
  // kolom terakhir tak mendapat lebar sama sekali — teksnya tergeser keluar
  // area cetak dan tercetak terpotong.
  const bobot = [1.9, 1.2, 0.6, 0.8, 1.1, 1.1, 1.3, 1.5, 1.1, 1.1, 0.7];
  const totalBobot = bobot.reduce((a, b) => a + b, 0);
  const lebarKolom = bobot.map((b) => (b / totalBobot) * lebar);

  const yAwal = doc.y;
  const tinggiBaris = 22;

  // Baris judul.
  let x = margin;
  doc.font("Helvetica-Bold").fontSize(7);
  model.budgetColumns.forEach((kolom, index) => {
    doc.text(kolom.title, x + 3, yAwal + 5, { width: lebarKolom[index] - 6 });
    x += lebarKolom[index];
  });
  doc.moveTo(margin, yAwal + tinggiBaris - 4).lineTo(margin + lebar, yAwal + tinggiBaris - 4).stroke();

  // Baris SITE & OFFICE.
  doc.font("Helvetica").fontSize(7.8);
  model.budgetRows.forEach((baris, nomorBaris) => {
    const y = yAwal + tinggiBaris * (nomorBaris + 1) - 4;
    let posX = margin;
    baris.cells.forEach((teks, index) => {
      if (teks) {
        doc.text(teks, posX + 3, y, { width: lebarKolom[index] - 6 });
      }
      posX += lebarKolom[index];
    });
  });

  const yAkhir = yAwal + tinggiBaris * (model.budgetRows.length + 1) - 4;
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
    return;
  }

  // Baris TOTAL menutup tabel — dokumen acuan mencantumkan total seluruh
  // item di sini ("Rp 713.500"), supaya pembaca tak perlu menjumlahkan
  // kolom sendiri.
  if (model.totalRow) {
    doc.font("Helvetica").fontSize(6.5);
    const tinggiBaris = 13;
    const y = doc.y;
    let posX = margin;
    model.columns.forEach((kolom) => {
      const teks = model.totalRow!.cells[kolom.index] ?? "";
      if (teks) {
        doc.font("Helvetica-Bold").text(teks, posX + 2, y + 3, { width: kolom.width - 4 });
      }
      posX += kolom.width;
    });
    doc.y = y + tinggiBaris;
    doc.moveTo(margin, doc.y).lineTo(margin + lebar, doc.y).lineWidth(0.8).stroke();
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
  const lebarLabel = 250;

  // Dua grup kolom, masing-masing beranggota dua kolom (By Office / By Site),
  // persis seperti dokumen acuan: grup pertama "Budget SBM (transfer by HO)"
  // dan grup kedua "Budget SBM (transfer by HO + sisa kas)".
  const lebarGrup = (lebar - lebarLabel) / 2;
  const lebarKolom = lebarGrup / 2;

  const baris = [
    ["Budget SBM (transfer by HO)", formatRupiahKosong(model.reconciliation.budgetOffice), formatRupiah(model.reconciliation.budgetSite)],
    ["Digunakan sesuai DBM", formatRupiahKosong(model.reconciliation.usedOffice), formatRupiah(model.reconciliation.usedSite)],
    ["Remaining", formatRupiahKosong(model.reconciliation.remainingOffice), formatRupiah(model.reconciliation.remainingSite)],
  ];

  // Grup kedua memakai label yang sedikit berbeda: anggaran di grup kedua
  // mencakup sisa kas di kantor, sehingga angkanya bukan sekadar salinan
  // grup pertama.
  const barisGrup2 = [
    ["Budget SBM (transfer by HO + sisa kas)", formatRupiahKosong(model.reconciliation.budgetOffice), formatRupiah(model.reconciliation.budgetSite)],
    ["Digunakan sesuai DBM", formatRupiahKosong(model.reconciliation.usedOffice), formatRupiah(model.reconciliation.usedSite)],
    ["Remaining", formatRupiahKosong(model.reconciliation.remainingOffice), formatRupiah(model.reconciliation.remainingSite)],
  ];

  const yAwal = doc.y;

  // Judul kolom tiap grup.
  doc.font("Helvetica-Bold").fontSize(8);
  const judulGrup = ["By Office", "By Site"];
  [0, 1].forEach((grup) => {
    const xGrup = margin + lebarLabel + grup * lebarGrup;
    judulGrup.forEach((judul, kolom) => {
      doc.text(judul, xGrup + kolom * lebarKolom, yAwal + 2, { width: lebarKolom });
    });
  });

  // Isi tiap grup.
  doc.font("Helvetica").fontSize(8);
  [baris, barisGrup2].forEach((grupBaris, grup) => {
    const xGrup = margin + lebarLabel + grup * lebarGrup;
    grupBaris.forEach((nilaiBaris, nomorBaris) => {
      const y = yAwal + 14 + nomorBaris * 13;
      doc.font("Helvetica-Bold").text(nilaiBaris[0], margin + grup * (lebarLabel + lebarGrup), y, {
        width: lebarLabel,
      });
      doc.font("Helvetica").text(nilaiBaris[1], xGrup, y, { width: lebarKolom });
      doc.text(nilaiBaris[2], xGrup + lebarKolom, y, { width: lebarKolom });
    });
  });

  const yAkhir = yAwal + 14 + baris.length * 13;
  doc.moveTo(margin, yAkhir).lineTo(margin + lebar, yAkhir).lineWidth(0.5).stroke();

  // Ringkasan akhir: uang di site, sisa uang di office, dan saldo lapangan.
  // Nilai kosong dicetak "Rp -" sesuai dokumen acuan.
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
    formatRupiahKosong(model.reconciliation.remainingOffice),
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
