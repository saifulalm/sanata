"use client";

import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import type {
  CashAdvance,
  CashAdvanceBudgetEntry,
} from "@/lib/cashAdvance";
import { btn, inputClass, Panel } from "@/components/admin/ui";
import { updateCashAdvanceBudgetAction } from "./actions";

/**
 * Editor tabel anggaran per lokasi pada dokumen cetak DBM.
 *
 * Tabel ini adalah bagian dari dokumen acuan: dua baris tetap (SITE dan
 * OFFICE) dengan kolom DESKRIPSI · CATEGORY · PROJECT · QTY · SATUAN · NILAI ·
 * TAMBAHAN CA · TOTAL MATERIAL · TOTAL MATERIAL + DELIVERY · APPROVED ·
 * KETERANGAN.
 *
 * Kolom paling kanan pada acuan memuat penanda lokasi, jadi baris di sini
 * selalu diberi label lokasi dan tak bisa dihapus.
 *
 * Baris yang kosong seluruhnya berarti "belum diisi" — backend menyimpannya
 * sebagai `null`, dan dokumen mencetaknya sebagai "Rp -" pada kolom nominal,
 * bukan "Rp 0". Perbedaannya penting: "tak ada angka" dan "angka nol" beda
 * maknanya bagi pembaca dokumen.
 */

/** Lokasi yang punya baris pada tabel anggaran. */
const LOKASI = ["SITE", "OFFICE"] as const;
type Lokasi = (typeof LOKASI)[number];

/** Isian form satu baris anggaran (semua berupa teks; nominal dikonversi saat kirim). */
type BarisForm = {
  deliveryDate: string;
  sbmNumber: string;
  category: string;
  project: string;
  qty: string;
  satuan: string;
  nilai: string;
  tambahanCa: string;
  totalMaterial: string;
  totalMaterialDelivery: string;
  approved: string;
  keterangan: string;
};

/** Kolom nominal pada tabel anggaran — semuanya rupiah. */
const KOLOM_NOMINAL = [
  { key: "nilai", label: "NILAI" },
  { key: "tambahanCa", label: "TAMBAHAN CA" },
  { key: "totalMaterial", label: "TOTAL MATERIAL" },
  { key: "totalMaterialDelivery", label: "TOTAL MATERIAL + DELIVERY" },
  { key: "approved", label: "APPROVED" },
] as const satisfies ReadonlyArray<{ key: keyof BarisForm; label: string }>;

/** Baris kosong untuk lokasi yang belum diisi. */
function barisKosong(): BarisForm {
  return {
    deliveryDate: "",
    sbmNumber: "",
    category: "",
    project: "",
    qty: "",
    satuan: "",
    nilai: "",
    tambahanCa: "",
    totalMaterial: "",
    totalMaterialDelivery: "",
    approved: "",
    keterangan: "",
  };
}

/** Ubah entri dari server menjadi isian form. */
function keForm(entri: CashAdvanceBudgetEntry | null): BarisForm {
  if (!entri) return barisKosong();
  return {
    deliveryDate: entri.deliveryDate ?? "",
    sbmNumber: entri.sbmNumber ?? "",
    category: entri.category ?? "",
    project: entri.project ?? "",
    qty: entri.qty ?? "",
    satuan: entri.satuan ?? "",
    nilai: entri.nilai ?? "",
    tambahanCa: entri.tambahanCa ?? "",
    totalMaterial: entri.totalMaterial ?? "",
    totalMaterialDelivery: entri.totalMaterialDelivery ?? "",
    approved: entri.approved ?? "",
    keterangan: entri.keterangan ?? "",
  };
}

/**
 * Ubah isian form menjadi payload server.
 *
 * Nominal dikirim sebagai number, dan string kosong menjadi `null` — supaya
 * server tahu sel itu kosong, bukan bernilai nol.
 */
function kePayload(baris: BarisForm) {
  const angka = (nilai: string): number | null => {
    const bersih = nilai.trim();
    if (bersih === "") return null;
    const hasil = Number(bersih);
    return Number.isFinite(hasil) ? hasil : null;
  };
  const teks = (nilai: string): string | null => {
    const bersih = nilai.trim();
    return bersih === "" ? null : bersih;
  };

  return {
    deliveryDate: teks(baris.deliveryDate),
    sbmNumber: teks(baris.sbmNumber),
    category: teks(baris.category),
    project: teks(baris.project),
    qty: teks(baris.qty),
    satuan: teks(baris.satuan),
    nilai: angka(baris.nilai),
    tambahanCa: angka(baris.tambahanCa),
    totalMaterial: angka(baris.totalMaterial),
    totalMaterialDelivery: angka(baris.totalMaterialDelivery),
    approved: angka(baris.approved),
    keterangan: teks(baris.keterangan),
  };
}

/** Apakah satu baris benar-benar kosong (tak ada isian sama sekali)? */
function barisKosongSemua(baris: BarisForm): boolean {
  return Object.values(baris).every((nilai) => nilai.trim() === "");
}

export function CashAdvanceBudgetEditor({
  advance,
  readOnly,
}: {
  advance: CashAdvance;
  /** DBM yang sudah dikirim tak boleh diubah isinya. */
  readOnly: boolean;
}) {
  const [baris, setBaris] = useState<Record<Lokasi, BarisForm>>({
    SITE: keForm(advance.budgetEntries?.SITE ?? null),
    OFFICE: keForm(advance.budgetEntries?.OFFICE ?? null),
  });
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const ubah = (lokasi: Lokasi, kunci: keyof BarisForm, nilai: string) => {
    setBaris((sebelumnya) => ({
      ...sebelumnya,
      [lokasi]: { ...sebelumnya[lokasi], [kunci]: nilai },
    }));
  };

  const simpan = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    // Nominal harus berupa angka. Ini dicegah di peramban supaya kesalahan
    // ketik ketahuan sebelum datanya dikirim; keunikan & batas nominal
    // sebenarnya tetap dijaga server.
    for (const lokasi of LOKASI) {
      for (const kolom of KOLOM_NOMINAL) {
        const nilai = baris[lokasi][kolom.key].trim();
        if (nilai === "") continue;
        if (!Number.isFinite(Number(nilai))) {
          setError(`Kolom ${kolom.label} pada baris ${lokasi} harus berupa angka`);
          return;
        }
      }
    }

    startTransition(async () => {
      const hasil = await updateCashAdvanceBudgetAction(advance.id, {
        SITE: barisKosongSemua(baris.SITE) ? null : kePayload(baris.SITE),
        OFFICE: barisKosongSemua(baris.OFFICE) ? null : kePayload(baris.OFFICE),
      });
      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menyimpan tabel anggaran");
        return;
      }
      setError("");
    });
  };

  return (
    <Panel
      title="Tabel anggaran"
      description="Nilai per lokasi pada tabel budget dokumen cetak. Sel yang kosong dicetak “Rp -”, bukan “Rp 0”."
    >
      <form onSubmit={simpan} className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {error}
          </p>
        )}

        {LOKASI.map((lokasi) => (
          <fieldset key={lokasi} className="space-y-3 rounded-xl border border-white/[0.08] p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              {lokasi}
            </legend>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-delivery`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Tanggal delivery
                </label>
                <input
                  id={`dbm-budget-${lokasi}-delivery`}
                  type="date"
                  value={baris[lokasi].deliveryDate}
                  onChange={(e) => ubah(lokasi, "deliveryDate", e.target.value)}
                  disabled={readOnly}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-sbm`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Nomor SBM
                </label>
                <input
                  id={`dbm-budget-${lokasi}-sbm`}
                  value={baris[lokasi].sbmNumber}
                  onChange={(e) => ubah(lokasi, "sbmNumber", e.target.value)}
                  disabled={readOnly}
                  placeholder="001/SBM/SNT-SNT-RSP-PP"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-category`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Category
                </label>
                <input
                  id={`dbm-budget-${lokasi}-category`}
                  value={baris[lokasi].category}
                  onChange={(e) => ubah(lokasi, "category", e.target.value)}
                  disabled={readOnly}
                  placeholder="PROJECT"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-project`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Project
                </label>
                <input
                  id={`dbm-budget-${lokasi}-project`}
                  value={baris[lokasi].project}
                  onChange={(e) => ubah(lokasi, "project", e.target.value)}
                  disabled={readOnly}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-qty`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Qty
                </label>
                <input
                  id={`dbm-budget-${lokasi}-qty`}
                  value={baris[lokasi].qty}
                  onChange={(e) => ubah(lokasi, "qty", e.target.value)}
                  disabled={readOnly}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`dbm-budget-${lokasi}-satuan`}
                  className="mb-1 block text-xs text-charcoal-400"
                >
                  Satuan
                </label>
                <input
                  id={`dbm-budget-${lokasi}-satuan`}
                  value={baris[lokasi].satuan}
                  onChange={(e) => ubah(lokasi, "satuan", e.target.value)}
                  disabled={readOnly}
                  className={inputClass}
                />
              </div>

              {KOLOM_NOMINAL.map((kolom) => (
                <div key={kolom.key}>
                  <label
                    htmlFor={`dbm-budget-${lokasi}-${kolom.key}`}
                    className="mb-1 block text-xs text-charcoal-400"
                  >
                    {kolom.label}
                  </label>
                  <input
                    id={`dbm-budget-${lokasi}-${kolom.key}`}
                    type="number"
                    min={0}
                    step="1"
                    inputMode="numeric"
                    value={baris[lokasi][kolom.key]}
                    onChange={(e) => ubah(lokasi, kolom.key, e.target.value)}
                    disabled={readOnly}
                    className={inputClass}
                  />
                </div>
              ))}
            </div>

            <div>
              <label
                htmlFor={`dbm-budget-${lokasi}-keterangan`}
                className="mb-1 block text-xs text-charcoal-400"
              >
                Keterangan
              </label>
              <input
                id={`dbm-budget-${lokasi}-keterangan`}
                value={baris[lokasi].keterangan}
                onChange={(e) => ubah(lokasi, "keterangan", e.target.value)}
                disabled={readOnly}
                className={inputClass}
              />
            </div>
          </fieldset>
        ))}

        {!readOnly && (
          <div className="flex justify-end border-t border-white/[0.07] pt-4">
            <button type="submit" className={btn("primary", "sm")} disabled={isPending}>
              <Save size={13} /> {isPending ? "Menyimpan..." : "Simpan tabel anggaran"}
            </button>
          </div>
        )}
      </form>
    </Panel>
  );
}
