import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { ShieldCheck, CheckCircle, XCircle, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { QcList } from "./QcList";
import { getQcRecords, getQcStats, type QcRecord } from "@/lib/workforceApi.server";
import { Card } from "@/components/admin/ExtendedUI";

export const metadata = {
  title: "Quality Control - SANTRA",
  description: "QC checklist dengan evidence photo dan rework tracking",
};

async function QcStatsCards() {
  // Pengambilan data dipisah dari render JSX: React merender komponen
  // secara asinkron sehingga error saat render tidak bisa ditangkap
  // try/catch (error rendering ditangani Error Boundary).
  let stats: Awaited<ReturnType<typeof getQcStats>> | null = null;
  try {
    stats = await getQcStats();
  } catch {
    return null;
  }

  const passRate = stats.total > 0 ? Math.round((stats.pass / stats.total) * 100) : 0;

  return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-desert-400/10 text-desert-400">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.total}</p>
              <p className="text-xs text-charcoal-500">Total QC</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <CheckCircle size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.pass}</p>
              <p className="text-xs text-charcoal-500">Pass ({passRate}%)</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
              <RefreshCw size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.rework}</p>
              <p className="text-xs text-charcoal-500">Rework</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-400">
              <XCircle size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.fail}</p>
              <p className="text-xs text-charcoal-500">Fail</p>
            </div>
          </div>
        </Card>
      </div>
  );
}

export default async function QcPage() {
  // Ensure user is authenticated
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/qc"));

  console.log("[QcPage] Fetching QC records...");

  let records: QcRecord[] = [];
  let meta = { page: 1, pageSize: 20, total: 0, totalPages: 0 };

  try {
    const result = await getQcRecords({ page: 1, pageSize: 20 });
    records = result.data;
    meta = result.meta;
    console.log("[QcPage] Got", records.length, "QC records");
  } catch (error) {
    // Error lokal bertipe `unknown`; `status` hanya ada pada AdminApiError.
    const apiError = error as { status?: number; message?: string };
    console.error("[QcPage] Error:", apiError?.status, apiError?.message);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SANTRA"
        title="Quality Control"
        description="QC checklist dengan evidence photo, measurement, dan rework tracking."
      />

      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-white/5" />}>
        <QcStatsCards />
      </Suspense>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <QcList initialRecords={records} initialMeta={meta} />
      </Suspense>
    </div>
  );
}
