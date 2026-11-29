import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import NewMethodStatement from "./NewMethodStatementClient";

export default async function NewMethodStatementPage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/method-statements"));

  return <NewMethodStatement />;
}
