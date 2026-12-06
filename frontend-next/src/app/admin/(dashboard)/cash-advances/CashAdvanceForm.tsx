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

/**
 * Formulir deklarasi DBM.
 *
 * Formulir hanya mengirim persentase, tanggal pengajuan, dan catatan.
 * Nominal TIDAK pernah dikirim dari peramban: backend menghitung ulang dari
 * nilai kontrak RAB, supaya besaran uang yang keluar tidak bisa ditentukan
 * oleh angka yang dipalsukan di sisi klien. Pratinjau nominal di bawah
 * karena itu murni informatif.
 *
 * Rincian item ration dan metadata dokumen cetak punya formulirnya sendiri
 * (lihat `CashAdvanceItemEditor` dan `CashAdvanceDocumentMeta`) karena keduanya
 * punya aturan mengunci sendiri: setelah DBM dikirim, isinya tak boleh
 * berubah diam-diam.
 */
export function CashAdvanceForm({
  rabId,
  contractValue,
  advance,
  onClose,
}: {
  rabId: string;
  /** Nilai kontrak acuan — hanya untuk pratinjau nominal, opsional. */
  contractValue?: string;
  /** DBM yang sedang disunting; kosong berarti membuat DBM baru. */
  advance?: CashAdvance | null;
  onClose: () => void;
}) {
  const [percent, setPercent] = useState(advance?.percent ?? "10");
  const [requestDate, setRequestDate] = useState(advance?.requestDate ?? todayIso());
  const [notes, setNotes] = useState(advance?.notes ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const percentNumber = Number(percent);
  const percentValid = percent.trim() !== "" && Number.isFinite(percentNumber) && percentNumber >= 0 && percentNumber <= 100;
  const contractNumber = Number(contractValue);
  const contractKnown = contractValue !== undefined && Number.isFinite(contractNumber);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!percentValid) {
      setError("Persentase harus berupa angka antara 0 dan 100 persen");
      return;
    }
    if (!requestDate) {
      setError("Tanggal pengajuan wajib diisi");
      return;
    }

    const payload = {
      percent: percentNumber,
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
          ? "Ubah persentase, tanggal pengajuan, atau catatan DBM ini."
          : "Isi persentase uang muka dari nilai kontrak. Nominal dihitung server."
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
            <label htmlFor="dbm-percent" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Persen dari nilai kontrak
            </label>
            <input
              id="dbm-percent"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              className={inputClass}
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

        {/* Pratinjau nominal hanya informatif; nilai final tetap dihitung server. */}
        {contractKnown && percentValid && (
          <p className="text-sm text-charcoal-300">
            Nominal: <span className="font-semibold text-white">Rp {formatRupiah(contractNumber * percentNumber / 100)}</span>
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
        Rincian item & metadata cetak hanya tersedia pada DBM yang sudah ada.
        DBM yang baru dibuat belum punya id, jadi belum bisa ditumpuki baris
        item —makanya blok ini disembunyikan sampai DBM pertama tersimpan.
      */}
      {advance && (
        <div className="mt-4 space-y-4">
          <CashAdvanceItemEditor
            cashAdvanceId={advance.id}
            items={advance.items ?? []}
            readOnly={advance.status !== "DRAFT" && advance.status !== "REJECTED"}
            onChanged={() => router.refresh()}
          />
          <CashAdvanceDocumentMeta advance={advance} />
        </div>
      )}
    </Panel>
  );
}
