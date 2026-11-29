import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import EditQcTemplate from "./EditQcTemplateClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditQcTemplatePage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/qc-templates"));

  const { id } = await params;
  return <EditQcTemplate id={id} />;
}
