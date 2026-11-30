import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { Handshake } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { LoansList } from "./LoansList";
import { getLoans, getToolStats } from "@/lib/workforceApi.server";
import { Card } from "@/components/admin/ExtendedUI";

export const metadata = {
  title: "Peminjaman Alat - SANTRA",
  description: "Catat peminjaman alat kepada pekerja",
};

async function LoanStats() {
  // Pengambilan data dipisah dari render JSX: React merender komponen
  // secara asinkron sehingga error saat render tidak bisa ditangkap
  // try/catch (error rendering ditangani Error Boundary).
  let stats: Awaited<ReturnType<typeof getToolStats>> | null = null;
  try {
    stats = await getToolStats();
  } catch {
    return null;
  }

  return (
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-desert-400/10 text-desert-400">
              <Handshake size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.open}</p>
              <p className="text-xs text-charcoal-500">Sedang Dipinjam</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
              <Handshake size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.overdue}</p>
              <p className="text-xs text-charcoal-500">Terlambat &gt;7 hari</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-400">
              <Handshake size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.lost}</p>
              <p className="text-xs text-charcoal-500">Hilang/Rusak</p>
            </div>
          </div>
        </Card>
      </div>
  );
}

export default async function LoansPage() {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/loans"));
  const { data: loans, meta } = await getLoans({ pageSize: 50 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SANTRA"
        title="Peminjaman Alat"
        description="Catat peminjaman alat kepada pekerja dengan kondisi dan evidence photo."
      />

      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-white/5" />}>
        <LoanStats />
      </Suspense>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <LoansList initialLoans={loans} initialMeta={meta} />
      </Suspense>
    </div>
  );
}
