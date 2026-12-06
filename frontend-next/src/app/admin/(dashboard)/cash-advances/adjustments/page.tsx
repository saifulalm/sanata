import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Banknote } from "lucide-react";
import { requireAdminRole } from "@/lib/adminApi";
import { getAdjustments } from "@/lib/cashAdvanceApi";
import type { CashAdvanceAdjustmentStatus } from "@/lib/cashAdvance";
import { btn, EmptyState, PageHeader, Toolbar } from "@/components/admin/ui";
import { CashAdvanceAdjustmentBoard } from "../CashAdvanceAdjustmentBoard";

export const metadata: Metadata = { title: "Penyesuaian DBM" };

/**
 * Saringan status penyesuaian untuk halaman global.
 *
 * Nilai status memakai kode enum backend (`CashAdvanceAdjustmentStatus`)
 * karena itu yang dikirim ke API. Labelnya dalam Bahasa Indonesia agar
 * administrator tidak perlu menghafal kode.
 */
const STATUS_FILTERS: { value: CashAdvanceAdjustmentStatus | ""; label: string }[] = [
  { value: "", label: "Semua" },
  { value: "SUBMITTED", label: "Menunggu atasan" },
  { value: "APPROVED_INTERNAL", label: "Disetujui atasan" },
  { value: "CAIR", label: "Dicairkan" },
  { value: "REJECTED", label: "Ditolak" },
];

/**
 * Kotak masuk penyesuaian DBM lintas proyek.
 *
 * Penyesuaian adalah koreksi atas uang muka yang ternyata salah, jadi
 * atasan yang memeriksa proposal ini tersebar di banyak proyek — persis
 * seperti kotak masuk DBM biasa. Yang berbeda: proposal penyesuaian
 * menempel pada DBM induknya, jadi barisnya menampilkan nomor DBM itu,
 * bukan nomor proyek.
 *
 * Pengajuan proposal sendiri tetap dilakukan dari halaman proyek, karena
 * koreksi selalu menempel pada satu DBM yang sudah dicairkan.
 */
export default async function AllAdjustmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const query = await searchParams;

  // Parameter status datang dari URL sebagai teks bebas, jadi harus dicocokkan
  // dulu dengan daftar status yang sah. Nilai yang tak dikenal diabaikan
  // backend, dan memfilter dengan kode yang salah akan mengejutkan pengguna.
  const status = STATUS_FILTERS.some((filter) => filter.value === query.status)
    ? (query.status as CashAdvanceAdjustmentStatus)
    : "";

  const { data, meta } = await getAdjustments({
    page: Number(query.page) || 1,
    ...(status ? { status } : {}),
  });

  // Saringan mengubah status, jadi nomor halaman selalu kembali ke 1.
  const buildHref = (nextStatus: string) => {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    const qs = params.toString();
    return qs ? `/admin/cash-advances/adjustments?${qs}` : "/admin/cash-advances/adjustments";
  };

  // Tautan navigasi halaman wajib ikut membawa saringan status yang sedang
  // aktif. Kalau filter ikut hilang, atasan yang berpindah halaman akan
  // mendarat di daftar lain dan mengira datanya berubah sendiri.
  const buildPageHref = (page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.set("status", status);
    return `/admin/cash-advances/adjustments?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dokumen Proyek"
        title="Penyesuaian DBM"
        description="Koreksi nominal uang muka yang ternyata salah. Penyesuaian yang sudah dicairkan otomatis memotong termin berikutnya."
      />

      <Toolbar>
        {STATUS_FILTERS.map((filter) => (
          <Link
            key={filter.value || "all"}
            href={buildHref(filter.value)}
            className={btn(status === filter.value ? "primary" : "ghost", "sm")}
          >
            {filter.label}
          </Link>
        ))}
      </Toolbar>

      {data.length === 0 ? (
        <EmptyState
          icon={<Banknote size={20} />}
          title="Belum ada penyesuaian pada saringan ini"
          description="Penyesuaian diajukan dari halaman proyek masing-masing, pada DBM yang sudah dicairkan."
        />
      ) : (
        <CashAdvanceAdjustmentBoard
          adjustments={data}
          canDecide={session.role === "ADMIN"}
          currentUserId={session.sub}
        />
      )}

      {/* Ringkasan posisi halaman selalu ditampilkan, bahkan kalau baru satu
          halaman saja: dari situ atasan tahu berapa proposal yang menunggu
          diperiksa. */}
      <div className="flex items-center justify-between text-sm">
        <p className="text-charcoal-500">
          Halaman {meta.page} dari {meta.totalPages} · {meta.total} penyesuaian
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
