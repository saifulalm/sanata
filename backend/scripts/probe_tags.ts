import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
async function main() {
  // Uji filter status enum yang tidak ada di Prisma (FACEBOOK/SMS/FAILED)
  try { await prisma.marketingCampaign.findMany({ where: { status: "FAILED" as any }, take: 1 }); console.log("status FAILED: OK"); }
  catch (e: any) { console.log("status FAILED: FAIL ->", e.message.split("\n").filter((l: string)=>l.includes("Argument")).slice(0,2).join(" | ")); }
  try { await prisma.marketingCampaign.findMany({ where: { type: "FACEBOOK" as any }, take: 1 }); console.log("type FACEBOOK: OK"); }
  catch (e: any) { console.log("type FACEBOOK: FAIL ->", e.message.split("\n").filter((l: string)=>l.includes("Argument")).slice(0,2).join(" | ")); }
  try { await prisma.marketingTemplate.findMany({ where: { type: "SMS" as any }, take: 1 }); console.log("template type SMS: OK"); }
  catch (e: any) { console.log("template type SMS: FAIL ->", e.message.split("\n").filter((l: string)=>l.includes("Argument")).slice(0,2).join(" | ")); }
  await prisma.$disconnect();
}
main();
