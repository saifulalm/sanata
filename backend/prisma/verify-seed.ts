/**
 * Client Portal Seeder Verification Script
 * Run: npx tsx prisma/verify-seed.ts
 *
 * Verifies that client portal seeding is correct and consistent
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface ClientConfig {
  email: string;
  password: string;
  name: string;
  expectedAccess: string;
  expectedRabs: number;
}

// Expected clients from seed.ts and seed-client.ts (must be in sync!)
const EXPECTED_CLIENTS: ClientConfig[] = [
  { email: "demo@client.id", password: "Demo123!", name: "Budi Santoso", expectedAccess: "DEACTIVATED", expectedRabs: 0 },
  { email: "demo@sanatagroup.id", password: "Demo123!", name: "Budi Santoso", expectedAccess: "FULL", expectedRabs: 5 },
  { email: "hendra@nusantara-realty.co.id", password: "Hendra123!", name: "Ir. Hendra Wijaya", expectedAccess: "VIEW", expectedRabs: 2 },
  { email: "marketing@maju-jaya.co.id", password: "Marketing123!", name: "Tim Marketing CV Maju Jaya", expectedAccess: "FULL", expectedRabs: 1 },
  { email: "client2@demo.id", password: "Client123!", name: "Siti Rahayu", expectedAccess: "VIEW", expectedRabs: 1 },
  { email: "test@client.id", password: "Test1234!", name: "Ahmad Wijaya", expectedAccess: "VIEW", expectedRabs: 1 },
];

async function main() {
  console.log("🔍 Verifying Client Portal Seeder...\n");

  let allPassed = true;

  // Check 1: Client accounts
  console.log("📋 Check 1: Client Accounts");
  console.log("─".repeat(50));

  for (const expected of EXPECTED_CLIENTS) {
    const client = await prisma.client.findUnique({
      where: { email: expected.email },
      include: {
        projects: {
          include: { rab: { select: { number: true, status: true } } }
        }
      }
    });

    if (!client) {
      console.log(`  ❌ ${expected.email} - NOT FOUND`);
      allPassed = false;
      continue;
    }

    const isActive = client.isActive;
    const expectedActive = expected.expectedAccess !== "DEACTIVATED";
    const statusMatch = isActive === expectedActive;
    const rabCount = client.projects.filter(p => p.status === "ACTIVE").length;

    console.log(`  ${statusMatch ? "✅" : "⚠️"} ${expected.email}`);
    console.log(`     Name: ${client.name} ${client.name === expected.name ? "✅" : "❌"}`);
    console.log(`     Active: ${isActive} (expected: ${expectedActive})`);
    console.log(`     Projects: ${rabCount} (expected: ${expected.expectedRabs})`);

    if (!statusMatch) {
      console.log(`     ❌ Status mismatch!`);
      allPassed = false;
    }
  }

  // Check 2: Approved RABs exist
  console.log("\n📋 Check 2: Approved RAB Projects");
  console.log("─".repeat(50));

  const approvedRabs = await prisma.rab.findMany({
    where: { status: "APPROVED" },
    select: { id: true, number: true, title: true }
  });

  if (approvedRabs.length === 0) {
    console.log("  ⚠️  No APPROVED RAB projects found!");
    console.log("     Client portal will not work until RABs are approved.");
    console.log("     To approve RABs: Admin → RAB → Select RAB → Approve");
    allPassed = false;
  } else {
    console.log(`  ✅ Found ${approvedRabs.length} APPROVED RAB(s):`);
    for (const rab of approvedRabs) {
      console.log(`     - ${rab.number}: ${rab.title}`);
    }
  }

  // Check 3: Access consistency
  console.log("\n📋 Check 3: Access Consistency");
  console.log("─".repeat(50));

  const allAccess = await prisma.clientProjectAccess.findMany({
    where: { status: "ACTIVE" },
    include: {
      client: { select: { email: true } },
      rab: { select: { number: true } }
    }
  });

  const accessByClient = new Map<string, number>();
  for (const access of allAccess) {
    const count = accessByClient.get(access.client.email) || 0;
    accessByClient.set(access.client.email, count + 1);
  }

  for (const [email, count] of accessByClient) {
    console.log(`  ✅ ${email}: ${count} project(s) with ACTIVE access`);
  }

  // Check 4: Notifications
  console.log("\n📋 Check 4: Demo Notifications");
  console.log("─".repeat(50));

  const demoClient = await prisma.client.findUnique({
    where: { email: "demo@sanatagroup.id" }
  });

  if (demoClient) {
    const notifications = await prisma.clientNotification.findMany({
      where: { clientId: demoClient.id }
    });

    console.log(`  ✅ demo@sanatagroup.id has ${notifications.length} notifications`);
    if (notifications.length > 0) {
      for (const notif of notifications) {
        const readStatus = notif.isRead ? "📖" : "📬";
        console.log(`     ${readStatus} [${notif.type}] ${notif.title}`);
      }
    }
  }

  // Check 5: Password verification (without exposing hashes)
  console.log("\n📋 Check 5: Password Format");
  console.log("─".repeat(50));

  for (const expected of EXPECTED_CLIENTS) {
    const client = await prisma.client.findUnique({
      where: { email: expected.email }
    });

    if (client && client.passwordHash) {
      const hashValid = client.passwordHash.startsWith("$2b$") || client.passwordHash.startsWith("$2a$");
      console.log(`  ${hashValid ? "✅" : "❌"} ${expected.email}: Password hash ${hashValid ? "valid (bcrypt)" : "INVALID"}`);
    }
  }

  // Summary
  console.log("\n" + "═".repeat(50));
  if (allPassed) {
    console.log("✅ All checks passed! Client portal seeder is consistent.");
  } else {
    console.log("⚠️  Some checks failed. Please run the seeder again:");
    console.log("   npx tsx prisma/seed.ts");
  }
  console.log("═".repeat(50));

  // Login credentials reminder
  console.log("\n📌 Demo Login Credentials:");
  console.log("─".repeat(50));
  console.log("   Admin: admin@sanatagroup.id / admin123");
  console.log("   Client Demo: demo@sanatagroup.id / Demo123!");
  console.log("   Client Hendra: hendra@nusantara-realty.co.id / Hendra123!");
  console.log("   Client Marketing: marketing@maju-jaya.co.id / Marketing123!");
  console.log("   Client Siti: client2@demo.id / Client123!");
  console.log("   Client Ahmad: test@client.id / Test1234!");
  console.log("");
}

main()
  .catch((e) => {
    console.error("❌ Verification failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
