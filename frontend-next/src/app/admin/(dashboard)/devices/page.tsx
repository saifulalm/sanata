import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getApiCredentials, getCredentialSlotStatus } from "@/lib/devicesApi";
import { getSocialAccounts } from "@/lib/socialApi";
import { getBroadcastOverview } from "@/lib/adminResources";
import { DevicesCenter } from "./DevicesCenter";

export const metadata: Metadata = { title: "Perangkat Tertaut" };

/**
 * Halaman "Perangkat Tertaut".
 *
 * Menyatukan tiga sumber data yang tersebar di modul berbeda:
 * kredensial API (terenkripsi), koneksi WhatsApp (OpenWA), dan akun
 * media sosial (Instagram/Threads/Facebook).
 *
 * Kegagalan salah satu sumber tidak boleh membuat halaman kosong total —
 * setiap sumber diambil dengan `.catch()` dan tampil sebagai daftar kosong
 * beserta pesan error di panelnya.
 */
export default async function DevicesPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  const [credentials, slotStatus, overview, socialAccounts] = await Promise.all([
    getApiCredentials().catch(() => []),
    // Status slot memberi tahu admin nilai aktif tiap rahasia datang dari
    // panel atau dari environment. Kalau gagal, panel status diabaikan —
    // daftar kredensial tetap tampil.
    getCredentialSlotStatus().catch(() => []),
    getBroadcastOverview().catch(() => null),
    getSocialAccounts({ limit: 50 }).catch(() => ({ data: [] })),
  ]);

  const whatsappConnections = (overview?.connections ?? []).filter(
    (connection) => connection.channel === "WHATSAPP"
  );

  return (
    <DevicesCenter
      credentials={credentials}
      slotStatus={slotStatus}
      whatsappConnections={whatsappConnections}
      socialAccounts={socialAccounts.data}
    />
  );
}
