
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
async function main() {
  console.log("prisma keys sample:", Object.keys(prisma).slice(0, 5));
  console.log("prisma.rab:", typeof prisma.rab);
  console.log("prisma.client:", typeof prisma.client);
}
main().finally(() => { prisma.$disconnect(); process.exit(0); });

