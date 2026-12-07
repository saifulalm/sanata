"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type { ExpenseCategory, ExpenseItem } from "@/lib/expense";

/**
 * Server action untuk modul pengeluaran proyek.
 *
 * Semuanya mengembalikan `Result` alih-alih melempar: angka yang ditolak
 * karena salah ketik tidak boleh membuat pemakai kehilangan seluruh isian
 * yang sudah diketik.
 */
type Result = { ok: boolean; message?: string };

function fail(err: unknown, fallback: string): Result {
  return { ok: false, message: err instanceof AdminApiError ? err.message : fallback };
}

/**
 * Segarkan halaman pengeluaran proyek.
 *
 * Angka total, jumlah baris, dan rekap per kategori saling terkait — satu
 * perubahan baris mengubah ketiganya, jadi semuanya disegarkan bersama.
 */
function revalidateExpense(rabId: string) {
  revalidatePath(`/admin/rab/${rabId}/expenses`);
}

/** Isi satu baris tabel pengeluaran. */
export interface ExpenseItemPayload {
  itemName: string;
  usage: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  category: ExpenseCategory;
  note: string | null;
}

/** Isi lembar catatan pengeluaran. */
export interface ExpenseDocumentPayload {
  title: string;
  notes: string | null;
}

export async function createExpenseAction(
  rabId: string,
  payload: ExpenseDocumentPayload
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal membuat lembar pengeluaran");
  }
}

export async function updateExpenseAction(
  rabId: string,
  expenseId: string,
  payload: ExpenseDocumentPayload
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menyimpan lembar pengeluaran");
  }
}

export async function deleteExpenseAction(rabId: string, expenseId: string): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}`, { method: "DELETE" });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus lembar pengeluaran");
  }
}

export async function createExpenseItemAction(
  rabId: string,
  expenseId: string,
  payload: ExpenseItemPayload
): Promise<Result & { item?: ExpenseItem }> {
  try {
    const res = await adminFetch<{ data: ExpenseItem }>(
      `/rab/${rabId}/expenses/${expenseId}/items`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    revalidateExpense(rabId);
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan baris pengeluaran");
  }
}

export async function updateExpenseItemAction(
  rabId: string,
  expenseId: string,
  itemId: string,
  payload: ExpenseItemPayload
): Promise<Result & { item?: ExpenseItem }> {
  try {
    const res = await adminFetch<{ data: ExpenseItem }>(
      `/rab/${rabId}/expenses/${expenseId}/items/${itemId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
    revalidateExpense(rabId);
    return { ok: true, item: res.data };
  } catch (err) {
    return fail(err, "Gagal menyimpan baris pengeluaran");
  }
}

export async function deleteExpenseItemAction(
  rabId: string,
  expenseId: string,
  itemId: string
): Promise<Result> {
  try {
    await adminFetch(`/rab/${rabId}/expenses/${expenseId}/items/${itemId}`, {
      method: "DELETE",
    });
    revalidateExpense(rabId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Gagal menghapus baris pengeluaran");
  }
}
