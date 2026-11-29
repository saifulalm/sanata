import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { PageHeader } from "@/components/admin/ui";
import { WorkerForm } from "../WorkerForm";

export const metadata = {
  title: "Tambah Worker - SANTRA",
};

export default async function NewWorkerPage() {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/workers/new"));

  return (
    <div className="space-y-6">
      <WorkerForm />
    </div>
  );
}
