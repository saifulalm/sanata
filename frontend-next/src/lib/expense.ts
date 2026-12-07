/**
 * Tipe dan label untuk modul pengeluaran proyek.
 *
 * Sengaja terpisah dari `adminResources.ts`, yang ditandai `server-only`:
 * komponen klien butuh label dan bentuk datanya untuk merender formulir, dan
 * mengimpornya dari modul pengambil data akan menyeret token admin ke bundel
 * peramban. Pola yang sama sudah dipakai `projectDocs.ts` dan `cashAdvance.ts`.
 *
 * Catatan presisi: semua angka uang dan volume datang dari backend dalam
 * bentuk STRING (hasil `Prisma.Decimal.toString()`), bukan `number`.
 * `toString()` membuang nol di belakang koma, jadi bentuk string yang tiba di
 * frontend tak seragam jumlah desimalnya — format tampilan diurus lewat
 * `formatRupiah` / `formatNumber` dari `@/lib/format`.
 */

/** Kategori pengeluaran yang sah — sama dengan enum backend `ExpenseCategory`. */
export const EXPENSE_CATEGORIES = [
  "MATERIAL",
  "TENAGA",
  "TRANSPORTASI",
  "PERALATAN",
  "LAINNYA",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  MATERIAL: "Material",
  TENAGA: "Tenaga Kerja",
  TRANSPORTASI: "Transportasi",
  PERALATAN: "Peralatan",
  LAINNYA: "Lainnya",
};

/**
 * Pemeriksa apakah sebuah nilai adalah kategori pengeluaran yang sah.
 *
 * Nilai kategori bisa datang dari luar (misalnya query URL pada halaman),
 * sehingga sebelum dipakai sebagai filter harus diperiksa lebih dulu. Tanpa
 * ini, filter yang salah ketik akan diabaikan backend dan pemakai justru
 * mengira hasilnya sudah terfilter.
 */
export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === "string" &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  );
}

export interface ExpenseItem {
  id: string;
  order: number;
  itemName: string;
  usage: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: string;
  category: ExpenseCategory;
  note: string | null;
}

export interface ExpenseDocument {
  id: string;
  rabId: string;
  title: string;
  notes: string | null;
  createdByName: string | null;
  items: ExpenseItem[];
}

export interface ExpenseSummary {
  totalAmount: string;
  totalItems: number;
  byCategory: Partial<Record<ExpenseCategory, { itemCount: number; amount: string }>>;
}

export interface ExpenseBoardData {
  rab: { id: string; number: string; title: string; clientName: string | null };
  expense: ExpenseDocument | null;
  summary: ExpenseSummary;
}
