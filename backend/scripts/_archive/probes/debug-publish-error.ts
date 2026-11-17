/**
 * Debug: error asli pada publish Threads.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-publish-error.ts
 */

import { prisma } from "@/lib/prisma";
import { publishPost } from "@/services/social.service";

async function main() {
  let account = await prisma.socialAccount.findFirst({
    where: { platform: "THREADS" },
    orderBy: { createdAt: "desc" },
  });

  if (!account) {
    console.log("Membuat akun THREADS sementara...");
    account = await prisma.socialAccount.create({
      data: {
        platform: "THREADS",
        username: `probe_threads_${Date.now().toString().slice(-6)}`,
        isEnabled: true,
        sessionStatus: "DISCONNECTED",
      },
    });
  }

  console.log("akun:", account.id, account.username, "status:", account.sessionStatus);

  try {
    const result = await publishPost(account.id, {
      text: "probe publish dari Sanata",
    });
    console.log("PUBLISH OK:", result);
  } catch (error) {
    console.log("PUBLISH FAIL:", error?.constructor?.name);
    console.log("pesan:", error instanceof Error ? error.message : String(error));
    console.log("stack:", error instanceof Error ? (error.stack ?? "").split("\n").slice(0, 8).join("\n") : "");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
