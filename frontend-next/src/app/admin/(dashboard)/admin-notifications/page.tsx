import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdminRole } from "@/lib/adminApi";
import { getAdminNotifications } from "@/lib/socialTopicApi";
import AdminNotificationTable from "./AdminNotificationTable";

export const metadata: Metadata = { title: "Notifikasi Admin" };

/**
 * Halaman notifikasi internal admin panel.
 *
 * Ini Server Component: data diambil lewat `socialTopicApi` (server-side)
 * agar cookie JWT admin terbaca. Interaksi (tandai dibaca / hapus) diserahkan
 * ke komponen client `AdminNotificationTable`.
 *
 * Catatan: versi sebelumnya menaruh `async function PageContent()` di dalam
 * file ber-directive `"use client"`. React tidak mendukung async client
 * component — pemanggilan `getAdminNotifications()` dari sisi browser akan
 * memakai fetch browser tanpa header Authorization yang benar, dan hasilnya
 * tidak pernah sampai ke UI.
 */
export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;

  const result = await getAdminNotifications({
    type: params.type,
    limit: 50,
  }).catch(() => ({ notifications: [], unreadCount: 0 }));

  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-white/10 bg-charcoal-800/60 p-8">
          Memuat notifikasi…
        </div>
      }
    >
      <AdminNotificationTable
        notifications={result.notifications}
        unreadCount={result.unreadCount}
      />
    </Suspense>
  );
}
