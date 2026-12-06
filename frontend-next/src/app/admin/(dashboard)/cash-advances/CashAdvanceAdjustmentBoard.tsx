"use client";

import { useState, useTransition } from "react";
import { Check, FileText, Plus, Send, Trash2, Wallet, X } from "lucide-react";
import {
  ADJUSTMENT_DIRECTION_LABEL,
  CASH_ADVANCE_ADJUSTMENT_STATUS_LABEL,
  CASH_ADVANCE_ADJUSTMENT_STATUS_TONE,
  type CashAdvance,
  type CashAdvanceAdjustment,
} from "@/lib/cashAdvance";
import { formatDate, formatDateTime, formatRupiah, todayIso } from "@/lib/format";
import { Badge, btn, EmptyState, Panel, TableWrap, Td, Th, Toolbar, Tr, inputClass } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  cancelAdjustmentAction,
  deleteAdjustmentAction,
  disburseAdjustmentAction,
  reviewAdjustmentAction,
  submitAdjustmentAction,
} from "./actions";
import { CashAdvanceAdjustmentForm } from "./CashAdvanceAdjustmentForm";

/**
 * Papan daftar penyesuaian DBM (koreksi nominal uang muka).
 *
 * Papan ini dipakai di tiga tempat: halaman global (kotak masuk atasan),
 * halaman per-proyek, dan per DBM. Yang berubah antar tempat bukan
 * pertanyaannya, melainkan konteksnya:
 *
 * - Di halaman global, tiap baris harus menunjukkan DBM induknya karena
 *   tidak ada konteks proyek lain. Proyeknya tak ditampilkan karena
 *   penyesuaian selalu dibaca bersama DBM induknya.
 * - Di halaman per-proyek, papan ini menyatu seluruh penyesuaian dari
 *   semua DBM di proyek itu, jadi kolom DBM induk tetap perlu.
 * - Per DBM, papan ini memakai satu DBM saja, jadi kolom DBM induk tak
 *   perlu — tapi formuliernya boleh memakai nominal DBM itu sebagai
 *   batas bawah koreksi.
 *
 * Kepemilikan dokumen menentukan tombol yang tampil: backend menolak aksi
 * atas dokumen milik orang lain kecuali dilakukan Admin. Tanpa
 * `currentUserId`, tombol yang pasti ditolak 403 pun tetap muncul.
 */
export function CashAdvanceAdjustmentBoard({
  adjustments,
  advances,
  cashAdvanceId,
  canDecide,
  currentUserId,
}: {
  adjustments: CashAdvanceAdjustment[];
  /**
   * DBM induk yang relevan — dipakai untuk batas bawah koreksi di
   * formulir. Pada papan global daftar ini kosong.
   */
  advances?: Pick<CashAdvance, "id" | "amount" | "effectiveAmount">[];
  /** Bila diisi, papan hanya menampilkan penyesuaian satu DBM ini. */
  cashAdvanceId?: string;
  /** Hanya admin yang memeriksa dan mencatat pencairan. */
  canDecide: boolean;
  /** Id user pemakai yang sedang melihat papan ini. */
  currentUserId?: string;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CashAdvanceAdjustment | null>(null);
  const [disbursing, setDisbursing] = useState<CashAdvanceAdjustment | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  // Catatan pemeriksaan disimpan per dokumen: alasan tiap koreksi bisa
  // berbeda, jadi tidak boleh berbagi satu nilai.
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { ask, dialogProps } = useConfirm(isPending);

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setError("");
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.message ?? "Gagal memproses penyesuaian");
    });
  };

  // DBM induk untuk batas bawah koreksi. Pada papan global tak ada satu
  // pun yang bisa dipilih, jadi formulir propose hanya dimunculkan bila
  // ada DBM induk yang diketahui.
  const indukDari = (id: string) => advances?.find((a) => a.id === id) ?? null;

  if (creating && cashAdvanceId) {
    const induk = indukDari(cashAdvanceId);
    return (
      <CashAdvanceAdjustmentForm
        cashAdvanceId={cashAdvanceId}
        advance={induk ?? null}
        onClose={() => setCreating(false)}
      />
    );
  }

  if (editing) {
    return (
      <CashAdvanceAdjustmentForm
        cashAdvanceId={editing.cashAdvanceId}
        advance={indukDari(editing.cashAdvanceId)}
        adjustment={editing}
        onClose={() => setEditing(null)}
      />
    );
  }

  if (disbursing) {
    return (
      <CashAdvanceAdjustmentDisburseForm
        adjustment={disbursing}
        onClose={() => setDisbursing(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Toolbar>
        <span className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
          {adjustments.length} penyesuaian
        </span>
        <span className="ml-auto" />
        {cashAdvanceId && (
          <button type="button" onClick={() => setCreating(true)} className={btn("secondary", "sm")}>
            <Plus size={13} /> Ajukan Penyesuaian
          </button>
        )}
      </Toolbar>

      {adjustments.length === 0 ? (
        <EmptyState
          icon={<Wallet size={20} />}
          title="Belum ada penyesuaian"
          description="Koreksi nominal uang muka yang ternyata salah akan muncul di sini beserta jejak persetujuannya."
        />
      ) : (
        <Panel padded={false}>
          <TableWrap>
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr>
                  <Th>Nomor</Th>
                  <Th>DBM induk</Th>
                  <Th>Arah</Th>
                  <Th className="text-right">Nominal koreksi</Th>
                  <Th>Alasan</Th>
                  <Th>Jejak</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((adj) => {
                  // Pemilik dokumen boleh mengelola proposalnya sendiri; Admin
                  // boleh mengelola dokumen siapa pun.
                  const isOwner = adj.requestedById === currentUserId;
                  const canManage = isOwner || canDecide;
                  const note = (notes[adj.id] ?? "").trim();

                  return (
                    <Tr key={adj.id}>
                      <Td className="font-mono text-xs text-charcoal-300">{adj.number}</Td>
                      <Td className="font-mono text-xs text-charcoal-400">
                        {adj.cashAdvanceNumber ?? "—"}
                      </Td>
                      <Td>
                        <Badge tone={adj.direction === "TAMBAH" ? "info" : "warning"}>
                          {ADJUSTMENT_DIRECTION_LABEL[adj.direction]}
                        </Badge>
                      </Td>
                      <Td className="text-right tabular-nums text-white">
                        Rp {formatRupiah(adj.amount)}
                      </Td>
                      <Td className="max-w-[240px] text-xs text-charcoal-300">
                        {adj.reason}
                      </Td>
                      <Td>
                        <JejakPersetujuan adjustment={adj} />
                      </Td>
                      <Td>
                        <Badge tone={CASH_ADVANCE_ADJUSTMENT_STATUS_TONE[adj.status]}>
                          {CASH_ADVANCE_ADJUSTMENT_STATUS_LABEL[adj.status]}
                        </Badge>
                      </Td>
                      <Td className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {adj.status === "DRAFT" && canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => run(() => submitAdjustmentAction(adj.id))}
                                disabled={isPending}
                                className={btn("primary", "sm")}
                              >
                                <Send size={13} /> Kirim
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditing(adj)}
                                disabled={isPending}
                                className={btn("secondary", "sm")}
                              >
                                <FileText size={13} /> Sunting
                              </button>
                              {/* Draf yang belum pernah dikirim boleh dihapus
                                  permanen — belum pernah jadi dokumen resmi. */}
                              <button
                                type="button"
                                onClick={() =>
                                  ask({
                                    title: "Hapus draf penyesuaian?",
                                    description: "Draf ini akan hilang permanen.",
                                    onConfirm: () =>
                                      run(() => deleteAdjustmentAction(adj.id, adj.rabId)),
                                  })
                                }
                                disabled={isPending}
                                className={btn("danger", "sm")}
                              >
                                <Trash2 size={13} /> Hapus
                              </button>
                            </>
                          )}

                          {adj.status === "SUBMITTED" && canDecide && (
                            <>
                              <input
                                value={notes[adj.id] ?? ""}
                                onChange={(e) =>
                                  setNotes((sebelumnya) => ({
                                    ...sebelumnya,
                                    [adj.id]: e.target.value,
                                  }))
                                }
                                placeholder="Catatan pemeriksaan (opsional)"
                                aria-label="Catatan pemeriksaan (opsional)"
                                className="w-56 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white placeholder:text-charcoal-500"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  run(() =>
                                    reviewAdjustmentAction(adj.id, "APPROVED", note || null)
                                  )
                                }
                                disabled={isPending}
                                className={btn("primary", "sm")}
                              >
                                <Check size={13} /> Setujui
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  ask({
                                    title: "Tolak penyesuaian ini?",
                                    description:
                                      "Penyesuaian yang ditolak dapat disunting kembali dan dikirim ulang.",
                                    confirmLabel: "Tolak",
                                    onConfirm: () =>
                                      run(() =>
                                        reviewAdjustmentAction(adj.id, "REJECTED", note || null)
                                      ),
                                  })
                                }
                                disabled={isPending}
                                className={btn("danger", "sm")}
                              >
                                <X size={13} /> Tolak
                              </button>
                            </>
                          )}

                          {adj.status === "APPROVED_INTERNAL" && canDecide && (
                            <button
                              type="button"
                              onClick={() => setDisbursing(adj)}
                              disabled={isPending}
                              className={btn("primary", "sm")}
                            >
                              <Wallet size={13} /> Cairkan
                            </button>
                          )}

                          {adj.status === "REJECTED" && canManage && (
                            <button
                              type="button"
                              onClick={() => setEditing(adj)}
                              disabled={isPending}
                              className={btn("secondary", "sm")}
                            >
                              <FileText size={13} /> Sunting
                            </button>
                          )}

                          {/* Pembatalan merusak, jadi selalu lewat konfirmasi.
                              Pada penyesuaian yang sudah disetujui, pembatalan
                              hanya boleh oleh Admin — uang sudah diputuskan
                              atasan. */}
                          {((adj.status === "SUBMITTED" && canManage) ||
                            (adj.status === "APPROVED_INTERNAL" && canDecide)) && (
                            <button
                              type="button"
                              onClick={() =>
                                ask({
                                  title: "Batalkan penyesuaian ini?",
                                  description:
                                    "Nomornya tetap tercatat agar jejak dokumennya tidak berlubang.",
                                  confirmLabel: "Batalkan",
                                  onConfirm: () => run(() => cancelAdjustmentAction(adj.id)),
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
 * Jejak persetujuan penyesuaian.
 *
 * Jejak ini penting karena keputusan atas koreksi menempel pada dokumen:
 * tanpa nama pengaju dan pemeriksa, pengguna tak tahu siapa yang menunggu,
 * dan alasan penolakan bisa hilang bersama catatan pemeriksaannya.
 */
function JejakPersetujuan({ adjustment }: { adjustment: CashAdvanceAdjustment }) {
  return (
    <div className="space-y-0.5 text-xs">
      <p className="text-charcoal-200">
        <span>Diajukan oleh</span> <span>{adjustment.requestedByName}</span>
      </p>
      {adjustment.submittedAt && (
        <p className="text-charcoal-500">
          <span>Dikirim</span> <span>{formatDateTime(adjustment.submittedAt)}</span>
        </p>
      )}
      {adjustment.reviewedAt && (
        <p className="text-charcoal-200">
          <span>Diperiksa oleh</span> <span>{adjustment.reviewedByName ?? "atasan"}</span>
        </p>
      )}
      {adjustment.disbursedAt && (
        <p className="text-charcoal-500">
          <span>Dicairkan</span> <span>{formatDate(adjustment.disbursedAt)}</span>
        </p>
      )}
      {adjustment.reviewNote && (
        <p className="text-charcoal-300">
          <span>Catatan:</span> <span>{adjustment.reviewNote}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Formulir pencairan koreksi.
 *
 * Pencairan butuh dua hal yang tidak ada di penyesuaian itu sendiri: tanggal
 * transfer keluar dan nomor bukti transfer. Keduanya dicatat terpisah karena
 * bukti transfer adalah dokumen baru — bukan sekadar mengubah status.
 */
function CashAdvanceAdjustmentDisburseForm({
  adjustment,
  onClose,
}: {
  adjustment: CashAdvanceAdjustment;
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
      const result = await disburseAdjustmentAction(adjustment.id, {
        disbursedAt,
        transferRef: transferRef.trim(),
      });
      if (!result.ok) {
        setError(result.message ?? "Gagal mencatat pencairan penyesuaian");
        return;
      }
      onClose();
    });
  };

  return (
    <Panel
      title="Cairkan Penyesuaian"
      description={`Catat pencairan koreksi ${adjustment.number} sebesar Rp ${formatRupiah(adjustment.amount)}.`}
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
              htmlFor="adj-disbursed-at"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Tanggal pencairan
            </label>
            <input
              id="adj-disbursed-at"
              type="date"
              value={disbursedAt}
              onChange={(e) => setDisbursedAt(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div>
            <label
              htmlFor="adj-transfer-ref"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400"
            >
              Nomor bukti transfer
            </label>
            <input
              id="adj-transfer-ref"
              type="text"
              value={transferRef}
              onChange={(e) => setTransferRef(e.target.value)}
              placeholder="Contoh: TRX/2026/12/002"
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
