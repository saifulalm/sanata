import { requireAdminRole, adminFetch } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import type { Metadata } from "next";
import { SecurityPanel } from "./SecurityPanel";

export const metadata: Metadata = { title: "Keamanan" };

interface MeResponse {
  data: { twoFactorEnabled: boolean };
}

export default async function AdminSecurityPage() {
  await requireAdminRole(...allowedRolesForPath("/admin/security"));
  const me = await adminFetch<MeResponse>("/auth/me");

  return <SecurityPanel twoFactorEnabled={me.data.twoFactorEnabled} />;
}
