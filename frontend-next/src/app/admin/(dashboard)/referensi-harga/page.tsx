import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getHargaReferensi, getHargaStatistics, getAllRegions } from "@/lib/adminResources";
import { ReferensiHargaTable } from "./components/ReferensiHargaTable";
import { ReferensiHargaHeader } from "./components/ReferensiHargaHeader";
import { StatsCards } from "./components/StatsCards";

export const metadata: Metadata = { title: "Referensi Harga AHSP" };

export default async function ReferensiHargaPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    search?: string;
    regionId?: string;
    sourceType?: string;
  }>;
}) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  const [{ data, meta }, stats, regions] = await Promise.all([
    getHargaReferensi({
      page: Number(params.page) || 1,
      search: params.search,
      regionId: params.regionId,
      sourceType: params.sourceType,
    }),
    getHargaStatistics(),
    getAllRegions(),
  ]);

  return (
    <div className="space-y-6">
      <ReferensiHargaHeader regions={regions} />
      <StatsCards stats={stats} />
      <ReferensiHargaTable
        items={data}
        meta={meta}
        search={params.search ?? ""}
        regionId={params.regionId ?? ""}
        regions={regions}
        canDelete={session.role === "ADMIN"}
      />
    </div>
  );
}
