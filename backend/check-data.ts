/**
 * Script untuk audit data client portal vs admin
 * Run: cd backend && npx tsx check-data.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function check() {
  console.log("=".repeat(60));
  console.log("CLIENT PORTAL DATA AUDIT");
  console.log("=".repeat(60));

  // 1. Clients
  const clients = await prisma.client.findMany({ include: { _count: { select: { notifications: true, projects: true } } } });
  console.log("\n📊 CLIENTS:", clients.length);
  clients.forEach(c => {
    console.log(`  - ${c.email} (${c.name})`);
    console.log(`    Akses proyek: ${c._count.projects}`);
    console.log(`    Notifikasi: ${c._count.notifications}`);
  });

  // 2. Admin Users
  const users = await prisma.user.findMany({ select: { email: true, name: true, role: true } });
  console.log("\n👤 ADMIN USERS:", users.length);
  users.forEach(u => console.log(`  - ${u.email} (${u.role})`));

  // 3. RAB Projects
  const rabs = await prisma.rab.findMany({
    select: { id: true, number: true, title: true, status: true, scheduleStart: true }
  });
  console.log("\n📁 RAB PROJECTS:", rabs.length);
  rabs.forEach(r => {
    console.log(`  - ${r.number || r.title} [${r.status}]`);
    console.log(`    Start: ${r.scheduleStart}`);
  });

  // 4. Client Access
  const access = await prisma.clientProjectAccess.findMany({
    include: { client: true, rab: true }
  });
  console.log("\n🔑 CLIENT ACCESS:", access.length);
  access.forEach(a => {
    console.log(`  ${a.client.email} -> ${a.rab.number || a.rab.title} [${a.status}]`);
  });

  // 5. RabProgress entries
  const progress = await prisma.rabProgress.groupBy({
    by: ["status"],
    _count: true
  });
  console.log("\n📈 RAB PROGRESS:", await prisma.rabProgress.count(), "entries");
  progress.forEach(p => console.log(`  ${p.status}: ${p._count}`));

  // 6. Baselines
  const baselines = await prisma.rabScheduleBaseline.findMany({ select: { id: true, rabId: true } });
  console.log("\n📅 SCHEDULE BASELINES:", baselines.length);
  baselines.forEach(b => console.log(`  - ${b.id.slice(0,8)}...`));

  // 7. Daily Reports
  const reports = await prisma.dailyReport.count();
  console.log("\n📝 DAILY REPORTS:", reports);

  // 8. QC Records
  const qc = await prisma.qcRecord.count();
  console.log("🔍 QC RECORDS:", qc);

  // 9. Project Submissions
  const submissions = await prisma.projectSubmission.count();
  console.log("📄 SUBMISSIONS:", submissions);

  // 10. Project Letters
  const letters = await prisma.projectLetter.count();
  console.log("📨 LETTERS:", letters);

  console.log("\n" + "=".repeat(60));
  console.log("KESIMPULAN:");
  console.log("=".repeat(60));

  const hasProgress = await prisma.rabProgress.count({ where: { status: "APPROVED" } }) > 0;
  const hasBaselines = baselines.length > 0;
  const hasReports = reports > 0;

  console.log("\n✅ S-Curve Ready:", hasProgress && hasBaselines ? "YA" : "TIDAK (butuh APPROVED progress + baseline)");
  console.log("✅ Daily Reports:", hasReports ? "ADA" : "KOSONG");
  console.log("✅ Client Access:", access.length > 0 ? "ADA" : "KOSONG");

  if (!hasProgress || !hasBaselines) {
    console.log("\n⚠️  JALANKAN SEEDER PROGRESS + BASELINE DULU!");
  }

  await prisma.$disconnect();
}

check().catch(console.error);
