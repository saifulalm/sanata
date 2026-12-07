import { Prisma } from "@prisma/client";
import { money, toDecimal, type DecimalLike } from "@/utils/money";

/**
 * Perhitungan baris dan rekap pengeluaran.
 *
 * Dipisah dari service supaya aturannya bisa diuji tanpa menyentuh database:
 * pembulatan uang dan pengelompokan kategori adalah dua tempat yang paling
 * mudah salah diam-diam, dan keduanya murni.
 */

/**
 * Total satu baris = jumlah × harga satuan, dibulatkan ke rupiah.
 *
 * Pembulatan dilakukan per baris, bukan sekali di akhir. Itu yang persis
 * sama dengan kolom "Total" pada tabel acuan lapangan: pengawas menjumlah
 * angka-angka yang sudah bulat, bukan hasil kali yang masih pecahan.
 */
export function expenseLineTotal(quantity: DecimalLike, unitPrice: DecimalLike): Prisma.Decimal {
  return money(toDecimal(quantity).mul(toDecimal(unitPrice)));
}

/**
 * Jumlah per kategori.
 *
 * Hanya kategori yang punya baris yang muncul di hasil — kategori kosong
 * tak berguna ditampilkan dan bikin rekap makin ramai.
 */
export function expenseCategoryTotals(
  items: Array<{ category: string; total: Prisma.Decimal }>
): Record<string, { itemCount: number; amount: string }> {
  const rekap: Record<string, { itemCount: number; amount: Prisma.Decimal }> = {};

  for (const item of items) {
    const baris = rekap[item.category] ?? { itemCount: 0, amount: new Prisma.Decimal(0) };
    baris.itemCount += 1;
    baris.amount = baris.amount.plus(item.total);
    rekap[item.category] = baris;
  }

  return Object.fromEntries(
    Object.entries(rekap).map(([kategori, nilai]) => [
      kategori,
      { itemCount: nilai.itemCount, amount: nilai.amount.toString() },
    ])
  );
}
