import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import QcTemplateDetail from "./QcTemplateDetailClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function QcTemplateDetailPage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/qc-templates"));

  const { id } = await params;
  return <QcTemplateDetail id={id} />;
}
