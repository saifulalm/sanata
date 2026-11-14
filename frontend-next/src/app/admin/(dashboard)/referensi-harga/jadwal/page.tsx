import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { JadwalScrapingPanel } from "./JadwalScrapingPanel";

export const metadata: Metadata = { title: "Jadwal Scraping Harga" };

export default async function JadwalScrapingPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  return (
    <div className="container py-8">
      <JadwalScrapingPanel />
    </div>
  );
}
