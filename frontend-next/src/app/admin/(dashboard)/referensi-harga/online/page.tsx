import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import OnlineScraping from "./OnlineScrapingClient";

export default async function OnlineScrapingPage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/referensi-harga"));

  return <OnlineScraping />;
}
