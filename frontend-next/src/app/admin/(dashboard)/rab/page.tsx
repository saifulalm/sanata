import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getAllRegions, getRabList } from "@/lib/adminResources";
import { RabList } from "./RabList";

export const metadata: Metadata = { title: "RAB" };

export default async function AdminRabPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; status?: string; regionId?: string }>;
}) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  const [regions, { data, meta }] = await Promise.all([
    getAllRegions(),
    getRabList({
      page: Number(params.page) || 1,
      search: params.search,
      status: params.status,
      regionId: params.regionId,
    }),
  ]);

  return (
    <RabList
      items={data}
      meta={meta}
      search={params.search ?? ""}
      status={params.status ?? ""}
      regionId={params.regionId}
      regions={regions}
      isAdmin={session.role === "ADMIN"}
    />
  );
}
