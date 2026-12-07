import { Prisma, type ExpenseCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, toDecimal } from "@/utils/money";
import { expenseCategoryTotals, expenseLineTotal } from "@/services/expense/calc";
import type { ExpenseDocumentInput, ExpenseItemInput } from "@/validators/expense.validator";

/**
 * Pengeluaran proyek — lembar catatan belanja lapangan.
 *
 * Yang paling dijaga di berkas ini: besaran uang tak pernah datang dari
 * klien. Total baris selalu dihitung dari jumlah × harga satuan, dan baris
 * hanya bisa diubah lewat lembar induknya yang benar — jadi ID baris milik
 * lembar lain tak bisa dipakai untuk menyunting catatan proyek ini.
 */

const include = {
  createdBy: { select: { id: true, name: true } },
} as const;

type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof include }>;
type ExpenseItemRowDb = Prisma.ExpenseItemGetPayload<Record<string, never>>;

/** Serialisasi satu baris — semua angka jadi string. */
function serializeItem(row: ExpenseItemRowDb) {
  return {
    id: row.id,
    order: row.order,
    itemName: row.itemName,
    usage: row.usage,
    quantity: row.quantity.toString(),
    unit: row.unit,
    unitPrice: row.unitPrice.toString(),
    total: row.total.toString(),
    category: row.category,
    note: row.note,
  };
}

/**
 * Serialisasi lembar.
 *
 * Baris-barisnya dimuat terpisah (bukan lewat `include`) supaya filter
 * kategori bisa diteruskan ke kueri, bukan disaring di memori setelah
 * semua baris terbaca.
 */
function serialize(row: ExpenseRow, items: ExpenseItemRowDb[] = []) {
  return {
    id: row.id,
    rabId: row.rabId,
    title: row.title,
    notes: row.notes,
    createdByName: row.createdBy?.name ?? null,
    items: items.map(serializeItem),
  };
}

export type ExpenseItemRow = ReturnType<typeof serializeItem>;
export type ExpenseDocument = ReturnType<typeof serialize>;

/** Ambil lembar milik proyek; null bila belum ada lembar. */
async function findLembar(rabId: string): Promise<ExpenseRow | null> {
  return prisma.expense.findUnique({
    where: { rabId },
    include,
  });
}

/**
 * Pastikan baris benar-benar milik lembar yang diminta.
 *
 * Tanpa pemeriksaan ini, ID baris dari lembar lain bisa dipakai untuk
 * menyunting catatan proyek ini — dan ID baris itu bisa bocor lewat URL.
 */
async function findItem(expenseId: string, itemId: string): Promise<ExpenseItemRowDb> {
  const item = await prisma.expenseItem.findUnique({ where: { id: itemId } });
  if (!item || item.expenseId !== expenseId) {
    throw ApiError.notFound("Baris pengeluaran tidak ditemukan pada lembar ini");
  }
  return item;
}

export async function listExpense(rabId: string, query: { category?: string } = {}) {
  const rab = await prisma.rab.findUnique({
    where: { id: rabId },
    select: { id: true, number: true, title: true, clientName: true },
  });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const lembar = await findLembar(rabId);

  // Tanpa lembar, proyek belum punya catatan pengeluaran sama sekali.
  if (!lembar) {
    return {
      rab,
      expense: null,
      summary: { totalAmount: "0", totalItems: 0, byCategory: {} },
    };
  }

  // Baris dimuat terpisah supaya filter kategori diteruskan ke kueri.
  const baris = await prisma.expenseItem.findMany({
    where: {
      expenseId: lembar.id,
      ...(query.category ? { category: query.category as ExpenseCategory } : {}),
    },
    orderBy: { order: "asc" },
  });

  const totalAmount = baris.reduce(
    (acc, item) => acc.plus(item.total),
    new Prisma.Decimal(0)
  );

  return {
    rab,
    expense: serialize(lembar, baris),
    summary: {
      totalAmount: money(totalAmount).toString(),
      totalItems: baris.length,
      byCategory: expenseCategoryTotals(
        baris.map((item) => ({ category: item.category, total: item.total }))
      ),
    },
  };
}

export async function createExpense(
  rabId: string,
  input: ExpenseDocumentInput,
  userId: string
): Promise<ExpenseDocument> {
  const rab = await prisma.rab.findUnique({ where: { id: rabId }, select: { id: true } });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const ada = await prisma.expense.findUnique({ where: { rabId } });
  if (ada) {
    throw ApiError.conflict("Proyek ini sudah punya lembar pengeluaran");
  }

  const lembar = await prisma.expense.create({
    data: {
      rabId,
      title: input.title,
      notes: input.notes ?? null,
      createdById: userId,
    },
    include,
  });

  return serialize(lembar, []);
}

export async function updateExpense(
  expenseId: string,
  input: ExpenseDocumentInput
): Promise<ExpenseDocument> {
  const ada = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!ada) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  const lembar = await prisma.expense.update({
    where: { id: expenseId },
    data: { title: input.title, notes: input.notes ?? null },
    include,
  });

  const items = await prisma.expenseItem.findMany({
    where: { expenseId: lembar.id },
    orderBy: { order: "asc" },
  });

  return serialize(lembar, items);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const ada = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!ada) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  // Baris ikut terhapus lewat cascade di basis data.
  await prisma.expense.delete({ where: { id: expenseId } });
}

export async function createExpenseItem(
  expenseId: string,
  input: ExpenseItemInput
): Promise<ExpenseItemRow> {
  const lembar = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!lembar) throw ApiError.notFound("Lembar pengeluaran tidak ditemukan");

  const jumlah = await prisma.expenseItem.count({ where: { expenseId } });

  const item = await prisma.expenseItem.create({
    data: {
      expenseId,
      order: jumlah + 1,
      itemName: input.itemName,
      usage: input.usage ?? null,
      quantity: toDecimal(input.quantity),
      unit: input.unit,
      unitPrice: money(input.unitPrice),
      // Total SELALU dihitung server — angka kiriman klien tak pernah dipakai.
      total: expenseLineTotal(input.quantity, input.unitPrice),
      category: input.category as ExpenseCategory,
      note: input.note ?? null,
    },
  });

  return serializeItem(item);
}

export async function updateExpenseItem(
  expenseId: string,
  itemId: string,
  input: ExpenseItemInput
): Promise<ExpenseItemRow> {
  await findItem(expenseId, itemId);

  const item = await prisma.expenseItem.update({
    where: { id: itemId },
    data: {
      itemName: input.itemName,
      usage: input.usage ?? null,
      quantity: toDecimal(input.quantity),
      unit: input.unit,
      unitPrice: money(input.unitPrice),
      total: expenseLineTotal(input.quantity, input.unitPrice),
      category: input.category as ExpenseCategory,
      note: input.note ?? null,
    },
  });

  return serializeItem(item);
}

export async function deleteExpenseItem(expenseId: string, itemId: string): Promise<void> {
  await findItem(expenseId, itemId);
  await prisma.expenseItem.delete({ where: { id: itemId } });
}
