import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import {
  getBroadcastOverview,
  getBroadcastSocialAccounts,
  getWhatsappTemplates,
} from "@/lib/adminResources";
import { BroadcastCenter } from "./BroadcastCenter";

export const metadata: Metadata = { title: "Broadcast Center" };

export default async function BroadcastsPage() {
  await requireAdminRole("ADMIN", "EDITOR");
  const overview = await getBroadcastOverview();
  // Template WhatsApp gagal dimuat tidak boleh memblokir halaman — panel
  // akan menampilkan daftar kosong.
  const templates = await getWhatsappTemplates().catch(() => []);
  // Akun media sosial dipakai untuk menautkan koneksi provider opensource
  // (Instagram/Threads). Gagal dimuat tidak boleh memblokir halaman.
  const socialAccounts = await getBroadcastSocialAccounts().catch(() => []);

  return (
    <BroadcastCenter
      overview={overview}
      templates={templates}
      socialAccounts={socialAccounts}
    />
  );
}
