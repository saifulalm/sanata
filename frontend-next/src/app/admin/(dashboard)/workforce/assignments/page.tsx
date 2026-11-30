import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { Suspense } from "react";
import { Briefcase } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { AssignmentsBoard } from "./AssignmentsBoard";
import { getAssignments, type JobAssignment } from "@/lib/workforceApi.server";

export const metadata = {
  title: "Penugasan Pekerjaan - SANTRA",
  description: "Kelola penugasan pekerjaan berbasis WBS",
};

export default async function AssignmentsPage() {
  // Ensure user is authenticated
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/assignments"));

  console.log("[AssignmentsPage] Fetching assignments...");

  let assignments: JobAssignment[] = [];
  let meta = { page: 1, pageSize: 20, total: 0, totalPages: 0 };

  try {
    const result = await getAssignments({ page: 1, pageSize: 20 });
    assignments = result.data;
    meta = result.meta;
    console.log("[AssignmentsPage] Got", assignments.length, "assignments");
  } catch (error) {
    // Error lokal bertipe `unknown`; `status` hanya ada pada AdminApiError.
    const apiError = error as { status?: number; message?: string };
    console.error("[AssignmentsPage] Error fetching assignments:", apiError?.status, apiError?.message);
    // Don't throw, show empty state instead
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SANTRA"
        title="Penugasan Pekerjaan"
        description="Kelola penugasan pekerjaan berbasis WBS dengan responsible person dan mandor."
      />

      <Suspense fallback={<div className="text-charcoal-400">Memuat...</div>}>
        <AssignmentsBoard initialAssignments={assignments} initialMeta={meta} />
      </Suspense>
    </div>
  );
}
