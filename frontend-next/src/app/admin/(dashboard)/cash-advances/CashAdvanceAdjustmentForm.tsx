"use client";

import { useState, useTransition } from "react";
import { Save, X } from "lucide-react";
import type {
  AdjustmentDirection,
  CashAdvance,
  CashAdvanceAdjustment,
} from "@/lib/cashAdvance";
import { formatRupiah, todayIso } from "@/lib/format";
import { btn, inputClass, Panel, selectClass, textareaClass } from "@/components/admin/ui";
import { createAdjustmentAction, updateAdjustmentAction } from "./actions";

/**
 * Formulir proposal penyesuaian DBM (koreksi nominal uang muka).
 *
 * Formulir ini mengirim **nominal koreksi**, bukan nominal DBM hasil
 * koreksi. Jadi kalau uang muka dideklarasikan 10 juta dan yang sebenarnya
 * dicairkan hanya 8 juta, orang humbly menulis "Kurang 2 juta" — bukan
 * "8 juta". Alasannya: yang diperbaiki adalah nilai yang **salah**, dan
 * nilai yang salah adalah selisihnya. Menulis nominal hasil koreksi
 * memaksa server menebak selisihnya dari nominal DBM, sementara selisih
 * justru satu-satunya hal yang perlu diaudit.
 *
 * Arah correction bestimmt tanda, bukan angkanya: kolom `amount` di server
 * selalu positif, dan `TAMBAH`/`KURANG` yang membawa arahnya.
 *
 * Batas bawah per-DBM (koreksi `KURANG` tak boleh melebihi nominal DBM)
 * diperiksa dua kali: di sini untuk umpan balik cepat, dan di server
 * sebagai penjaga yang sesungguhnya. Validasi peramban cuma untuk
 *-earnings; kalau peramban lolos, server yang menolak.
 */
export function CashAdvanceAdjustmentForm({
  cashAdvanceId,
  advance,
  adjustment,
  onClose,
}: {
  /** Id DBM induknya — penyesuaian menempel pada DBM ini. */
  cashAdvanceId: string;
  /** DBM induk, dipakai untuk batas bawah nominal koreksi. */
  advance?: Pick<CashAdvance, "amount" | "effectiveAmount"> | null;
  /** Penyesuaian yang sedang disunting; kosong berarti membuat baru. */
  adjustment?: CashAdvanceAdjustment | null;
  onClose: () => void;
}) {
  const [direction, setDirection] = useState<AdjustmentDirection>(
    adjustment?.direction ?? "KURANG"
  );
  const [amount, setAmount] = useState(adjustment?.amount ?? "");
  const [reason, setReason] = useState(adjustment?.reason ?? "");
  const [requestDate, setRequestDate] = useState(
    adjustment?.requestDate ?? todayIso()
  );
  const [notes, setNotes] = useState(adjustment?.notes ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const amountNumber = Number(amount);
  const amountValid =
    amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber > 0;

  // Batas bawah per-DBM: koreksi `KURANG` tak boleh melebihi sisa offset
  // efektif DBM induk. Sisa itu bukan `amount` DBM — kalau sudah ada koreksi
  // sebelumnya, sisa yang boleh dikoreksi justru makin kecil.
  const sisaOffset = advance
    ? Math.max(0, Number(advance.effectiveAmount ?? advance.amount))
    : null;
  const exceedsLowerBound =
    direction === "KURANG" &&
    amountValid &&
    sisaOffset !== null &&
    amountNumber > sisaOffset;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!amountValid) {
      setError("Nominal koreksi harus berupa angka dan lebih besar dari nol");
      return;
    }
    if (!reason.trim()) {
      setError("Alasan koreksi wajib diisi");
      return;
    }
    if (!requestDate) {
      setError("Tanggal pengajuan wajib diisi");
      return;
    }
    if (exceedsLowerBound) {
      setError(
        "Koreksi melebihi sisa uang muka DBM induk. Sisa yang boleh dikoreksi turun adalah Rp " +
          formatRupiah(String(sisaOffset))
      );
      return;
    }

    const payload = {
      direction,
      amount: amountNumber,
      reason: reason.trim(),
      requestDate,
      notes: notes.trim() ? notes.trim() : null,
    };

    startTransition(async () => {
      const result = adjustment
        ? await updateAdjustmentAction(adjustment.id, payload)
        : await createAdjustmentAction(cashAdvanceId, payload);

      if (!result.ok) {
        setError(result.message ?? "Gagal menyimpan proposal penyesuaian");
        return;
      }
      onClose();
    });
  };

  return (
    <Panel
      title={adjustment ? "Sunting Penyesuaian" : "Ajukan Penyesuaian"}
      description={
        adjustment
          ? "Ubah arah, nominal koreksi, atau alasan pengajuan ini."
          : "Tulis selisih antara uang muka yang dideklarasikan dan yang benar-benar dicairkan."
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
            <label
              htmlFor="adj-direction"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Arah koreksi
            </label>
            <select
              id="adj-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as AdjustmentDirection)}
              className={selectClass}
            >
              <option value="KURANG">Kurang — uang muka sebenarnya lebih kecil</option>
              <option value="TAMBAH">Tambah — uang muka sebenarnya lebih besar</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="adj-amount"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Nominal koreksi (Rp)
            </label>
            <input
              id="adj-amount"
              type="number"
              min={0}
              step="1"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
              placeholder="2000000"
              required
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="adj-reason"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
          >
            Alasan koreksi
          </label>
          <textarea
            id="adj-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: transfer keluar hanya Rp 8.000.000, bukan Rp 10.000.000"
            className={textareaClass}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="adj-request-date"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Tanggal pengajuan
            </label>
            <input
              id="adj-request-date"
              type="date"
              value={requestDate}
              onChange={(e) => setRequestDate(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div>
            <label
              htmlFor="adj-notes"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Catatan
            </label>
            <textarea
              id="adj-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan (opsional)"
              className={textareaClass}
            />
          </div>
        </div>

        {/* Sisa offset efektif DBM induk. Angka ini yang jadi penanda
            koreksi yang tak akan ditolak batas bawah — jadi menampilkan
            sisanya lebih jujur daripada menunggu penolakan server. */}
        {sisaOffset !== null && (
          <p className="text-sm text-charcoal-300">
            Sisa uang muka DBM induk yang boleh dikoreksi turun:{" "}
            <span className="font-semibold text-white">Rp {formatRupiah(String(sisaOffset))}</span>
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-white/[0.07] pt-4">
          <button type="button" onClick={onClose} className={btn("secondary", "sm")} disabled={isPending}>
            Batal
          </button>
          <button type="submit" className={btn("primary", "sm")} disabled={isPending}>
            <Save size={13} /> {isPending ? "Menyimpan..." : "Simpan Proposal"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
