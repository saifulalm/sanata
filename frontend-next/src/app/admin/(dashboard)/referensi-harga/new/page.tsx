import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import NewHargaReferensi from "./NewHargaReferensiClient";

export default async function NewHargaReferensiPage() {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/referensi-harga"));

  return <NewHargaReferensi />;
}
