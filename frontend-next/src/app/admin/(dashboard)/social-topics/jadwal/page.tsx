import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { JadwalTopikPanel } from "./JadwalTopikPanel";

export const metadata: Metadata = { title: "Jadwal Scraping Topik" };

export default async function JadwalTopikPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  return (
    <div className="container py-8">
      <JadwalTopikPanel />
    </div>
  );
}
