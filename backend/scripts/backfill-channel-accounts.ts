/**
 * CLI backfill registry akun terpadu.
 *
 * Jalankan: `npx tsx scripts/backfill-channel-accounts.ts`
 *
 * Idempotent — aman dijalankan berulang kali.
 */

import { runBackfill } from "@/services/accountRegistry/backfill";
import { prisma } from "@/lib/prisma";

async function main() {
  console.log("[registry] Menjalankan backfill registry akun...");
  const result = await runBackfill();

  console.log(`[registry] Baris dibuat   : ${result.accountsCreated}`);
  console.log(`[registry] Baris diperbarui: ${result.accountsUpdated}`);
  console.log(`[registry] Koneksi ditaut: ${result.connectionsAssigned}`);
  console.log(`[registry] Peringatan     : ${result.warnings.length}`);

  for (const warning of result.warnings) {
    console.warn(`[registry] PERINGATAN — ${warning}`);
  }
}

main()
  .catch((error) => {
    console.error("[registry] Backfill gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
