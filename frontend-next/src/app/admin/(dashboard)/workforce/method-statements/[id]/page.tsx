import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import MethodStatementDetail from "./MethodStatementDetailClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function MethodStatementDetailPage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/workforce/method-statements"));

  const { id } = await params;
  return <MethodStatementDetail id={id} />;
}
