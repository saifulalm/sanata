
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Testing in TS...");
  const rabs = await prisma.rab.findMany({ where: { status: "APPROVED" }, take: 3 });
  console.log("RAB count:", rabs.length);
  const clients = await prisma.client.findMany({ take: 3 });
  console.log("Client count:", clients.length);
}
main().finally(() => { prisma.$disconnect(); process.exit(0); });

