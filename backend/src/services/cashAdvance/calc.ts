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
 */
export function computeAdvanceAmount(contractValue: Numeric, percent: Numeric): Prisma.Decimal {
  return percentOf(keDecimal(contractValue), keDecimal(percent));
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
