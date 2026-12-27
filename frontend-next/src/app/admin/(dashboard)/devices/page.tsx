import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getApiCredentials, getCredentialSlotStatus } from "@/lib/devicesApi";
import { getSocialAccounts } from "@/lib/socialApi";
import {
  getBroadcastOverview,
  getBroadcastSocialAccounts,
} from "@/lib/adminResources";
import { getAutomationAccounts } from "@/lib/growthEngineApi";
import { getChannelAccounts } from "@/lib/accountRegistryApi";
import { DevicesCenter } from "./DevicesCenter";

export const metadata: Metadata = { title: "Konektivitas" };

/**
 * Satu pusat pengelolaan kanal pengirim, publikasi, radar, registry, dan
 * kredensial. Setiap sumber gagal secara terpisah agar satu gangguan API
 * tidak mengosongkan seluruh halaman.
 */
export default async function DevicesPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  const [
    credentials,
    slotStatus,
    overview,
    socialAccounts,
    broadcastSocialAccounts,
    automationAccounts,
    channelAccounts,
  ] = await Promise.all([
    getApiCredentials().catch(() => []),
    getCredentialSlotStatus().catch(() => []),
    getBroadcastOverview().catch(() => null),
    getSocialAccounts({ limit: 50 }).catch(() => ({ data: [] })),
    getBroadcastSocialAccounts().catch(() => []),
    getAutomationAccounts().catch(() => []),
    getChannelAccounts().catch(() => []),
  ]);

  const connections = overview?.connections ?? [];
  const whatsappConnections = connections.filter(
    (connection) => connection.channel === "WHATSAPP",
  );

  return (
    <DevicesCenter
      credentials={credentials}
      slotStatus={slotStatus}
      whatsappConnections={whatsappConnections}
      socialAccounts={socialAccounts.data}
      broadcastSocialAccounts={broadcastSocialAccounts}
      automationAccounts={automationAccounts}
      channelAccounts={channelAccounts}
      connections={connections}
    />
  );
}
