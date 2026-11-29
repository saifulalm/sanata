import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import NewQcTemplate from "./NewQcTemplateClient";

export default async function NewQcTemplatePage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/qc-templates"));

  return <NewQcTemplate />;
}
