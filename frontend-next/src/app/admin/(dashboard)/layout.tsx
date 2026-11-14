import { getAdminSession } from "@/lib/adminApi";
import { getDashboardSummary } from "@/lib/adminResources";
import { getUnreadAdminNotificationCount } from "@/lib/socialTopicApi";
import { AdminShell } from "@/components/admin/AdminShell";
import { ToastProviderWrapper } from "@/components/admin/ToastProviderWrapper";

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();

  // Jumlah pesan baru ditampilkan sebagai lencana sidebar. Kegagalannya tidak
  // boleh menjatuhkan seluruh panel — lencana cukup disembunyikan.
  const [newInquiries, unreadNotifications] = await Promise.all([
    getDashboardSummary()
      .then((summary) => summary.cards.newInquiries)
      .catch(() => 0),
    getUnreadAdminNotificationCount().catch(() => 0),
  ]);

  return (
    <AdminShell
      session={session}
      badges={{
        "/admin/inquiries": newInquiries,
        "/admin/admin-notifications": unreadNotifications,
      }}
    >
      <ToastProviderWrapper>
        {children}
      </ToastProviderWrapper>
    </AdminShell>
  );
}
