/**
 * Debug tokenHash duplicate in ClientRefreshToken
 * Run: npx tsx prisma/debug-tokens2.ts
 */
import { PrismaClient, Prisma } from "@prisma/client";
import crypto from "crypto";

const prisma = new PrismaClient();

// Mimic the hashToken function from the service
function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function main() {
  // Test: check if hashToken("") produces empty string
  console.log("hashToken(''):", hashToken(""));
  console.log("hashToken('test'):", hashToken("test").substring(0, 10));

  // Check all ClientRefreshToken records
  const allTokens = await prisma.clientRefreshToken.findMany({
    select: { id: true, tokenHash: true, clientId: true, expiresAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  console.log("\nLatest 10 ClientRefreshToken records:");
  for (const t of allTokens) {
    console.log(
      `  ${t.id.substring(0, 8)}... | hash:${t.tokenHash.substring(0, 8)}... | ${t.clientId.substring(0, 8)}... | expires:${t.expiresAt.toISOString()}`
    );
  }

  // Check for empty tokenHash
  const emptyHash = await prisma.clientRefreshToken.findMany({
    where: { tokenHash: "" },
  });
  console.log("\nTokens with empty hash:", emptyHash.length);

  // Check for duplicate hashes via findMany
  const hashSet = new Set<string>();
  const dupHashes: string[] = [];
  const all = await prisma.clientRefreshToken.findMany({ select: { tokenHash: true, id: true } });
  for (const t of all) {
    if (hashSet.has(t.tokenHash)) {
      if (!dupHashes.includes(t.tokenHash)) dupHashes.push(t.tokenHash);
    } else {
      hashSet.add(t.tokenHash);
    }
  }
  console.log("Duplicate hashes found:", dupHashes.length);
  if (dupHashes.length > 0) {
    console.log("First dup:", dupHashes[0].substring(0, 20));
    // Show records with this hash
    const dupRecords = await prisma.clientRefreshToken.findMany({
      where: { tokenHash: dupHashes[0] },
    });
    console.log("Records with duplicate hash:", dupRecords.length);
    for (const r of dupRecords) {
      console.log(
        `  ${r.id} | ${r.tokenHash.substring(0, 20)} | ${r.clientId}`
      );
    }
  }

  await prisma.$disconnect();
}

main().catch(console.error);
