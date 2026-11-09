import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingTemplates } from "@/lib/marketing";
import { PageHeader } from "@/components/admin/ui";
import { NewCampaignForm } from "./CampaignForm";

export const metadata: Metadata = { title: "Kampanye Baru" };

export default async function NewCampaignPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // Daftar template dipakai sebagai pilihan pada formulir. Kegagalan API
  // tidak menghalangi pembuatan kampanye — template simply tidak tersedia.
  const templatesRes = await getMarketingTemplates({ page: 1, limit: 100 }).catch(
    () => null
  );
  const templates = (templatesRes?.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    type: t.type,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Kampanye Baru"
        description="Susun pesan dan tentukan audiens sebelum dikirim"
      />
      <NewCampaignForm templates={templates} />
    </div>
  );
}
