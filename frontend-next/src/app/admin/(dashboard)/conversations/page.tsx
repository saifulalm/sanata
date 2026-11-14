import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getAdminConversation, getAdminConversations } from "@/lib/conversationAdminApi";
import AdminConversationsBoard from "./AdminConversationsBoard";

export const metadata: Metadata = { title: "Percakapan Klien" };

/**
 * Halaman percakapan klien di panel admin.
 *
 * Backend sudah menyediakan `/api/admin/conversations` (JWT + role ADMIN/EDITOR)
 * yang sebelumnya tidak punya UI. Halaman ini ->
 * daftar percakapan + thread pesan + kirim balasan.
 */
export default async function AdminConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ conv?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  const list = await getAdminConversations({ limit: 50 }).catch(() => ({
    conversations: [],
    total: 0,
    hasMore: false,
  }));

  // Percakapan yang dipilih: dari query string, atau yang pertama bila ada.
  const activeId =
    params.conv && list.conversations.some((c) => c.id === params.conv)
      ? params.conv
      : list.conversations[0]?.id ?? null;

  const detail = activeId ? await getAdminConversation(activeId) : null;

  return (
    <AdminConversationsBoard
      conversations={list.conversations}
      activeId={activeId}
      detail={detail}
    />
  );
}
