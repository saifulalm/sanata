import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { QcTemplatesList } from "./QcTemplatesList";
import {
  getQcTemplates,
  type QcTemplate,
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

async function QcTemplatesPage({ searchParams }: Props) {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/qc-templates"));

  const resolved = await searchParams;
  const page = parseInt(resolved.page || "1");
  // Parameter query string divalidasi terhadap daftar enum WbsStage.
  const wbsStage = WBS_STAGE_VALUES.find((stage) => stage === resolved.wbsStage);

  const initial = await getQcTemplates({ page, wbsStage, pageSize: 20 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">QC Templates</h1>
        <p className="text-sm text-charcoal-400 mt-1">
          Template checklist QC per WBS stage — sesuai QC Flow PDF
        </p>
      </div>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <QcTemplatesList
          initialData={initial.data as QcTemplate[]}
          initialMeta={initial.meta}
        />
      </Suspense>
    </div>
  );
}

export default QcTemplatesPage;
