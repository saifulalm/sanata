import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import EditExecution from "./EditExecutionClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditExecutionPage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/executions"));

  const { id } = await params;
  return <EditExecution id={id} />;
}
