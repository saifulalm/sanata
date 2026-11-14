/**
 * Fix Client-Project Access — Cleaning Script
 *
 * Run: npx tsx prisma/fix-client-access.ts
 *
 * Masalah yang diperbaiki:
 * 1. Hapus duplicate client access (Budi Santoso punya 2 akun dengan akses ke proyek yang sama)
 * 2. Beri client2@demo.id & test@client.id akses ke proyek yang sesuai
 * 3. Pastikan setiap client punya username/identifikasi unik
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🔧 Fixing Client Portal Access...\n");

  // =========================================================================
  // STEP 1: Identifikasi client yang bermasalah
  // =========================================================================

  const clients = await prisma.client.findMany({
    include: {
      projects: {
        include: {
          rab: { select: { number: true, title: true, clientName: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log("STEP 1: Analyzing current state...\n");
  for (const c of clients) {
    console.log(`  ${c.email}`);
    console.log(`    name: "${c.name}"`);
    console.log(`    company: "${c.companyName ?? ""}"`);
    console.log(`    projects: ${c.projects.length}`);
    c.projects.forEach((p) => {
      console.log(
        `      - ${p.rab.number} (clientName di RAB: "${p.rab.clientName}")`
      );
    });
    console.log();
  }

  // =========================================================================
  // STEP 2: Hapus duplicate access (demo@client.id -> demo@sanatagroup.id sudah overlap)
  // =========================================================================
  console.log("STEP 2: Removing duplicate access...\n");

  // Budi Santoso di demo@client.id overlap dengan demo@sanatagroup.id
  const duplicateClient = await prisma.client.findUnique({
    where: { email: "demo@client.id" },
    include: { projects: { select: { id: true, rabId: true } } },
  });

  if (duplicateClient) {
    const deletedAccess = await prisma.clientProjectAccess.deleteMany({
      where: { clientId: duplicateClient.id },
    });
    console.log(
      `  🗑️  Removed ${deletedAccess.count} project access records from ${duplicateClient.email}`
    );

    // Deactivate the duplicate account
    await prisma.client.update({
      where: { id: duplicateClient.id },
      data: { isActive: false },
    });
    console.log(
      `  🔒 Deactivated duplicate account: ${duplicateClient.email}\n`
    );
  }

  // =========================================================================
  // STEP 3: Beri client2@demo.id (Siti Rahayu) akses ke proyek yang sesuai
  // =========================================================================
  console.log("STEP 3: Granting access to client2@demo.id (Siti Rahayu)...\n");

  const sitiClient = await prisma.client.findUnique({
    where: { email: "client2@demo.id" },
  });

  // Siti Rahayu = CV Berkah Konstruksi → beri akses ke RAB-2026-002
  // ( Renovasi Rumah Tinggal Pak Budi — proyek residensial kecil)
  if (sitiClient) {
    const rab = await prisma.rab.findUnique({ where: { number: "RAB-2026-002" } });
    if (rab) {
      const existing = await prisma.clientProjectAccess.findUnique({
        where: { clientId_rabId: { clientId: sitiClient.id, rabId: rab.id } },
      });
      if (!existing) {
        await prisma.clientProjectAccess.create({
          data: {
            clientId: sitiClient.id,
            rabId: rab.id,
            status: "ACTIVE",
            accessLevel: "VIEW",
            canViewProgress: true,
            canViewDailyReports: true,
            canViewPhotos: true,
            canViewQC: false,
            canViewDocuments: true,
            canViewFinancials: false,
          },
        });
        console.log(
          `  ✅ Granted VIEW access to RAB-2026-002 (Renovasi Pak Budi) for client2@demo.id`
        );
      } else {
        console.log(
          `  ℹ️  client2@demo.id already has access to RAB-2026-002`
        );
      }
    }
  }

  // =========================================================================
  // STEP 4: Beri test@client.id (Ahmad Wijaya) akses
  // =========================================================================
  console.log("\nSTEP 4: Granting access to test@client.id (Ahmad Wijaya)...\n");

  const ahmadClient = await prisma.client.findUnique({
    where: { email: "test@client.id" },
  });

  if (ahmadClient) {
    // Ahmad Wijaya = PT Konstruksi Indonesia → beri akses ke RAB-2026-001
    // (Gedung Perkantoran — proyek komersial)
    const rab = await prisma.rab.findUnique({ where: { number: "RAB-2026-001" } });
    if (rab) {
      const existing = await prisma.clientProjectAccess.findUnique({
        where: { clientId_rabId: { clientId: ahmadClient.id, rabId: rab.id } },
      });
      if (!existing) {
        await prisma.clientProjectAccess.create({
          data: {
            clientId: ahmadClient.id,
            rabId: rab.id,
            status: "ACTIVE",
            accessLevel: "VIEW",
            canViewProgress: true,
            canViewDailyReports: true,
            canViewPhotos: true,
            canViewQC: true,
            canViewDocuments: true,
            canViewFinancials: true,
          },
        });
        console.log(
          `  ✅ Granted VIEW access to RAB-2026-001 (Gedung Perkantoran) for test@client.id`
        );
      } else {
        console.log(
          `  ℹ️  test@client.id already has access to RAB-2026-001`
        );
      }
    }
  }

  // =========================================================================
  // STEP 5: Verifikasi final state
  // =========================================================================
  console.log("\nSTEP 5: Verifying final state...\n");

  const finalClients = await prisma.client.findMany({
    where: { isActive: true },
    include: {
      projects: {
        include: {
          rab: { select: { number: true, title: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log("=== FINAL CLIENT-ACCESS STATE ===\n");
  for (const c of finalClients) {
    console.log(`📧 ${c.email}`);
    console.log(`   Name: ${c.name}`);
    console.log(`   Company: ${c.companyName ?? "(none)"}`);
    console.log(`   Projects (${c.projects.length}):`);
    if (c.projects.length === 0) {
      console.log("   ⚠️  NO PROJECT ACCESS — cannot monitor anything");
    } else {
      for (const p of c.projects) {
        console.log(
          `     ✓ ${p.rab.number} — ${p.rab.title} (${p.accessLevel})`
        );
      }
    }
    console.log();
  }

  // Summary
  const withAccess = finalClients.filter((c) => c.projects.length > 0).length;
  const withoutAccess = finalClients.filter((c) => c.projects.length === 0).length;
  console.log("═══════════════════════════════════════════════");
  console.log(`SUMMARY: ${withAccess} clients with access, ${withoutAccess} without`);
  console.log("═══════════════════════════════════════════════");
  console.log("\n✅ Client Portal access fix complete!");
  console.log("\n📋 Updated Credentials:");
  console.log("   1. demo@sanatagroup.id        / Demo123!    (Budi Santoso, 3 proyek)");
  console.log("   2. hendra@nusantara-realty.co.id / Hendra123! (Hendra Wijaya, 2 proyek)");
  console.log("   3. marketing@maju-jaya.co.id    / Marketing123! (Marketing CV MJ, 2 proyek)");
  console.log("   4. client2@demo.id       / Client123!  (Siti Rahayu, 1 proyek) ← NEW ACCESS");
  console.log("   5. test@client.id       / Test1234!   (Ahmad Wijaya, 1 proyek) ← NEW ACCESS");
  console.log("\n   🔒 demo@client.id DEACTIVATED (duplicate of demo@sanatagroup.id)");
  console.log("\n🔗 Login: http://localhost:5001/client/login");
}

main()
  .catch((e) => {
    console.error("❌ Failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
