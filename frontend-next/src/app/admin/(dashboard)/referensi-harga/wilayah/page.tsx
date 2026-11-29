import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { WilayahPanel } from "./WilayahPanel";

export const metadata: Metadata = { title: "Wilayah & Sumber Harga" };

export default async function WilayahPage() {
  const session = await requireAdminRole("ADMIN", "EDITOR");

  return (
    <div className="container py-8">
      {/* Penghapusan wilayah & sumber harga hanya boleh dilakukan admin —
          backend menolak dengan 403 kalau role bukan ADMIN. */}
      <WilayahPanel canDelete={session.role === "ADMIN"} />
    </div>
  );
}
