import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import { redirect } from "next/navigation";

export default async function SignatoriesPage() {
  await requireAdminRole(...allowedRolesForPath("/admin/signatories"));

  redirect("/admin/roles");
}
