import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { Camera, MapPin, Image, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { ExecutionsList } from "./ExecutionsList";
import { getExecutions, getExecutionStats, type ExecutionLog } from "@/lib/workforceApi.server";
import { Card } from "@/components/admin/ExtendedUI";

export const metadata = {
  title: "Execution Log - SANTRA",
  description: "Dokumentasi harian pekerjaan dengan foto dan GPS",
};

async function ExecutionStats() {
  // Ambil data di dalam try/catch, lalu render JSX di LUAR try/catch.
  // Alasannya: React tidak merender komponen secara sinkron, sehingga
  // try/catch tidak akan menangkap error saat render. Error rendering
  // harus ditangani oleh Error Boundary, bukan try/catch.
  let stats: Awaited<ReturnType<typeof getExecutionStats>> | null = null;
  try {
    stats = await getExecutionStats();
  } catch {
    return null;
  }

  return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-desert-400/10 text-desert-400">
              <Camera size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.total}</p>
              <p className="text-xs text-charcoal-500">Total Log</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <Image size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.photoCoverage}%</p>
              <p className="text-xs text-charcoal-500">dengan Foto</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
              <MapPin size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.gpsCoverage}%</p>
              <p className="text-xs text-charcoal-500">dengan GPS</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-400">
              <TrendingUp size={20} />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{stats.avgProgress}%</p>
              <p className="text-xs text-charcoal-500">Rata-rata Progress</p>
            </div>
          </div>
        </Card>
      </div>
  );
}

export default async function ExecutionsPage() {
  // Ensure user is authenticated
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/executions"));

  console.log("[ExecutionsPage] Fetching executions...");

  let executions: ExecutionLog[] = [];
  let meta = { page: 1, pageSize: 24, total: 0, totalPages: 0 };

  try {
    const result = await getExecutions({ page: 1, pageSize: 24 });
    executions = result.data;
    meta = result.meta;
    console.log("[ExecutionsPage] Got", executions.length, "executions");
  } catch (error) {
    // Error lokal bertipe `unknown`; properti `status` hanya ada pada
    // AdminApiError, jadi dibaca secara aman lewat type guard.
    const apiError = error as { status?: number; message?: string };
    console.error("[ExecutionsPage] Error:", apiError?.status, apiError?.message);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SANTRA"
        title="Execution & Dokumentasi"
        description="Dokumentasi harian pekerjaan dengan foto, GPS location, dan progress tracking."
      />

      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-white/5" />}>
        <ExecutionStats />
      </Suspense>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <ExecutionsList initialExecutions={executions} initialMeta={meta} />
      </Suspense>
    </div>
  );
}
