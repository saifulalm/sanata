"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandCoins, ListTree, Plus } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  type ExpenseCategory,
  type ExpenseBoardData,
} from "@/lib/expense";
import { formatRupiah } from "@/lib/format";
import { btn, EmptyState, Panel, selectClass, TableWrap, Th, Td, Toolbar, Tr } from "@/components/admin/ui";
import { StatCard } from "@/components/admin/StatCard";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { createExpenseAction, deleteExpenseAction } from "./actions";
import { ExpenseItemEditor } from "./ExpenseItemEditor";

/**
 * Papan catatan pengeluaran satu proyek.
 *
 * Yang ditampilkan sudah difilter server, jadi angka rekap dan isi tabel
 * selalu cocok — baris "Total" menjumlah baris yang benar-benar tampil,
 * bukan seluruh proyek.
 */
export function ExpenseBoard({
  rabId,
  data,
  activeCategory,
}: {
  rabId: string;
  data: ExpenseBoardData;
  /** Kategori yang sedang difilter, dari query URL. */
  activeCategory?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);

  const expense = data.expense;
  const items = expense?.items ?? [];

  const buatLembar = () => {
    setError("");
    startTransition(async () => {
      const hasil = await createExpenseAction(rabId, {
        title: "Pengeluaran Proyek",
        notes: null,
      });
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal membuat lembar pengeluaran");
        return;
      }
      router.refresh();
    });
  };

  const gantiFilter = (kategori: ExpenseCategory | "ALL") => {
    const query = kategori === "ALL" ? "" : `?category=${kategori}`;
    router.push(`/admin/rab/${rabId}/expenses${query}`);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label="Total Pengeluaran"
          value={formatRupiah(data.summary.totalAmount)}
          icon={<HandCoins size={18} />}
        />
        <StatCard
          label="Jumlah Baris"
          value={data.summary.totalItems}
          icon={<ListTree size={18} />}
          hint="Jumlah baris pengeluaran yang tercatat"
        />
      </div>

      {error && (
        <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
          {error}
        </p>
      )}

      {!expense ? (
        <Panel title="Pengeluaran proyek">
          <EmptyState
            icon={<HandCoins size={20} />}
            title="Belum ada lembar pengeluaran"
            description="Buat lembar catatan pengeluaran proyek ini, lalu isi baris pembelian material, transportasi, atau konsumsi pekerja."
          />
          <div className="flex justify-center">
            <button type="button" className={btn("primary", "sm")} disabled={isPending} onClick={buatLembar}>
              <Plus size={13} /> Buat lembar pengeluaran
            </button>
          </div>
        </Panel>
      ) : (
        <>
          <Toolbar>
            <span className="text-xs text-charcoal-400">
              Filter kategori
            </span>
            <select
              value={activeCategory ?? "ALL"}
              onChange={(e) => gantiFilter(e.target.value as ExpenseCategory | "ALL")}
              className={`${selectClass} w-56 py-1.5 text-xs`}
              aria-label="Filter kategori"
            >
              <option value="ALL">Semua kategori</option>
              {EXPENSE_CATEGORIES.map((kategori) => (
                <option key={kategori} value={kategori}>
                  {EXPENSE_CATEGORY_LABEL[kategori]}
                </option>
              ))}
            </select>
            <span className="ml-auto" />
            <button
              type="button"
              disabled={isPending}
              className={btn("danger", "sm")}
              onClick={() =>
                ask({
                  title: "Hapus lembar pengeluaran ini?",
                  description:
                    "Seluruh baris pengeluaran proyek ini ikut terhapus dan tidak bisa dikembalikan.",
                  onConfirm: () =>
                    startTransition(async () => {
                      const hasil = await deleteExpenseAction(rabId, expense.id);
                      if (!hasil.ok) {
                        setError(hasil.message ?? "Gagal menghapus lembar pengeluaran");
                        return;
                      }
                      router.refresh();
                    }),
                })
              }
            >
              Hapus lembar
            </button>
          </Toolbar>

          <ExpenseItemEditor
            rabId={rabId}
            expenseId={expense.id}
            items={items}
            onChanged={() => router.refresh()}
          />

          <Panel title="Rekap per kategori" description="Pecahan total pengeluaran menurut kategori biaya.">
            <TableWrap>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <Th>Kategori</Th>
                    {/* Label kolom memakai "Baris", bukan "Jumlah Baris", supaya
                        tak bentrok dengan kartu statistik "Jumlah Baris" —
                        dua teks yang sama di satu layar bikin pembaca salah
                        menghitung mana yang mana. */}
                    <Th className="text-right">Baris</Th>
                    <Th className="text-right">Jumlah</Th>
                  </tr>
                </thead>
                <tbody>
                  {EXPENSE_CATEGORIES.filter((kategori) => data.summary.byCategory[kategori]).map(
                    (kategori) => {
                      const baris = data.summary.byCategory[kategori]!;
                      return (
                        <Tr key={kategori}>
                          <Td>{EXPENSE_CATEGORY_LABEL[kategori]}</Td>
                          <Td className="text-right">{baris.itemCount}</Td>
                          <Td className="text-right font-semibold text-white">
                            {formatRupiah(baris.amount)}
                          </Td>
                        </Tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        </>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
