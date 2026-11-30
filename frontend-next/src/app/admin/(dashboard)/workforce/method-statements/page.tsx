import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { MethodStatementsList } from "./MethodStatementsList";
import {
  getMethodStatements,
  type MethodStatement,
  type WbsStage,
} from "@/lib/workforceApi.server";

/** Daftar nilai WBS stage yang valid (enum WbsStage). */
const WBS_STAGE_VALUES: WbsStage[] = [
  "PRE_CONSTRUCTION", "SITE_PREPARATION", "EARTHWORK", "FOUNDATION",
  "STRUCTURE", "MASONRY", "ROOF", "MEP", "WATERPROOFING",
  "PLASTER_SCREED", "FLOOR_WALL_FINISH", "CEILING", "DOORS_WINDOWS",
  "PAINTING", "EXTERNAL_WORKS", "TESTING_COMMISSIONING", "SNAGGING", "HANDOVER",
];

interface Props {
  searchParams: Promise<{ page?: string; wbsStage?: string }>;
}

async function MethodStatementsPage({ searchParams }: Props) {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/method-statements"));

  const resolved = await searchParams;
  const page = parseInt(resolved.page || "1");
  // Parameter query string divalidasi terhadap daftar enum WbsStage.
  const wbsStage = WBS_STAGE_VALUES.find((stage) => stage === resolved.wbsStage);

  const initial = await getMethodStatements({ page, wbsStage, pageSize: 20 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Method Statements</h1>
        <p className="text-sm text-charcoal-400 mt-1">
          Master metode pekerjaan per WBS stage — standar perusahaan
        </p>
      </div>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <MethodStatementsList
          initialData={initial.data as MethodStatement[]}
          initialMeta={initial.meta}
        />
      </Suspense>
    </div>
  );
}

export default MethodStatementsPage;
