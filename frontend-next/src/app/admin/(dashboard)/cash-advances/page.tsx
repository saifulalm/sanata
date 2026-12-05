import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Banknote } from "lucide-react";
import { requireAdminRole } from "@/lib/adminApi";
import { getCashAdvances } from "@/lib/cashAdvanceApi";
import type { CashAdvanceStatus } from "@/lib/cashAdvance";
import { btn, EmptyState, PageHeader, Toolbar } from "@/components/admin/ui";
import { CashAdvanceBoard } from "./CashAdvanceBoard";

export const metadata: Metadata = { title: "Cash Advance (DBM)" };

/**
 * Saringan status DBM untuk halaman global.
 *
 * Nilai status memakai kode enum backend (`CashAdvanceStatus`) karena itu
 * yang dikirim ke API. Labelnya dalam Bahasa Indonesia agar administrator
 * tidak perlu menghafal kode.
 */
const STATUS_FILTERS: { value: CashAdvanceStatus | ""; label: string }[] = [
  { value: "", label: "Semua" },
  { value: "SUBMITTED", label: "Menunggu atasan" },
  { value: "APPROVED_INTERNAL", label: "Disetujui atasan" },
  { value: "CAIR", label: "Dicairkan" },
  { value: "REJECTED", label: "Ditolak" },
];

/**
 * Daftar DBM lintas proyek.
 *
 * Atasan memeriksa DBM yang tersebar di banyak proyek, jadi halaman ini
 * menjadi kotak masuk uang muka: satu daftar yang bisa disaring menurut
 * tahap persetujuannya. Pembuatan DBM sendiri tetap dilakukan dari halaman
 * proyek, karena deklarasi selalu menempel pada satu RAB.
 */
export default async function AllCashAdvancesPage({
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
    ? (query.status as CashAdvanceStatus)
    : "";

  const { data, meta } = await getCashAdvances({
    page: Number(query.page) || 1,
    ...(status ? { status } : {}),
  });

  // Saringan mengubah status, jadi nomor halaman selalu kembali ke 1.
  const buildHref = (nextStatus: string) => {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    const qs = params.toString();
    return qs ? `/admin/cash-advances?${qs}` : "/admin/cash-advances";
  };

  // Tautan navigasi halaman wajib ikut membawa saringan status yang sedang
  // aktif. Kalau filter ikut hilang, atasan yang berpindah halaman akan
  // mendarat di daftar DBM lain dan mengira datanya berubah sendiri.
  const buildPageHref = (page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.set("status", status);
    return `/admin/cash-advances?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dokumen Proyek"
        title="Cash Advance (DBM)"
        description="Deklarasi uang muka seluruh proyek. Begitu DBM dicairkan, nilainya dipotong otomatis dari termin pertama berikutnya."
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
          title="Belum ada DBM pada saringan ini"
          description="Uang muka dideklarasikan dari halaman proyek masing-masing, di tab Cash Advance."
        />
      ) : (
        <CashAdvanceBoard
          advances={data}
          canDecide={session.role === "ADMIN"}
          showProjectColumn
          currentUserId={session.sub}
        />
      )}

      {/*
        Ringkasan posisi halaman selalu ditampilkan, bahkan kalau baru satu
        halaman saja: dari situ atasan tahu berapa DBM yang menunggu diperiksa.
      */}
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
