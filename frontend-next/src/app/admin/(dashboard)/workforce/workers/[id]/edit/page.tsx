import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/ui";
import { getWorker } from "@/lib/workforceApi.server";
import { WorkerForm } from "../../WorkerForm";

export const metadata = {
  title: "Edit Worker - SANTRA",
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditWorkerPage({ params }: Props) {
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/workers/[id]/edit"));

  const { id } = await params;

  // Pengambilan data dipisah dari render JSX: React merender komponen
  // secara asinkron sehingga error saat render tidak bisa ditangkap
  // try/catch (error rendering ditangani Error Boundary).
  let worker: Awaited<ReturnType<typeof getWorker>> | null = null;
  try {
    worker = await getWorker(id);
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6">
      <WorkerForm worker={worker} isEdit />
    </div>
  );
}
