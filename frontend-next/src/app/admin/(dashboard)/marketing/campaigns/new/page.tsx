import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import {
  getMarketingTemplates,
  getMarketingConnections,
} from "@/lib/marketing";
import { PageHeader } from "@/components/admin/ui";
import { NewCampaignForm } from "./CampaignForm";

export const metadata: Metadata = { title: "Kampanye Baru" };

export default async function NewCampaignPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // Template dan koneksi akun pengirim dipakai sebagai pilihan pada
  // formulir. Kegagalan API tidak menghalangi pembuatan kampanye — pilihan
  // simply tidak tersedia, dan admin bisa mengisinya manual.
  const [templatesRes, connectionsRes] = await Promise.all([
    getMarketingTemplates({ page: 1, limit: 100 }).catch(() => null),
    getMarketingConnections().catch(() => []),
  ]);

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
      <NewCampaignForm templates={templates} connections={connectionsRes} />
    </div>
  );
}
