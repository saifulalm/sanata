import { prisma } from "./src/lib/prisma.js";
async function main() {
  const users = await prisma.user.findMany({ select: { id: true, email: true, role: true, name: true }, where: { role: "ADMIN" }, take: 5 });
  console.log("ADMINS", JSON.stringify(users));
  const roles = await prisma.user.findMany({ select: { role: true }, where: { role: { not: "ADMIN" } }, take: 30 });
  const uniq = [...new Set(roles.map(u => u.role))];
  console.log("ROLES_PRESENT", JSON.stringify(uniq));
} finally {
  await prisma.$disconnect();
}
