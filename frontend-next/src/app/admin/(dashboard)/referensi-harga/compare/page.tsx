import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getAllRegions } from "@/lib/adminResources";
import { HargaComparisonChart } from "./HargaComparisonChart";

export const metadata: Metadata = { title: "Bandingkan Harga" };

export default async function ComparePage() {
  await requireAdminRole("ADMIN", "EDITOR");
  const regions = await getAllRegions();

  return (
    <div className="container py-8">
      <HargaComparisonChart regions={regions} />
    </div>
  );
}
