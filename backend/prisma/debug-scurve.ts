import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const rab = await prisma.rab.findUnique({
    where: { number: "RAB-2026-001" },
    include: {
      baselines: { orderBy: { capturedAt: "asc" }, take: 1 },
      sections: {
        include: { items: { orderBy: { startOffsetDays: "asc" } } },
      },
    },
  });

  if (!rab) { console.log("RAB not found"); return; }
  const baseline = rab.baselines[0];
  console.log("RAB:", rab.number, "| ScheduleStart:", rab.scheduleStart);
  console.log("Baseline:", baseline ? baseline.name : "NONE");
  if (baseline) {
    const snap = baseline.snapshot as any;
    console.log("Snapshot keys:", Object.keys(snap));
    const candidates = ["items", "sCurveData", "workBreakdown", "milestones", "plannedItems", "plannedCurve"];
    for (const key of candidates) {
      if (key in snap) {
        const val = snap[key];
        console.log(key + ":", typeof val, Array.isArray(val) ? "(len=" + val.length + ")" : "", Array.isArray(val) && val.length > 0 ? JSON.stringify(val[0]).substring(0, 200) : "");
      }
    }
  }
  let total = 0, scheduled = 0;
  for (const sec of rab.sections) {
    total += sec.items.length;
    for (const item of sec.items) {
      if ((item.startOffsetDays ?? 0) > 0 || (item.durationDays ?? 0) > 0) scheduled++;
    }
  }
  console.log("Section items total:", total, "| scheduled:", scheduled);
  if (rab.sections[0]?.items[0]) console.log("First item:", JSON.stringify(rab.sections[0].items[0]).substring(0, 300));
  const progCount = await prisma.rabProgress.count({ where: { item: { section: { rabId: rab.id } }, status: "APPROVED" } });
  console.log("Approved progress:", progCount);
  await prisma.$disconnect();
}
main().catch(console.error);
