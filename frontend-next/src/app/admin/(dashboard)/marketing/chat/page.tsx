import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
// PENTING: Server Component memakai `marketingChatApi` (server-side).
// `marketingChatClient` membaca `document.cookie` yang tidak ada di server —
// request terkirim tanpa header Authorization → backend membalas 401.
import { getMarketingChatThreads } from "@/lib/marketingChatApi";
import { PageHeader } from "@/components/admin/ui";
import { MarketingChatPanel } from "./MarketingChatPanel";

export const metadata: Metadata = { title: "Percakapan WhatsApp" };

export default async function MarketingChatPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  // Kegagalan pemuatan daftar thread tidak boleh membuat halaman kosong —
  // panel tetap tampil dengan daftar kosong + pesan dari API.
  const threads = await getMarketingChatThreads({ limit: 50 }).catch(() => ({
    data: [],
    pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Percakapan WhatsApp"
        description="Balas pesan prospek secara realtime lewat perangkat WhatsApp yang tertaut"
      />
      <MarketingChatPanel
        initialThreads={threads.data}
        initialThreadId={params.thread}
      />
    </div>
  );
}
