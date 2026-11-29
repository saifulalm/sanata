import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import EditMethodStatement from "./EditMethodStatementClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditMethodStatementPage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/method-statements"));

  const { id } = await params;
  return <EditMethodStatement id={id} />;
}
