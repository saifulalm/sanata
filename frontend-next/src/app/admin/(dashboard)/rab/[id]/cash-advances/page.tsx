import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { notFound } from "next/navigation";
import { requireAdminRole, AdminApiError } from "@/lib/adminApi";
import { getRabById } from "@/lib/adminResources";
import { getCashAdvances, getAdjustments, getPendingAdjustments } from "@/lib/cashAdvanceApi";
import { formatRupiah } from "@/lib/format";
import { ProjectHeader } from "@/components/admin/ProjectHeader";
import { CashAdvanceProjectBoard } from "./CashAdvanceProjectBoard";
import { CashAdvanceAdjustmentBoard } from "../../../cash-advances/CashAdvanceAdjustmentBoard";

export const metadata: Metadata = { title: "Cash Advance Proyek" };

/**
 * Daftar DBM satu proyek.
 *
 * Semua DBM di proyek ini berinduk pada satu RAB, jadi nilainya selalu dihitung
 * dari nilai kontrak RAB tersebut. Nominal DBM sendiri tetap dihitung server —
 * frontend hanya menampilkan apa yang sudah dikirim backend.
 *
 * Riwayat DBM proyek tetap dipaginasikan, sama seperti halaman global:
 * satu proyek yang ramainya bisa punya lebih dari satu halaman DBM, dan
 * pemotongan diam-diam di halaman berikutnya akan membingungkan.
 */
export default async function ProjectCashAdvancesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const { id } = await params;
  const query = await searchParams;

  // Nomor halaman datang dari URL sebagai teks bebas. Nilai yang tak
  // membedakan (0, negatif, bukan angka) dianggap tak ada dan kembali ke 1.
  const page = Math.max(1, Number(query.page) || 1);

  let rab: Awaited<ReturnType<typeof getRabById>>;
  let advances: Awaited<ReturnType<typeof getCashAdvances>>;
  let adjustments: Awaited<ReturnType<typeof getAdjustments>>;
  let pending: Awaited<ReturnType<typeof getPendingAdjustments>>;
  try {
    [rab, advances, adjustments, pending] = await Promise.all([
      getRabById(id),
      getCashAdvances({ rabId: id, page }),
      getAdjustments({ rabId: id, pageSize: 100 }),
      getPendingAdjustments(id),
    ]);
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) notFound();
    throw err;
  }

  const meta = advances.meta;

  // Tautan navigasi halaman tetap menunjuk ke proyek yang sama.
  const buildPageHref = (target: number) =>
    `/admin/rab/${id}/cash-advances?page=${String(target)}`;

  return (
    <div className="space-y-6">
      <ProjectHeader
        rab={rab}
        title="Cash Advance (DBM)"
        description="Deklarasi uang muka proyek — beserta persetujuan atasan dan pencairannya."
      />
      <CashAdvanceProjectBoard
        rabId={id}
        contractValue={rab.subtotal}
        advances={advances.data}
        canDecide={session.role === "ADMIN"}
        currentUserId={session.sub}
      />

      {/*
        Penyesuaian yang sudah dicairkan tapi belum ada termin terbit
        sesudahnya berarti selisih koreksi belum dipikul termin mana pun —
        total tagihan ke klien belum sama dengan nilai pekerjaan. Peringatan
        ini ditampilkan terbuka, bukan disembunyikan di detail, karena
        pemakai perlu tahu angka tagihannya belum final.
      */}
      {pending.length > 0 && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <p className="font-semibold">Penyesuaian belum terpikul termin</p>
          <ul className="mt-1 space-y-1">
            {pending.map((adj) => (
              <li key={adj.id}>
                Penyesuaian {adj.number} (
                {adj.direction === "TAMBAH" ? "+" : "-"} Rp{" "}
                {formatRupiah(adj.amount)}) sudah dicairkan, tetapi belum ada
                termin yang terbit sesudah pencairannya. Selisihnya akan
                dipikul termin berikutnya.
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Papan penyesuaian proyek. */}
      <CashAdvanceAdjustmentBoard
        adjustments={adjustments.data}
        advances={advances.data}
        canDecide={session.role === "ADMIN"}
        currentUserId={session.sub}
      />

      {/* Ringkasan posisi halaman selalu ditampilkan, bahkan kalau baru satu halaman. */}
      <div className="flex items-center justify-between text-sm">
        <p className="text-charcoal-500">
          Halaman {meta.page} dari {meta.totalPages} · {meta.total} DBM
        </p>
        {meta.totalPages > 1 && (
          <div className="flex gap-2">
            <Link
              href={buildPageHref(meta.page - 1)}
              aria-disabled={meta.page <= 1}
              className={clsx(
                "rounded-xl border px-3 py-1.5 text-xs transition-all",
                meta.page <= 1
                  ? "pointer-events-none border-white/10 bg-white/[0.04] text-charcoal-600 opacity-40"
                  : "border-white/10 bg-white/[0.04] text-charcoal-400 hover:border-white/18 hover:bg-white/[0.07]"
              )}
            >
              Sebelumnya
            </Link>
            <Link
              href={buildPageHref(meta.page + 1)}
              aria-disabled={meta.page >= meta.totalPages}
              className={clsx(
                "rounded-xl border px-3 py-1.5 text-xs transition-all",
                meta.page >= meta.totalPages
                  ? "pointer-events-none border-white/10 bg-white/[0.04] text-charcoal-600 opacity-40"
                  : "border-white/10 bg-white/[0.04] text-charcoal-400 hover:border-white/18 hover:bg-white/[0.07]"
              )}
            >
              Berikutnya
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
