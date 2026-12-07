"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  type ExpenseCategory,
  type ExpenseItem,
} from "@/lib/expense";
import { formatNumber, formatRupiah } from "@/lib/format";
import { btn, inputClass, Panel, selectClass } from "@/components/admin/ui";
import {
  createExpenseItemAction,
  deleteExpenseItemAction,
  updateExpenseItemAction,
  type ExpenseItemPayload,
} from "./actions";

/**
 * Editor baris tabel pengeluaran.
 *
 * Kolomnya meniru dokumen lapangan: nama kebutuhan, uraian penggunaan,
 * volume, satuan, harga satuan, total, dan keterangan.
 *
 * Pratinjau total dihitung di peramban hanya sebagai bantuan baca — total
 * yang tersimpan dihitung ulang oleh server dari jumlah × harga satuan, jadi
 * nilai di layar tak pernah menjadi sumber kebenaran.
 */

/** Bentuk baris yang sedang disunting di layar. */
interface BarisForm {
  id: string | null;
  itemName: string;
  usage: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  category: ExpenseCategory;
  note: string;
}

/** Baris kosong untuk baris baru. */
function barisKosong(): BarisForm {
  return {
    id: null,
    itemName: "",
    usage: "",
    // Volume dan harga satuan sengaja dibiarkan kosong, bukan diisi angka
    // default. Kalau diisi "1", mengetik angka akan menyambung jadi "15" —
    // angka yang tak sengaja terpotong. Kosong memaksa pemakai mengetik
    // angkanya sendiri, dan kecekannya dicek saat menyimpan.
    quantity: "",
    unit: "",
    unitPrice: "",
    category: "MATERIAL",
    note: "",
  };
}

/** Ubah baris tersimpan menjadi bentuk formulir. */
function keForm(item: ExpenseItem): BarisForm {
  return {
    id: item.id,
    itemName: item.itemName,
    usage: item.usage ?? "",
    quantity: item.quantity,
    unit: item.unit,
    unitPrice: item.unitPrice,
    category: item.category,
    note: item.note ?? "",
  };
}

/** Ubah bentuk formulir menjadi payload backend. */
function kePayload(form: BarisForm): ExpenseItemPayload {
  const jumlah = Number(form.quantity);
  const harga = Number(form.unitPrice);

  return {
    itemName: form.itemName.trim(),
    usage: form.usage.trim() || null,
    quantity: Number.isFinite(jumlah) ? jumlah : 0,
    unit: form.unit.trim(),
    unitPrice: Number.isFinite(harga) ? harga : 0,
    category: form.category,
    note: form.note.trim() || null,
  };
}

/** Hitung total baris untuk pratinjau di layar. */
function hitungTotal(form: BarisForm): number {
  const jumlah = Number(form.quantity);
  const harga = Number(form.unitPrice);
  if (!Number.isFinite(jumlah) || !Number.isFinite(harga)) return 0;
  return jumlah * harga;
}

export function ExpenseItemEditor({
  rabId,
  expenseId,
  items,
  onChanged,
}: {
  rabId: string;
  /** Id lembar induk baris-baris ini. */
  expenseId: string;
  /** Baris yang sudah tersimpan. */
  items: ExpenseItem[];
  /** Dipanggil setelah baris tersimpan atau dihapus. */
  onChanged: () => void;
}) {
  const [baris, setBaris] = useState<BarisForm | null>(null);
  const [hapusId, setHapusId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  /*
   * Baris yang tampil disimpan di state lokal, bukan langsung dari props.
   *
   * Alasannya: `router.refresh()` tak pernah menyuntikkan objek terbaru ke
   * state client — props `items` masih berisi data lama sampai halaman
   * di-navigasi ulang. Tanpa state lokal, baris yang baru disimpan akan
   * hilang dari layar padahal sudah ada di database.
   */
  const [barisTersimpan, setBarisTersimpan] = useState<ExpenseItem[]>(items);

  /*
   * State lokal diselaraskan kembali hanya bila daftar baris dari server
   * benar-benar berubah. Menyelaraskan pada setiap render akan menimpa baris
   * yang baru saja ditambahkan lewat peramban.
   */
  const tandaServer = useRef(items.map((item) => item.id).join(","));
  useEffect(() => {
    const tandaSekarang = items.map((item) => item.id).join(",");
    if (tandaSekarang === tandaServer.current) return;
    tandaServer.current = tandaSekarang;
    setBarisTersimpan(items);
  }, [items]);

  /** Total seluruh baris yang tampil — dasar baris "Total" di kaki tabel. */
  const totalKeseluruhan = useMemo(
    () => barisTersimpan.reduce((acc, item) => acc + (Number(item.total) || 0), 0),
    [barisTersimpan]
  );

  const ubah = (perubahan: Partial<BarisForm>) => {
    setBaris((saatIni) => (saatIni ? { ...saatIni, ...perubahan } : saatIni));
  };

  const simpan = () => {
    if (!baris) return;
    setError("");

    if (!baris.itemName.trim()) {
      setError("Nama kebutuhan wajib diisi");
      return;
    }
    if (!baris.unit.trim()) {
      setError("Satuan wajib diisi");
      return;
    }
    // Volume dan harga satuan wajib berupa angka yang bisa diurai. Tanpa
    // pemeriksaan ini, "1." atau "abc" akan terkirim sebagai 0 dan totalnya
    // tersimpan nol — angka yang tak sengaja terpotong jadi tersimpan benar.
    const jumlah = Number(baris.quantity);
    const harga = Number(baris.unitPrice);
    if (baris.quantity.trim() === "" || !Number.isFinite(jumlah) || jumlah < 0) {
      setError("Volume harus berupa angka dan tidak boleh negatif");
      return;
    }
    if (baris.unitPrice.trim() === "" || !Number.isFinite(harga) || harga < 0) {
      setError("Harga satuan harus berupa angka dan tidak boleh negatif");
      return;
    }

    const payload = kePayload(baris);
    startTransition(async () => {
      const hasil = baris.id
        ? await updateExpenseItemAction(rabId, expenseId, baris.id, payload)
        : await createExpenseItemAction(rabId, expenseId, payload);

      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menyimpan baris pengeluaran");
        return;
      }

      // Baris tersimpan dipakai dari server (termasuk total hasil hitungan
      // server). Kalau server tak mengirimkannya, baris disusun ulang dari
      // formulir supaya tabel tetap sinkron.
      const tersimpan = hasil.item;
      if (tersimpan) {
        setBarisTersimpan((sebelumnya) =>
          baris.id
            ? sebelumnya.map((item) => (item.id === baris.id ? tersimpan : item))
            : [...sebelumnya, tersimpan]
        );
      }
      setBaris(null);
      onChanged();
    });
  };

  const hapus = (itemId: string) => {
    startTransition(async () => {
      const hasil = await deleteExpenseItemAction(rabId, expenseId, itemId);
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menghapus baris pengeluaran");
        return;
      }
      setBarisTersimpan((sebelumnya) => sebelumnya.filter((item) => item.id !== itemId));
      setHapusId(null);
      onChanged();
    });
  };

  return (
    <Panel
      title="Rincian pengeluaran"
      description="Baris pengeluaran lapangan. Total tiap baris dihitung server dari jumlah dikali harga satuan."
      actions={
        !baris ? (
          <button type="button" className={btn("primary", "sm")} onClick={() => setBaris(barisKosong())}>
            <Plus size={13} /> Tambah baris
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {error}
          </p>
        )}

        {barisTersimpan.length === 0 && !baris ? (
          <p className="text-sm text-charcoal-400">
            Belum ada baris pengeluaran. Tambahkan pembelian material, transportasi, atau konsumsi pekerja.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.12em] text-charcoal-500">
                  <th className="px-2 py-2">No</th>
                  <th className="px-2 py-2">Nama kebutuhan</th>
                  <th className="px-2 py-2">Uraian penggunaan</th>
                  <th className="px-2 py-2">Volume</th>
                  <th className="px-2 py-2">Satuan</th>
                  <th className="px-2 py-2">Harga satuan</th>
                  <th className="px-2 py-2">Kategori</th>
                  <th className="px-2 py-2">Keterangan</th>
                  <th className="px-2 py-2 text-right">Total</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {barisTersimpan.map((item, index) => (
                  <tr key={item.id} className="border-t border-white/[0.06]">
                    <td className="px-2 py-2 text-charcoal-500">{index + 1}</td>
                    <td className="px-2 py-2 text-white">{item.itemName}</td>
                    <td className="px-2 py-2 text-charcoal-400">{item.usage ?? "—"}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {formatNumber(item.quantity)} {item.unit}
                    </td>
                    <td className="px-2 py-2 text-charcoal-300">{formatRupiah(item.unitPrice)}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {EXPENSE_CATEGORY_LABEL[item.category]}
                    </td>
                    <td className="px-2 py-2 text-charcoal-400">{item.note ?? "—"}</td>
                    <td className="px-2 py-2 text-right font-semibold text-white">
                      {formatRupiah(item.total)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {hapusId === item.id ? (
                        <span className="inline-flex items-center gap-1 text-xs">
                          <span className="text-charcoal-400">Hapus baris ini?</span>
                          <button type="button" className={btn("danger", "sm")} onClick={() => hapus(item.id)}>
                            Ya
                          </button>
                          <button type="button" className={btn("ghost", "sm")} onClick={() => setHapusId(null)}>
                            Batal
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            className={btn("ghost", "sm")}
                            onClick={() => {
                              setBaris(keForm(item));
                              setError("");
                            }}
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            className={btn("ghost", "sm")}
                            onClick={() => setHapusId(item.id)}
                            aria-label={`Hapus ${item.itemName}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              {barisTersimpan.length > 0 && (
                <tfoot>
                  <tr className="border-t border-white/15 bg-white/[0.04]">
                    <td className="px-2 py-3" colSpan={8}>
                      <span className="text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-400">
                        Total
                      </span>
                    </td>
                    <td className="px-2 py-3 text-right text-base font-bold text-white">
                      {formatRupiah(totalKeseluruhan)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Formulir baris baru / baris yang disunting. */}
        {baris && (
          <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="exp-item-name" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Nama kebutuhan
                </label>
                <input
                  id="exp-item-name"
                  value={baris.itemName}
                  onChange={(e) => ubah({ itemName: e.target.value })}
                  className={inputClass}
                  placeholder="Pembelian material"
                />
              </div>
              <div>
                <label htmlFor="exp-quantity" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Volume
                </label>
                <input
                  id="exp-quantity"
                  value={baris.quantity}
                  onChange={(e) => ubah({ quantity: e.target.value })}
                  className={inputClass}
                  placeholder="2"
                />
              </div>
              <div>
                <label htmlFor="exp-unit" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Satuan
                </label>
                <input
                  id="exp-unit"
                  value={baris.unit}
                  onChange={(e) => ubah({ unit: e.target.value })}
                  className={inputClass}
                  placeholder="Pcs"
                />
              </div>
              <div>
                <label htmlFor="exp-unit-price" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Harga satuan
                </label>
                <input
                  id="exp-unit-price"
                  value={baris.unitPrice}
                  onChange={(e) => ubah({ unitPrice: e.target.value })}
                  className={inputClass}
                  placeholder="50000"
                />
              </div>
              <div>
                <label htmlFor="exp-category" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Kategori
                </label>
                <select
                  id="exp-category"
                  value={baris.category}
                  onChange={(e) => ubah({ category: e.target.value as ExpenseCategory })}
                  className={selectClass}
                >
                  {EXPENSE_CATEGORIES.map((kategori) => (
                    <option key={kategori} value={kategori}>
                      {EXPENSE_CATEGORY_LABEL[kategori]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="exp-usage" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Uraian penggunaan
                </label>
                <input
                  id="exp-usage"
                  value={baris.usage}
                  onChange={(e) => ubah({ usage: e.target.value })}
                  className={inputClass}
                  placeholder="Penjelasan fungsi atau tujuan pengeluaran"
                />
              </div>
              <div>
                <label htmlFor="exp-note" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Keterangan
                </label>
                <input
                  id="exp-note"
                  value={baris.note}
                  onChange={(e) => ubah({ note: e.target.value })}
                  className={inputClass}
                  placeholder="Tujuan penggunaan atau lokasi pekerjaan"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-white/[0.07] pt-3">
              <span className="text-sm text-charcoal-400">
                Pratinjau total:{" "}
                <span className="font-semibold text-white">
                  {formatRupiah(hitungTotal(baris))}
                </span>
              </span>
              <span className="ml-auto inline-flex gap-2">
                <button type="button" className={btn("secondary", "sm")} onClick={() => setBaris(null)}>
                  Batal
                </button>
                <button type="button" className={btn("primary", "sm")} disabled={isPending} onClick={simpan}>
                  Simpan
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
