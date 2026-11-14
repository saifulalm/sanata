import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getPriceItems, getAllRegions } from "@/lib/adminResources";
import { PriceItemsTable } from "./PriceItemsTable";

export const metadata: Metadata = { title: "Harga Satuan Dasar" };

export default async function AdminPriceItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; type?: string; regionId?: string }>;
}) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  // Filter daerah & daftar master daerah diambil bersamaan — keduanya
  // bersumber dari API harga referensi.
  const [{ data, meta }, regions] = await Promise.all([
    getPriceItems({
      page: Number(params.page) || 1,
      search: params.search,
      type: params.type,
      regionId: params.regionId,
    }),
    getAllRegions(),
  ]);

  return (
    <PriceItemsTable
      items={data}
      meta={meta}
      search={params.search ?? ""}
      type={params.type ?? ""}
      regionId={params.regionId ?? ""}
      regions={regions}
      isAdmin={session.role === "ADMIN"}
    />
  );
}
