import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getAllRegions } from "@/lib/adminResources";
import { HargaTrendPanel } from "./HargaTrendPanel";

export const metadata: Metadata = { title: "Tren Harga" };

export default async function TrendPage() {
  await requireAdminRole("ADMIN", "EDITOR");
  const regions = await getAllRegions();

  return (
    <div className="container py-8">
      <HargaTrendPanel regions={regions} />
    </div>
  );
}
