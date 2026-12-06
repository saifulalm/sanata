"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Download, FileText, Plus, Send, Trash2, Wallet, X } from "lucide-react";
import {
  CASH_ADVANCE_STATUS_LABEL,
  CASH_ADVANCE_STATUS_TONE,
  type CashAdvance,
} from "@/lib/cashAdvance";
import { formatDate, formatDateTime, formatNumber, formatRupiah, todayIso } from "@/lib/format";
import { Badge, btn, EmptyState, Panel, Td, Th, TableWrap, Toolbar, Tr, inputClass } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  cancelCashAdvanceAction,
  deleteCashAdvanceAction,
  disburseCashAdvanceAction,
  reviewCashAdvanceAction,
  submitCashAdvanceAction,
} from "./actions";
import { CashAdvanceForm } from "./CashAdvanceForm";
import { CashAdvanceAdjustmentForm } from "./CashAdvanceAdjustmentForm";

/**
 * Papan daftar DBM.
 *
 * Papan ini dipakai di dua tempat: halaman global (semua proyek) dan halaman
 * per-proyek. Perbedaannya bukan pada daftar DBM-nya, melainkan pada apa yang
 * boleh dilihat dan apa yang boleh dibuat. Di halaman global, tiap baris
 * masih harus menunjukkan proyeknya karena tidak ada konteks proyek lain;
 * di halaman per-proyek, kolom itu justru berulang dan membingungkan.
 *
 * Pembuatan DBM hanya dimungkinkan dari papan per-proyek — di halaman global
 * pemakai tidak memilih proyek mana yang akan menjadi induk DBM-nya.
 *
 * DBM adalah milik pengajunya: backend menolak aksi atas dokumen milik orang
 * lain, kecuali dilakukan Admin. Karena itu papan harus tahu siapa pemakai
 * yang sedang melihat (`currentUserId`) — tanpa itu, tombol yang pasti
 * ditolak 403 pun tetap tampil. Admin boleh atas nama siapa pun.
 */
export function CashAdvanceBoard({
  advances,
  rabId,
  contractValue,
  canDecide,
  showProjectColumn,
  currentUserId,
}: {
  advances: CashAdvance[];
  /** RAB induknya; diisi pada papan per-proyek. */
  rabId?: string;
  /** Nilai kontrak untuk pratinjau nominal di formulir. */
  contractValue?: string;
  /** Hanya admin yang memeriksa dan mencatat pencairan. */
  canDecide: boolean;
  /** Tampilkan kolom proyek (halaman global). */
  showProjectColumn?: boolean;
  /** Id user pemakai yang sedang melihat papan ini. */
  currentUserId?: string;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CashAdvance | null>(null);
  const [disbursing, setDisbursing] = useState<CashAdvance | null>(null);
  // DBM yang sedang proposes penyesuaian. Koreksi menempel pada satu DBM,
  // jadi formulirnya butuh induk yang jelas.
  const [adjusting, setAdjusting] = useState<CashAdvance | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  // Catatan pemeriksaan disimpan per DBM: alasan tiap dokumen bisa berbeda,
  // jadi tidak boleh berbagi satu nilai.
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { ask, dialogProps } = useConfirm(isPending);

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setError("");
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.message ?? "Gagal memproses DBM");
    });
  };

  // Formulir menggantikan papan ketika sedang membuat atau menyunting DBM.
  if (creating && rabId) {
    return (
      <CashAdvanceForm
        rabId={rabId}
        contractValue={contractValue}
        onClose={() => setCreating(false)}
      />
    );
  }

  if (editing) {
    return (
      <CashAdvanceForm
        rabId={editing.rabId}
        contractValue={contractValue ?? editing.contractValue}
        advance={editing}
        onClose={() => setEditing(null)}
      />
    );
  }

  if (disbursing) {
    return (
      <CashAdvanceDisburseForm
        advance={disbursing}
        onClose={() => setDisbursing(null)}
      />
    );
  }

  if (adjusting) {
    return (
      <CashAdvanceAdjustmentForm
        cashAdvanceId={adjusting.id}
        advance={adjusting}
        onClose={() => setAdjusting(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Toolbar>
        <span className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
          {advances.length} DBM
        </span>
        <span className="ml-auto" />
        {rabId && (
          <button type="button" onClick={() => setCreating(true)} className={btn("secondary", "sm")}>
            <Plus size={13} /> Buat DBM
          </button>
        )}
      </Toolbar>

      {advances.length === 0 ? (
        <EmptyState
          icon={<Wallet size={20} />}
          title="Belum ada DBM"
          description="Deklarasi uang muka yang diajukan akan muncul di sini beserta jejak persetujuannya."
        />
      ) : (
        <Panel padded={false}>
          <TableWrap>
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr>
                  <Th>Nomor</Th>
                  {showProjectColumn && <Th>Proyek</Th>}
                  <Th>Nomor PDF</Th>
                  <Th className="text-right">Nominal</Th>
                  <Th className="text-right">Efektif</Th>
                  <Th className="text-right">Setara kontrak</Th>
                  <Th>Tanggal pengajuan</Th>
                  <Th>Jejak</Th>
                  <Th>Pencairan</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {advances.map((advance) => {
                  // Pemilik dokumen boleh mengelola DBM-nya sendiri; Admin
                  // boleh mengelola dokumen siapa pun.
                  const isOwner = advance.requestedById === currentUserId;
                  const canManage = isOwner || canDecide;
                  const note = (notes[advance.id] ?? "").trim();

                  return (
                  <Tr key={advance.id}>
                    <Td className="font-mono text-xs text-charcoal-300">{advance.number}</Td>
                    {showProjectColumn && (
                      <Td>
                        <p className="font-medium text-white">{advance.rab.number}</p>
                        <p className="text-xs text-charcoal-500">{advance.rab.title}</p>
                      </Td>
                    )}
                    <Td className="font-mono text-xs text-charcoal-400">
                      {advance.documentNumber ?? "—"}
                    </Td>
                    <Td className="text-right tabular-nums text-white">
                      Rp {formatRupiah(advance.amount)}
                    </Td>
                    {/*
                      Offset efektif: nominal DBM ditambah koreksi yang sudah
                      mengikat. Kalau berbeda dari nominal, nominal aslinya
                      ditampilkan kecil di bawahnya supaya pemakai langsung
                      melihat bahwa ada koreksi — bukan hanya angka akhir
                      yang muncul tanpa penjelasan.
                    */}
                    <Td className="text-right tabular-nums text-white">
                      Rp {formatRupiah(advance.effectiveAmount ?? advance.amount)}
                      {advance.effectiveAmount !== undefined &&
                        advance.effectiveAmount !== advance.amount && (
                          <span className="block text-xs text-charcoal-500">
                            setelah koreksi
                          </span>
                        )}
                    </Td>
                    {/*
                      Persentase adalah catatan turunan dari server (nominal ÷
                      nilai kontrak), bukan input. Nilainya bisa kosong kalau
                      nilai kontraknya nol.
                    */}
                    <Td className="text-right tabular-nums text-charcoal-400">
                      {advance.percent === null ? "—" : `${formatNumber(advance.percent)}%`}
                    </Td>
                    <Td className="whitespace-nowrap text-xs">{formatDate(advance.requestDate)}</Td>
                    <Td>
                      <JejakPersetujuan advance={advance} />
                    </Td>
                    <Td className="whitespace-nowrap text-xs">
                      {advance.disbursedAt ? (
                        <>
                          <span className="block text-charcoal-200">{formatDate(advance.disbursedAt)}</span>
                          {advance.transferRef && (
                            <span className="block text-charcoal-500">{advance.transferRef}</span>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td>
                      <Badge tone={CASH_ADVANCE_STATUS_TONE[advance.status]}>
                        {CASH_ADVANCE_STATUS_LABEL[advance.status]}
                      </Badge>
                    </Td>
                    <Td className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {/*
                          Unduh PDF memakai tautan ke route handler Next, bukan
                          ke backend: token sesi ada pada cookie milik Next,
                          jadi backend tak bisa diakses langsung dari peramban.
                        */}
                        {advance.status !== "CANCELLED" && (
                          <Link
                            href={`/admin/cash-advances/${advance.id}/pdf`}
                            className={btn("ghost", "sm")}
                            title={`Unduh PDF ${advance.documentNumber ?? advance.number}`}
                          >
                            <Download size={13} /> Unduh PDF
                          </Link>
                        )}

                        {advance.status === "DRAFT" && canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => run(() => submitCashAdvanceAction(advance.id))}
                              disabled={isPending}
                              className={btn("primary", "sm")}
                            >
                              <Send size={13} /> Kirim
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(advance)}
                              disabled={isPending}
                              className={btn("secondary", "sm")}
                            >
                              <FileText size={13} /> Sunting
                            </button>
                            {/* Draf yang belum pernah dikirim boleh dihapus permanen. */}
                            <button
                              type="button"
                              onClick={() =>
                                ask({
                                  title: "Hapus draf DBM?",
                                  description: "Draf ini akan hilang permanen.",
                                  onConfirm: () => run(() => deleteCashAdvanceAction(advance.id, advance.rabId)),
                                })
                              }
                              disabled={isPending}
                              className={btn("danger", "sm")}
                            >
                              <Trash2 size={13} /> Hapus
                            </button>
                          </>
                        )}

                        {advance.status === "SUBMITTED" && canDecide && (
                          <>
                            {/* Catatan pemeriksaan bersifat opsional, tapi
                                alasannya ikut tercatat pada DBM sehingga
                                penolakan tanpa alasan tak lagi diam-diam. */}
                            <input
                              value={notes[advance.id] ?? ""}
                              onChange={(e) =>
                                setNotes((sebelumnya) => ({ ...sebelumnya, [advance.id]: e.target.value }))
                              }
                              placeholder="Catatan pemeriksaan (opsional)"
                              aria-label="Catatan pemeriksaan (opsional)"
                              className="w-56 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white placeholder:text-charcoal-500"
                            />
                            <button
                              type="button"
                              onClick={() => run(() => reviewCashAdvanceAction(advance.id, "APPROVED", note || null))}
                              disabled={isPending}
                              className={btn("primary", "sm")}
                            >
                              <Check size={13} /> Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                ask({
                                  title: "Tolak DBM ini?",
                                  description: "DBM yang ditolak kembali menjadi draf dan dapat disunting kembali.",
                                  confirmLabel: "Tolak",
                                  onConfirm: () => run(() => reviewCashAdvanceAction(advance.id, "REJECTED", note || null)),
                                })
                              }
                              disabled={isPending}
                              className={btn("danger", "sm")}
                            >
                              <X size={13} /> Tolak
                            </button>
                          </>
                        )}

                        {advance.status === "APPROVED_INTERNAL" && canDecide && (
                          <button
                            type="button"
                            onClick={() => setDisbursing(advance)}
                            disabled={isPending}
                            className={btn("primary", "sm")}
                          >
                            <Wallet size={13} /> Cairkan DBM
                          </button>
                        )}

                        {advance.status === "REJECTED" && canManage && (
                          <button
                            type="button"
                            onClick={() => setEditing(advance)}
                            disabled={isPending}
                            className={btn("secondary", "sm")}
                          >
                            <FileText size={13} /> Sunting
                          </button>
                        )}

                        {/*
                          Koreksi uang muka hanya mungkin untuk DBM yang sudah
                          dicairkan — sebelum itu belum ada uang yang
                          bergerak, jadi nominalnya masih bisa disunting lewat
                          alur DBM biasa.
                        */}
                        {advance.status === "CAIR" && (
                          <button
                            type="button"
                            onClick={() => setAdjusting(advance)}
                            disabled={isPending}
                            className={btn("secondary", "sm")}
                          >
                            <Wallet size={13} /> Ajukan Penyesuaian
                          </button>
                        )}

                        {/* Pembatalan merusak, jadi selalu lewat konfirmasi.
                            Pada DBM yang sudah disetujui, pembatalan melepas
                            kuota nilai kontrak sehingga hanya Admin yang
                            boleh melakukannya. */}
                        {((advance.status === "SUBMITTED" && canManage) ||
                          (advance.status === "APPROVED_INTERNAL" && canDecide)) && (
                          <button
                            type="button"
                            onClick={() =>
                              ask({
                                title: "Batalkan DBM ini?",
                                description: "Nomornya tetap tercatat agar jejak dokumennya tidak berlubang.",
                                confirmLabel: "Batalkan",
                                onConfirm: () => run(() => cancelCashAdvanceAction(advance.id)),
                              })
                            }
                            disabled={isPending}
                            className={btn("ghost", "sm")}
                          >
                            Batalkan
                          </button>
                        )}
                      </div>
                    </Td>
                  </Tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </Panel>
      )}

      {/* Pesan galat diletakkan di bawah tabel: tabelnya tetap jadi fokus,
          sedangkan pesan dari aksi yang gagal dibaca setelah pengguna melihat
          keadaan sebenarnya. */}
      {error && (
        <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
          {error}
        </p>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}

/**
 * Jejak persetujuan DBM.
 *
 * Jejak ini penting karena keputusan atas DBM menempel pada dokumen: tanpa
 * nama pengaju dan pemeriksa, pengguna tak tahu siapa yang menunggu, dan
 * alasan penolakan bisa hilang bersama catatan pemeriksaannya.
 */
function JejakPersetujuan({ advance }: { advance: CashAdvance }) {
  return (
    <div className="space-y-0.5 text-xs">
      <p className="text-charcoal-200">
        <span>Diajukan oleh</span> <span>{advance.requestedByName}</span>
      </p>
      {advance.submittedAt && (
        <p className="text-charcoal-500">
          <span>Dikirim</span> <span>{formatDateTime(advance.submittedAt)}</span>
        </p>
      )}
      {advance.reviewedAt && (
        <p className="text-charcoal-200">
          <span>Diperiksa oleh</span> <span>{advance.reviewedByName ?? "atasan"}</span>
        </p>
      )}
      {advance.reviewedAt && (
        <p className="text-charcoal-500">
          <span>{formatDateTime(advance.reviewedAt)}</span>
        </p>
      )}
      {advance.reviewNote && (
        <p className="text-charcoal-300">
          <span>Catatan:</span> <span>{advance.reviewNote}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Formulir pencairan.
 *
 * Pencairan butuh dua hal yang tidak ada di DBM itu sendiri: tanggal transfer
 * keluar dan nomor bukti transfer. Keduanya dicatat terpisah karena bukti
 * transfer adalah dokumen baru — bukan sekadar mengubah status DBM.
 */
function CashAdvanceDisburseForm({
  advance,
  onClose,
}: {
  advance: CashAdvance;
  onClose: () => void;
}) {
  const [disbursedAt, setDisbursedAt] = useState(todayIso());
  const [transferRef, setTransferRef] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!disbursedAt) {
      setError("Tanggal pencairan wajib diisi");
      return;
    }
    if (!transferRef.trim()) {
      setError("Nomor bukti transfer wajib diisi");
      return;
    }

    startTransition(async () => {
      const result = await disburseCashAdvanceAction(advance.id, {
        disbursedAt,
        transferRef: transferRef.trim(),
      });
      if (!result.ok) {
        setError(result.message ?? "Gagal mencatat pencairan DBM");
        return;
      }
      onClose();
    });
  };

  return (
    <Panel
      title="Cairkan DBM"
      description={`Catat pencairan ${advance.number} sebesar Rp ${formatRupiah(advance.amount)}.`}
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
              htmlFor="dbm-disbursed-at"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Tanggal pencairan
            </label>
            <input
              id="dbm-disbursed-at"
              type="date"
              value={disbursedAt}
              onChange={(e) => setDisbursedAt(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div>
            <label
              htmlFor="dbm-transfer-ref"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Nomor bukti transfer
            </label>
            <input
              id="dbm-transfer-ref"
              type="text"
              value={transferRef}
              onChange={(e) => setTransferRef(e.target.value)}
              placeholder="Contoh: TRX/2026/12/001"
              className={inputClass}
              required
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-white/[0.07] pt-4">
          <button type="button" onClick={onClose} className={btn("secondary", "sm")} disabled={isPending}>
            Batal
          </button>
          <button type="submit" className={btn("primary", "sm")} disabled={isPending}>
            <Wallet size={13} /> {isPending ? "Menyimpan..." : "Catat Pencairan"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
