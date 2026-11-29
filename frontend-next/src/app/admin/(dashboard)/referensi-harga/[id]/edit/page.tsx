import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import EditHargaReferensi from "./EditHargaReferensiClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditHargaReferensiPage({ params }: Props) {
  // Penjaga role: hanya role yang terdaftar untuk path ini yang boleh masuk.
  await requireAdminRole(...allowedRolesForPath("/admin/referensi-harga"));

  const { id } = await params;
  return <EditHargaReferensi id={id} />;
}
