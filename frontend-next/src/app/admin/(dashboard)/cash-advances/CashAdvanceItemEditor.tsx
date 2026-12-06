"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Plus, Save, Trash2, X } from "lucide-react";
import type { CashAdvanceItem } from "@/lib/cashAdvance";
import { formatRupiah } from "@/lib/format";
import { btn, inputClass, Panel, selectClass } from "@/components/admin/ui";
import {
  createCashAdvanceItemAction,
  deleteCashAdvanceItemAction,
  updateCashAdvanceItemAction,
  type CashAdvanceItemPayload,
} from "./actions";

/**
 * Editor rincian item ration pada DBM.
 *
 * Kolomnya meniru dokumen lapangan: tanggal, deskripsi, pos biaya, kategori,
 * jumlah, satuan, harga satuan, akomodasi, other, alokasi (By Site / By
 * Office), nomor nota, dan keterangan.
 *
 * Pratinjau total dihitung di peramban hanya sebagai bantuan baca — total
 * yang tersimpan dihitung ulang oleh server dari jumlah × harga satuan, jadi
 * nilai di layar tak pernah menjadi sumber kebenaran.
 */

/** Bentuk baris yang sedang disunting di layar. */
interface BarisForm {
  id: string | null;
  itemDate: string;
  description: string;
  post: string;
  category: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  accommodation: string;
  otherAmount: string;
  allocation: "" | "SITE" | "OFFICE";
  itemStatus: string;
  evidence: string;
  note: string;
}

/** Baris kosong untuk baris baru. */
function barisKosong(): BarisForm {
  return {
    id: null,
    itemDate: "",
    description: "",
    post: "",
    category: "",
    quantity: "1",
    unit: "",
    unitPrice: "",
    accommodation: "",
    otherAmount: "",
    allocation: "SITE",
    itemStatus: "",
    evidence: "",
    note: "",
  };
}

/** Ubah baris tersimpan menjadi bentuk formulir. */
function keForm(item: CashAdvanceItem): BarisForm {
  return {
    id: item.id,
    itemDate: item.itemDate ?? "",
    description: item.description,
    post: item.post ?? "",
    category: item.category ?? "",
    quantity: item.quantity,
    unit: item.unit,
    unitPrice: item.unitPrice,
    accommodation: item.accommodation ?? "",
    otherAmount: item.otherAmount ?? "",
    allocation: item.allocation ?? "",
    itemStatus: item.itemStatus ?? "",
    evidence: item.evidence ?? "",
    note: item.note ?? "",
  };
}

/** Ubah bentuk formulir menjadi payload backend. */
function kePayload(form: BarisForm): CashAdvanceItemPayload {
  const jumlah = Number(form.quantity);
  const harga = Number(form.unitPrice);
  const other = form.otherAmount.trim() === "" ? null : Number(form.otherAmount);

  return {
    itemDate: form.itemDate.trim() || null,
    description: form.description.trim(),
    post: form.post.trim() || null,
    category: form.category.trim() || null,
    quantity: Number.isFinite(jumlah) ? jumlah : 0,
    unit: form.unit.trim(),
    unitPrice: Number.isFinite(harga) ? harga : 0,
    allocation: form.allocation === "" ? null : form.allocation,
    accommodation: form.accommodation.trim() || null,
    otherAmount: other !== null && Number.isFinite(other) ? other : null,
    itemStatus: form.itemStatus.trim() || null,
    evidence: form.evidence.trim() || null,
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

/**
 * Susun baris server dari baris formulir.
 *
 * Dipakai hanya sebagai cadangan bila server tak mengembalikan baris yang
 * tersimpan. Total dihitung di sini sebagai hitungan server, bukan dari
 * angka kiriman peramban.
 */
function keBarisServer(form: BarisForm, order: number): CashAdvanceItem {
  return {
    id: form.id ?? `lokal-${order}`,
    order,
    itemDate: form.itemDate.trim() || null,
    description: form.description.trim(),
    post: form.post.trim() || null,
    category: form.category.trim() || null,
    quantity: String(Number(form.quantity) || 0),
    unit: form.unit.trim(),
    unitPrice: String(Number(form.unitPrice) || 0),
    total: String(hitungTotal(form)),
    allocation: form.allocation === "" ? null : form.allocation,
    accommodation: form.accommodation.trim() || null,
    otherAmount: form.otherAmount.trim() === "" ? null : String(Number(form.otherAmount)),
    itemStatus: form.itemStatus.trim() || null,
    evidence: form.evidence.trim() || null,
    note: form.note.trim() || null,
  };
}

export function CashAdvanceItemEditor({
  cashAdvanceId,
  items,
  readOnly,
  onChanged,
}: {
  /** Id DBM induknya. */
  cashAdvanceId: string;
  /** Baris item yang sudah tersimpan. */
  items: CashAdvanceItem[];
  /** Bila true, rincian terkunci (DBM sudah dikirim). */
  readOnly: boolean;
  /** Dipanggil setelah item tersimpan atau dihapus. */
  onChanged: () => void;
}) {
  const [baris, setBaris] = useState<BarisForm | null>(null);
  const [hapusId, setHapusId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  /*
   * Baris yang tampil disimpan di state lokal, bukan langsung dari props.
   *
   * Alasannya: `router.refresh()` tak pernah menyuntikkan objek DBM terbaru
   * ke state client — props `items` masih berisi data lama sampai halaman
   * di-navigasi ulang. Tanpa state lokal, baris yang baru disimpan akan
   * hilang dari layar padahal sudah ada di database.
   */
  const [barisTersimpan, setBarisTersimpan] = useState<CashAdvanceItem[]>(items);

  /*
   * State lokal diselaraskan kembali hanya bila daftar baris dari server
   * benar-benar berubah (mis. setelah render ulang halaman). Menyelaraskan
   * pada setiap render akan menimpa baris yang baru saja ditambahkan lewat
   * peramban, karena props-nya masih berisi data lama.
   */
  const tandaServer = useRef(items.map((item) => item.id).join(","));
  useEffect(() => {
    const tandaSekarang = items.map((item) => item.id).join(",");
    if (tandaSekarang === tandaServer.current) return;
    tandaServer.current = tandaSekarang;
    setBarisTersimpan(items);
  }, [items]);

  /**
   * Ringkasan pemakaian yang dihitung dari baris yang ada.
   *
   * Ini cermin dari perhitungan rekonsiliasi di backend — ditampilkan supaya
   * pemakai melihat sisa kas tanpa harus mencetak dokumen.
   */
  const ringkasan = useMemo(() => {
    let dipakaiSite = 0;
    let dipakaiOffice = 0;
    let total = 0;
    for (const item of barisTersimpan) {
      const nilai = Number(item.total);
      if (!Number.isFinite(nilai)) continue;
      total += nilai;
      if (item.allocation === "SITE") dipakaiSite += nilai;
      else if (item.allocation === "OFFICE") dipakaiOffice += nilai;
    }
    return { dipakaiSite, dipakaiOffice, total };
  }, [barisTersimpan]);

  const ubah = (perubahan: Partial<BarisForm>) => {
    setBaris((saatIni) => (saatIni ? { ...saatIni, ...perubahan } : saatIni));
  };

  const simpan = () => {
    if (!baris) return;
    setError("");

    if (!baris.description.trim()) {
      setError("Nama item wajib diisi");
      return;
    }
    if (!baris.unit.trim()) {
      setError("Satuan wajib diisi");
      return;
    }

    const payload = kePayload(baris);
    startTransition(async () => {
      const hasil = baris.id
        ? await updateCashAdvanceItemAction(cashAdvanceId, baris.id, payload)
        : await createCashAdvanceItemAction(cashAdvanceId, payload);

      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menyimpan rincian item");
        return;
      }

      // Baris tersimpan dipakai dari server (termasuk total hasil hitungan
      // server). Kalau server tak mengirimkannya, baris disusun ulang dari
      // formulir supaya tabel tetap sinkron.
      const tersimpan = hasil.item ?? keBarisServer(baris, barisTersimpan.length + 1);
      setBarisTersimpan((sebelumnya) =>
        baris.id
          ? sebelumnya.map((item) => (item.id === baris.id ? tersimpan : item))
          : [...sebelumnya, tersimpan]
      );
      setBaris(null);
      onChanged();
    });
  };

  const hapus = (itemId: string) => {
    startTransition(async () => {
      const hasil = await deleteCashAdvanceItemAction(cashAdvanceId, itemId);
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menghapus rincian item");
        return;
      }
      setBarisTersimpan((sebelumnya) => sebelumnya.filter((item) => item.id !== itemId));
      setHapusId(null);
      onChanged();
    });
  };

  return (
    <Panel
      title="Rincian item ration"
      description={
        readOnly
          ? "Rincian terkunci karena DBM sudah dikirim."
          : "Daftar barang dan jasa yang dibiayai dari uang muka ini. Total tiap baris dihitung server."
      }
      actions={
        !readOnly && !baris ? (
          <button type="button" className={btn("primary", "sm")} onClick={() => setBaris(barisKosong())}>
            <Plus size={13} /> Tambah item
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
            Belum ada rincian item. Rincian opsional — dokumen tetap bisa dicetak tanpa item.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.12em] text-charcoal-500">
                  <th className="px-2 py-2">NO</th>
                  <th className="px-2 py-2">Tanggal</th>
                  <th className="px-2 py-2">Deskripsi</th>
                  <th className="px-2 py-2">Qty</th>
                  <th className="px-2 py-2">Satuan</th>
                  <th className="px-2 py-2">Harga satuan</th>
                  <th className="px-2 py-2">Alokasi</th>
                  <th className="px-2 py-2">Nota</th>
                  <th className="px-2 py-2 text-right">Total</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {barisTersimpan.map((item, index) => (
                  <tr key={item.id} className="border-t border-white/[0.06]">
                    <td className="px-2 py-2 text-charcoal-500">{index + 1}</td>
                    <td className="px-2 py-2 text-charcoal-400">{item.itemDate ?? "—"}</td>
                    <td className="px-2 py-2 text-white">{item.description}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-2 py-2 text-charcoal-300">{formatRupiah(item.unitPrice)}</td>
                    <td className="px-2 py-2 text-charcoal-300">
                      {item.allocation === "SITE"
                        ? "By Site"
                        : item.allocation === "OFFICE"
                          ? "By Office"
                          : "—"}
                    </td>
                    <td className="px-2 py-2 text-charcoal-400">{item.evidence ?? "—"}</td>
                    <td className="px-2 py-2 text-right font-semibold text-white">
                      {formatRupiah(item.total)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {readOnly ? null : hapusId === item.id ? (
                        <span className="inline-flex items-center gap-1 text-xs">
                          <span className="text-charcoal-400">Hapus baris ini?</span>
                          <button type="button" className={btn("danger", "sm")} onClick={() => hapus(item.id)}>
                            Ya
                          </button>
                          <button
                            type="button"
                            className={btn("ghost", "sm")}
                            onClick={() => setHapusId(null)}
                          >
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
                            aria-label={`Hapus ${item.description}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Ringkasan pemakaian — cermin rekonsiliasi di dokumen cetak. */}
        {barisTersimpan.length > 0 && (
          <div className="flex flex-wrap gap-6 border-t border-white/[0.07] pt-3 text-sm">
            <span className="text-charcoal-400">
              Dipakai site:{" "}
              <span className="font-semibold text-white">{formatRupiah(ringkasan.dipakaiSite)}</span>
            </span>
            <span className="text-charcoal-400">
              Dipakai office:{" "}
              <span className="font-semibold text-white">{formatRupiah(ringkasan.dipakaiOffice)}</span>
            </span>
            <span className="text-charcoal-400">
              Total item:{" "}
              <span className="font-semibold text-white">{formatRupiah(ringkasan.total)}</span>
            </span>
          </div>
        )}

        {/* Formulir baris baru / baris yang disunting. */}
        {baris && (
          <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="item-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Tanggal
                </label>
                <input
                  id="item-date"
                  type="date"
                  value={baris.itemDate}
                  onChange={(e) => ubah({ itemDate: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="item-desc" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Deskripsi
                </label>
                <input
                  id="item-desc"
                  value={baris.description}
                  onChange={(e) => ubah({ description: e.target.value })}
                  className={inputClass}
                  placeholder="Lem Prima D"
                />
              </div>
              <div>
                <label htmlFor="item-category" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Kategori
                </label>
                <select
                  id="item-category"
                  value={baris.category}
                  onChange={(e) => ubah({ category: e.target.value })}
                  className={selectClass}
                >
                  <option value="">—</option>
                  <option value="PROJECT">PROJECT</option>
                  <option value="INTERNAL">INTERNAL</option>
                  <option value="UP">UP</option>
                  <option value="EXTERNAL">EXTERNAL</option>
                </select>
              </div>
              <div>
                <label htmlFor="item-qty" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Jumlah
                </label>
                <input
                  id="item-qty"
                  type="number"
                  min={0}
                  step="0.001"
                  value={baris.quantity}
                  onChange={(e) => ubah({ quantity: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="item-unit" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Satuan
                </label>
                <input
                  id="item-unit"
                  value={baris.unit}
                  onChange={(e) => ubah({ unit: e.target.value })}
                  className={inputClass}
                  placeholder="Gln"
                />
              </div>
              <div>
                <label htmlFor="item-price" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Harga satuan
                </label>
                <input
                  id="item-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={baris.unitPrice}
                  onChange={(e) => ubah({ unitPrice: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="item-allocation" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Alokasi
                </label>
                <select
                  id="item-allocation"
                  value={baris.allocation}
                  onChange={(e) => ubah({ allocation: e.target.value as BarisForm["allocation"] })}
                  className={selectClass}
                >
                  <option value="">—</option>
                  <option value="SITE">By Site</option>
                  <option value="OFFICE">By Office</option>
                </select>
              </div>
              <div>
                <label htmlFor="item-post" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Pos biaya
                </label>
                <input
                  id="item-post"
                  value={baris.post}
                  onChange={(e) => ubah({ post: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="item-accommodation" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Akomodasi
                </label>
                <input
                  id="item-accommodation"
                  value={baris.accommodation}
                  onChange={(e) => ubah({ accommodation: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="item-other" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Other
                </label>
                <input
                  id="item-other"
                  type="number"
                  min={0}
                  step="0.01"
                  value={baris.otherAmount}
                  onChange={(e) => ubah({ otherAmount: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="item-evidence" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Nomor nota
                </label>
                <input
                  id="item-evidence"
                  value={baris.evidence}
                  onChange={(e) => ubah({ evidence: e.target.value })}
                  className={inputClass}
                  placeholder="001.1/DBM/SNT-RSP-PP"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="item-note" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Keterangan
                </label>
                <input
                  id="item-note"
                  value={baris.note}
                  onChange={(e) => ubah({ note: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <p className="text-sm text-charcoal-300">
              Total baris:{" "}
              <span className="font-semibold text-white">
                {formatRupiah(hitungTotal(baris))}
              </span>
              <span className="ml-2 text-xs text-charcoal-500">
                (pratinjau — total final dihitung server)
              </span>
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={btn("secondary", "sm")}
                onClick={() => setBaris(null)}
                disabled={isPending}
              >
                <X size={13} /> Batal
              </button>
              <button type="button" className={btn("primary", "sm")} onClick={simpan} disabled={isPending}>
                <Save size={13} /> {isPending ? "Menyimpan..." : "Simpan baris"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
