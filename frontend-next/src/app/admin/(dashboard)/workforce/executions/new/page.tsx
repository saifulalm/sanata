import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import NewExecution from "./NewExecutionClient";

export default async function NewExecutionPage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/executions"));

  return <NewExecution />;
}
