import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { LessonLearnedList } from "./LessonLearnedList";
import {
  getLessonLearned,
  type LessonLearned,
  type QcSeverity,
  type WbsStage,
} from "@/lib/workforceApi.server";

/** Daftar nilai WBS stage yang valid (enum WbsStage). */
const WBS_STAGE_VALUES: WbsStage[] = [
  "PRE_CONSTRUCTION", "SITE_PREPARATION", "EARTHWORK", "FOUNDATION",
  "STRUCTURE", "MASONRY", "ROOF", "MEP", "WATERPROOFING",
  "PLASTER_SCREED", "FLOOR_WALL_FINISH", "CEILING", "DOORS_WINDOWS",
  "PAINTING", "EXTERNAL_WORKS", "TESTING_COMMISSIONING", "SNAGGING", "HANDOVER",
];

/** Daftar nilai severity yang valid (enum QcSeverity). */
const QC_SEVERITY_VALUES: QcSeverity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

/** Ubah parameter query string menjadi WbsStage bila sah. */
function toWbsStage(value: string | undefined): WbsStage | undefined {
  return WBS_STAGE_VALUES.find((stage) => stage === value);
}

/** Ubah parameter query string menjadi QcSeverity bila sah. */
function toQcSeverity(value: string | undefined): QcSeverity | undefined {
  return QC_SEVERITY_VALUES.find((severity) => severity === value);
}

interface Props {
  searchParams: Promise<{ page?: string; wbsStage?: string; severity?: string; isResolved?: string }>;
}

async function LessonLearnedPage({ searchParams }: Props) {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/lesson-learned"));

  const resolved = await searchParams;
  const page = parseInt(resolved.page || "1");
  // Parameter query string selalu berupa string; nilai WBS stage dan
  // severity divalidasi terhadap daftar enum agar tipe tetap aman.
  const wbsStage = toWbsStage(resolved.wbsStage);
  const severity = toQcSeverity(resolved.severity);
  const isResolved = resolved.isResolved === "true" ? true : resolved.isResolved === "false" ? false : undefined;

  const initial = await getLessonLearned({ page, wbsStage, severity, isResolved, pageSize: 20 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Lesson Learned</h1>
        <p className="text-sm text-charcoal-400 mt-1">
          Catatan pembelajaran dari rework QC — continuous improvement
        </p>
      </div>

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <LessonLearnedList
          initialData={initial.data as LessonLearned[]}
          initialMeta={initial.meta}
        />
      </Suspense>
    </div>
  );
}

export default LessonLearnedPage;
