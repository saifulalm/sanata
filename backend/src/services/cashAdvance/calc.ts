import { Prisma } from "@prisma/client";
import { DecimalLike, money, percentOf, toDecimal } from "@/utils/money";

/**
 * Helper perhitungan murni untuk modul DBM (Dana Builders Management / uang muka).
 * Tanpa I/O: tidak menyentuh prisma, jaringan, maupun filesystem.
 */

/** Nilai aggregate Prisma kadang null; nol dianggap sebagai "belum ada nilai". */
type Numeric = DecimalLike | null | undefined;

function keDecimal(nilai: Numeric): Prisma.Decimal {
  if (nilai === null || nilai === undefined) return new Prisma.Decimal(0);
  return toDecimal(nilai);
}

/**
 * Nilai kontrak = subtotal RAB (belum termasuk PPN), dibulatkan sebagai uang.
 */
export function contractValueOf(rab: { subtotal: Numeric }): Prisma.Decimal {
  return money(keDecimal(rab.subtotal));
}

/**
 * Nominal DBM = nilai kontrak × persen ÷ 100, dibulatkan 2 desimal (setengah ke atas).
 *
 * Fungsi ini **tidak lagi** dipakai untuk menghitung nominal DBM: sejak
 * dokumen acuan memakai nominal rupiah absolut, nominal berasal dari pemohon
 * dan persentase diturunkan (lihat `derivePercent`). Fungsinya tetap dipakai
 * untuk hal lain yang memang berbasis persentase, dan tetap diuji supaya
 * tak ikut rusak.
 */
export function computeAdvanceAmount(contractValue: Numeric, percent: Numeric): Prisma.Decimal {
  return percentOf(keDecimal(contractValue), keDecimal(percent));
}

/**
 * Turunkan persentase dari nominal DBM terhadap nilai kontrak.
 *
 * Persentase kini hanya **catatan turunan**: dokumen acuan (surat deklarasi
 * uang muka lapangan) menyebut nominal rupiah absolut — "Rp 754.000" —
 * tanpa persentase sama sekali. Jadi angka ini tak pernah menentukan besaran
 * uang yang keluar; ia cuma memberi konteks "berapa besar uang muka ini
 * terhadap nilai kontrak" untuk laporan dan panel admin.
 *
 * Presisi 4 desimal, bukan 2: persentase turunan dari nominal kecil terhadap
 * nilai kontrak besar bisa sangat kecil (Rp 754.000 dari Rp 12,5 miliar =
 * 0,006%), dan dua desimal akan membulatkan 0,005% jadi 0,01% sehingga
 * catatan turunan kehilangan makna.
 *
 * Nilai kontrak nol membuat pembagian tak terdefinisi. Di situ catatan
 * turunan yang tak ada lebih jujur daripada galat, jadi hasilnya nol.
 */
export function derivePercent(amount: Numeric, contractValue: Numeric): Prisma.Decimal {
  const nominal = keDecimal(amount);
  const kontrak = keDecimal(contractValue);
  if (kontrak.isZero()) return new Prisma.Decimal(0);
  return nominal.div(kontrak).mul(100).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Format rupiah gaya id-ID tanpa desimal, contoh: 5.000.000
 */
function formatRupiah(nilai: Numeric): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(keDecimal(nilai).toNumber());
}

/**
 * Kalimat galat ketika total DBM melebihi sisa batas yang tersisa untuk proyek.
 */
export function advanceLimitError(limit: Numeric, requested: Numeric): string {
  return (
    "Total DBM pada proyek ini melebihi sisa batas. " +
    `Sisa batas Rp ${formatRupiah(limit)}, ` +
    `DBM yang diminta Rp ${formatRupiah(requested)}.`
  );
}

/**
 * Total nominal DBM dari baris yang sudah dicairkan (hanya baris berstatus CAIR).
 */
export function disbursedAdvanceTotal(rows: Array<{ amount: Numeric }>): Prisma.Decimal {
  const total = rows.reduce<Prisma.Decimal>(
    (acc, row) => acc.plus(keDecimal(row.amount)),
    new Prisma.Decimal(0),
  );
  return money(total);
}

/**
 * Total satu baris item ration = jumlah × harga satuan, dibulatkan uang.
 *
 * Jumlah boleh pecah (misal 1,5 Gln), jadi perkalian tidak boleh dipotong
 * lebih dulu: membulatkan hanya di akhir memastikan total baris sama dengan
 * yang dihitung pemakai di kertas.
 */
export function itemTotal(quantity: Numeric, unitPrice: Numeric): Prisma.Decimal {
  return money(keDecimal(quantity).mul(keDecimal(unitPrice)));
}

/**
 * Rekonsiliasi pemakaian uang muka: berapa yang terpakai di lapangan, berapa
 * di kantor, dan sisa masing-masing.
 *
 * Item tanpa alokasi (atau alokasi yang tak dikenal) sengaja diabaikan —
 * nilainya tidak boleh dianggap sebagai pemakaian site hanya karena "kebetulan"
 * site adalah kategori pertama.
 *
 * `budgetSite` dan `budgetOffice` adalah anggaran transfer per lokasi; sisa
 * negatif berarti pemakaian melampaui anggaran, dan itu harus terlihat di
 * dokumen, bukan disembunyikan.
 */
export function reconciliation(
  items: Array<{ total: Numeric; allocation: string | null }>,
  budgetSite: Numeric,
  budgetOffice: Numeric
): {
  usedSite: Prisma.Decimal;
  usedOffice: Prisma.Decimal;
  remainingSite: Prisma.Decimal;
  remainingOffice: Prisma.Decimal;
  saldoLapangan: Prisma.Decimal;
} {
  const sumBy = (allocation: string) =>
    money(
      items
        .filter((item) => item.allocation === allocation)
        .reduce<Prisma.Decimal>((acc, item) => acc.plus(keDecimal(item.total)), new Prisma.Decimal(0))
    );

  const usedSite = sumBy("SITE");
  const usedOffice = sumBy("OFFICE");
  const remainingSite = money(keDecimal(budgetSite).minus(usedSite));
  const remainingOffice = money(keDecimal(budgetOffice).minus(usedOffice));

  return {
    usedSite,
    usedOffice,
    remainingSite,
    remainingOffice,
    // "UANG di SITE" pada dokumen acuan = sisa anggaran lapangan.
    saldoLapangan: remainingSite,
  };
}
