"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, X } from "lucide-react";
import type { CashAdvance } from "@/lib/cashAdvance";
import { formatRupiah, todayIso } from "@/lib/format";
import { btn, inputClass, Panel, textareaClass } from "@/components/admin/ui";
import { createCashAdvanceAction, updateCashAdvanceAction } from "./actions";
import { CashAdvanceDocumentMeta } from "./CashAdvanceDocumentMeta";
import { CashAdvanceItemEditor } from "./CashAdvanceItemEditor";
import { CashAdvanceBudgetEditor } from "./CashAdvanceBudgetEditor";

/**
 * Formulir deklarasi DBM.
 *
 * Formulir mengirim nominal dalam rupiah mutlak — "Rp 754.000" — bukan
 * persentase terhadap nilai kontrak. Alasannya mengikuti dokumen acuan yang
 * dipakai lapangan: surat deklarasi uang muka menyebut nominal absolut dan
 * tak memuat persentase sama sekali di header, tabel budget, maupun blok
 * RECAP. Jadi persentase diturunkan server dari nominal ÷ nilai kontrak,
 * dan hanya dipakai sebagai catatan laporan.
 *
 * Konsekuensinya harus jujur: nominal yang menentukan besaran uang keluar
 * berasal dari peramban. Penjaga yang tersisa adalah **batas jumlah DBM per
 * proyek** — total DBM pada satu proyek tak boleh melebihi nilai kontrak
 * RAB — dan pemeriksaan itu dijalankan di server, di dalam transaksi yang
 * mengunci baris RAB proyek.
 *
 * Rincian item ration, tabel anggaran, dan metadata dokumen cetak punya
 * formulirnya sendiri karena semuanya punya aturan mengunci sendiri: setelah
 * DBM dikirim, isinya tak boleh berubah diam-diam.
 */
export function CashAdvanceForm({
  rabId,
  contractValue,
  advance,
  onClose,
}: {
  rabId: string;
  /** Nilai kontrak acuan — hanya untuk catatan persentase, opsional. */
  contractValue?: string;
  /** DBM yang sedang disunting; kosong berarti membuat DBM baru. */
  advance?: CashAdvance | null;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(advance?.amount ?? "");
  const [requestDate, setRequestDate] = useState(advance?.requestDate ?? todayIso());
  const [notes, setNotes] = useState(advance?.notes ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const amountNumber = Number(amount);
  const amountValid =
    amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber > 0;
  const contractNumber = Number(contractValue);
  const contractKnown = contractValue !== undefined && Number.isFinite(contractNumber);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!amountValid) {
      setError("Nominal DBM harus berupa angka dan lebih besar dari nol");
      return;
    }
    if (!requestDate) {
      setError("Tanggal pengajuan wajib diisi");
      return;
    }

    const payload = {
      amount: amountNumber,
      requestDate,
      notes: notes.trim() ? notes.trim() : null,
    };

    startTransition(async () => {
      const result = advance
        ? await updateCashAdvanceAction(advance.id, payload)
        : await createCashAdvanceAction({ rabId, ...payload });

      if (!result.ok) {
        setError(result.message ?? "Gagal menyimpan DBM");
        return;
      }
      onClose();
    });
  };

  return (
    <Panel
      title={advance ? "Sunting DBM" : "Buat DBM"}
      description={
        advance
          ? "Ubah nominal, tanggal pengajuan, atau catatan DBM ini."
          : "Isi nominal uang muka dalam rupiah. Nilainya dikunci di sisi server agar total DBM tak melebihi nilai kontrak proyek."
      }
      actions={
        <button type="button" onClick={onClose} className={btn("ghost", "sm")} disabled={isPending}>
          <X size={13} /> Tutup
        </button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {error}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="dbm-amount" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Nominal uang muka (Rp)
            </label>
            <input
              id="dbm-amount"
              type="number"
              min={0}
              step="1"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
              placeholder="754000"
              required
            />
          </div>

          <div>
            <label htmlFor="dbm-request-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Tanggal pengajuan
            </label>
            <input
              id="dbm-request-date"
              type="date"
              value={requestDate}
              onChange={(e) => setRequestDate(e.target.value)}
              className={inputClass}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="dbm-notes" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
            Catatan
          </label>
          <textarea
            id="dbm-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Keperluan uang muka (opsional)"
            className={textareaClass}
          />
        </div>

        {/*
          Catatan persentase hanya informatif: persentase adalah turunan dari
          nominal terhadap nilai kontrak, bukan input yang menentukan nominal.
        */}
        {contractKnown && amountValid && (
          <p className="text-sm text-charcoal-300">
            Setara{" "}
            <span className="font-semibold text-white">
              {amountNumber / contractNumber < 0.0001
                ? "< 0,01"
                : `${((amountNumber / contractNumber) * 100).toLocaleString("id-ID", {
                    maximumFractionDigits: 4,
                  })}`}
              %
            </span>{" "}
            dari nilai kontrak Rp {formatRupiah(contractNumber)}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-white/[0.07] pt-4">
          <button type="button" onClick={onClose} className={btn("secondary", "sm")} disabled={isPending}>
            Batal
          </button>
          <button type="submit" className={btn("primary", "sm")} disabled={isPending}>
            <Save size={13} /> {isPending ? "Menyimpan..." : "Simpan DBM"}
          </button>
        </div>
      </form>

      {/*
        Rincian item, tabel anggaran & metadata cetak hanya tersedia pada DBM
        yang sudah ada. DBM yang baru dibuat belum punya id, jadi belum bisa
        ditumpuki baris item —makanya blok ini disembunyikan sampai DBM pertama
        tersimpan.
      */}
      {advance && (
        <div className="mt-4 space-y-4">
          <CashAdvanceItemEditor
            cashAdvanceId={advance.id}
            items={advance.items ?? []}
            readOnly={advance.status !== "DRAFT" && advance.status !== "REJECTED"}
            onChanged={() => router.refresh()}
          />
          <CashAdvanceBudgetEditor
            advance={advance}
            readOnly={advance.status !== "DRAFT" && advance.status !== "REJECTED"}
          />
          <CashAdvanceDocumentMeta advance={advance} />
        </div>
      )}
    </Panel>
  );
}
