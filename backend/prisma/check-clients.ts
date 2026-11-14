/**
 * Check client-portal data health
 * Run: npx tsx prisma/check-clients.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("=== CLIENT PORTAL HEALTH CHECK ===\n");

  // 1. Client accounts
  const clients = await prisma.client.findMany({
    include: {
      projects: {
        include: {
          rab: {
            select: {
              number: true,
              title: true,
              status: true,
              clientName: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log(`📋 Clients: ${clients.length} total\n`);
  for (const c of clients) {
    console.log(`┌────────────────────────────────────────────────────────────`);
    console.log(`│ ${c.email}`);
    console.log(`│   Name:     ${c.name}`);
    console.log(`│   Company:  ${c.companyName ?? "(none)"}`);
    console.log(`│   Phone:    ${c.phone ?? "(none)"}`);
    console.log(`│   Active:   ${c.isActive}`);
    console.log(`│   Verified: ${c.emailVerified}`);
    console.log(`│   LastLogin: ${c.lastLoginAt ?? "(never)"}`);
    console.log(`│   Projects: ${c.projects.length}`);
    for (const p of c.projects) {
      console.log(`│     • ${p.rab.number} — ${p.rab.title}`);
      console.log(`│       Status: ${p.status} | Access: ${p.accessLevel}`);
      console.log(
        `│       canViewProgress=${p.canViewProgress} | Financials=${p.canViewFinancials}`
      );
    }
    console.log(`└────────────────────────────────────────────────────────────`);
    console.log();
  }

  // 2. Check RAB projects that have client access
  console.log("=== RAB PROJECTS WITH CLIENT ACCESS ===\n");
  const rabWithAccess = await prisma.rab.findMany({
    where: {
      clientProjectAccess: { some: {} },
    },
    select: {
      number: true,
      title: true,
      status: true,
      clientName: true,
      clientProjectAccess: {
        include: {
          client: { select: { email: true, name: true } },
        },
      },
    },
  });
  for (const rab of rabWithAccess) {
    console.log(`${rab.number} — ${rab.title}`);
    console.log(`  Status: ${rab.status} | Owner: ${rab.clientName}`);
    for (const access of rab.clientProjectAccess) {
      console.log(
        `  • ${access.client.email} (${access.client.name}) | ${access.accessLevel} | ${access.status}`
      );
    }
    console.log();
  }

  // 3. Check RABs WITHOUT client access
  const rabWithoutAccess = await prisma.rab.findMany({
    where: {
      status: "APPROVED",
      clientProjectAccess: { none: {} },
    },
    select: { number: true, title: true },
  });
  console.log(`⚠️  APPROVED RABs WITHOUT client access: ${rabWithoutAccess.length}`);
  for (const r of rabWithoutAccess) {
    console.log(`  • ${r.number} — ${r.title}`);
  }
  console.log();

  // 4. Seed clients missing from DB
  const seededEmails = clients.map((c) => c.email);
  const expected = [
    "demo@client.id",
    "client2@demo.id",
    "test@client.id",
    "demo@sanatagroup.id",
    "hendra@nusantara-realty.co.id",
    "marketing@maju-jaya.co.id",
  ];
  const missing = expected.filter((e) => !seededEmails.includes(e));
  if (missing.length > 0) {
    console.log(
      `⚠️  Seeded emails NOT in DB (run seed-client.ts): ${missing.join(", ")}`
    );
  } else {
    console.log("✅ All expected client emails present in DB");
  }
  console.log();

  // 5. Progress data check
  const rabIds = await prisma.rab.findMany({ select: { id: true }, take: 3 });
  const itemCount = await prisma.rabItem.count({
    where: { section: { rabId: { in: rabIds.map((r) => r.id) } } },
  });
  const progressCount = await prisma.rabProgress.count({
    where: {
      itemId: { in: await prisma.rabItem.findMany({ where: { section: { rabId: { in: rabIds.map((r) => r.id) } } }, select: { id: true } }).then((items) => items.map((i) => i.id)) },
      status: "APPROVED",
    },
  });
  console.log(
    `📊 Progress data: ${progressCount} approved progress records across ${itemCount} items`
  );
}

main()
  .catch((e) => {
    console.error("❌", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
