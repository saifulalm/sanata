/**
 * Debug duplicate tokenHash
 * Run: npx tsx prisma/debug-tokens.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Find duplicate tokenHash values
  const byHash = await prisma.clientRefreshToken.groupBy({
    by: ["tokenHash"],
    _count: { tokenHash: true },
  });
  const dups = byHash.filter((x) => x._count.tokenHash > 1);
  console.log("Total unique hashes:", byHash.length);
  console.log("Duplicate hashes (count > 1):", dups.length);
  if (dups.length > 0) {
    console.log("Dup hash prefix:", dups[0]?.tokenHash?.substring(0, 30));
  }

  // Find the actual duplicates via raw query
  const rawDups = await prisma.$queryRaw<
    Array<{ tokenHash: string; cnt: bigint }>
  >`
    SELECT "tokenHash", COUNT(*) as cnt
    FROM "ClientRefreshToken"
    GROUP BY "tokenHash"
    HAVING COUNT(*) > 1
  `;
  console.log("Raw query duplicates:", rawDups.length);
  if (rawDups.length > 0) {
    console.log("First dup tokenHash:", rawDups[0].tokenHash?.substring(0, 40));
  }

  // Count total
  const total = await prisma.clientRefreshToken.count();
  console.log("Total records:", total);
  console.log("Unique hashes:", byHash.length);
  console.log("Duplicates:", total - byHash.length);

  // Delete duplicates (keep most recent)
  if (rawDups.length > 0) {
    console.log("\nDeleting duplicate tokens...");
    let deleted = 0;
    for (const dup of rawDups) {
      // Keep the most recent one, delete others
      const allTokens = await prisma.clientRefreshToken.findMany({
        where: { tokenHash: dup.tokenHash },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (allTokens.length > 1) {
        const keepId = allTokens[0].id;
        const toDelete = allTokens.slice(1).map((t) => t.id);
        await prisma.clientRefreshToken.deleteMany({
          where: { id: { in: toDelete } },
        });
        deleted += toDelete.length;
        console.log(
          `  Deleted ${toDelete.length} duplicates of hash ${dup.tokenHash.substring(0, 20)}...`
        );
      }
    }
    console.log(`Total deleted: ${deleted}`);
  }

  await prisma.$disconnect();
}

main().catch(console.error);
