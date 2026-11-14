import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { WilayahPanel } from "./WilayahPanel";

export const metadata: Metadata = { title: "Wilayah & Sumber Harga" };

export default async function WilayahPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  return (
    <div className="container py-8">
      <WilayahPanel />
    </div>
  );
}
