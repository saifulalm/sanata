"use client";

import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import type { CashAdvance } from "@/lib/cashAdvance";
import { btn, inputClass, Panel } from "@/components/admin/ui";
import { updateCashAdvanceDocumentAction } from "./actions";

/**
 * Metadata dokumen cetak DBM.
 *
 * Isian ini hanya relevan untuk dokumen cetak (PDF): nomor PDF, tanggal RM,
 * batas invoice, dan blok tanda tangan. Semuanya disimpan lewat endpoint
 * `PUT /:id/document` — terpisah dari isi DBM sendiri, karena yang menentukan
 * besaran uang tetap persentase DBM, bukan metadata cetak.
 *
 * Nomor PDF punya pola `001/DBM/KODE-PROYEK` dan wajib unik; uniqueness-nya
 * dijaga backend, jadi pesan galat dari sana ditampilkan apa adanya.
 */
export function CashAdvanceDocumentMeta({ advance }: { advance: CashAdvance }) {
  const [documentNumber, setDocumentNumber] = useState(advance.documentNumber ?? "");
  const [rmDate, setRmDate] = useState(advance.rmDate ?? "");
  const [invoiceDueDate, setInvoiceDueDate] = useState(advance.invoiceDueDate ?? "");
  const [signerName, setSignerName] = useState(advance.signerName ?? "");
  const [signerTitle, setSignerTitle] = useState(advance.signerTitle ?? "");
  const [approverName, setApproverName] = useState(advance.approverName ?? "");
  const [approverTitle, setApproverTitle] = useState(advance.approverTitle ?? "");
  const [directorName, setDirectorName] = useState(advance.directorName ?? "");
  const [directorTitle, setDirectorTitle] = useState(advance.directorTitle ?? "");
  const [signPlace, setSignPlace] = useState(advance.signPlace ?? "");
  const [signatureDate, setSignatureDate] = useState(advance.signatureDate ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  /** Kosongkan field yang tak diisi — backend menyimpan null, bukan string kosong. */
  const kosongkan = (nilai: string) => (nilai.trim() === "" ? null : nilai.trim());

  const simpan = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const nomor = documentNumber.trim();
    // Validasi bentuk nomor dicegah di peramban supaya salah format ketahuan
    // lebih dulu; keunikan tetap dijaga backend.
    if (nomor && !/^\d{3}\/DBM\/[A-Z0-9-]+$/.test(nomor)) {
      setError("Nomor PDF harus berformat 001/DBM/KODE-PROYEK");
      return;
    }

    startTransition(async () => {
      const hasil = await updateCashAdvanceDocumentAction(advance.id, {
        documentNumber: kosongkan(nomor),
        rmDate: kosongkan(rmDate),
        invoiceDueDate: kosongkan(invoiceDueDate),
        signerName: kosongkan(signerName),
        signerTitle: kosongkan(signerTitle),
        approverName: kosongkan(approverName),
        approverTitle: kosongkan(approverTitle),
        directorName: kosongkan(directorName),
        directorTitle: kosongkan(directorTitle),
        signPlace: kosongkan(signPlace),
        signatureDate: kosongkan(signatureDate),
      });

      if (!hasil.ok) {
        setError(hasil.message ?? "Gagal menyimpan metadata dokumen cetak");
        return;
      }
      setError("");
    });
  };

  return (
    <Panel
      title="Metadata dokumen cetak"
      description="Nomor PDF, tanggal RM, batas invoice, dan blok tanda tangan untuk dokumen DEKLARASI CASH ADVANCE."
    >
      <form onSubmit={simpan} className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {error}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="dbm-document-number" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Nomor PDF
            </label>
            <input
              id="dbm-document-number"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              className={inputClass}
              placeholder="001/DBM/SNT-RSP-PP"
            />
          </div>
          <div>
            <label htmlFor="dbm-rm-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Tanggal RM
            </label>
            <input
              id="dbm-rm-date"
              type="date"
              value={rmDate}
              onChange={(e) => setRmDate(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="dbm-invoice-due-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Batas invoice
            </label>
            <input
              id="dbm-invoice-due-date"
              type="date"
              value={invoiceDueDate}
              onChange={(e) => setInvoiceDueDate(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {/* Blok tanda tangan tiga kolom, mengikuti dokumen cetak. */}
        <div className="grid gap-4 sm:grid-cols-3">
          <fieldset className="space-y-2 rounded-xl border border-white/[0.08] p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Pemohon &amp; penerima dana
            </legend>
            <div>
              <label htmlFor="dbm-signer-name" className="mb-1 block text-xs text-charcoal-400">
                Nama
              </label>
              <input
                id="dbm-signer-name"
                aria-label="Nama penerima dana"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="dbm-signer-title" className="mb-1 block text-xs text-charcoal-400">
                Jabatan
              </label>
              <input
                id="dbm-signer-title"
                value={signerTitle}
                onChange={(e) => setSignerTitle(e.target.value)}
                className={inputClass}
              />
            </div>
          </fieldset>

          <fieldset className="space-y-2 rounded-xl border border-white/[0.08] p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Disetujui (atasan)
            </legend>
            <div>
              <label htmlFor="dbm-approver-name" className="mb-1 block text-xs text-charcoal-400">
                Nama
              </label>
              <input
                id="dbm-approver-name"
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="dbm-approver-title" className="mb-1 block text-xs text-charcoal-400">
                Jabatan
              </label>
              <input
                id="dbm-approver-title"
                value={approverTitle}
                onChange={(e) => setApproverTitle(e.target.value)}
                className={inputClass}
              />
            </div>
          </fieldset>

          <fieldset className="space-y-2 rounded-xl border border-white/[0.08] p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Disetujui (direksi)
            </legend>
            <div>
              <label htmlFor="dbm-director-name" className="mb-1 block text-xs text-charcoal-400">
                Nama
              </label>
              <input
                id="dbm-director-name"
                value={directorName}
                onChange={(e) => setDirectorName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="dbm-director-title" className="mb-1 block text-xs text-charcoal-400">
                Jabatan
              </label>
              <input
                id="dbm-director-title"
                value={directorTitle}
                onChange={(e) => setDirectorTitle(e.target.value)}
                className={inputClass}
              />
            </div>
          </fieldset>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="dbm-sign-place" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Kota tanda tangan
            </label>
            <input
              id="dbm-sign-place"
              value={signPlace}
              onChange={(e) => setSignPlace(e.target.value)}
              className={inputClass}
              placeholder="Tangerang"
            />
          </div>
          <div>
            <label htmlFor="dbm-signature-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
              Tanggal tanda tangan
            </label>
            <input
              id="dbm-signature-date"
              type="date"
              value={signatureDate}
              onChange={(e) => setSignatureDate(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-white/[0.07] pt-4">
          <button type="submit" className={btn("primary", "sm")} disabled={isPending}>
            <Save size={13} /> {isPending ? "Menyimpan..." : "Simpan metadata cetak"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
