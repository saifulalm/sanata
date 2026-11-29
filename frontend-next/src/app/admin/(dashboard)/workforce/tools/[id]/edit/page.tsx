import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import EditTool from "./EditToolClient";

export default async function EditToolPage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/tools"));

  return <EditTool />;
}
