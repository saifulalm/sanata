/**
 * Client Portal Demo Seeder — CLEAN VERSION
 *
 * Run: npx tsx prisma/seed-client.ts
 *
 * Creates demo client accounts with proper per-client project access.
 * Safe to run multiple times - uses upsert to avoid duplicates.
 * Deactivates duplicate accounts automatically.
 *
 * Access mapping:
 *   demo@sanatagroup.id           → All APPROVED RABs (FULL)
 *   hendra@nusantara-realty  → First 2 APPROVED RABs (VIEW)
 *   marketing@maju-jaya      → First APPROVED RAB (FULL)
 *   client2@demo.id          → RAB-2026-002 only (VIEW)
 *   test@client.id           → RAB-2026-001 only (VIEW)
 *   demo@client.id           → DEACTIVATED (duplicate — kept for backward compat)
 */

import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

interface ClientConfig {
  email: string;
  password: string;
  name: string;
  phone: string;
  companyName: string;
  deactivate?: boolean;
  access:
    | { type: "all_approved" }
    | { type: "first_n"; count: number; level?: string }
    | { type: "single"; number: string; level?: string }
    | { type: "none" };
}

const CLIENT_CONFIGS: ClientConfig[] = [
  {
    email: "demo@client.id",
    password: "Demo123!",
    name: "Budi Santoso",
    phone: "081234567890",
    companyName: "PT Maju Jaya",
    deactivate: true,
    access: { type: "none" },
  },
  {
    email: "demo@sanatagroup.id",
    password: "Demo123!",
    name: "Budi Santoso",
    phone: "081234567890",
    companyName: "PT Maju Jaya Construction",
    access: { type: "all_approved" },
  },
  {
    email: "hendra@nusantara-realty.co.id",
    password: "Hendra123!",
    name: "Ir. Hendra Wijaya",
    phone: "081234567891",
    companyName: "PT Nusantara Realty",
    access: { type: "first_n", count: 2, level: "VIEW" },
  },
  {
    email: "marketing@maju-jaya.co.id",
    password: "Marketing123!",
    name: "Tim Marketing CV Maju Jaya",
    phone: "081234567892",
    companyName: "CV Maju Jaya",
    access: { type: "first_n", count: 1, level: "FULL" },
  },
  {
    email: "client2@demo.id",
    password: "Client123!",
    name: "Siti Rahayu",
    phone: "089876543210",
    companyName: "CV Berkah Konstruksi",
    access: { type: "single", number: "RAB-2026-002", level: "VIEW" },
  },
  {
    email: "test@client.id",
    password: "Test1234!",
    name: "Ahmad Wijaya",
    phone: "085212345678",
    companyName: "PT Konstruksi Indonesia",
    access: { type: "single", number: "RAB-2026-001", level: "VIEW" },
  },
];

async function main() {
  console.log("🌱 Client Portal Seeder (Clean)\n");
  console.log("═".repeat(60) + "\n");

  // STEP 1: Get APPROVED RABs
  const approvedRabs = await prisma.rab.findMany({
    where: { status: "APPROVED" },
    orderBy: { createdAt: "desc" },
    select: { id: true, number: true, title: true, clientName: true },
  });

  if (approvedRabs.length === 0) {
    console.log("⚠️  No APPROVED RAB projects found. Create and approve RABs first.");
    console.log("    Admin → RAB → Buat RAB Baru → Submit → Approve\n");
    return;
  }

  console.log(`📋 Found ${approvedRabs.length} APPROVED RAB(s):`);
  for (const r of approvedRabs) {
    console.log(`   ${r.number} — ${r.title}`);
  }
  console.log();

  // STEP 2: Upsert clients
  console.log("👤 Creating/updating client accounts...\n");

  for (const cfg of CLIENT_CONFIGS) {
    const hash = await bcrypt.hash(cfg.password, 12);
    const existing = await prisma.client.findUnique({ where: { email: cfg.email } });

    if (existing) {
      const data: Record<string, unknown> = {
        passwordHash: hash,
        notifyProgress: true,
        notifyDocuments: true,
        notifyMessages: true,
        isActive: !cfg.deactivate,
      };
      if (!existing.name || existing.name !== cfg.name) data.name = cfg.name;
      if (!existing.companyName) data.companyName = cfg.companyName;
      if (!existing.phone) data.phone = cfg.phone;

      await prisma.client.update({ where: { id: existing.id }, data });
      console.log(`   ${cfg.deactivate ? "🔒" : "✅"} Updated ${cfg.email} (${cfg.deactivate ? "DEACTIVATED" : "active"})`);
    } else {
      await prisma.client.create({
        data: {
          email: cfg.email, passwordHash: hash, name: cfg.name,
          phone: cfg.phone, companyName: cfg.companyName,
          notifyProgress: true, notifyDocuments: true, notifyMessages: true,
          isActive: !cfg.deactivate,
        },
      });
      console.log(`   🆕 Created ${cfg.email} (${cfg.deactivate ? "DEACTIVATED" : "active"})`);
    }
  }
  console.log();

  // STEP 3: Grant access
  console.log("📋 Granting project access...\n");

  for (const cfg of CLIENT_CONFIGS) {
    const client = await prisma.client.findUnique({ where: { email: cfg.email } });
    if (!client || cfg.deactivate) {
      if (cfg.deactivate) console.log(`   ⏭️  Skipping ${cfg.email} (deactivated)\n`);
      continue;
    }

    const targetRabs = (() => {
      switch (cfg.access.type) {
        case "all_approved": return approvedRabs;
        case "first_n": return approvedRabs.slice(0, cfg.access.count);
        case "single": return approvedRabs.filter((r) => r.number === cfg.access!.number);
        case "none": return [];
      }
    })();

    const accessLevel = cfg.access.type === "all_approved" ? "FULL" : cfg.access.level ?? "VIEW";

    for (const rab of targetRabs) {
      const existing = await prisma.clientProjectAccess.findUnique({
        where: { clientId_rabId: { clientId: client.id, rabId: rab.id } },
      });
      if (existing) {
        await prisma.clientProjectAccess.update({
          where: { id: existing.id },
          data: { status: "ACTIVE", accessLevel },
        });
      } else {
        await prisma.clientProjectAccess.create({
          data: {
            clientId: client.id, rabId: rab.id,
            status: "ACTIVE", accessLevel,
            canViewProgress: true,
            canViewDailyReports: accessLevel === "FULL",
            canViewPhotos: true,
            canViewQC: accessLevel === "FULL",
            canViewDocuments: true,
            canViewFinancials: accessLevel === "FULL",
          },
        });
      }
      console.log(`   ✅ ${cfg.email} → ${rab.number} (${accessLevel})`);
    }
    if (targetRabs.length === 0) {
      console.log(`   ⏭️  ${cfg.email} → no projects (${cfg.access.type})`);
    }
    console.log();
  }

  // STEP 4: Print credentials
  const finalClients = await prisma.client.findMany({
    where: { isActive: true },
    include: { projects: { include: { rab: { select: { number: true } } } } },
    orderBy: { createdAt: "asc" },
  });

  console.log("═".repeat(60));
  console.log("🎉 Client Portal seeding complete!\n");
  console.log("🔗 Login URL: http://localhost:5001/client/login\n");
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("📌 Active Client Credentials");
  console.log("═══════════════════════════════════════════════════════════════");
  for (const c of finalClients) {
    const cfg = CLIENT_CONFIGS.find((x) => x.email === c.email);
    const projectList = c.projects.map((p) => p.rab.number).join(", ") || "(none)";
    console.log(`   ${c.email.padEnd(38)} ${cfg?.password ?? "(unknown)"}  [${projectList}]`);
  }
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("   🔒 demo@client.id is DEACTIVATED (use demo@sanatagroup.id)");
  console.log("═══════════════════════════════════════════════════════════════\n");
}

main()
  .catch((e) => { console.error("❌ Failed:", e); process.exit(1); })
  .finally(() => prisma.$disconnect());
