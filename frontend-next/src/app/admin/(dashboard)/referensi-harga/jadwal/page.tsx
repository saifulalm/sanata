import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { JadwalScrapingPanel } from "./JadwalScrapingPanel";

export const metadata: Metadata = { title: "Jadwal Scraping Harga" };

export default async function JadwalScrapingPage() {
  const session = await requireAdminRole("ADMIN", "EDITOR");

  return (
    <div className="container py-8">
      {/* Penghapusan jadwal scraping hanya boleh dilakukan admin — backend
          menolak dengan 403 kalau role bukan ADMIN. */}
      <JadwalScrapingPanel canManage={session.role === "ADMIN"} />
    </div>
  );
}
